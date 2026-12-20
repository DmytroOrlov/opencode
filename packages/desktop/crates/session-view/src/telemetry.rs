//! Live physical-attempt telemetry presentation (`session.telemetry`, fork contract 35–45).
//!
//! The server producer (`packages/core/src/session/runner/step.ts`) publishes one ephemeral
//! event per accepted physical attempt; this module is the consumer-side normalized owner:
//! [`reduce`] is the single transition function for attempt state, [`select_live`] picks the
//! live composer measurement, and [`final_rate`] picks a completed attempt's hover rate.
//! Semantics mirror the former web owner (`packages/app/src/session/timeline/telemetry.ts` +
//! `packages/app/src/session/telemetry.ts`): a retry reuses one assistant message, so a stale
//! attempt must never publish into its replacement — identity is `(attemptID, attemptSequence)`,
//! sequence order alone never admits a non-start event, discards are tombstones, and a
//! completed attempt can never return to a live phase.

use std::collections::HashMap;

use rune::{El, row};
use serde_json::Value;

use crate::TimelineHost;
use crate::palette::Pal;

/// Eventsource phase of one physical attempt (`session.telemetry` `phase`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Start,
    Prefill,
    Decode,
    Complete,
    Discard,
}

/// Generation lifecycle within an attempt; monotonic (`awaiting-output` <
/// `output-started` < `stream-ended`). Unknown wire values reject the event.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum GenerationState {
    AwaitingOutput,
    OutputStarted,
    StreamEnded,
}

/// Who measured a telemetry value.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
    ProviderNative,
    Estimated,
}

/// One wire measurement (`TelemetryMeasurement` in `packages/schema/src/session-event.ts`).
#[derive(Debug, Clone, PartialEq)]
pub enum Measurement {
    PrefillProgress { processed: f64, total: f64, source: Source, approximate: bool },
    DecodeRate { tokens_per_second: f64, source: Source, approximate: bool },
}

impl Measurement {
    pub fn valid_decode(&self) -> Option<f64> {
        match self {
            Measurement::DecodeRate { tokens_per_second, .. } if tokens_per_second.is_finite() && *tokens_per_second > 0.0 => {
                Some(*tokens_per_second)
            }
            _ => None,
        }
    }

    pub fn valid_prefill(&self) -> Option<(f64, f64)> {
        match self {
            Measurement::PrefillProgress { processed, total, .. }
                if processed.is_finite() && total.is_finite() && *processed >= 0.0 && *total > 0.0 && processed <= total =>
            {
                Some((*processed, *total))
            }
            _ => None,
        }
    }
}

/// Reduced state of one physical attempt. `Discard` is a tombstone: it retains only the
/// attempt identity, so no later event for that attempt can resurrect measurements.
#[derive(Debug, Clone, PartialEq)]
pub enum AttemptState {
    Live {
        attempt_id: Box<str>,
        sequence: u64,
        phase: Phase,
        generation: Option<GenerationState>,
        measurements: Vec<Measurement>,
    },
    Complete {
        attempt_id: Box<str>,
        sequence: u64,
        generation: Option<GenerationState>,
        measurements: Vec<Measurement>,
    },
    Discard {
        attempt_id: Box<str>,
        sequence: u64,
    },
}

impl AttemptState {
    pub fn attempt_id(&self) -> &str {
        match self {
            AttemptState::Live { attempt_id, .. }
            | AttemptState::Complete { attempt_id, .. }
            | AttemptState::Discard { attempt_id, .. } => attempt_id,
        }
    }

    pub fn sequence(&self) -> u64 {
        match self {
            AttemptState::Live { sequence, .. } | AttemptState::Complete { sequence, .. } | AttemptState::Discard { sequence, .. } => *sequence,
        }
    }

    fn generation(&self) -> Option<GenerationState> {
        match self {
            AttemptState::Live { generation, .. } | AttemptState::Complete { generation, .. } => *generation,
            AttemptState::Discard { .. } => None,
        }
    }

    fn measurements(&self) -> &[Measurement] {
        match self {
            AttemptState::Live { measurements, .. } | AttemptState::Complete { measurements, .. } => measurements,
            AttemptState::Discard { .. } => &[],
        }
    }
}

/// Per-session attempt map keyed by assistant message ID (one live owner per session).
pub type State = HashMap<Box<str>, AttemptState>;

/// One parsed `session.telemetry` event payload.
#[derive(Debug, Clone, PartialEq)]
pub struct TelemetryEvent {
    pub session_id: Box<str>,
    pub assistant_message_id: Box<str>,
    pub attempt_id: Box<str>,
    pub sequence: u64,
    pub phase: Phase,
    pub generation: Option<GenerationState>,
    pub measurements: Vec<Measurement>,
}

