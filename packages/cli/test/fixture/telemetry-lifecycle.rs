//! External observer for the session owner and the runtime's gap decisions.
//! From packages/desktop run python3 ../../script/n.py --telemetry-lifecycle.

#[path = "../../../desktop/apps/desktop/src/session/events/telemetry.rs"]
pub(crate) mod host;
mod events {
    pub(crate) use super::host as telemetry;
}
#[path = "../../../desktop/apps/desktop/src/workspace/windows/peer/backlog.rs"]
mod backlog;

use host::TelemetryStore;
use opencode_kernel::{Slot, StateSlots};
use opencode_kit::client::Incoming;
use opencode_kit::servers::ServerKey;
use opencode_kit::wire_error::{WireError, WireKind};
use opencode_runtime::machines::resync::{Effect, Event, Obstruction, ResumeProbe, State, step};
use rune::{Tracked, time::Instant};
use session_view::telemetry::{AttemptState, GenerationState, Measurement, Phase, Source, TelemetryEvent};

fn event(session: &str, message: &str, sequence: u64, phase: Phase) -> TelemetryEvent {
    let mut measurements = Vec::new();
    let generation = match phase {
        Phase::Start => GenerationState::AwaitingOutput,
        Phase::Prefill => {
            measurements.push(Measurement::PrefillProgress {
                processed: 10.0,
                total: 100.0,
                source: Source::ProviderNative,
                approximate: false,
            });
            GenerationState::AwaitingOutput
        }
        Phase::Decode | Phase::Complete | Phase::Discard => {
            measurements.push(Measurement::DecodeRate {
                tokens_per_second: 1234.5,
                source: Source::ProviderNative,
                approximate: false,
            });
            if phase == Phase::Decode { GenerationState::OutputStarted } else { GenerationState::StreamEnded }
        }
    };
    TelemetryEvent {
        session_id: session.into(),
        assistant_message_id: message.into(),
        attempt_id: format!("attempt-{sequence}").into(),
        sequence,
        phase,
        generation: Some(generation),
        measurements,
    }
}

fn resume(shared: u64, member: u64) -> Vec<Effect<()>> {
    let mut state = State::<(), u8>::default();
    let flag = Obstruction::HIDDEN;
    step(&mut state, Event::Obstruction { flag, active: true, probes: vec![] });
    let probes = vec![ResumeProbe {
        server: ServerKey::new("one"),
        shared_unpolled: shared,
        member_unpolled: member,
        phase_busy: false,
    }];
    step(&mut state, Event::Obstruction { flag, active: false, probes })
}

static SLOT: Slot<TelemetryStore> = Slot::new();

fn window() -> StateSlots {
    let mut slots = StateSlots::new();
    slots.insert(&SLOT, TelemetryStore::default());
    slots
}

// As in the peer vault, a window borrows the server's actual tracked cell
// during its turn. There is no second reduction on the member queue.
fn turn(window: &mut StateSlots, server: &mut Tracked<TelemetryStore>, f: impl FnOnce(&mut TelemetryStore)) {
    window.swap_tracked(&SLOT, server);
    f(window.get_mut(&SLOT));
    window.swap_tracked(&SLOT, server);
}

fn peers() {
    let mut visible = window();
    let mut stalled = window();
    let mut one = Tracked::<TelemetryStore>::default();
    let mut other = Tracked::<TelemetryStore>::default();
    // Identical keys and sequences on two servers must never alias.
    for server in [&mut one, &mut other] {
        turn(&mut visible, server, |store| {
            assert!(store.apply(&event("s", "m", 1, Phase::Start)));
            assert!(store.apply(&event("s", "m", 1, Phase::Prefill)));
        });
    }
    turn(&mut visible, &mut one, |store| {
        assert!(store.apply(&event("s", "m", 1, Phase::Decode)));
    });
    assert!(matches!(resume(0, 2).as_slice(), [Effect::DiscardAndResyncMember(key)] if key.as_str() == "one"));
    turn(&mut stalled, &mut one, |store| {
        assert_eq!(store.live("s").unwrap().phase, Phase::Decode);
    });
    assert!(matches!(resume(1, 1).as_slice(), [Effect::SettleView(_)]));
    assert!(matches!(resume(2, 0).as_slice(), [Effect::DiscardAndResyncServer(key)] if key.as_str() == "one"));
    turn(&mut visible, &mut one, |store| {
        store.discard_live();
        assert!(store.live("s").is_none());
        for phase in [Phase::Start, Phase::Prefill, Phase::Decode, Phase::Complete, Phase::Discard] {
            assert!(!store.apply(&event("s", "m", 1, phase)));
            assert!(matches!(store.attempt("s", "m"), Some(AttemptState::Discard { .. })));
        }
        assert!(!store.apply(&event("s", "m", 2, Phase::Decode)));
        assert!(store.apply(&event("s", "m", 2, Phase::Start)));
        assert!(store.apply(&event("s", "m", 2, Phase::Decode)));
        assert!(!store.apply(&event("s", "m", 1, Phase::Complete)));
    });
    let effects = step(&mut State::<(), u8>::default(), Event::BeforePoll {
        server: ServerKey::new("one"),
        peer_resync_owed: true,
        clock_sample: None,
        now: Instant::now(),
    });
    assert!(matches!(effects.as_slice(), [Effect::ResyncOwedView(_), Effect::SkipHeard]));
    turn(&mut stalled, &mut one, |store| {
        assert_eq!(store.live("s").unwrap().sequence, 2);
        store.reset();
    });
    turn(&mut visible, &mut one, |store| {
        assert!(store.attempt("s", "m").is_none());
        assert!(!store.apply(&event("s", "m", 2, Phase::Decode)));
        assert!(store.apply(&event("s", "m", 1, Phase::Start)));
        assert!(store.apply(&event("s", "m", 1, Phase::Prefill)));
    });
    turn(&mut visible, &mut other, |store| {
        assert_eq!(store.live("s").unwrap().phase, Phase::Prefill);
        assert_eq!(store.live("s").unwrap().sequence, 1);
    });
    println!("telemetry member=retained server=discarded sibling=fresh other=unchanged reconnect=reset");
}

