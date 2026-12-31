//! External caller of the native probe, buffered sender and reducers.
//! Match the probe's restricted visibility. Its Rune time/task imports are
//! reexports of rune-core, linked directly by run.sh.
mod workspace {
    pub mod servers {
        pub mod health {
            const HEALTH_PROBE_TIMEOUT: std::time::Duration =
                opencode_kit::servers::probe::PROBE_TIMEOUT;
            #[path = "probe.rs"]
            mod probe;
            pub fn observe(
                server: &opencode_kit::client::Server,
            ) -> Option<(opencode_servers::health::ProbeResult, Option<u32>)> {
                probe::probe_builtin(server)
            }
        }
    }
}

use opencode_kit::async_task::block_on_fast;
use opencode_kit::client::{AdmissionEpoch, Server};
use opencode_kit::servers::{
    HttpBase,
    key::ServerKey,
    probe::{ProbeResult, TlsCaMode},
};
use opencode_servers::health::{Effect, Event, Input, State, step};
use rune::machine::{Attempt, Effects};
use std::sync::Arc;
use std::time::{Duration, Instant};

fn managed(base: &str, password: &str) -> Server {
    Server::anonymous(base)
        .with_basic_auth(Some("opencode"), password)
        .with_admission(Arc::new(AdmissionEpoch::new()))
}

fn main() {
    let args: Vec<_> = std::env::args().collect();
    if args[1] == "health" {
        health();
        sidecar();
        return;
    }
    let a = managed(&args[2], "first");
    match args[1].as_str() {
        "same" | "rotate" => retirement(a, &args[2], args[1] == "rotate"),
        case => {
            let start = Instant::now();
            let answer = workspace::servers::health::observe(&a);
            let elapsed = start.elapsed();
            println!("{case}: {answer:?} after {elapsed:?}");
            match case {
                "healthy" | "silent" => assert!(matches!(answer,
                    Some((ProbeResult::Healthy { version: Some(v), hostname:Some(h), tls_ca_mode: Some(TlsCaMode::Bundled), .. }, Some(pid)))
                    if h=="local" && v == "1.2.3" && pid.to_string() == args[3])),
                "system" => assert!(matches!(
                    answer,
                    Some((
                        ProbeResult::Healthy {
                            tls_ca_mode: Some(TlsCaMode::System),
                            ..
                        },
                        _
                    ))
                )),
                "unauthorized" => {
                    assert!(matches!(answer, Some((ProbeResult::Unauthorized, None))))
                }
                _ => assert!(matches!(answer, Some((ProbeResult::Unreachable, None)))),
            }
            // The native managed read budget is two seconds. Only the client
            // deadline can finish a held read, never a fixture timer.
            if matches!(case, "silent" | "stall") {
                assert!((Duration::from_millis(1900)..Duration::from_secs(5)).contains(&elapsed));
            }
            if case == "cut" {
                assert!(elapsed < Duration::from_secs(2));
            }
        }
    }
}

fn retirement(a: Server, base: &str, rotate: bool) {
    let read = Duration::from_secs(15);
    let old = a.clone();
    let held = std::thread::spawn(move || block_on_fast(old.get_within("/held", read)));
    let mut receipt = String::new();
    std::io::stdin().read_line(&mut receipt).unwrap();
    assert_eq!(receipt.trim(), "received");
    let queued = a.get_within("/queued", read);
    let epoch = a.admission_epoch().unwrap();
    epoch.retire();
    let b = managed(base, if rotate { "second" } else { "first" });
    assert!(!Arc::ptr_eq(&epoch, &b.admission_epoch().unwrap()));
    assert!(matches!(
        workspace::servers::health::observe(&b),
        Some((ProbeResult::Healthy { .. }, _))
    ));
    assert_eq!(
        block_on_fast(b.get_within("/fresh", read)).unwrap()["ok"],
        true
    );
    assert!(!held.is_finished());
    println!("release");
    let outcomes = [
        held.join().unwrap(),
        block_on_fast(queued),
        block_on_fast(a.get_within("/new", read)),
    ];
    println!("held, queued, new: {outcomes:?}");
    assert_eq!(
        block_on_fast(b.get_within("/again", read)).unwrap()["ok"],
        true
    );
    assert!(a.download_media_temp("/media.mp4", "mp4").is_err());
    let media = b.download_media_temp("/media.mp4", "mp4").unwrap();
    assert_eq!(std::fs::read(media.path()).unwrap(), b"media");
    let ticket = block_on_fast(b.machine_file_ticket("/media.mp4")).unwrap();
    assert!(
        block_on_fast(a.machine_file_ticket("/media.mp4"))
            .unwrap_err()
            .is_authority_retired()
    );
    assert!(a.head_ticket(&ticket.url).is_none());
    assert!(b.head_ticket(&ticket.url).is_some());
    assert!(epoch.is_retired() && !b.admission_retired());
    for outcome in outcomes {
        assert!(outcome.unwrap_err().is_authority_retired());
    }
}

