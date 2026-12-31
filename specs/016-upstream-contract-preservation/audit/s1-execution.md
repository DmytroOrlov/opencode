# S1 execution record — transport, executor and provider telemetry boundary

Date: 2026-12-01
Worktree: `~/git/opencode-016-integration`
Branch: `016-integration`
Status: S1 implementation complete for T017–T028; independent T029 review pending. No S2–S6, final Convergence, commit or push.

## Starting state and seed

- S0 governance-only HEAD: `0f468aae57e798b8af0d2a3532e70dbd452cc59f`
- S0 direct parent: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
- Pinned functional baseline L: `75eac78b27f20096e95b832034208aab0882693f`
- Common base: `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`
- Coordinator seed: `$HOME/Downloads/016-s1-seed.patch`
- Seed SHA256: `0ba1a087af5302f7efb7b6119a30661baeeed6686b2b1f726d2931b72572e0d1`
- `git apply --check` exit 0; `git apply` exit 0.
- Bun: `1.4.4` (matches U), dependencies installed with `HUSKY=0 bun install --frozen-lockfile`; lockfile unchanged.
- Requirements checklist: 15/16 checked. The one unchecked item is the execution-pending “Feature meets measurable outcomes defined in Success Criteria”. It remains unchecked under the explicit authorization; no other checklist item failed.

## Changed files and owners

| Owner | Files |
| --- | --- |
| AI executor/transport | `packages/ai/src/route/sse.ts` (new), `packages/ai/src/route/executor.ts`, `packages/ai/src/route/transport/http.ts`, `packages/ai/src/index.ts`, `packages/ai/src/schema/options.ts`, `packages/ai/package.json` |
| AI telemetry adapters | `packages/ai/src/telemetry/mlx.ts` (new), `packages/ai/src/telemetry/splash.ts` (new) |
| AI tests | `packages/ai/test/http-timeout.test.ts`, `packages/ai/test/promise.test.ts`, `packages/ai/test/mlx-telemetry.test.ts` (new), `packages/ai/test/splash-telemetry.test.ts` (new) |
| Core provider/resolver | `packages/schema/src/provider.ts`, `packages/core/src/provider.ts`, `packages/core/src/model-resolver.ts`, `packages/core/src/effect/app-node-platform.ts` |
| Core session preparation | `packages/core/src/session/model-request.ts` |
| Core tests | `packages/core/test/provider.test.ts`, `packages/core/test/model-resolver.test.ts`, `packages/core/test/aisdk.test.ts`, `packages/core/test/session-model-request-hooks.test.ts` |
| Generated | `packages/protocol/openapi.json`, `packages/client/src/promise/generated/types.ts` |
| Governance evidence | `specs/016-upstream-contract-preservation/tasks.md`, `contracts/assertion-preservation.json`, `contracts/traceability-ledger.json`, `audit/s1-execution.md` (new) |

No runner, compaction publication, projector, database, app, desktop, server, protocol handler, client hand-written, or branch/Git metadata file was changed.

## T017–T028 disposition