fn parse_source(value: Option<&str>) -> Option<Source> {
    match value {
        Some("provider-native") => Some(Source::ProviderNative),
        Some("estimated") => Some(Source::Estimated),
        _ => None,
    }
}

fn parse_measurement(value: &Value) -> Option<Measurement> {
    let source = parse_source(value["source"].as_str())?;
    let approximate = value["approximate"].as_bool().unwrap_or(false);
    match value["metric"].as_str()? {
        "decode-rate" => Some(Measurement::DecodeRate {
            tokens_per_second: value["tokensPerSecond"].as_f64()?,
            source,
            approximate,
        }),
        "prefill-progress" => Some(Measurement::PrefillProgress {
            processed: value["processed"].as_f64()?,
            total: value["total"].as_f64()?,
            source,
            approximate,
        }),
        _ => None,
    }
}

impl TelemetryEvent {
    /// Parse one wire payload. Identity fields are required; an unknown `generationState`
    /// rejects the whole event (contract 36), while malformed measurement entries are
    /// dropped (the producer schema-validates before publish, so this is belt-and-braces).
    pub fn from_wire(data: &Value) -> Option<Self> {
        let session_id = data["sessionID"].as_str().filter(|s| !s.is_empty())?;
        let assistant_message_id = data["assistantMessageID"].as_str().filter(|s| !s.is_empty())?;
        let attempt_id = data["attemptID"].as_str().filter(|s| !s.is_empty())?;
        let sequence = data["attemptSequence"].as_u64().filter(|n| *n > 0)?;
        let phase = match data["phase"].as_str()? {
            "start" => Phase::Start,
            "prefill" => Phase::Prefill,
            "decode" => Phase::Decode,
            "complete" => Phase::Complete,
            "discard" => Phase::Discard,
            _ => return None,
        };
        let generation = match data.get("generationState") {
            None => None,
            Some(value) => Some(match value.as_str()? {
                "awaiting-output" => GenerationState::AwaitingOutput,
                "output-started" => GenerationState::OutputStarted,
                "stream-ended" => GenerationState::StreamEnded,
                _ => return None,
            }),
        };
        let measurements = data["measurements"].as_array()?.iter().filter_map(parse_measurement).collect();
        Some(Self {
            session_id: session_id.into(),
            assistant_message_id: assistant_message_id.into(),
            attempt_id: attempt_id.into(),
            sequence,
            phase,
            generation,
            measurements,
        })
    }
}

/// The single transition function for attempt state (the former web `reduce`).
/// Returns `true` when the event was admitted and replaced the attempt.
pub fn reduce(state: &mut State, event: &TelemetryEvent) -> bool {
    let current = state.get(event.assistant_message_id.as_ref());
    if event.phase == Phase::Start {
        // A fresh attempt is admitted only by a strictly newer sequence: a delayed start
        // from an older attempt can never displace the replacement it lost to.
        if current.is_some_and(|c| event.sequence <= c.sequence()) {
            return false;
        }
        state.insert(
            event.assistant_message_id.clone(),
            AttemptState::Live {
                attempt_id: event.attempt_id.clone(),
                sequence: event.sequence,
                phase: Phase::Start,
                generation: event.generation,
                measurements: event.measurements.clone(),
            },
        );
        return true;
    }
    let Some(current) = current else { return false };
    if current.attempt_id() != &*event.attempt_id || current.sequence() != event.sequence {
        return false;
    }
    // A discarded attempt is a tombstone; a completed attempt may still be discarded but
    // cannot return to a nonterminal phase.
    if matches!(current, AttemptState::Discard { .. }) {
        return false;
    }
    if matches!(current, AttemptState::Complete { .. }) && !matches!(event.phase, Phase::Complete | Phase::Discard) {
        return false;
    }
    let current_generation = current.generation();
    if let (Some(event_gen), Some(current_gen)) = (event.generation, current_generation)
        && event_gen < current_gen
    {
        return false;
    }
    let generation = event.generation.or(current_generation);
    if event.phase == Phase::Discard {
        state.insert(
            event.assistant_message_id.clone(),
            AttemptState::Discard { attempt_id: event.attempt_id.clone(), sequence: event.sequence },
        );
        return true;
    }
    let mut measurements = event.measurements.clone();
    // The producer normally publishes cumulative snapshots. A delayed prefill-only
    // observation must not displace an already accepted decode measurement of this attempt.
    if event.phase == Phase::Prefill
        && !measurements.iter().any(|m| m.valid_decode().is_some())
        && let Some(decode) = current.measurements().iter().rev().find(|m| m.valid_decode().is_some())
    {
        measurements.retain(|m| !matches!(m, Measurement::DecodeRate { .. }));
        measurements.push(decode.clone());
    }
    let next = if event.phase == Phase::Complete {
        AttemptState::Complete {
            attempt_id: event.attempt_id.clone(),
            sequence: event.sequence,
            generation,
            measurements,
        }
    } else {
        AttemptState::Live {
            attempt_id: event.attempt_id.clone(),
            sequence: event.sequence,
            phase: event.phase,
            generation,
            measurements,
        }
    };
    state.insert(event.assistant_message_id.clone(), next);
    true
}

