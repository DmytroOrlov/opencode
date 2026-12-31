//! Native sidecar probe discovery, reconnect fallback, and [`SidecarHost`] adapter for [`App`].

#![forbid(unsafe_code)]

use std::cell::RefCell;

use opencode_kit::client::Server as ClientServer;
use opencode_kit::servers::ServerKey;
use opencode_servers::ServerConn;
use opencode_servers::health::ProbeResult;
use rune::{LiveRegion, Tx};

use super::super::host::NativeProbeOutcome;
use super::super::sidecar::host::{
    NoticeToast, NoticeToastKind, SidecarEnv, SidecarHost, WindowNotice, configure,
};
use super::super::sidecar::{self, VERSION_NOTICE};
use super::super::{has_local_server_slot, health, local_server_disabled};
use crate::App;
use crate::status_toast::{self, DesktopToastAction, Entry, ToastButton, ToastHost};

pub(super) fn probe_native(
    server: ClientServer,
    conn: &ServerConn,
    discover_sidecar: bool,
) -> NativeProbeOutcome {
    let (mut sidecar_gen, mut notice_gen) = sidecar::probe_tokens();
    let managed = discover_sidecar && sidecar::managed();
    let server = if managed {
        match sidecar::current() {
            Some(current) => current,
            None => match sidecar::reconnect_with_tokens() {
                Ok((current, tokens)) => {
                    (sidecar_gen, notice_gen) = tokens;
                    current
                }
                Err(_) => return NativeProbeOutcome {
                    server, result: ProbeResult::Unreachable, pid: None, sidecar_gen, notice_gen, discovered: None,
                },
            },
        }
    } else if discover_sidecar {
        opencode_kit::local_service::discover_standalone(&server).0
    } else {
        server
    };
    let (mut result, pid) = if managed {
        let Some(answer) = health::probe_builtin(&server) else {
            sidecar::admission::timed_out(&server);
            return NativeProbeOutcome {
                server, result: ProbeResult::Unreachable, pid: None, sidecar_gen, notice_gen, discovered: None,
            };
        };
        answer
    } else { health::probe_http(&server, conn) };
    if managed {
        let observed = match &result {
            ProbeResult::Healthy { tls_ca_mode, .. } => *tls_ca_mode,
            _ => None,
        };
        if observed != Some(sidecar::required_mode()) || !sidecar::matches_owner(&server, pid) {
            sidecar::admission::deny_current(&server, opencode_servers::sidecar::Denial::new(
                sidecar::required_mode(), observed,
            ));
            result = ProbeResult::Unreachable;
        }
    }
    let discovered = (discover_sidecar && (!managed || matches!(result, ProbeResult::Healthy { .. })))
        .then(|| (server.clone(), !managed));
    NativeProbeOutcome {
        server,
        result,
        pid,
        sidecar_gen,
        notice_gen,
        discovered,
    }
}

/// Wires desktop's process-wide directory and local-server policy resolvers into [`sidecar`].
pub(crate) fn init_sidecar() {
    configure(SidecarEnv {
        data_dir: crate::dirs::data,
        official_dirs: crate::dirs::official,
        #[cfg(unix)]
        rooted: crate::dirs::rooted,
        managed_allowed: has_local_server_slot,
        read_only: crate::headless,
        local_server_disabled,
    });
}

fn toast_entry(toast: NoticeToast) -> Entry {
    let restart_button = || {
        ToastButton::primary(
            opencode_i18n::t!("rune.sidecar.versionMismatch.restart"),
            DesktopToastAction::RestartLocalServer,
        )
        .with_key("toast-restart-local-server")
    };
    match toast.kind {
        NoticeToastKind::Mismatch | NoticeToastKind::Failed => Entry {
            icon: Some(&rune_theme_opencode::icons::CIRCLE_EXCLAMATION),
            buttons: vec![restart_button()],
            ..Entry::new(toast.title, Some(toast.description), true)
        },
        NoticeToastKind::Restarting => Entry {
            loading: true,
            ..Entry::new(toast.title, Some(toast.description), true)
        },
        NoticeToastKind::Restarted => Entry {
            icon: Some(&rune_theme_opencode::icons::CIRCLE_CHECK),
            ..Entry::new(toast.title, Some(toast.description), false)
        },
    }
}

impl SidecarHost for App {
    fn version_notice_slot(&self) -> Option<&RefCell<WindowNotice>> {
        self.kernel.slots.try_untracked(&VERSION_NOTICE)
    }

    fn show_retry_toast(&mut self, title: &str, description: String) {
        status_toast::say(self, title, description);
    }

    fn show_notice_toast(&mut self, replace_id: Option<u64>, toast: NoticeToast) -> Option<u64> {
        let urgent = toast.kind == NoticeToastKind::Failed;
        let secs = (toast.kind == NoticeToastKind::Restarted).then_some(status_toast::DURATION);
        let entry = toast_entry(toast);
        if let Some(id) = replace_id
            && status_toast::update_id(self, id, entry.clone(), secs)
        {
            let Entry {
                title, description, ..
            } = entry;
            let words = match description.as_deref() {
                Some(d) if !d.is_empty() => format!("{title}. {d}"),
                _ => title,
            };
            ToastHost::announce(self, words, LiveRegion::Polite);
            if urgent {
                ToastHost::announce_urgent(self);
            }
            return None;
        }
        *self.diag.status = match entry.description.as_deref() {
            Some(d) if !d.is_empty() => format!("{}: {d}", entry.title),
            _ => entry.title.clone(),
        };
        let id = status_toast::show(self, entry, secs);
        if urgent {
            ToastHost::announce_urgent(self);
        }
        Some(id)
    }

    fn dismiss_toast(&mut self, id: u64) {
        status_toast::dismiss_id(self, id);
    }

    fn nudge_sidecar_health(&self, tx: &mut Tx) {
        health::nudge_host(self, &ServerKey::sidecar(), tx);
    }
}