| Task | Disposition | Evidence |
| --- | --- | --- |
| T017 | Complete | Request-local policy seam added in `packages/ai/src/route/sse.ts` and consumed at `RequestExecutor.withBodyTimeouts`; recorded in `contracts/assertion-preservation.json` (`s1Execution.seams`). No transport watchdog. |
| T018 | Complete | `executor.ts` retains header/total minimum, ordinary status classification and `NO_BODY` 101/204/205/304 bypass. Existing generic timeout tests pass. |
| T019 | Complete | Adaptive per-read policy selected inside `withBodyTimeouts`; primary/compaction propagation in `packages/core/src/session/model-request.ts` after the endpoint hook. Generic wrapper retained. |
| T020 | Complete | Read-idle failure, disabled `false`, explicit total and abort-vs-consumer-cancellation assertions pass in AI tests. |
| T021 | Complete | 300,000 ms initial, five ≥100 ms nonempty samples, longest exclusion, ×10 basis, 30–300 s clamp, fixed pending read, loopback origin proof and explicit numeric precedence. AISDK compatibility remains fixed. |
| T022 | Complete for standalone adapter | MLX adapter restored with configured executor, middleware, injected fetch, auth/credential identity, redirect rejection, cancellation and Bun timeout disabling. Runner attachment/readiness/settlement remain S5. |
| T023 | Complete for selected-raw equivalence | Splash adapter observes `includeRaw` provider objects; no extra request/poll/`return_progress`/runtime switch. Attempt-local attachment remains S5. |
| T024 | Complete | One bounded terminal summary attempt per applicable established SSE stream, five terminal outcomes, abort precedence, isolated sink delivery and expired-callback timing. |
| T025 | Complete | Approved 900,000 ms chunk, 300,000 ms local header and 600,000 ms Gemini/DeepSeek family headers; explicit numeric/false wins; no implicit total. |
| T026 | Complete | AI liveness/diagnostic assertions rehomed to U `request.http.timeout` and current flattened finish semantics; core compaction propagation keeper added. |
| T027 | Complete | MLX/Splash suites rehomed; redirect/RequestInit/timeout policy, executor/scoped middleware, rotation, ambiguity and raw-frame ordering asserted. |
| T028 | Complete | Traceability ledger and assertion-preservation rows updated with fresh execution evidence; BL-01/BL-02/BL-03 pre-existing decisions remain separate. |

T029 is not complete and was not performed as a self-review. T016 remains incomplete for all slices.

## Body owner, policy and origin evidence

- Fixed body owner: `packages/ai/src/route/executor.ts` → `withBodyTimeouts` fixed branch (`observeFixedReads` + `Stream.timeoutOrElse`).
- Adaptive body owner: the same `withBodyTimeouts`, selecting `adaptiveReadTimeout` before the Web-stream bridge. The adaptive branch does not receive the ordinary fixed `Stream.timeoutOrElse`.
- Total deadline: the existing `started + total` `Stream.interruptWhen` applies to either branch. Header wait and explicit total remain independent.
- Read boundary: calibration/observation wrap the real upstream pull. The bridge uses `Stream.toReadableStreamEffect(body, { strategy: { highWaterMark: 0 } })` only for an established SSE observation. No eager read-ahead is inserted. The Core `SessionModelRequest` response-hook bridge also selects `highWaterMark: 0` only for an SSE content type, leaving unrelated media/binary responses unchanged.
- Policy: `CurrentSsePolicy` contains opt-in, effective endpoint and a per-request observation container. The HTTP transport supplies it only when `prepared.framing.id === "sse"`. Executor entry captures it for one `executeOnce`; nested executor requests clear policy, timeout and middleware inheritance.
- Ordinary origin evidence: captured immediately after `http.execute(request)` / the terminal `http.execute(input)` callback, before outer middleware can replace the response. Uses the actual terminal request URL and `response.url`.
- Injected origin evidence: `withFetch` reads a request-local `CurrentSenderEvidence` recorder and records the actual `HttpClient.execute(request)` URL and resolved `response.url`. Nested executor invocations install a fresh recorder.
- Adaptive requires exactly one sender evidence entry, nonempty request and resolved response URLs, and same HTTP(S) loopback origin against the effective endpoint and the selected response request URL. The selected response URL, when exposed, must also agree. Missing/unattributable/ambiguous evidence, cross-origin rewrites, cross-origin redirects and empty resolved evidence fall back to the ordinary fixed policy.
- Tests cover direct, injected, same-origin hook, hook rewrite, unattributable sender, ambiguous double sender and a real cross-origin redirect.

## Cancellation and summary ownership

