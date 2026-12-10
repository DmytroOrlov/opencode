# Focused maintenance over 9b31adad, 2026-12-21

Starting point on `test-9b31ad` was clean at `77c811bea606711c3e7bee712cc48e617cae7b88`, tree `14602161fb7630b9fd1dd6c4a69596cd0ed1acf1`. Its parent is `9b31adad77abef9b98e00ac0453dd05cc91c4e41` (669 paths in the fork delta). Results below cover working changes. The prior batch `b-90346009978c4f468665e876bbb7d922` ran on ForkSync `946cf241`. Its 41 selected lanes did not include AI static qualification. Its receipt cannot qualify a new tip.

## Public boundary and dispatch

Before edits, AI `bun run typecheck` exited 1. The source check succeeded. Five TS2344 errors followed. Parity named only `adaptSseDiagnosticSink`. The layer leaked through ClientOptions and AI.make, and dispatch.accept through generate, loop, stream and text. Running the blocked scanner separately exited 1 at the absent internal file. Probing individual entries on the starting revision found 3 root, 164 route and 5 MLX leak reports. Plain Splash had none. Isolated source archives sharing compatible locked workspace dependencies gave exit 0 at U0 `ac31884e` and E `9b31adad`, exit 1 with the same five errors at F0 `a19d5e2c`. The 16 direct non-workspace AI dependency versions matched each lock. These were targeted comparisons using existing dependencies without a separate install per archive. The old full F0 remains unmeasured.

- Upstream already owns option projection and parity. Keep Promise fetch, middleware and WebSocket options. The public index re-exports the Promise client’s named API. Only testing imports its default layer factory and exposes the diagnostic adapter. This keeps a single lazy client and disposal path. When upstream edits the former monolithic index, compare its client implementation with `promise-client.ts`.
- No tracked consumer required the absent internal module. Core and tests used a subset of the broad route barrel and the Effect MLX observer. Those imports now use experimental. The private fork changelog records the breaking import and injection changes. External consumers outside the checkout were not surveyed.
- Step owns one freshness claim per provider stream. Stop copying it through option types, route resolution, protocol and exchange objects. Four files return to upstream content including the Open Responses channel. The executor still isolates recursion, including custom SDK re-entry across promises. Both frame paths check at send. A definitely unsent frame followed by changed freshness gives two checks, supersession and zero HTTP sends. Fresh replacement gives two checks and one HTTP send. Opaque SDK sends outside the supplied fetch remain outside that evidence.
- Keep the model hook and HTTP bridge together. Resolving adaptive policy from pre-hook configuration can trust the wrong endpoint. A new body must not inherit sender provenance. Keep scope cancellation on the original bridge. Rust has no Promise projection. Its terminal veto and final URL evidence remain necessary even with compatible wire data. No Rust API or cassette change was needed.

## Native observations

