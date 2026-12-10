# Phase 1 Quickstart — TLS Trust Policy Validation

These commands are for validation during implementation, after the corresponding changes are in place. Phase 1 ran none of them. Start from the repository root. Use the installed workspace dependencies, Bun 1.4.4, and Node 26.4.0 on PATH for the pinned Node source and host SEA checks. Use disposable state directories and loopback fixtures. The process tests own their children and fixture credentials. Record runtime, OS, architecture, commands, outcome and any unexecuted checks. Keep source results, synthetic failure tests, actual artifact results and historical results distinct.

## 1. Focused deterministic and process assertions

```sh
(cd packages/util && bun run typecheck)
(cd packages/cli && bun run typecheck)
(cd packages/server && bun run typecheck)
(cd packages/client && bun run typecheck)
(cd packages/sdk && bun run typecheck)
(cd packages/tui && bun run typecheck)

(cd packages/cli && bun run test test/tls-ca-mode.test.ts test/self-command.test.ts)
(cd packages/cli && bun run test test/server-connection.test.ts test/service.test.ts test/service-lifecycle.test.ts test/standalone.test.ts test/pair-remote-consent.test.ts test/debug-config.test.ts test/debug-heap-dump.test.ts test/mini.test.ts)
(cd packages/client && bun run test test/service-decision.test.ts test/service.test.ts test/promise-service.test.ts test/service-reconnect.test.ts test/solid-connection.test.ts)
(cd packages/server && bun run test test/process.test.ts)
(cd packages/sdk && bun run test test/tls-ca-attestation.test.ts)
(cd packages/tui && bun run test test/mini/stream-v2.transport.test.ts test/client-mcp.test.tsx)
```

Check invalid direct values before configuration and prove zero setter calls. Exercise failure before and after partial configuration following a successful call, both accessors, and supported successful re-verification. For managed pre-ready, already-ready and embedded responses, observe the same owner before and after invalidation and after successful re-verification. Existing absence, authentication, readiness, registration and cleanup assertions still apply.

Run the approved service matrix with authenticated fixtures. Count actual info, SDK and direct client MCP requests. Check both mismatch directions, malformed, unauthorized, wrong-owner and legacy replies, and true absence. The mismatched incumbent retains its registration and PID, with no new contender, signal, handoff or start callback. Swap ownership between the reply and version replacement and verify the new owner is evaluated independently. Cover direct incumbent lookup and bind race, admin stop/restart, independent remote attachment, remote pairing's first configuration step and implicit bundled matching and opposite/unknown refusal. In reconnect, reject retained SDK generation before dispatch, recover with the next accepted one, and keep ordinary retry and deliberate restart usable.

