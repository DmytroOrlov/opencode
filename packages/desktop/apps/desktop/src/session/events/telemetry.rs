//! Desktop host store for live physical-attempt telemetry (`session.telemetry`).
//!
//! One normalized, session-scoped owner per server copy, fed once per event from
//! `apply_shared_for_peer` (contract 42): entries are keyed by session so a background
//! session's attempt can never surface in the foreground composer's slot, the whole store
//! resets at the connection-epoch boundary (`Incoming::Reconnected`), and a session's entry
//! is dropped with `session.deleted`. Browser-memory-only in the web owner; here it is
//! process memory in the window's state slots, never persisted.

use std::collections::HashMap;

use session_view::telemetry::{AttemptState, LiveTelemetry, State, TelemetryEvent, reduce, select_live};

#[derive(Default)]
pub(crate) struct TelemetryStore {
    by_session: HashMap<Box<str>, State>,
}

impl TelemetryStore {
    /// Admit one wire event into its session's owner. Returns whether the attempt changed.
    pub(crate) fn apply(&mut self, event: &TelemetryEvent) -> bool {
        reduce(self.by_session.entry(event.session_id.clone()).or_default(), event)
    }

    /// Connection-epoch reset: process-local attempt sequences restart, so every retained
    /// attempt from the previous connection is stale by definition.
    pub(crate) fn reset(&mut self) {
        self.by_session.clear();
    }

    pub(crate) fn remove(&mut self, session: &str) {
        self.by_session.remove(session);
    }

    pub(crate) fn live(&self, session: &str) -> Option<LiveTelemetry> {
        self.by_session.get(session).and_then(select_live)
    }

    pub(crate) fn attempt(&self, session: &str, assistant_message_id: &str) -> Option<AttemptState> {
        self.by_session.get(session)?.get(assistant_message_id).cloned()
    }
}
