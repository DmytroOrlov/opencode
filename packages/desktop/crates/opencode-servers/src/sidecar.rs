//! The connection to the app's own local service that every window shares
//! (adapted from `desktop/src/main/service/background-service-machine.ts`).
//! Each attempt to reach it has an id, and a result of any other attempt is stale. Callers that
//! arrive while an attempt runs wait for that attempt, so windows that start or reconnect
//! together run one `ensure`.

use opencode_kit::servers::HttpBase;
use opencode_kit::servers::probe::TlsCaMode;
use rune_core::machine::{Attempt, Effects};

/// Both modes require checked acquisition. Version selection differs on reconnect.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ConnectMode {
    Initial,
    Reconnect,
}

/// One caller waiting on `connection` or `reconnect`, named by the caller (`Reply`, `:11-15`).
pub type ReplyId = u64;

/// `State` (`background-service-machine.ts:17-43`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum State {
    /// Initial and reconnect callers share one checked acquisition and its outcome.
    Connecting { attempt: Attempt, waiters: Vec<ReplyId> },
    /// Only a checked service reaches Ready.
    Ready { attempt: Attempt, data: HttpBase },
    /// The next caller starts a new attempt. No credentials survive a failed attempt.
    Failed { attempt: Attempt, error: String },
    Disposed,
}

/// A classified managed-TLS-policy refusal (`ManagedTlsPolicyError`): the incumbent did
/// not attest the required CA mode. Distinct from transport absence — it authorizes zero
/// automatic stop, replacement, spawn, handoff or fallback, and revokes the accepted
/// generation for every caller (no cached data survives it, joiners included).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Denial {
    pub required: TlsCaMode,
    /// `None` is the wire's `"unknown"`: the incumbent attested no usable mode.
    pub observed: Option<TlsCaMode>,
    pub error: String,
}

impl Denial {
    pub fn new(required: TlsCaMode, observed: Option<TlsCaMode>) -> Self {
        let observed_text = observed.map_or("unknown", |mode| mode_name(&mode));
        Self {
            required,
            observed,
            error: format!(
                "Managed service requires TLS CA mode {} but reports {}.\nRun opencode service status to inspect it, or explicitly run\nopencode --tls-ca-mode={} service restart to replace it.",
                mode_name(&required),
                observed_text,
                mode_name(&required),
            ),
        }
    }
}

fn mode_name(mode: &TlsCaMode) -> &'static str {
    match mode {
        TlsCaMode::Bundled => "bundled",
        TlsCaMode::System => "system",
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Event {
    ConnectionRequested(ReplyId),
    ReconnectRequested(ReplyId),
    WaiterCancelled(ReplyId),
    ConnectSucceeded { attempt: Attempt, data: HttpBase },
    ConnectFailed { attempt: Attempt, error: String },
    ConnectDenied { attempt: Attempt, denial: Denial },
    VerifyDenied { attempt: Attempt, denial: Denial },
    Disposed,
}

/// `Command` (`:56-61`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Effect {
    Connect { attempt: Attempt, mode: ConnectMode },
    /// The active service changed: every window moves to it.
    Publish(HttpBase),
    /// A classified refusal revokes the accepted generation synchronously, before any
    /// waiter is rejected.
    Deny(Denial),
    Resolve { replies: Vec<ReplyId>, data: HttpBase },
    Reject { replies: Vec<ReplyId>, error: String },
}

/// `DISPOSED_ERROR` (`:68`).
pub const DISPOSED_ERROR: &str = "Background service is disposed";

impl State {
    /// `initialTransition` (`:70-75`): the first connect starts at once.
    pub fn new() -> (State, Effects<Effect>) {
        (State::Connecting { attempt: Attempt(1), waiters: Vec::new() }, Effects::one(Effect::Connect { attempt: Attempt(1), mode: ConnectMode::Initial }))
    }

    /// The service every window uses now, if one was reached.
    pub fn data(&self) -> Option<&HttpBase> {
        match self {
            State::Ready { data, .. } => Some(data),
            _ => None,
        }
    }

    /// Resets a live machine to an idle `Failed` state with a bumped attempt id so any
    /// in-flight connect/verify completions are ignored and pending waiters are rejected.
    /// Unlike `Event::Disposed`, a later [`State::restart`] or request starts a fresh attempt.
    pub fn reset(&mut self, error: &str) -> Effects<Effect> {
        let (attempt, pending) = match std::mem::replace(self, State::Disposed) {
            State::Connecting { attempt, waiters } => (attempt, waiters),
            State::Ready { attempt, .. } => (attempt, Vec::new()),
            State::Failed { attempt, .. } => (attempt, Vec::new()),
            State::Disposed => return Effects::none(),
        };
        *self = State::Failed {
            attempt: Attempt(attempt.0.wrapping_add(1)),
            error: error.to_owned(),
        };
        reject(pending, error)
    }

