# Stable native single-probe controls on 3edb7b1 · 2026-12-22

OpenCode `dev` at `3edb7b151e15e5fb1b5efc87fca0cec8b17f9208`. Working-tree change to
`script/observations/native-admission/observe.py` only; nothing staged or committed. No
complete profile, no migration and no release qualification ran. See
[Validation](../validation.md#stable-single-probe-controls) for the active commands.

## Why the diagnostics were unusable as exact lines

Before the change every emitted line carried run-varying values. Three successful `silent`
executions on the same build printed pids `30719`, `30779` and `30835`, elapsed `2.11091325s`,
`2.1100595s` and `2.112020958s`, first-request times `0.563`, `0.018` and `0.562` s, and totals
`2.69`, `2.15` and `2.69` s. The Rust probe prints its answer before asserting, so its line is
not a success signal either. A copied diagnostic line therefore differs between executions that
demonstrate identical behavior.

## What changed

The responder's answer-mode rule became one small function, and the two kit cases now print one
stable line after every Rust and Python assertion for that case succeeded. `stall` additionally
requires that a further authenticated request would still have been answered healthily, so
`spare=unused` cannot become vacuous if the responder's rule changes. Diagnostics, request
counts, barriers, timings and the actual child status are unchanged.

## Measurements on Apple silicon, Rust 1.100.1

Kit build took 30.6 s; each observation group about 6 s.

| Check | Exit | Control line |
| --- | --- | --- |
| `silent` ×3 | 0, 0, 0 | one `kit silent recovered requests=2` each; no stall line |
| `stall` ×3 | 0, 0, 0 | one `kit stall refused requests=1 spare=unused` each; no silent line |
| Default group | 0 | both lines once; every other observation still passed, including `same`, `rotate` and `health` |
| `healthy`, `cut`, `unauthorized`, `malformed`, `html`, `system`, `same`, `rotate`, `health` | 0 each | none |
| Interrupted `--only stall` | 130 | none |
| Interrupted default group after `silent` | 130 | silent line present, no stall line; the command still failed |

## Managed body-classification reversal

A disposable copy of `packages/desktop` from `HEAD` outside the checkout, with only the guarded
`BodyReadError::Io(_) if path == "/api/info" && self.admission.is_some()` arm removed from
`crates/opencode-kit/src/client/http/native.rs`. The unchanged observer ran against it.

| Case | Exit | Observed |
| --- | --- | --- |
| `stall` | 1 | barrier reached, child exit 101, two authenticated requests, Healthy instead of Unreachable, no stall line |
| `cut` | 0 | one request, Unreachable — cut alone cannot identify this reversal |
| `silent` | 0 | unaffected; recovery line still correct |
| Default group | 1 | silent line printed, stall failed, nonzero exit preserved |

`script/test_native_admission_observer.py` is a separate synthetic check of the output contract
against a scripted loopback client. Nine cases pass in about 17 s and fail under a removed
Desktop guard, a `cut` control and an emission before the checks. It establishes no product
behavior.

## Environment and limits

The focused Cargo cache for this checkout had incompletely extracted `cc-1.10.0` and `cc-1.14.0`
sources, which failed the first build with exit 101. Both `.crate` archives were byte-identical to
an intact cache, so the four missing `src/target/*.rs` files were restored and the build succeeded.
The Desktop guardrails run invokes Cargo without `--locked` and with the default `CARGO_HOME`; it
left `packages/desktop/target` inconsistent for the locked focused build, so the next locked build
recompiled `serde`, `opencode-kit` and `opencode-servers` and restored the observer link. `Cargo.lock`
was not modified. A wrapper timeout was not exercised. Desktop multi-acquisition observations were
not rebuilt or run here; F04 and the broader native finality integration remain open.