#[derive(Default, Debug)]
struct Fx {
    probes: Vec<Attempt>,
    resolved: Vec<u64>,
    notify: usize,
}

fn summarize(fx: Effects<Effect>) -> Fx {
    let mut out = Fx::default();
    for effect in fx {
        match effect {
            Effect::Probe { attempt, .. } => out.probes.push(attempt),
            Effect::ResolveWaiters(ids) => out.resolved.extend(ids),
            Effect::NotifyProbe(_) => out.notify += 1,
            Effect::TimerStart { .. } | Effect::TimerStop => {}
        }
    }
    out
}

fn health() {
    for rotate in [false, true] {
        let key = ServerKey::new("http://127.0.0.1:1");
        let sync = |password| {
            Event::ServersSynced(vec![Input::Endpoint {
                key: key.clone(),
                http: HttpBase::new("http://127.0.0.1:1").with_password(password),
                managed: true,
            }])
        };
        let settle = |attempt| Event::ProbeSettled {
            key: key.clone(),
            attempt,
            result: ProbeResult::Healthy {
                version: Some("1.2.3".into()),
                hostname: None,
                tls_ca_mode: Some(TlsCaMode::Bundled),
            },
        };
        let mut state = State::default();
        let mut prior = vec![];
        for event in [
            sync("first"),
            Event::RetryRequested(7),
            Event::RetryRequested(8),
        ] {
            let fx = summarize(step(&mut state, event));
            assert!(fx.resolved.is_empty());
            assert_eq!(fx.probes.len(), 1);
            prior.push(fx.probes[0]);
        }
        let fx = summarize(step(
            &mut state,
            sync(if rotate { "second" } else { "first" }),
        ));
        assert!(fx.resolved.is_empty());
        assert_eq!(fx.probes.len(), usize::from(rotate));
        prior.extend(fx.probes);
        assert!(prior.windows(2).all(|ids| ids[0] < ids[1]));
        let current = prior.pop().unwrap();
        assert_eq!(state.get(&key).unwrap().attempt(), current);
        for old in prior {
            let stale = summarize(step(&mut state, settle(old)));
            assert!(stale.resolved.is_empty() && stale.notify == 0);
        }
        let mut done = summarize(step(&mut state, settle(current)));
        println!("health rotated={rotate} {current:?} {done:?}");
        done.resolved.sort_unstable();
        assert_eq!(done.resolved, [7, 8]);
        assert!(done.notify == 1 && state.waiters.is_empty());
    }
}

// Observe publication effects separately from the classification on the wire.
fn sidecar() {
    use opencode_servers::sidecar::{Denial, Effect::*, Event::*, State, step};
    let (mut state, initial) = State::new();
    let [Connect { attempt, .. }] = initial.into_iter().collect::<Vec<_>>()[..] else {
        panic!("missing connect")
    };
    let denial = Denial::new(TlsCaMode::Bundled, Some(TlsCaMode::System));
    let _ = step(&mut state, ConnectionRequested(2));
    let effects = step(
        &mut state,
        ConnectDenied {
            attempt,
            denial: denial.clone(),
        },
    );
    assert!(matches!(&effects.into_iter().collect::<Vec<_>>()[..],
        [Deny(_), Reject{replies,..}] if replies==&[2]));
    assert!(state.data().is_none());

    let (mut ready, _) = State::new();
    let data = HttpBase::new("http://127.0.0.1:1").with_password("first");
    let _ = step(&mut ready, ConnectSucceeded { attempt, data });
    assert!(ready.data().is_some());
    let revoked = step(&mut ready, VerifyDenied { attempt, denial });
    assert!(matches!(
        &revoked.into_iter().collect::<Vec<_>>()[..],
        [Deny(_)]
    ));
    assert!(ready.data().is_none());

    let (mut absent, _) = State::new();
    let failed = step(
        &mut absent,
        ConnectFailed {
            attempt,
            error: "timeout".into(),
        },
    );
    assert!(!failed.into_iter().any(|effect| matches!(effect, Deny(_))));
    println!("sidecar: denial rejects joiner, verification revokes, absence stays distinct");
}