    /// Starts a fresh initial connect attempt when the machine is idle in `Failed` (e.g.
    /// after [`State::reset`]). No-op in any other state.
    pub fn restart(&mut self) -> Effects<Effect> {
        let State::Failed { attempt, .. } = self else { return Effects::none() };
        let next = Attempt(attempt.0.wrapping_add(1));
        *self = State::Connecting { attempt: next, waiters: Vec::new() };
        Effects::one(Effect::Connect { attempt: next, mode: ConnectMode::Initial })
    }
}

/// `transition` (`background-service-machine.ts:77-119`).
pub fn step(state: &mut State, event: Event) -> Effects<Effect> {
    if *state == State::Disposed {
        return match event {
            Event::ConnectionRequested(r) | Event::ReconnectRequested(r) => Effects::one(Effect::Reject { replies: vec![r], error: DISPOSED_ERROR.into() }),
            _ => Effects::none(),
        };
    }
    if event == Event::Disposed {
        let pending = match std::mem::replace(state, State::Disposed) {
            State::Connecting { waiters, .. } => waiters,
            _ => Vec::new(),
        };
        return reject(pending, DISPOSED_ERROR);
    }
    match state {
        State::Connecting { .. } => connecting(state, event),
        State::Ready { .. } => ready(state, event),
        State::Failed { attempt, .. } => {
            let (Event::ConnectionRequested(reply) | Event::ReconnectRequested(reply)) = event else { return Effects::none() };
            let attempt = Attempt(attempt.0.wrapping_add(1));
            *state = State::Connecting { attempt, waiters: vec![reply] };
            Effects::one(Effect::Connect { attempt, mode: ConnectMode::Initial })
        }
        State::Disposed => Effects::none(),
    }
}

/// No service was reached yet, so every caller shares the attempt's outcome (`:121-158`).
fn connecting(state: &mut State, event: Event) -> Effects<Effect> {
    let State::Connecting { attempt, waiters } = state else { return Effects::none() };
    let attempt = *attempt;
    match event {
        Event::ConnectionRequested(r) | Event::ReconnectRequested(r) => {
            waiters.push(r);
            Effects::none()
        }
        Event::WaiterCancelled(r) => {
            waiters.retain(|w| *w != r);
            Effects::none()
        }
        Event::ConnectSucceeded { attempt: a, data } if a == attempt => {
            let waiters = std::mem::take(waiters);
            *state = State::Ready { attempt, data: data.clone() };
            let mut fx = Effects::one(Effect::Publish(data.clone()));
            fx.extend(resolve(waiters, &data));
            fx
        }
        Event::ConnectDenied { attempt: a, denial } if a == attempt => {
            let waiters = std::mem::take(waiters);
            *state = State::Failed { attempt, error: denial.error.clone() };
            let mut fx = Effects::one(Effect::Deny(denial.clone()));
            fx.extend(reject(waiters, &denial.error));
            fx
        }
        Event::ConnectFailed { attempt: a, error } if a == attempt => {
            let waiters = std::mem::take(waiters);
            *state = State::Failed { attempt, error: error.clone() };
            reject(waiters, &error)
        }
        _ => Effects::none(),
    }
}

/// `ready` (`:198-221`).
fn ready(state: &mut State, event: Event) -> Effects<Effect> {
    let State::Ready { attempt, data } = state else { return Effects::none() };
    match event {
        Event::ConnectionRequested(r) => Effects::one(Effect::Resolve { replies: vec![r], data: data.clone() }),
        // The new attempt also supersedes a verification still running for the current one.
        Event::ReconnectRequested(r) => {
            let attempt = Attempt(attempt.0.wrapping_add(1));
            *state = State::Connecting { attempt, waiters: vec![r] };
            Effects::one(Effect::Connect { attempt, mode: ConnectMode::Reconnect })
        }
        Event::ConnectFailed { attempt: a, error } if a == *attempt => {
            *state = State::Failed { attempt: a, error };
            Effects::none()
        }
        // Verification classified a policy refusal: the accepted generation is revoked
        // for everyone; there is no cached-data fallback on a refusal.
        Event::VerifyDenied { attempt: a, denial } if a == *attempt => {
            let error = denial.error.clone();
            *state = State::Failed { attempt: *attempt, error };
            Effects::one(Effect::Deny(denial))
        }
        _ => Effects::none(),
    }
}

fn resolve(replies: Vec<ReplyId>, data: &HttpBase) -> Effects<Effect> {
    if replies.is_empty() { Effects::none() } else { Effects::one(Effect::Resolve { replies, data: data.clone() }) }
}

fn reject(replies: Vec<ReplyId>, error: &str) -> Effects<Effect> {
    if replies.is_empty() { Effects::none() } else { Effects::one(Effect::Reject { replies, error: error.to_owned() }) }
}