- Body timeout ownership remains solely in the executor.
- The transport registers one terminal observation finalizer on the execution scope established by `Stream.unwrap(transport.execute(...))`. It is not registered before a successful applicable SSE response.
- `route/client.ts` keeps the existing `complete` seam via `Stream.onEnd`; `observation.complete` acknowledges recognized protocol completion before raw EOF.
- `CurrentSseRequest` carries the Promise signal and iterator-return evidence. Abort precedence is checked before consumer cancellation; a classified summary is frozen and never reclassified.
- Sink invocation is isolated with `Effect.catchCause`, detached, and never awaited. A synchronous throw, Effect failure/defect, rejected Promise, or indefinitely held delivery cannot change inference output, cleanup or teardown.
- Pending-read interruption timing is recorded before potentially delayed reader cleanup. Locally generated `Cause.TimeoutError` identity (or preserved root cause) distinguishes winning local timers from native error codes named `Timeout`; a losing timer cannot win classification.

## Keeper mapping

Old L `packages/ai/test/http-timeout.test.ts` scenarios mapped to current U tests in the same file:
`adaptiveTimeout` arithmetic; loopback origin; healthy adaptive generation beyond initial idle; pending-read expiry; per-response calibration/reset; fifth-read fixed initial deadline; explicit chunk override; `chunk: false`; disabled adaptive flag with 900 s default; natural EOF accounting; protocol completion before byte EOF; body failure; malformed decoding; protocol failure after raw EOF; consumer short-circuit; owning Effect interruption; native Timeout provenance; delayed cleanup timing; whole-request vs idle winner; no sink before establishment/non-SSE; sink failure/defect/throw isolation; held sink teardown; adaptive option merge.

Old L `packages/ai/test/promise.test.ts` scenarios were restored in full: iterator return vs abort, explicit abort reason, teardown abort precedence, frozen classification, pre-aborted signal without summary, throwing/rejecting/never-settling Promise sinks, no retained Effect waiter, and the complete parameterized outcome × delivery matrix.

Old L MLX/Splash keepers were restored in `packages/ai/test/mlx-telemetry.test.ts` and `packages/ai/test/splash-telemetry.test.ts`. The old custom route-hook throwing-observer assertion was rehomed explicitly to the standalone Splash adapter throwing-observer control; attempt-local observational isolation remains an S5 obligation, not an S1 claim.

Upstream-only U assertions retained: generic header/body timeouts, explicit header/chunk/total, provider-configured timeout matrix, media/decision timeout tests, merge precedence, middleware/hook suites, compaction HTTP, provider family headers and all existing U model-resolver/aisdk/provider/config tests.

## BL-02 outcome

`SessionModelRequest` carries `splashAdaptiveSseTimeout` and the effective post-`model.request` endpoint for `primary` and `compaction` only. Title/generate are excluded. Each prepared request is fresh and reads the current hook endpoint. The destination suite for this hook-aware preparation keeper is `packages/core/test/session-model-request-hooks.test.ts`; it exercises the real `SessionModelRequest` service rather than a synthetic transport. No compaction durable representation, projector, runner recovery or Config ownership was changed in S1. Tests prove primary/compaction propagation, fresh per-attempt endpoint, non-adaptive title/generate and per-response empty samples. Final compaction publication remains S4.

## Generated outputs

Generators used via current U commands:

```bash
(cd packages/protocol && bun run generate)
(cd packages/client && bun run generate)
```

Generated file set: 47 files (OpenAPI plus client promise/effect generated trees, effect API and core API skill tree). Two sequential generations produced identical sorted SHA256 sets; diff exit 0. Actual generated changes:

- `packages/protocol/openapi.json`: three new `Provider.Settings` booleans at both provider/config schemas.
- `packages/client/src/promise/generated/types.ts`: matching `ProviderSettings` and `ConfigProviderSettings` fields.

No unrelated generated formatting or API change was produced. Files were not staged to satisfy clean-index checks.

## Fresh validation

All commands used package-local harnesses and actual exit codes; no root test command, no `tee`-masked status.

