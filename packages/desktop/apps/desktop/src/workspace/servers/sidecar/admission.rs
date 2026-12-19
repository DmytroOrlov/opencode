//! Managed admission generations for the local sidecar (`sidecar-credentials.ts`,
//! `ManagedClientAdmission` in `packages/client/src/service.ts`).
//!
//! Every accepted publication mints a fresh epoch; servers minted from it share that
//! epoch, and retiring it (a newer publication superseding it, or a classified TLS
//! policy denial revoking it) permanently stops every client carrying it — calls fail
//! locally with `AuthorityRetired` before anything reaches the wire. A later accepted
//! generation mints its own epoch, so recovery never reactivates a retired one. Clients
//! without an epoch (independent servers) keep their own authority untouched.

#![forbid(unsafe_code)]

use std::sync::Arc;

use std::sync::atomic::{AtomicBool, Ordering};

use opencode_kit::client::{AdmissionEpoch, Server};
use opencode_kit::servers::HttpBase;
use opencode_servers::sidecar::{self as machine, ConnectMode, Denial, Event};
use rune::machine::Attempt;

use super::probe;
use super::{DispatchMeta, Inner, MANAGER, STOP_LOCK, VersionPolicy, dispatch, dispatch_with, ensure_service, probe_initial};

/// The manager's admission state: the live epoch plus the active denial, if any.
#[derive(Default)]
pub(super) struct Admission {
    epoch: Arc<AdmissionEpoch>,
    denied: Option<Denial>,
}

impl Admission {
    pub(super) fn current_epoch(&self) -> Arc<AdmissionEpoch> {
        self.epoch.clone()
    }

    /// A newer accepted publication supersedes the previous generation and clears any
    /// denial: the fresh epoch is the only authority from here on.
    pub(super) fn accept(&mut self) {
        self.epoch.retire();
        self.epoch = Arc::new(AdmissionEpoch::new());
        self.denied = None;
    }

    /// A classified refusal revokes the accepted generation synchronously and records
    /// the denial until a newer accepted publication replaces it.
    pub(super) fn deny(&mut self, denial: Denial) {
        self.epoch.retire();
        self.epoch = Arc::new(AdmissionEpoch::new());
        self.denied = Some(denial);
    }

}

/// Deny the currently published generation from a probe observation: dispatched as a
/// verify denial against the machine's current attempt, so the published endpoint is
/// revoked synchronously and every waiter is refused. A probe in `Connecting` has no
/// published generation to revoke; the in-flight ensure classifies the same refusal.
pub(crate) fn deny_current(denial: Denial) {
    use opencode_servers::sidecar::{Event, State};
    let Some(m) = super::MANAGER.get() else { return };
    let attempt = {
        let inner = m.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        match &inner.state {
            State::Connecting { attempt, .. }
            | State::Ready { attempt, .. }
            | State::Reconnecting { attempt, .. }
            | State::Failed { attempt, .. } => *attempt,
            State::Disposed => return,
        }
    };
    super::dispatch(m, Event::VerifyDenied { attempt, denial });
}

/// The manager's currently live admission epoch, if the manager exists. Registration
/// candidates discovered outside a machine publication are stamped with it so the slot
/// server always carries the epoch a later denial retires.
pub(crate) fn live_epoch() -> Option<Arc<AdmissionEpoch>> {
    let m = super::MANAGER.get()?;
    let inner = m.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    Some(inner.admission.current_epoch())
}

/// Stamp a client minted from the published endpoint with the admission epoch live at
/// `inner`'s current publication.
pub(super) fn stamped_server(inner: &Inner, http: &HttpBase) -> Server {
    http.apply_auth(Server::anonymous(&http.url))
        .with_admission(inner.admission.current_epoch())
}

/// Stamp a client with the manager's currently live admission epoch.
pub(super) fn stamped(m: &super::Manager, http: &HttpBase) -> Server {
    let inner = m.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    stamped_server(&inner, http)
}

pub(super) fn spawn_connect(attempt: Attempt, mode: ConnectMode, policy: VersionPolicy, cancel: Arc<AtomicBool>) {
    std::thread::Builder::new().name("opencode-sidecar".into()).spawn(move || {
        procwatch::alloc::tag_thread("desktop.server_sse");
        let Some(m) = MANAGER.get() else { return };
        // Wait for any in-flight `disable()` stop to finish before probing or spawning.
        drop(STOP_LOCK.lock().unwrap_or_else(std::sync::PoisonError::into_inner));
        if cancel.load(Ordering::Acquire) || m.disposed.load(Ordering::Acquire) {
            return;
        }
        if mode == ConnectMode::Initial
            && policy == VersionPolicy::Standard
            && let Some(connected) = probe_initial()
        {
            if cancel.load(Ordering::Acquire) || m.disposed.load(Ordering::Acquire) {
                return;
            }
            let data = connected.http.clone();
            dispatch_with(m, Event::ProbeSucceeded { attempt, data }, DispatchMeta::Connected(connected));
            return;
        }
        match ensure_service(mode, policy, &cancel) {
            Ok(connected) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    let data = connected.http.clone();
                    dispatch_with(m, Event::ConnectSucceeded { attempt, data }, DispatchMeta::Connected(connected));
                }
            }
            Err(probe::EnsureError::Denied { required, observed }) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    let denial = machine::Denial::new(required, observed);
                    eprintln!("opencode-rune: local background service refused: {}", denial.error);
                    dispatch(m, Event::ConnectDenied { attempt, denial });
                }
            }
            Err(probe::EnsureError::Message(error)) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    eprintln!("opencode-rune: local background service failed: {error}");
                    let meta = if policy == VersionPolicy::RequireBundled {
                        DispatchMeta::RestartFailed(super::version_notice::classify_restart_error(&error))
                    } else {
                        DispatchMeta::None
                    };
                    dispatch_with(m, Event::ConnectFailed { attempt, error }, meta);
                }
            }
        }
    }).ok();
}

pub(super) fn spawn_verify(attempt: Attempt, cancel: Arc<AtomicBool>) {
    std::thread::Builder::new().name("opencode-sidecar-verify".into()).spawn(move || {
        procwatch::alloc::tag_thread("desktop.server_sse");
        let Some(m) = MANAGER.get() else { return };
        if cancel.load(Ordering::Acquire) || m.disposed.load(Ordering::Acquire) {
            return;
        }
        match ensure_service(ConnectMode::Initial, VersionPolicy::Standard, &cancel) {
            Ok(connected) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    let data = connected.http.clone();
                    dispatch_with(m, Event::VerifySucceeded { attempt, data }, DispatchMeta::Connected(connected));
                }
            }
            Err(probe::EnsureError::Denied { required, observed }) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    let denial = machine::Denial::new(required, observed);
                    eprintln!("opencode-rune: local background service verification refused: {}", denial.error);
                    dispatch(m, Event::VerifyDenied { attempt, denial });
                }
            }
            Err(probe::EnsureError::Message(error)) => {
                if !cancel.load(Ordering::Acquire) && !m.disposed.load(Ordering::Acquire) {
                    eprintln!("opencode-rune: local background service verification failed: {error}");
                    dispatch(m, Event::VerifyFailed { attempt, error });
                }
            }
        }
    }).ok();
}

