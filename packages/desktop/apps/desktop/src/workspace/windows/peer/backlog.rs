//! A skipped stream batch loses data, but its connection state still
//! determines which process owns the next attempt and whether we can send.

use std::collections::VecDeque;

use opencode_kit::client::Incoming;

use crate::events::telemetry::TelemetryStore;

pub(super) fn connection(item: &Incoming) -> bool {
    matches!(item, Incoming::Opened | Incoming::Reconnected | Incoming::StreamDown(_))
}

/// Pending was drained before the receiver suffix. Even a reconnect
/// followed by a new outage ends the previous telemetry epoch. The
/// window still needs the *last* link transition to recover its outbox.
pub(super) fn discard(
    store: &mut TelemetryStore,
    pending: &VecDeque<Incoming>,
    queued: &VecDeque<Incoming>,
) -> Option<Incoming> {
    let items = pending.iter().chain(queued);
    if items.clone().any(|m| matches!(m, Incoming::Reconnected)) {
        store.reset();
    } else {
        store.discard_live();
    }
    items.rev().find(|m| connection(m)).cloned()
}