| Command | Result |
| --- | --- |
| AI focused: `bun test --timeout 30000 --only-failures test/http-timeout.test.ts test/request-transport.test.ts test/http-hooks.test.ts test/compaction-http.test.ts test/mlx-telemetry.test.ts test/splash-telemetry.test.ts test/promise.test.ts` | 117 pass, 0 fail, 460 expect calls, exit 0 |
| AI `bun run typecheck` | no type errors (359 / 322 files), exit 0 |
| Core specified: `bun run script/test.ts test/provider.test.ts test/model-resolver.test.ts test/aisdk.test.ts test/effect-app-node-platform.test.ts test/config/provider.test.ts test/session-model-transport.test.ts test/session-model-transport-live.test.ts test/session-compaction-transport.test.ts` | 199 pass, 0 fail, exit 0 |
| Core compaction keeper: `bun run script/test.ts test/session-model-request-hooks.test.ts` | 6 pass, 0 fail, exit 0 |
| Core `bun run typecheck` | no type errors (2,058 files / 2 projects), exit 0 |
| Schema `bun run typecheck`; `bun test --only-failures` | 0 type errors; 97 pass, 0 fail, exit 0 |
| Protocol `bun run typecheck`; `bun test --only-failures` | 0 type errors; 17 pass, 0 fail, exit 0 |
| Client `bun run typecheck`; `bun test --timeout 30000 --only-failures` | 0 type errors; 293 pass, 0 fail, exit 0 |
| `bunx oxlint` on changed source/tests | exit 0 |
| `bunx prettier --check` on changed files | exit 0 |
| `git diff --check` | exit 0 |
| `validate-traceability.py` | structurally valid, exit 0 |
| Supplementary full AI package suite (`bun test --timeout 30000 --only-failures`) | 2,393 pass, 29 skip, 0 fail, exit 0 |
| Supplementary full core package suite (`bun run script/test.ts`) | 8,187 pass, 34 skip, 2 fail; failures are untouched macOS `/bin/bash` shell-syntax fixtures (`tool-shell.test.ts` wait/process substitution and `compound-parity.test.ts` bash-3 compound syntax), not S1 paths |

Evidence logs and command strings are in `Path(tempfile.gettempdir())/opencode-016-s1-run`.

## Unresolved and applicability limits

- Independent S1 review T029 is pending; no Analyze or runtime PASS is inferred.
- S1 does not claim end-to-end TEL-BL-01 acceptance. Standalone adapter tests do not prove runner attachment, first-send/settlement independence, attempt-local Splash observation isolation, dispatch freshness or held MLX readiness.
- S5 remains responsible for runner attachment (T072/T075), actual dispatch freshness/recovery, telemetry settlement and held MLX readiness.
- S4 remains responsible for compaction publication, durable representation and reducer/replay validation.
- S2 packaged TLS, native WSS, MCP/npm connector evidence and S3/S6 behavior are untouched.
- No live-provider inference, credentials, user configuration or database migration was used.
- Hook check: `.specify/extensions.yml` does not exist, so no `before_implement`/`after_implement` hook is registered. The only Husky hook is `.husky/pre-push`; no commit or push is authorized or performed, so that push hook is not applicable. It would run the broad root `check` and was deliberately not used as a substitute for the focused S1 gates.
- The supplementary full-core run's two shell-syntax failures are untouched ambient macOS `/bin/bash` fixture failures, not S1 production or test changes. They are recorded rather than waived as an S1 pass.
- Production surface retained: existing `RequestExecutor`, route client `complete` seam, `CurrentTimeout`/middleware clearing, selected-native `includeRaw`, generic media/status handling, U request `http.timeout` shape.
- Production surface avoided: second body watchdog, transport-level adaptive wrapper, provider-global adaptive state, fetch wrapper solely for `Response.url`, `HttpClientResponse.toWeb` URL inspection, `return_progress`, runtime switching, extra raw public/history traffic, and any commit/push.
