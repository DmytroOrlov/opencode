# External observations on 5b621b4 · 2026-12-22

OpenCode `dev` at `5b621b4efd2b5cb66dea350cbf1d51b9ce8d4730` contains upstream `9b31adad77abef9b98e00ac0453dd05cc91c4e41`. These are focused measurements on that product with working-tree observers. See [Validation](../validation.md#evidence-after-a-runtime-change) for commands. No complete profile or release qualification ran. No production change was indicated.

## Native controls

On Apple silicon with native Rust 1.100.1, the kit build took 40 s, the Desktop build 343 s and each observation group about 6 s. The unchanged native `probe_builtin` called `Server::get_within` through the buffered exchange and synchronous native reader. The responder checked Basic auth and generated matching evidence from its own PID. A single probe and an actual Desktop process answer different questions.

| Observation | Current | Isolated reversal or counterexample |
| --- | --- | --- |
| Hold before headers | Two GETs, Healthy at 2.11 s. Normal success took one. | Positive retry control for the same valid second reply used below. |
| Flush partial body | Stall gave one GET and observed Unreachable at 2.00 s. Disconnect did so immediately. | Removing the native managed body classification gave two GETs and Healthy at 2.11 s on stall (observer exit 1). Disconnect still passed with one GET. |
| Same endpoint, equal or rotated credentials | A reached /held, B probed and completed /fresh before A was released. Held, queued and new A returned AuthorityRetired. Only B continued through /again and media. | Bypassing the buffered funnel changed **all three** errors to Other("permission denied") in both runs (exit 1). The guarded connector still prevented new A traffic. Wire counts alone miss this defect. |
| Only the completion check removed | The delayed call must have the permanent classification. | Only held A changed to Other (exit 1). Queued and new retained AuthorityRetired. |
| Only the early check removed | No retired call entered the synchronous implementation. | Queued, new and file ticket reached synchronous entry. The connector and final check masked the difference externally (exit 0). |

To repeat a reversal, use a temporary directory outside the checkout. From the root save the absolute observer path, run `git archive --output="$scratch/source.tar" HEAD packages/desktop` and `tar -xf "$scratch/source.tar" -C "$scratch"`. Use the current observer against the extracted Desktop directory. Start each edit from the original source. Under `crates/opencode-kit/src/client/` make just one change at a time.

1. In `http/native.rs`, remove only the guarded `BodyReadError::Io(_) if path == "/api/info" && self.admission.is_some()` arm. Compare `stall` and `cut`.
2. In `http.rs`, replace the body of `Server::exchange` with `self.exchange_with_limit_sync(method, path, body, timeout, headers, inline_limit(path))`. Compare `same` and `rotate`.
3. Instead remove only the second or only the first retirement block in `exchange_with_limit`. Run `same`. For the early check, trace both intact and edited copies just before `let url = self.endpoint_url(path);` in the native sender with `if self.admission_retired() { eprintln!("retired sync entry {method} {path}"); }`.

Run each build and observation from the repository root, with a prepared private Cargo home and one case from above. Keep the temporary directory until the comparison is complete.

```sh
observer="$PWD/script/observations/native-admission/run.sh"
python3 script/n.py --extended env CARGO_HOME="$cargo_home" bash -c 'cd "$1" && exec cargo build --locked -p opencode-kit -p opencode-servers -p rune-core' _ "$scratch/packages/desktop"
```

Only after a successful build, run the following command separately and record its exit and barrier. A failed launch or missing barrier proves nothing.

```sh
python3 script/n.py --quick bash -c 'cd "$1" && exec bash "$2" --only "$3"' _ "$scratch/packages/desktop" "$observer" "$case"
```

Remove the disposable copy after the comparison. In this investigation temporary Python launchers ran the builds and observers in that directory under the extended wrapper (134 s for body, funnel and completion, 31 s for the paired entry trace). The first reversals preceded adding the file-ticket assertions. These were narrow reversals of current code, independent of any historical checkpoint.

The final wire sequence in both grant cases was held GET, info, fresh, again, media, authenticated ticket POST and unauthenticated signed HEAD. The health reducer released waiters 7 and 8 only on attempt 3 with equal credentials or 4 after rotation. Classified denial rejected the sidecar joiner and revoked ready data. This drove reducers directly.

The separate read-only process made five info requests when healthy, six after initial silence and five after one password replacement. All reached project and session. Sustained stall made two probes, each other refusal three, with no protected operations across ten refusal cases. Assuming a single replacement implied permanent refusal was wrong. A later checked acquisition legitimately recovered. Window polling, spawn, termination, handoff, PTY frames, SSE retirement and upgrade execution remain unmeasured. Keep F04 open.

## Served Web

Bash 5.3.20, Bun 1.4.4 and Node 26.4.0 ran through the focused recipe. PowerShell 7.5.4, Rust 1.99.1 with the Wasm target and wasm-bindgen 0.2.129 produced build `555e78f669b7`. Check took 365 s (clock scan of 2,004 files in 59 crates), build 555 s including build lock contention. Avoid overlapping them. Debug Wasm was 208,660,009 bytes, SHA-256 `f36b89453fa9eb4700cd1de033ddac08a488523f195e8c878028749599f2cf2f`. The isolated CLI matched index, boot, app and Wasm in 4 s. Browser runs used playwright-core 1.59.1 with matching Chromium headless shell 147.0.7727.15. The digest is from a fresh read of the observed URL. The page separately confirmed origin, status, network transfer and decoded length.

- Models (~24 s). Unavailable inherited fallback blocked exchange. Keyboard Beta, Fast and mouse exchange preserved Beta Fast / Alpha Slow through reload. Reverse exchange restored Alpha Slow / Beta Fast. Reselecting Beta and repeated None emitted no extra write. Null survived reload. While Beta was held, Gamma was already visible with null on disk. Beta 204 then current Gamma abort restored Beta with one notice. Superseded Beta abort then Gamma 204 persisted Gamma without that notice. Narrow touch promoted hidden Gamma Fast while keeping it hidden. A fresh Arabic context exposed the inactive Alpha collision and RTL order. Keyboard Beta restored Alpha Slow fallback without a write.
- Telemetry (~21 s). A local OpenAI-compatible stream with synthetic Splash timing failed Alpha with 503 then retried. After 30% progress and paced output, German showed ~8,3 tok/s and English ~8.6 tok/s. Completing the Beta title at 22.1 while holding Alpha left only a foreground estimate (~7,2 and ~7.3). Alpha then ended at 1234.5. The live slot cleared. Tesseract 5.5.3 read the painted 5s duration and hover values 1.234,5 and 1,234.5 tok/s. No private telemetry settings appeared on the provider wire. Estimates and duration vary.

These comparisons exercised actual input, persistence and delivery failures. No Web production reversal was run. Coverage excludes live catalog removal mid-commit, paid accounts, exhaustive coalescing/compensation, reconnect, multiple servers and actual MLX.

## CLI-RS cost

The earlier 15-case machines-deep lane took 545 s. Here the unmodified toggle and dropped-input selection passed 2 with 13 filtered in 7.43 s. Separately, a disposable copy of `parity/machines/plugins.test.tsx` used the real package dependencies, TUI, preload and fixtures with PARITY_DEEP enabled. Timers using `performance.now()` around each check, setup through ready, actions, polling, settlement and disposal retained assertions and fresh app instances. Walks, recovery and dropped input passed 7 with 8 filtered in 150 s. Shared plugin life passed 1 with 14 filtered in 288 s. These overlapping selections and nested timings cannot be summed into a lane estimate.

| Selection | Elapsed | Breakdown in seconds |
| --- | ---: | --- |
| Life, 781 paths | 287.1 | Files 0.45, open 20.5 (ready 18.6), dispose 25.6, 3,905 observations 99.8, 489 deliberate stalls 83.7, 186 reloads 23.4. The 29,901 five-second polls consumed 81.8 inside other operations, maximum 0.196. |
| Manager keys, 8 walks | 5.70 | Files 0.005, open 0.22, dispose 0.29, 45 closed-menu polls 4.81. |
| Manager views recovery, 427 paths | 63.46 | Files 0.29, open 11.17, dispose 13.83, 236 deliberate 100 ms polls 25.09. |
| Viewer recovery, 143 paths | 57.88 | Open 3.31, dispose 4.65, 830 waits for stable frames 41.29. |

Imports and initial preparation took about 0.3 s with installed dependencies. The first ready wait reached 0.89 s. This did not measure cold dependency installation. The dropped Enter control intentionally reached its five-second failure. Expected throwing commands also logged errors on successful paths. Caching files saves little, sharing app instances loses isolation and shortening no-effect or stability windows changes evidence. A future explicit completion signal would need to distinguish dropped input and delayed repaint first. No safe speedup was demonstrated.

## Execution limits

A mistaken extra Cargo package selection and incomplete cached cc sources failed early (101). Rebuilt using complete private sources and a matching Ghostty archive. Optional guest debug stripping warned about missing LLVM, both Web commands exited zero. Early harness attempts used a directory for the tree output, missed a POST, raced layout or readback, or looked for a hidden duration in the accessibility tree. Their failures do not count as behavioral controls. Final runs used a file, method-aware recording, bounded UI waits, prearmed response listeners and painted output. Normal pre-push passed with 35 cached Turbo tasks and existing lint warnings. Desktop guardrails passed 14/14 in 10.7 s warmed. Focused cleanup reported no remaining ownership errors. The 42-lane recipe, independent AI checks, negative controls and release obligations are unchanged.