Gate A1 runs first against the unchanged bind owner in an isolated subprocess. Use a success control with an actual admitted verified listener and separate trials for a reliably mutated default CA set and post-verify disabled checking. Once a qualifying mutation is observed, the designed check rejects without changing trust and without admitted bind. [Gate A1 procedure](research.md#gate-a1--direct-host-mutation-at-bind)

## 2. Controlled TLS and relevant integration lanes

```sh
(cd packages/cli && bun run test test/tls-ca-mode.integration.test.ts)
(cd packages/core && bun run test test/aisdk.test.ts test/session-model-transport-live.test.ts test/effect-app-node-platform.test.ts test/npm.test.ts)
(cd packages/ai && bun run test test/request-transport.test.ts)
```

The CLI harness uses Bun and the Node executable on PATH with separate source startup drivers. Keep the ordinary-fetch positive control under system with the unique allowed root, and verify that bundled reaches its callback/attempt marker and fails with zero HTTP handler calls. Run recovery under clean, hostile and marked inputs. In added cases record original origin, removed selectors, exact args and approved runtime flags alongside the actual mode. With an eligible opposite-mode or unknown incumbent, both recovered implicit bundled and explicit bundled reject; retain distinct origins and matching bundled reuse controls.

After extending the owner fixtures, use the same integration entries for real default HTTP inference and representative AI SDK coverage. Use a standalone positive control, fresh connections and counted local HTTPS requests. Exercise wrong hostname and expiry under a trusted issuer in one actual inference path. Run the WSS and npm lanes when claiming default inheritance for those connectors. Missing/unreadable/malformed extra CA trials belong in the CLI fixture, with a successful valid-file system control and evidence of actual runtime observability. Use the existing MCP or mTLS owner suite only where its separate connector is relevant to a claim or changed behavior. Exact gate decisions and controls are in [research](research.md#runtime-and-integration-gates).

Keep regression runs targeted to touched owners:

- For transport corrections affecting inference or dispatch, run `(cd packages/ai && bun run test test/request-transport.test.ts test/http-timeout.test.ts)` and `(cd packages/core && bun run test test/aisdk.test.ts test/model-resolver.test.ts test/session-generation-admission.test.ts test/session-runner-retry.test.ts)`. Include `test/session-compaction.test.ts` where prepared requests or shared dispatch can affect compaction.
- If the chosen correction touches telemetry's executor, provider settings or cleanup, run `(cd packages/core && bun run test test/session-telemetry.test.ts)` and `(cd packages/ai && bun run test test/mlx-telemetry.test.ts test/splash-telemetry.test.ts)`. Cancellation, dispatch identity, deadlines, retry classification, late attempt suppression and telemetry optionality remain regression contracts.
- Configuration publication has no base-slice code change. For a later correction touching that boundary, use `(cd packages/server && bun run test test/config.test.ts)` and `(cd packages/core && bun run test test/config/config.test.ts)`.
- For report compatibility and same-identity observation ordering, run the existing focused App tests. If presentation/health code actually changes, also exercise the two current Web UI suites in development and built mode.

```sh
(cd packages/app && bun test --conditions=solid --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts src/runtime/server/health.test.ts src/runtime/server/health-machine.test.ts src/shell/titlebar/titlebar-ca-badge.test.ts)
# When a health or presentation change justifies both browser lanes:
(cd packages/app && bun run test:e2e --project=chromium regression/tls-ca-badge.spec.ts regression/multi-server.spec.ts)
(cd packages/app && bun run test:e2e:built --project=chromium regression/tls-ca-badge.spec.ts regression/multi-server.spec.ts)
```

## 3. Actual macOS arm64 artifacts and embedded Web UI

Run one coordinated round after the final related product change. Use native macOS arm64, a prepared OpenCode workspace with the required local native modules, the pinned Bun and host Node toolchain, and the repository's ordinary build asset prerequisites. The Bun build replaces `packages/cli/dist`. Run it before the Node build, whose normal output is below that tree. The commands build the app archive through the existing Vite pipeline. Do not use `--skip-web-ui` for the Web UI smoke or substitute a source bundle for an artifact.

```sh
(cd packages/cli && OPENCODE_CHANNEL=local bun run build --single --skip-install)
(cd packages/cli && OPENCODE_CHANNEL=local bun run build:node --single --skip-install)

(cd packages/cli && bun script/service-smoke.ts)
(cd packages/cli && bun script/service-smoke.ts --node)
```

The two compiled executables are `packages/cli/dist/cli-darwin-arm64/bin/opencode` and `packages/cli/dist/node/cli-node-darwin-arm64/bin/opencode2-node`. `service-smoke.ts` runs lifecycle, authentication, Web UI asset and client MCP checks, then calls `runNativeMatrix` for that artifact. For a narrowly targeted matrix rerun instead of the completed smoke lane, the existing direct entry is:

```sh
(cd packages/cli && bun script/native-matrix.ts dist/cli-darwin-arm64/bin/opencode)
(cd packages/cli && bun script/native-matrix.ts dist/node/cli-node-darwin-arm64/bin/opencode2-node --node)
```

Retain native clean default and explicit both modes, hostile environment and recoveries, exact app arguments and SEA FFI, actual direct/managed/standalone launches, incumbent propagation, private-CA controls, identity, registration, leases and cleanup. Extend the matrix using its existing temporary-process drivers for the required incumbent/recovered-origin cases, including default matching/opposite/unknown. Mandatory ordinary invocation has no TLS selector, manual cleanup, external trusted wrapper or pre-verified incumbent. Dirty lanes inject the selected hostile input at the actual executable boundary without sanitizing it before spawn. Positive clean controls remain separate. Record effective mode and protected callbacks/work counts, not merely /api/info. Record artifact identity, observed modes, exit codes, argument/flag proof and positive/negative handler counts. Source testing does not count as native execution and these results establish only macOS arm64 for these artifacts.

For an operator-run Bun CLI/Web UI session after building, use a spare port and a fresh disposable directory. The executable serves the embedded Web UI itself.

```sh
feature015_trial="$(mktemp -d)"
OPENCODE_TEST_HOME="$feature015_trial" \
XDG_CONFIG_HOME="$feature015_trial/config" \
XDG_DATA_HOME="$feature015_trial/data" \
XDG_CACHE_HOME="$feature015_trial/cache" \
XDG_STATE_HOME="$feature015_trial/state" \
OPENCODE_CONFIG_DIR="$feature015_trial/config/opencode" \
OPENCODE_DB="$feature015_trial/opencode.db" \
OPENCODE_DISABLE_MODELS_FETCH=1 \
packages/cli/dist/cli-darwin-arm64/bin/opencode serve --hostname 127.0.0.1 --port 4097
```

Use the printed loopback URL, sign in with the disposable service's password and check that the existing Home/Settings badge shows bundled for this server. Keep any password out of records. End the foreground process with Ctrl-C and verify only the owned trial process was stopped. Use the native smoke results for proof of the bundled/system and recovery matrix.

## 4. Required secure-by-default and Desktop evidence (D4)

Do not use a TLS-cleaning shell wrapper as the product invocation. Build environment hygiene is separate from runtime evidence. Temporary directories, fixture credentials and process cleanup are legitimate test isolation, not TLS preparation. For source Bun/Node and both actual pinned artifacts record selector-free ordinary startup (including foreground `serve`), explicit system/bundled positive controls, dirty environment/forged marker/disabled-checking/forbidden CA inputs, actual recovery or fail-closed outcome and zero protected dispatch on refusal. Exercise default local acquisition against authenticated bundled, system, missing/unsupported mode and legacy owners; include recovered default/explicit paths, true absence, direct bind race, pair, deliberate restart, cached SDK mutation/stream/MCP denial and fresh recovery. Repeat relevant Node A1 and recovery lanes at the pinned version (installed 26.12.0 is not pinned 26.4.0 evidence). Do not rerun unchanged S1 proofs without dependency reason.

Desktop T029: use `packages/desktop/src/main/service/background-service-machine.test.ts`, `sidecar-credentials.test.ts`, `cli-version.test.ts`, `packages/desktop/src/renderer/startup/initialization.test.ts` and the actual renderer connection/dispatch tests identified by targeted owner inspection. Use the existing Desktop package test/typecheck scripts (verify their exact commands before execution). Prove early probe matching/adoption, opposite/unknown refusal without fallback or spawn, ensure/reconnect and late verify denial, joiners/new windows denied after observed refusal, actual retained work dispatch counts, fresh matching recovery and same-address replacement, cancellation, independent remote parity. In addition to deterministic machine tests, exercise the actual Desktop main-to-renderer local-sidecar connection path with controlled owned peers; demonstrate ordinary supported Desktop startup without manual TLS preparation and actual protected dispatch/refusal. Record the actual Desktop build/runtime identity and whether packaged or development. A source machine mock alone cannot prove composed Desktop dispatch. The final macOS arm64 acceptance includes actual packaged Desktop local-sidecar launch; absence of that mandatory lane is HOLD, not a silent exemption. Use existing packaging owner and actual artifact identity; do not infer its command from an incomplete source bundle. Keep Electron/Chromium CA ownership distinct.

### Mandatory lane matrix (actual evidence, not just reported metadata)

| Lane | Required outcome |
| --- | --- |
| Ordinary selector-free source Bun and pinned Node; compiled Bun and Node SEA | Clean valid launch succeeds in bundled before protected work; ordinary foreground server/Web UI binds with verified bundled. |
| Dirty launch on the same runtime/artifact lanes | Directly supply forbidden runtime options, ambient mode, recovery marker, disabled checking and bundled CA overrides (including existing empty-input cases). Safe recovery with actual trust evidence, or rejection before protected work. Preserve supported explicit system CA inputs and exact argv/flags. |
| Controlled local acquisition/reconnect | Implicit bundled equals explicit bundled; matching eligible owner reused, system/unknown rejected, explicit system symmetric; actual authenticated response, zero forbidden effects, no stale generation revival. Genuine no-response and independent administrative recovery retain existing semantics. |
| Desktop controlled local sidecar | Packaged startup, early adoption and reconnect require bundled, deny cached work and joining windows on observed refusal, recover only through fresh matching acquisition. Exercise actual dispatch. |
| Default connectors and explicit extra CA | C1–C4 controls, excluded CA/hostname/expiry negatives, no application handlers/upgrades where required; separately identify independent trust. |
| Final source/native identity | T027/T028 logs, exit codes, runtime versions and source/artifact digests, exact commands, no missing mandatory lane. |

## 5. Independent final convergence evidence gate

After implementation T008, T016–T021 as amended, T029, T022–T028, verify the final source identities and applicable primary logs; run the installed convergence workflow only after its prerequisites. Map FR-020/021 and SC-004/012/013 to ordinary startup, hostile inputs, verified children, local acquisition/reconnect, Desktop, native binaries and connector evidence. A final verdict must be HOLD for any mandatory missing or failed lane; append remediation via the existing convergence workflow if needed. Do not count a checked box, cleaned environment, explicit bundled selector, badge, server report alone, prior artifact or source-only substitute as proof. No additional broad tests or repeated accepted evidence without an affected boundary.

## Validation record

For each meaningful lane capture deterministic or actual runtime/artifact evidence, the positive and negative outcome, and the exact OS/runtime/connector or fixture. Document applicable checks not run and why. Historical macOS arm64 results are a separate entry. Conditional gates that reject a proposed production change retain the reason and any focused evidence useful for future regressions.
