//! Native `/api/info` probing for [`super`]: the builtin loop whose managed-admission
//! timeout and incomplete-body handling distinguish a silent or retired managed service
//! from a genuine absence (policy refusal is never retried into a replacement).

use opencode_servers::ServerConn;
use opencode_servers::health::ProbeResult;

use super::HEALTH_PROBE_TIMEOUT;

#[cfg(not(target_arch = "wasm32"))]
pub(in crate::workspace::servers) fn probe_http(server: &opencode_kit::client::Server, conn: &ServerConn) -> (ProbeResult, Option<u32>) {
    if let Some(http) = conn.http().filter(|_| !conn.builtin()) {
        return (
            opencode_kit::async_task::block_on_fast(opencode_kit::servers::probe::probe_with(
                http,
                HEALTH_PROBE_TIMEOUT,
                opencode_kit::servers::probe::PROBE_RETRIES,
                opencode_kit::servers::probe::PROBE_RETRY_DELAY,
            )),
            None,
        );
    }
    probe_builtin(server).unwrap_or((ProbeResult::Unreachable, None))
}

/// None means no response before the deadline. Once headers arrive, even an
/// incomplete body is evidence of a responder and cannot take the retry path.
#[cfg(not(target_arch = "wasm32"))]
pub(in crate::workspace::servers) fn probe_builtin(server: &opencode_kit::client::Server) -> Option<(ProbeResult, Option<u32>)> {
    let managed = server.admission_epoch().is_some();
    // Sidecar carries its resolved Basic auth header on `server`, so probe with the same
    // 2-retry / 100 ms linear backoff policy on transport errors as `checkServerHealth`.
    let deadline = rune::time::Instant::now() + HEALTH_PROBE_TIMEOUT;
    let mut count = 0u32;
    loop {
        let remaining = deadline.saturating_duration_since(rune::time::Instant::now());
        if remaining.is_zero() {
            return None;
        }
        match opencode_kit::async_task::block_on_fast(server.get_within("/api/info", if managed { remaining.min(std::time::Duration::from_secs(2)) } else { remaining })) {
            Ok(v) => match opencode_kit::servers::probe::ServerInfo::from_json(&v) {
                Some(info) => {
                    let pid = info.pid.and_then(|p| u32::try_from(p).ok());
                    return Some((
                        ProbeResult::Healthy {
                            version: Some(info.version),
                            hostname: info.hostname.filter(|h| !h.is_empty()),
                            tls_ca_mode: info.tls_ca_mode,
                        },
                        pid,
                    ));
                }
                None => return Some((ProbeResult::Unreachable, None)),
            },
            Err(e) if matches!(e.status(), Some(401 | 403)) => return Some((ProbeResult::Unauthorized, None)),
            Err(e) if managed && matches!(e.kind, opencode_kit::wire_error::WireKind::TimedOut) => {
                if count >= opencode_kit::servers::probe::PROBE_RETRIES { return None }
                count += 1;
                rune::task::sleep(opencode_kit::servers::probe::PROBE_RETRY_DELAY * count);
            }
            Err(e) if !managed && count < opencode_kit::servers::probe::PROBE_RETRIES
                && matches!(e.kind, opencode_kit::wire_error::WireKind::Unreachable(_) | opencode_kit::wire_error::WireKind::Dropped(_) | opencode_kit::wire_error::WireKind::Tls(_)) =>
            {
                count += 1;
                let wait = opencode_kit::servers::probe::PROBE_RETRY_DELAY * count;
                if rune::time::Instant::now() + wait >= deadline {
                    return None;
                }
                rune::task::sleep(wait);
            }
            Err(_) => return Some((ProbeResult::Unreachable, None)),
        }
    }
}