fn removal() {
    let mut store = TelemetryStore::default();
    let deleted = ["parent", "child", "grandchild"].map(String::from);
    for (i, session) in ["parent", "child", "grandchild", "unrelated"].into_iter().enumerate() {
        assert!(store.apply(&event(session, "m", i as u64 + 1, Phase::Start)));
        assert!(store.apply(&event(session, "m", i as u64 + 1, Phase::Decode)));
    }
    assert!(store.apply(&event("child", "m", 2, Phase::Complete)));
    assert!(store.apply(&event("unrelated", "m", 4, Phase::Complete)));
    let finished = store.attempt("unrelated", "m");
    assert!(matches!(finished, Some(AttemptState::Complete { .. })));
    assert!(store.apply(&event("unrelated", "next", 5, Phase::Start)));
    assert!(store.apply(&event("unrelated", "next", 5, Phase::Decode)));
    store.remove(&deleted);
    for (i, session) in deleted.iter().enumerate() {
        assert!(store.attempt(session, "m").is_none());
        assert!(!store.apply(&event(session, "m", i as u64 + 1, Phase::Decode)));
        assert!(store.live(session).is_none());
    }
    assert_eq!(store.live("unrelated").unwrap().sequence, 5);
    store.discard_live();
    assert!(store.live("unrelated").is_none());
    assert_eq!(store.attempt("unrelated", "m"), finished);
    println!("telemetry deleted=parent+child+grandchild unrelated=retained completed=retained");
}

fn restart() {
    use Incoming::{Opened, Reconnected, StreamDown};
    let down = || StreamDown(WireError::new("GET", "/api/event", WireKind::TimedOut));
    let data = || Incoming::Status("stale".into());
    // Check the pending prefix, the receiver suffix and another outage
    // after a reconnect. A terminal record from the old process must
    // no longer suppress a lower, fresh sequence from the new one.
    for (pending, queued, connected) in [
        (vec![data(), Reconnected], vec![data()], true),
        (vec![down(), data()], vec![Reconnected, data()], true),
        (vec![Reconnected], vec![down(), data()], false),
    ] {
        let mut store = TelemetryStore::default();
        for (message, sequence) in [("past", 8), ("live", 9)] {
            assert!(store.apply(&event("s", message, sequence, Phase::Start)));
            assert!(store.apply(&event("s", message, sequence, Phase::Decode)));
        }
        assert!(store.apply(&event("s", "past", 8, Phase::Complete)));
        let state = backlog::discard(&mut store, &pending.into(), &queued.into());
        assert!(store.attempt("s", "past").is_none());
        assert!(store.attempt("s", "live").is_none());
        assert!(matches!((connected, state), (true, Some(Reconnected)) | (false, Some(StreamDown(_)))));
        assert!(store.apply(&event("s", "live", 1, Phase::Start)));
        assert!(store.apply(&event("s", "live", 1, Phase::Prefill)));
        assert_eq!(store.live("s").unwrap().sequence, 1);
    }
    let mut store = TelemetryStore::default();
    assert!(store.apply(&event("s", "m", 8, Phase::Start)));
    assert!(store.apply(&event("s", "m", 8, Phase::Complete)));
    let done = store.attempt("s", "m");
    assert!(store.apply(&event("s", "next", 9, Phase::Start)));
    let first = backlog::discard(&mut store, &[Opened].into(), &[data()].into());
    assert!(matches!(first, Some(Opened)));
    assert_eq!(store.attempt("s", "m"), done);
    assert!(matches!(store.attempt("s", "next"), Some(AttemptState::Discard { .. })));
    assert!(backlog::discard(&mut store, &[data()].into(), &Default::default()).is_none());
    println!("telemetry backlog=pending+receiver epoch=reset link=latest same=retained");
}

fn main() {
    peers();
    removal();
    restart();
}
