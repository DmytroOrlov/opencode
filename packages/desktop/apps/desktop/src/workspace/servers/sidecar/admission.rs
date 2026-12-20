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
use super::{DispatchMeta, Inner, MANAGER, STOP_LOCK, VersionPolicy, dispatch, dispatch_with, ensure_service};

/// The manager's admission state: the live epoch plus the active denial, if any.
#[derive(Default)]
pub(super) struct Admission {
    epoch: Arc<AdmissionEpoch>,
    pub(super) owner: Option<(std::path::PathBuf, probe::Info)>,
}

impl Admission {
    pub(super) fn current_epoch(&self) -> Arc<AdmissionEpoch> {
        self.epoch.clone()
    }

    /// A newer accepted publication supersedes the previous generation and clears any
    /// denial: the fresh epoch is the only authority from here on.
    pub(super) fn accept(&mut self, owner: (std::path::PathBuf, probe::Info)) {
        self.epoch.retire();
        self.epoch = Arc::new(AdmissionEpoch::new());
        self.owner = Some(owner);
    }

    /// A classified refusal revokes the accepted generation synchronously and records
    /// the denial until a newer accepted publication replaces it.
    pub(super) fn retire(&mut self) {
        self.epoch.retire();
        self.owner = None;
    }

}

/// A late health reply can revoke only its own publication.
pub(crate) fn deny_current(server: &Server, denial: Denial) {
    let Some(m) = MANAGER.get() else { return };
    let Some(epoch) = server.admission_epoch() else { return };
    let attempt = {
        let inner = m.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        if !Arc::ptr_eq(&epoch, &inner.admission.epoch) { return }
        epoch.retire();
        match inner.state {
            machine::State::Ready { attempt, .. } | machine::State::Reconnecting { attempt, .. } => attempt,
            _ => return,
        }
    };
    dispatch_with(m, Event::VerifyDenied { attempt, denial }, DispatchMeta::Refused(epoch));
}

/// Stamp a client minted from the published endpoint with the admission epoch live at
/// `inner`'s current publication.
pub(super) fn stamped_server(inner: &Inner, http: &HttpBase) -> Server {
    http.apply_auth(Server::anonymous(&http.url))
        .with_admission(inner.admission.current_epoch())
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
