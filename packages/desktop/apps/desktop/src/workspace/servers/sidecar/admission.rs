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

/// The current generation and the exact registration it admitted.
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

    /// A classified refusal revokes the accepted generation synchronously.
    pub(super) fn retire(&mut self) {
        self.epoch.retire();
        self.owner = None;
    }
}

/// A late health reply can revoke only its own publication.
pub(crate) fn deny_current(server: &Server, denial: Denial) {
    revoke(server, |attempt| Event::VerifyDenied { attempt, denial });
}

pub(crate) fn timed_out(server: &Server) {
    revoke(server, |attempt| Event::ConnectFailed { attempt, error: super::service::ERR_TIMED_OUT.into() });
}

fn revoke(server: &Server, event: impl FnOnce(Attempt) -> Event) {
    let Some(m) = MANAGER.get() else { return };
    let Some(epoch) = server.admission_epoch() else { return };
    let attempt = {
        let inner = m.inner.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        if !Arc::ptr_eq(&epoch, &inner.admission.epoch) { return }
        epoch.retire();
        match inner.state {
            machine::State::Ready { attempt, .. } => attempt,
            _ => return,
        }
    };
    dispatch_with(m, event(attempt), DispatchMeta::Refused(epoch));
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

/// Headless live reads share the manager's publication and retirement checks. No CLI
/// resolution, process lifecycle effects, or terminal handoff are allowed here.
pub(super) fn attach(file: std::path::PathBuf) -> Result<super::ConnectedService, probe::EnsureError> {
    let required = super::required_mode();
    let refused = || probe::EnsureError::Denied { required, observed: None };
    let info = probe::read_info(&file).ok_or_else(refused)?;
    let mut agent = probe::ProbeAgent::new(super::service::DEFAULT_TIMING.request_timeout);
    let mut retries = opencode_kit::servers::probe::PROBE_RETRIES;
    let svc = loop {
        if !probe::registered(&file, &info) { return Err(refused()) }
        match probe::probe_result(&info, &mut agent) {
            probe::ProbeOutcome::Service(svc) => break svc,
            probe::ProbeOutcome::TimedOut if retries > 0 => retries -= 1,
            probe::ProbeOutcome::TimedOut => return Err(super::service::ERR_TIMED_OUT.to_owned().into()),
            probe::ProbeOutcome::Unavailable => return Err("Background service unavailable".to_owned().into()),
            probe::ProbeOutcome::Refused => return Err(refused()),
        }
    };
    if !matches!(probe::decide(&svc, None, required), probe::Decision::Reuse) {
        return Err(probe::EnsureError::Denied { required, observed: svc.tls_ca_mode });
    }
    let password = svc.endpoint.password.ok_or_else(refused)?;
    Ok(super::ConnectedService {
        owner: (file, info),
        http: HttpBase::new(svc.endpoint.url).with_password(password),
        adopted: None,
        bundled_version: None,
    })
}