Fresh temporary roots, Basic-authenticated threaded loopback, real service registration format and debug Desktop. The external observation linked the built kit, servers and Rune libraries and included the native health probe unchanged. See the [procedure](../validation.md#native-managed-service). No Desktop fixture or production change was added.

| Injected condition | Observed result |
| --- | --- |
| First info request held before headers | One managed probe retried and was healthy after 2 requests (2.14 s). |
| 200 and first 3 JSON bytes flushed, then held or disconnected | Each returned `Some((Unreachable, None))` on the first request (2.03 s stall, 0.03 s cut), despite a valid next reply being available. |
| A request received, A retired, B at same URL | Exact path sequence `/held`, `/api/info`, `/fresh`, `/again`. Unpolled queued A and new A calls returned `AuthorityRetired` without sending. B settled and read before release. Held A returned `AuthorityRetired` and B read again. Repeated with changed credentials. |
| Health reducer with a pending retry | Equal credentials retained the attempt across registry sync. Rotation changed it. Settling the current B probe emptied the waiter list in both cases. |
| Headless `--live --tree` | Valid and silence-then-valid each yielded 30 requests including project and session, with two initial info reads after silence. Sustained partial stalls, cuts, system mode and registration rotation yielded only info reads (2, 3, 3, 3). All six processes exited 0. |

An initial observation lost its second stdin barrier (driver exit 1). Another wrongly assumed a single acquisition for the whole process (exit 1). After one broken response later valid acquisitions could read. Repeating with sustained refusal and separately measuring one probe resolved the distinction. Both corrected runs exited 0. No stop, spawn or handoff was observed on read-only attachment. The windowed replacement path, exact poll interleaving, concurrent waiters and live PTY retirement remain source review only. The guarded connector checks individual IO while the buffered funnel checks the returned result. Removing either would lose a different safeguard. The native body reader owns IO classification after the target split. No second HTTP abstraction was warranted.

## Served Web

`scripts/web.ps1 -Check` covered 2,004 files in 59 crates. `-Dev -NoServe` produced debug build `94b93b683578`. A cache-disabled fetch of the actual CLI-served Wasm URL in isolated headless Chromium matched local SHA-256 `f36b89453fa9eb4700cd1de033ddac08a488523f195e8c878028749599f2cf2f`. Service workers were blocked. Only loopback fixtures were used. The telemetry run used the real TLS bootstrap before Solid transform and CLI startup.

- Omitted fallback showed the inherited unavailable Qwen choice. Choosing the primary against that unavailable target did not write. Keyboard selection persisted Beta and the independent Fast variant. Reselection did not write. Choosing Alpha from fallback exchanged Beta Fast and Alpha Slow. A mouse preset reversed the exchange. None persisted null and repeating it issued no PATCH.
- Held Beta while selecting Gamma. Only Beta was in flight and disk still held null. After aborting Beta, Gamma succeeded (204), persisted without a variant and showed no stale failure. A fresh 390 px touch view retained Gamma. The drawer set Fast and promoted hidden Gamma Fast, saving Alpha Slow as fallback without unhiding Gamma. Arabic controls mirrored and showed the inactive same-model label. Keyboard selection of Beta restored Alpha Slow with no fallback write.
- A loopback OpenAI-compatible provider emitted a 503 for the first Alpha attempt, Beta title work at 22.1 and a successful Alpha retry with progress 30/100, paced text and terminal `timings.predicted_per_second` of 1234.5. German showed 30%, an estimated rate around 3,6 tok/s and a cleared live slot after completion. Hovering the reply duration showed `1.234,5 tok/s` without an estimate mark. English showed `1,234.5 tok/s`. Neither private telemetry setting appeared on the wire. This covers synthetic Splash and retry attribution. MLX provider behavior, reconnect races and simultaneous servers were not observed in a browser.
- Early headless harness runs exited 1 on a missing JSX transform and inspector body eviction. Bootstrap ordering and fetching the served URL directly corrected the harness. Completed browser drivers exited 0 with clean teardown, including deliberate CLI termination. The final removal of redundant HTTP arguments was covered by transport suites. The Wasm sources did not change.

## Focused execution

macOS arm64, Bash 5.3.20, Bun 1.4.4, Node v26.4.0. Workspace `bun.lock` SHA-256 `7dfac9b222c3d4aa1fbde51a02bf55e8f781b0853b6fb1ddbb04a0ff24da5c4b`. Commands below used focused native execution from the named package, with extended time for builds and suites. All rows exited 0 and reported clean teardown. Counts across overlapping invocations are separate.

| Working directory | Command and coverage |
| --- | --- |
| ai | `bun run typecheck` (399 source and 464 type-project files, then scanner), `bun run typecheck:tsc`, `bun run build --outDir <temporary>`, `bun run test` (2,867 across 194 files). All 145 export targets exist. |
| core | `bun run test` on the 16 files below (671). Configuration, reload, fallback intent and compaction (187 passed, one Windows CI registry skip). Agent, agent config, plan, read, write, edit and patch (170). Session execution, generation admission and run coordinator (103). |
| cli | `bun test` on tls-ca-mode, integration and network-gates (131). |
| client | `bun run test` on service-decision, service-reconnect and service (94). |
| client, protocol | `bun run check:generated` in each. This checked current generator agreement. No generated source was changed. |
| ai-rs | `cargo test --locked` (734), `--examples` (55), `-p opencode-ai --all-features` (185). Includes three sender vetoes, checkpoint summary, sender origin and replacement body controls. |
| desktop | `cargo build --locked -p opencode-desktop`, `cargo check --locked -p opencode-desktop -p opencode-pickers -p opencode-kit -p opencode-servers -p session-view --examples`, `bash scripts/guardrails.sh` (14/14, 169 s), both PowerShell commands above and headless observations. |
| repository | `bun run check` and `sh .husky/pre-push` (committed selector, repository lint with 68 warnings and no errors, 35 successful uncached typecheck tasks). `bun run lint:changed HEAD` selected no UI edits. Explicit Oxlint on all 27 changed TypeScript files including untracked sources reported zero warnings or errors. |

From `packages/core` the main selection was

```sh
python3 ../../script/n.py --extended bun run test test/aisdk.test.ts test/client-certificate-dispatch.test.ts test/session-model-request-hooks.test.ts test/session-model-transport-live.test.ts test/session-model-transport.test.ts test/session-step.test.ts test/session-runner.test.ts test/session-telemetry.test.ts test/session-runner-retry.test.ts test/session-runner-tool-events.test.ts test/session-step-duplicate-tool-id.test.ts test/session-compaction-publication.test.ts test/session-compaction-transport.test.ts test/permission.test.ts test/file-access.test.ts test/session-native-compaction.test.ts
```

Intermediate AI checks caught conflicting type re-exports and a named layer factory leaking through the barrel (exit 1). The first Core selection failed one of 665 because a WebSocket fixture still passed the old option. Migrated its input and retained the counts. Bun ignored an incorrect config path in an intermediate selection. The four actual config and compaction files ran separately.

The first Rust AI test and Desktop build exited 101 on incomplete cached `cc` sources. Re-extracted dependency archives in a temporary Cargo home. Stopped two cold Desktop commands waiting on Zig dependencies (child −15, wrapper 143). Reused the matching Ghostty cache in isolation. Web used private Rust 1.99.1, wasm-bindgen 0.2.129 and PowerShell 7.5.4. Optional guest debug stripping warned about missing LLVM for rust-objcopy. Both build commands completed and the actual Web artifact ran. The temporary tool and cache paths are not inputs to the approved recipe.

Python 3.15 retried an interrupted wait until a two-second child completed despite SIGTERM at 0.2 s. With the distinct cancellation exception a ready nine-second child stopped in 0.53 s, child −15, wrapper 143 and clean inventory. A copied recipe outside the checkout preserved an intentional exit 7 and passed the AI command. All 34 reviewed script tables matched, with 42 selected lanes. No full execution or clean-HEAD preflight was attempted.

## Scope for the next baseline

Retain upstream empty-stop continuation, separate tool publication and worker vetoes, Ended/Published checkpoint identity, distinct streamed and kit config parsing, and external-directory policy at actual agent and operation boundaries. The checks cover affected paths, not every live interleaving. The earlier [follow-up](follow-up-v264.md) records additional controls. No approved omission changed. Packaged Desktop F04 remains open.

Read the independent review introduced at ForkSync `12f424c4`. Its architecture proposals are separate from the accepted migration. The read-only owner resolver at `71015aa3` recognized 164 distinct files across seven sections against the proposed file set, including new sources. No ForkSync code change is required for the extra exit-based lane. A journal proposal alone leaves the next clone without updated knowledge. Review the tracked documents and recipe on the selected product commit. Any controller-side requirement to distinguish applied, deferred and rejected proposals belongs to separate design work. These observations do not confer independent acceptance.
