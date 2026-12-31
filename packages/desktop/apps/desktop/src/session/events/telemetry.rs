//! Desktop host store for live physical-attempt telemetry (`session.telemetry`).
//!
//! One normalized, session-scoped owner per server copy, fed once per event from
//! `apply_shared_for_peer` (contract 42): entries are keyed by session so a background
//! session's attempt can never surface in the foreground composer's slot, the whole store
//! resets at the connection-epoch boundary (`Incoming::Reconnected`), and a session's entry
//! is dropped with `session.deleted`. The peer vault checks the same cell out to whichever
//! window is polling. No persisted copy or replay exists after a backlog gap.

use std::collections::HashMap;

use session_view::telemetry::{AttemptState, LiveTelemetry, Phase, State, TelemetryEvent, reduce, select_live};

#[derive(Default)]
pub(crate) struct TelemetryStore {
    by_session: HashMap<Box<str>, State>,
}

impl TelemetryStore {
    /// Admit one wire event into its session's owner. Returns whether the attempt changed.
    pub(crate) fn apply(&mut self, event: &TelemetryEvent) -> bool {
        let state = match self.by_session.get_mut(&*event.session_id) {
            Some(state) => state,
            None if event.phase == Phase::Start => self.by_session.entry(event.session_id.clone()).or_default(),
            None => return false,
        };
        reduce(state, event)
    }

    /// On the same stream a skipped batch can contain the terminal event. Retain
    /// each live identity as a tombstone so even a delayed start cannot revive it.
    /// Already completed measurements still belong to their original replies.
    pub(crate) fn discard_live(&mut self) {
        for attempt in self.by_session.values_mut().flat_map(|state| state.values_mut()) {
            if let AttemptState::Live { attempt_id, sequence, .. } = attempt {
                *attempt = AttemptState::Discard { attempt_id: std::mem::take(attempt_id), sequence: *sequence };
            }
        }
    }

    /// Connection-epoch reset: process-local attempt sequences restart, so every retained
    /// attempt from the previous connection is stale by definition.
    pub(crate) fn reset(&mut self) {
        self.by_session.clear();
    }

    pub(crate) fn remove(&mut self, sessions: &[String]) {
        for id in sessions {
            self.by_session.remove(id.as_str());
        }
    }

    pub(crate) fn live(&self, session: &str) -> Option<LiveTelemetry> {
        self.by_session.get(session).and_then(select_live)
    }

    pub(crate) fn attempt(&self, session: &str, assistant_message_id: &str) -> Option<AttemptState> {
        self.by_session.get(session)?.get(assistant_message_id).cloned()
    }
}