/// The live presentation view selected from the highest admitted attempt. Selection happens
/// before eligibility, so an older attempt can never replace a newer terminal one.
#[derive(Debug, Clone, PartialEq)]
pub struct LiveTelemetry {
    pub assistant_message_id: Box<str>,
    pub attempt_id: Box<str>,
    pub sequence: u64,
    pub generation: GenerationState,
    pub phase: Phase,
    pub measurement: Measurement,
}

pub fn select_live(state: &State) -> Option<LiveTelemetry> {
    let (assistant_message_id, attempt) = state
        .iter()
        .max_by_key(|(_, attempt)| attempt.sequence())?;
    let AttemptState::Live { attempt_id, sequence, phase, generation, measurements } = attempt else {
        return None;
    };
    let generation = (*generation)?;
    if generation == GenerationState::StreamEnded {
        return None;
    }
    let live = |measurement: Measurement| LiveTelemetry {
        assistant_message_id: assistant_message_id.clone(),
        attempt_id: attempt_id.clone(),
        sequence: *sequence,
        generation,
        phase: *phase,
        measurement,
    };
    if let Some(decode) = measurements.iter().rev().find(|m| m.valid_decode().is_some()) {
        return Some(live(decode.clone()));
    }
    // Output has started but no valid decode measurement exists yet: show nothing rather
    // than a stale prefill percentage from before output began.
    if generation == GenerationState::OutputStarted || *phase == Phase::Decode {
        return None;
    }
    let prefill = measurements.iter().rev().find(|m| m.valid_prefill().is_some())?;
    Some(live(prefill.clone()))
}

/// `~12.3 tok/s` for estimated/approximate rates, `12.3 tok/s` for provider-native ones;
/// `None` for missing, non-finite or non-positive values (mirrors `rateText`).
pub fn format_rate(measurement: &Measurement) -> Option<String> {
    let Measurement::DecodeRate { tokens_per_second, source, approximate } = measurement else {
        return None;
    };
    if !tokens_per_second.is_finite() || *tokens_per_second <= 0.0 {
        return None;
    }
    let marker = if *source == Source::Estimated || *approximate { "~" } else { "" };
    Some(format!("{marker}{} tok/s", opencode_i18n::fraction_digits(*tokens_per_second, 1, 1)))
}

/// Live-slot text: a decode rate, or `context N%` for prefill progress (mirrors
/// `formatLiveTelemetry`).
pub fn format_live(measurement: &Measurement) -> Option<String> {
    match measurement {
        Measurement::DecodeRate { .. } => format_rate(measurement),
        Measurement::PrefillProgress { .. } => {
            let (processed, total) = measurement.valid_prefill()?;
            Some(format!("context {}%", (processed / total * 100.0).floor() as i64))
        }
    }
}

/// The final rate of one completed attempt: its own last valid decode measurement, or
/// nothing (never an older attempt's rate, never an average).
pub fn final_rate(attempt: &AttemptState) -> Option<String> {
    let AttemptState::Complete { measurements, .. } = attempt else {
        return None;
    };
    let decode = measurements.iter().rev().find(|m| m.valid_decode().is_some())?;
    format_rate(decode)
}

/// Host seam for telemetry presentation. Defaults fail closed (no slot, no hover rate) so
/// hosts without a `session.telemetry` consumer simply show nothing.
pub trait TelemetryHost: 'static {
    /// The live measurement for the foreground `session`, when its owner has one.
    fn telemetry_live(&self, _session: &str) -> Option<LiveTelemetry> {
        None
    }
    /// The retained attempt state for one assistant message (completed-hover lookup).
    fn telemetry_attempt(&self, _session: &str, _assistant_message_id: &str) -> Option<AttemptState> {
        None
    }
}

/// The composer's single live telemetry slot: present only while the foreground session has
/// a live measurement, absent (no reserved space) otherwise. Normal mode only — the caller
/// (composer) withholds it in shell mode. Mirrors `ComposerTelemetry` in `editor.tsx`:
/// 92pt minimum so the value does not jitter the submit button, faint 13/440 text.
pub fn live_slot<S: TimelineHost>(s: &S, p: &Pal) -> Option<El> {
    let session = s.active_session_id()?;
    let live = s.telemetry_live(session)?;
    let text = format_live(&live.measurement)?;
    Some(
        row()
            .key("composer-telemetry")
            .min_w(92.0)
            .h(28.0)
            .center_y()
            .dir(rune::Direction::Ltr)
            .child(rune::text(text).font(opencode_ui::style::UI).color(p.faint)),
    )
}
