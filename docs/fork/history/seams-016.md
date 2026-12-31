# Historical owner map for feature 016

> This snapshot describes the earlier Electron and Solid implementation, including later maintenance notes. Use the [active map](../seams.md) and [current scope](../contract.md#product-priorities) for new work. “Current” and “accepted” below refer to the recorded revisions.

**Location**: Active maintenance knowledge; relocated from feature 016 on 2026-12-09. Historical source and evidence remain in that feature. Relocation does not change any behavior or acceptance claim.

**Status**: ACTIVE maintenance authority since 2026-12-02. Development integration accepted; residual F04 release gate OPEN.
**Pins**: base `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`; L `75eac78b27f20096e95b832034208aab0882693f`; U `9e65f320a08ceb93528a22d718a4b3504a6a09b5`.
**Reviewed source identities**: final accepted changed-source SHA256 `45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1`; 319 existing paths, one deleted path. Current spec SHA `4489a695a9ae7a8515a4a1c600408631204f3fc7df46b06d47f19acb0d251b71`; ledger SHA `119f2c1503cccc8182934df0f0987e48ebac7c5099abda4249c236cfaecf144c`.
**Implementation state**: S1–S6 implemented and focused-gate accepted; T089 and scoped T097 are accepted. Runtime evidence is recorded only for the lanes named in §3. This document does not mark future target seams or unexecuted packaged controls as verified.

This document owns current pins, actual integration owners, APIs, runtime applicability, generated artifacts and changed-seam review triggers. Source-visible locators are not executed behavior; post-edit and packaged-artifact evidence remains separate.

## 1. Integration topology

- **Planning direction**: controlled upstream-first transplant (D-G), not executed.
- **Clean starting point**: target `9e65f320a0`.
- **Original provenance**: `89d58e32b3` (Spec Kit), `e3bf79ba28` (TLS), `f77f69205a` (resilience), `75eac78b27` (telemetry). Preserve full messages and SHA references.
- **Protected local state**: feature 016 documents, index, existing Spec Kit commit at HEAD, `dev`, `origin`, `upstream`, existing rebase branch.
- **AGENTS.md**: the operator-approved root deletion is retained; do not restore, regenerate, relocate or duplicate it. Package-local instructions remain valid.
- **Slices**: S1 transport/telemetry; S2 TLS/admission/Desktop/PTY; S3 config/resource/prompt; S4 compaction; S5 runner/recovery/telemetry; S6 composer/pair/timeline.

## 2. Current owner and API map

### S1 — Transport, executor, telemetry transport

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Ordinary timeout owner | `ai/src/route/executor.ts` | `executeOnce`, `withBodyTimeouts`; header/chunk/total; statuses 101/204/205/304 bypass; 017 FR-054 stalled-unsuccessful-body witness in `ai/test/http-timeout.test.ts` (`withBodyTimeouts` wraps the response before `statusError` consumes the unsuccessful body; production unchanged) | Source-visible; 017 witness executed |
| HTTP preparation/send | `ai/src/route/transport/http.ts` | `jsonRequestParts`, `httpJson.prepare/execute`, configured executor | Source-visible |
| Request options | `ai/src/schema/options.ts`; `core/src/provider.ts`; `model-resolver.ts` | `RequestTimeout`, `timeoutConfig`, family defaults | Source-visible |
| Compatibility fetch | `core/src/aisdk.ts` | `options.fetch` wrapper, AsyncLocalStorage middleware, `throughMiddleware`, `wrapSSE` | Source-visible |
| Selected-native raw | `ai/src/route/client.ts` | `includeRaw` maps selected native frames | Source-visible; raw-frame equivalence unverified |
| MLX | `ai/src/telemetry/mlx.ts`; `core/src/session/runner/step.ts` | Independently supervised attachment; warm-feed attribution; missed-start omission | Focused runner/adapter gates passed |
| Splash | `ai/src/telemetry/splash.ts`; `step.ts` | `createSplashObserver`, `observeFrame` | Source-visible; prefer target raw |

### S2 — TLS, managed admission, Desktop, PTY

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| CLI managed discovery | `cli/src/services/server-connection.ts` | discovered/ensure, `requiredTlsCaMode` | Source-visible |
| Executable flags | `cli/script/build.ts`, `cli/src/node/target.ts` | No inherited unconditional system-CA flag | Final native Bun/SEA matrices passed |
| Desktop early probe | `desktop/src/main/index.ts`, `desktop/src/main/service/background-service.ts` | Checked acquisition; no early credential authority; obsolete sidecar-probe.ts removed | Focused gates and packaged adoption/refusal passed |
| Shared probe/decision | `client/src/service-probe.ts` | `probeResult`, `decide`, `same`, `sameOwner`, `sameObservedRegistration`, `policyRefusal`, `interpretCompletedProbe` (017: single stale/refused/current interpretation of completed evidence vs fresh reread), `headers` | Source-visible; 017 both-client G6 matrix executed with actual spawn/signal/PTY counts |
| Promise/Effect ensure | `client/src/promise/service.ts`, `client/src/effect/service.ts` | `discover`, `ensure`, `stop`, contender pool; both consume `interpretCompletedProbe` (discover absence shortcuts and runtime timeout-reset/delay stay local; later lifecycle rereads, Effect `incumbent` and `stopChecked` unchanged) | Source-visible; owner-qualified replacement required |
| Desktop lifecycle | `desktop/src/main/service/background-service.ts`, `background-service-machine.ts`, `sidecar-credentials.ts` | `ApplicationLifecycle`, `Shutdown`, deny/revoke/SidecarChanged | Source-visible |
| Electron hooks | `desktop/src/main/windows/security.ts` | `onBeforeRequest`, `onBeforeSendHeaders` | Compiled; deterministic hook tests and packaged loopback renderer path pass; packaged HTTPS/WS(S) denial/injection unverified |
| PTY | `client/src/solid/pty.ts` | originating admission, ticket/post-ticket, send guard | Compiled; deterministic keeper gates pass; packaged CLI PTY exercised; packaged Desktop renderer attachment unverified |
| Home / Settings CA badge context | `app/src/home/model.ts`, `home/projects/landing.tsx` (`EmptyProjects`), `home/projects/start.ts`, `shell/state/layout.tsx`, `settings/surface.tsx`, `shell/titlebar/titlebar.tsx` | Both mutually exclusive Home layouts publish their resolved key via `layout.home.setFocused` and clear on unmount; project start fallback is transient; Settings captures before navigation and preserves explicit null; exact identity health lookup; no new probes | H5-02 reproduced and corrected scoped source/keeper evidence; current value-signal API differs from historical accessor proposal; packaged/runtime parity not newly qualified |

### S3 — Configuration, resource coordination, prompt

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Public SDK host | `sdk/src/internal/host.ts` | `create` for Promise/Effect | Source-visible |
| Route replacements | `server/src/routes.ts` | standard/profile replacements before host build | Source-visible |
| Location services | `core/src/location-services.ts`, `instance.ts`, `sdk/src/internal/instances.ts` | `LocationServiceMap`, `Instance.layer`, host map | Source-visible |
| Workerd profile | `server/src/workerd.ts` | inline config, no local writable filesystem | Source-visible |
| Config discovery/reload | `core/src/config.ts` | `reloadUnlocked`, serialized reload, debounced `requestReload`, `Config.update` | Source-visible; publication boundary required |
| Coordination locals | `core/src/effect/resource-coordination.ts`, `session/generation-admission.ts`, `config/fallback-runtime-intent.ts` | borrow identity, reservation/lease, staged intent | Compiled; focused dual-host/private-instance/coordination gates pass |
| Fallback observation | `core/src/config/fallback.ts` (`observeRuntime`/`RecoveryObservation`, 017 Opp 1) | effective `selection`, per-execution `isCurrent`, `preparationKey`; consumed by `session/runner/llm.ts` | Compiled; Config-owner + runner/SDK/handoff gates executed (017 G1/G2) |
| Prompt lifetime | `core/src/session/session.ts`, `inbox.ts`, `server/src/handlers/session.ts` | V2 prompt data response, wake, `resume:false` | Compiled; focused V2 accepted-lifetime gates pass |

### S4 — Compaction

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Durable transaction/replay | `core/src/bus.ts` | `publishAll` same-aggregate tuples, contiguous sequences, projectors in order, individual replay | Source-visible |
| Writer/terminal | `core/src/session/compaction.ts` | Durable candidate; Ended checkpointMetadata; atomic Ended/Published pair | S4/S5 focused gates passed |
| Projection | `core/src/session/projector.ts`, `core/src/session/compaction-identity.ts` | Exact pair; Published epoch; durable registry independent of event persistence | Publication/deletion/reopen controls passed |
| History | `core/src/session/history.ts` | Strict raw-marker eligibility; legacy evidence and native model compatibility | History/replay controls passed |
| Client projection | `client/src/solid/data.ts` | Exact preparation/publication; unproven historical completion refresh | Client compaction controls passed |
| Fork | `core/src/session/projector.ts` | Eligible child-copy set; remapped identities; reserved-ID guard | Fork controls passed |
| Schema | `schema/src/session-event.ts` | Ended/Published durable events; L row markers | Source-visible |
| Generated/client contract | `protocol`, `client` generators | source/generated agreement | Generator evidence required |

### S5 — Runner, recovery, telemetry

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Inbox/Position | `core/src/session/runner/index.ts`, `session/inbox.ts` | Fresh/Continue/BetweenTurns, plan/boundary, manual InboxDelivered+Started | Source-visible |
| Primary preparation | `core/src/session/runner/llm.ts` | refresh context, primary request, retry scheduling | Source-visible |
| Step stream | `core/src/session/runner/step.ts` | `llm.stream` directly, publisher, tool runs | Source-visible |
| Durable publisher | `core/src/session/runner/publish-llm-event.ts` | `settled`, `resulted`, `allCalledToolsHaveResults` (017 Opp 2 affirmative durable-result fact), `toolFacts` (retained compatibility), repair, `finish`, LiveToolMetadata | Source-visible; 017 publisher + recovery-veto gates executed |
| Lazy route/sender | `ai/src/route/executor.ts`, `ai/src/route/transport/http.ts`, `util/src/effect/app-node-platform.ts`, `core/src/effect/app-node-platform.ts` | Actual configured/injected/certificate fetch acceptance; no inherited generation credit | Selected-sender controls passed |
| SDK compatibility | `core/src/aisdk.ts` | ALS context, `doStream`, supplied fetch | Source-visible; arbitrary SDK may bypass |
| Native WS | `core/src/session/model-transport.ts`, `ai/src/route/transport/websocket.ts` | queue/handshake/send, delivery facts, frame sender | Compiled; focused sender/WS fallback and ambiguity gates pass; direct provider reachability unverified |
| Attempt telemetry | `core/src/session/runner/telemetry.ts`, `step.ts`, schema, app owner | active-decode estimate, event, selectors; single accepted-decode authority = accepted `decode` measurement in `step.ts` (017 Opp 4; no duplicate acceptance flag) | Compiled; focused attempt/app reader gates pass; packaged runtime unverified |

### S6 — Composer/model pair/timeline

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Exchange rules | `app/src/session/composer/selection.ts`, `app/src/composer/selection.ts` | Action-scoped pair exchange; D-M owner-local failure | Actual owner controls passed |
| Target composer | `app/src/composer/selection.ts`, `app/src/providers/models/selection.tsx` | Exact resolved speed target; draft/session variant owner | Final picker/browser/component controls passed |
| Persistence | `app/src/providers/models/fallback-update.ts`, `selection.tsx` | owner-local serializer, primary/fallback owners | Source-visible |
| Telemetry owner | `app/src/session/telemetry.ts` | `createTelemetryOwner`, selectors | Source-visible |
| Timelines | `app/src/session/timeline/*`, `session-ui/src/timeline/*` | both timeline implementations | Compiled; Session UI projection/mobile and App composer component/E2E gates pass |
| Final metadata | `session-ui/src/timeline/*row.tsx` | hover latest success, Copy/duration/touch | Compiled; component gates pass; packaged pointer/touch interaction unverified |

### External-directory approval (independent of S1–S6)

| Seam | Current owner | API / fact | Confidence |
| --- | --- | --- | --- |
| Agent defaults and exceptions | `schema/src/agent.ts`, `core/src/agent.ts`, `core/src/plugin/agent.ts`, `core/src/plugin/plan.ts` | `Info.default` sets external `ask` after wildcard allow; runtime initialization adds managed shell/tool output, temp and config globs; Explore reapplies these after its deny/ask policy; Plan allows its own plan directory | K-PERM-01; focused policy tests executed |
| Actual access and permission authority | `core/src/file-access.ts`, `file-write.ts`, `permission.ts`, `permission/policy.ts`, `config/plugin/agent.ts`, `shell/permissions.ts` | Native Location/worktree resolution, external authorization before edit/read, ordered last-match-wins rules and saved approval fallback; shell checks recognized directory accesses. Lexical paths/symlink behavior and arbitrary subprocess effects are not OS containment | Existing native tool controls executed; packaged UI/runtime not newly qualified |

## 3. Runtime and artifact applicability

| Lane | Applies to | Evidence state |
| --- | --- | --- |
| Deterministic TypeScript tests | All changed owners | Executed on the final snapshot; see convergence evidence |
| Bun source runtime | CLI, server, SDK, AI | Final focused gates executed; generated agreement verified |
| Node SEA | TLS/CLI packaged entry | Final SEA artifact built and native matrix passed |
| Bun compiled/SEA | Packaged executable | Final Bun artifact built and native matrix passed |
| Electron Desktop | Managed probe, hooks, PTY, packaged app | Final dev package launched; matching/opposite/unknown adoption, reconnect, denied replacement and packaged CLI PTY exercised; Electron HTTPS/WS(S) and Desktop renderer PTY attachment unverified |
| Native HTTP | Provider/RequestExecutor | Post-edit acceptance |
| Native WSS | `model-transport`/WebSocket constructor | Post-edit acceptance |
| Custom SDK/mTLS | `aisdk.ts` supplied fetch/cert | Distinct; arbitrary SDK sender unproven |
| MLX feed | configured executor | Deterministic only; runtime unverified |
| MCP | StreamableHTTP/OAuth/stdio | Distinct; actual connector evidence required |
| npm | Arborist/Pacote | Distinct; actual connector evidence required |
| Generators | `protocol`, `client` | Two-generation content/file-set check required |

No lane above is discharged by ordinary HTTPS success.

## 4. Generated artifacts

- `packages/protocol`: authoritative OpenAPI/schema generator; `check:generated`.
- `packages/client`: generated Promise/Effect clients; `check:generated`.
- `packages/schema`: durable event definitions and manifest.
- Generated changes belong to the slice that changes the authoritative source; no hand reconstruction.
- `semanticStatus:reviewed` is navigation, not equivalence proof.

## 5. Source archive references

The historical contract remains in the pinned feature directories, not copied into this document:

| Feature | Path |
| --- | --- |
| 001 | `specs/001-composer-model-pair/` |
| 002 | `specs/002-splash-telemetry/` |
| 003 | `specs/003-safe-global-config-update/` |
| 004 | `specs/004-prompt-async-scope-lifetime/` |
| 005 | `specs/005-live-fallback-recovery/` |
| 006 | `specs/006-provider-stream-liveness/` |
| 007 | `specs/007-splash-adaptive-sse-timeout/` |
| 008 | `specs/008-compaction-publication/` |
| 009 | `specs/009-v2-fork-migration/` |
| 010 | `specs/010-dual-model-composer-ux/` |
| 011 | `specs/011-restore-config-integrity/` |
| 012 | `specs/012-session-resilience-parity/` |
| 013 | `specs/013-fix-tls-ca-badge/` |
| 014 | `specs/014-composer-generation-telemetry/` |
| 015 | `specs/015-tls-trust-policy-hardening/` |
| 016 | `specs/016-upstream-contract-preservation/` (historical migration evidence after activation) |

Original commit messages: `89d58e32b38ca82170b69c50bf1fe6554f85ace3` (Spec Kit), `e3bf79ba280bf373980f271204eae8e1694dcfb0` (TLS), `f77f69205ac2945ec27a0be196137c2671ab2318` (resilience), `75eac78b27f20096e95b832034208aab0882693f` (telemetry). Archived review inputs: `specs/016-upstream-contract-preservation/audit/review-inputs.md`.

## 6. Changed-seam review triggers

Require targeted architecture review when a change touches:

1. Authority: generation/admission, publication, deletion, model-pair ownership, host resource identity.
2. Actual send boundaries: Step entry/compile/`doStream` vs selected sender; middleware recursion; injected fetch; WS fallback.
3. Async lifetime: operation scope, borrow lifetime, request closure, ticket/post-ticket/upgrade/frame.
4. Durable formats: event payload, row markers, replay/fork semantics, generated contracts.
5. Runtime trust: CA policy, managed probe, Electron hooks, native WSS/HTTP, MCP/npm, packaged artifact.
6. Measurement semantics: attempt lifecycle, terminal timing, readiness, prefill/decode, final metadata.
7. Test/semantic equivalence: changed fixture, renamed suite, migrated assertion, zero selected tests.

Ordinary unchanged-owner updates may reuse demonstrated evidence and run affected keepers. Do not repeat the 120-document census. Do not promise conflict-free arbitrary rebases.

## 7. Residual runtime and evidence boundaries

| Item | Current disposition |
| --- | --- |
| Compaction removal record | Implemented; deletion/reopen/log-on/off keepers pass. |
| Old retained-range evidence | Genuine legacy is preserved; unprovable old-log evidence is reported as a limitation and never reconstructed. |
| Actual sender per supported package | HTTP/native WS selected-sender keepers pass; arbitrary SDK transports outside the supplied sender remain unproven by design. |
| Config publication boundary | Implemented; transactional/publication keepers pass. |
| Splash raw equivalence | Opt-in native raw path retained; no universal equivalence claim. |
| Lab fixture mapping | Current Lab identities and both timelines pass their component/keeper gates. |
| Packaged Electron HTTPS/WS(S) hooks | Unexecuted: packaged dev disables remote debugging and macOS automation/AX permission is absent. |
| Packaged Desktop renderer PTY attachment/denial/recovery | Unexecuted for the same automation boundary; packaged CLI PTY capability alone is not a Desktop attachment claim. |

These are bounded evidence boundaries. Unchanged-owner updates may reuse demonstrated evidence and run affected keepers; changed seams require the targeted review in §6.


## 8. Active integration screening

Use the accepted source snapshot as the initial maintenance baseline.

For each subsequent upstream target:
1. Inventory upstream changes against the active pins.
2. Identify affected contract owners and generated/runtime boundaries.
3. Reuse applicable existing evidence for unchanged owners.
4. Inspect changed seams and preserve their decisive assertions.
5. Transplant only required fork behavior into current upstream owners.
6. Run affected keepers and applicable build/generated gates.
7. Independently accept changed boundaries and update pins/evidence.

Do not repeat the full 001–016 historical census by default.
Expand review only for actual changed contracts or insufficient evidence.

Residual F04 is not an ordinary integration blocker under the
approved development scope, but remains a mandatory release gate.
Never report it as a passed packaged runtime lane.
