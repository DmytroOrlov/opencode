# Source Ownership and Migration Map

**Feature**: 016
**Purpose**: Compact structured owner map for Plan, Tasks, Analyze and the durable maintenance contract. It records the current target owner, the fork contract it carries, its ownership class and intended disposition. It is not a complete file inventory and does not claim compiled behavior.

**Ownership classes**: `U` = entirely upstream-owned machinery; `U+` = upstream machinery with a narrow local policy extension; `L` = necessary isolated local code; `O` = necessary change to volatile orchestration; `R` = retired implementation shape; `C` = approved capability reduction.

**Dispositions**: `Retain` = keep current upstream owner, integrate local behavior; `Adapt` = change existing owner to carry a local contract; `Retain-local` = keep a fork-only module and adapt its wiring; `Add` = new file only if the existing owner cannot carry the contract; `Retire` = remove an obsolete local shape after equivalent behavior is preserved.

## S1 — Transport, executor, telemetry transport

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/ai/src/route/executor.ts` | Ordinary timeout policy, body deadlines, status classification, request-scoped options | U+ | Adapt | Keep `executeOnce` and `withBodyTimeouts`; select adaptive read policy at the existing body-read owner; one watchdog per pending read. |
| `packages/ai/src/route/executor-service.ts` | `rootCause`, `httpError`, `responseStream`, `responseBytes`, `responseText` | U | Retain | Do not restore these exports to `executor.ts`. |
| `packages/ai/src/route/transport/http.ts` | HTTP transport, adaptive endpoint/origin validation, diagnostics | U+ | Adapt | Preserve actual reader cancellation and retryable `TransportError`; no second transport or stacked watchdog. |
| `packages/ai/src/schema/options.ts` | `RequestTimeout`, `timeoutConfig`, default constants | U | Retain | Keep explicit total semantics; no default total. |
| `packages/core/src/provider.ts` | Timeout defaults/family selection | U | Retain | Preserve explicit settings, header/chunk defaults, family behavior; no unverified global 150k claim. |
| `packages/core/src/model-resolver.ts` | Adaptive chunk distinction, resolved family | U+ | Adapt | Keep `chunk: splashAdaptiveSseTimeout ? undefined : chunkTimeout`. |
| `packages/core/src/aisdk.ts` | AI SDK compatibility path, family, AsyncLocalStorage HTTP context | U+ | Adapt | No double wrapping; compatibility route fixed timing; per-generation acceptance in existing request context. |
| `packages/core/src/session/model-request.ts` | `request.http` headers/options, `affinity`, effective route, eligible compaction adaptive policy, awaited request hooks | U+ | Adapt | Merge local HTTP policy fields without losing headers/query/body/encoding/TLS/middleware; primary and eligible native SSE compaction carry the same request-local adaptive policy. |
| `packages/ai/src/telemetry/mlx.ts` | MLX feed, executor/hooks, credential identity, redirect rejection, cancellation | U+ | Adapt | Detach readiness/auth from inference; scoped supervision and opportunistic attribution. |
| `packages/ai/src/telemetry/splash.ts` | Opt-in Splash observation of selected stream | U+ | Retain/adapt | Prefer target `includeRaw`; no extra request/poll/`return_progress`/runtime switch. |
| `packages/ai/src/route/client.ts` | Lazy compile/prepare, selected-native raw frames | U | Retain | Raw path is used conditionally for Splash. |
| Old fixed transport timeout wrapper | Historical fixed/deadline wrapper | R | Retire | The target `RequestExecutor` owns ordinary header/chunk/total timing. |
| Old permanent `observeFrame`-style Splash seam | Historical raw hook | R | Retire if target raw frames are equivalent | Compare payload shape, ordering, progress and terminal recognition first. |

## S2 — TLS, managed admission, Desktop, PTY

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/cli/src/services/server-connection.ts` | Managed discovery/adoption/reuse policy | U+ | Adapt | Preserve refusal vs absence; owner-bound replacement. |
| `packages/cli/src/services/standalone.ts` | Standalone child policy/propagation | U | Retain | Preserve verified selection and exact args. |
| `packages/cli/script/build.ts`, `packages/cli/src/node/target.ts` | Executable target flags | U | Adapt | Remove inherited unconditional `--use-system-ca`; retain unrelated required flags. |
| `packages/server/src/server-info.ts` | Optional attestation, managed vs embedded | U+ | Adapt | Read current evidence at response construction. |
| `packages/desktop/src/main/index.ts` | Early sidecar probe invocation | U | Retain | Probe is candidate-only; no credential/ready publication. |
| `packages/desktop/src/main/service/sidecar-probe.ts` | Early probe result | U | Retain/adapt | Feed checked acquisition; no implicit readiness. |
| `packages/client/src/service-probe.ts` | Shared authenticated service evidence/decision | U+ | Adapt | Policy before version replacement; no redirects; refusal vs absence distinct. |
| `packages/client/src/promise/service.ts`, `packages/client/src/effect/service.ts` | Ensure/discover/stop | U+ | Adapt | Checked owner before automatic replacement; explicit stop independent. |
| `packages/desktop/src/main/service/background-service.ts` | Desktop sidecar lifecycle/admission | U+ | Adapt | Integrate into upstream `ApplicationLifecycle`/`Shutdown`; preserve keep-running/relaunch/update handoff. |
| `packages/desktop/src/main/service/background-service-machine.ts` | State machine, denial publication | U+ | Adapt | Keep synchronous `SidecarCredentials.deny` → ordered `SidecarChanged`. |
| `packages/desktop/src/main/service/sidecar-credentials.ts` | Credential revocation | U+ | Retain/adapt | Revoke synchronously at denial boundary. |
| `packages/desktop/src/main/windows/security.ts` | Electron request hooks | U+ | Adapt | Retain `onBeforeSendHeaders` and add/keep `onBeforeRequest`; both checks. |
| `packages/client/src/solid/pty.ts` | Persistent PTY client authority | U+ | Adapt | Capture SDK/attachment before async prep; ticket/post-ticket/handshake/frame guards; originating generation. |
| App SDK/client admission owners | Generation-qualified dispatch, health/badge | U+ | Adapt | Preserve independent unmarked requests and current health owner. |
| `packages/app/src/runtime/server/*` | Admission consumption, health identity, CA badge | U | Retain | No second health owner; OD-1 option A boundary. |
| `packages/sdk/test/tls-ca-attestation.test.ts` | Embedded/controlled attestation distinction | U | Retain | Preserve optional mode behavior. |
| Old unconditional system-CA build default | Historical executable flag | R | Retire | Bundled remains selector-free default. |

## S3 — Configuration, resource coordination, prompt lifetime

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/sdk/src/internal/host.ts` | Public SDK entry | U | Retain | Both Promise and Effect enter here. |
| `packages/core/src/effect/app-node-builder.ts` | Host bindings/replacements | U | Retain | Use `Instance.node.replace` + `LocationServiceMap`; no former SDK callback. |
| `packages/core/src/location-services.ts` | Shared Stage-1 host context, private/default scopes | U | Retain | Resolve effective Global/FSUtil after overrides. |
| `packages/server/src/routes.ts` | Standard/profile replacements before host build | U+ | Adapt | One route-build step borrows the coordination pair. |
| `packages/server/src/workerd.ts` | Inline/read-only profile | U | Retain | Do not assume a writable stable config identity; no mutable substitute. |
| `packages/core/src/instance.ts` | `LayerNode.compileChild` host/replacements | U | Retain | Preserve host context. |
| `packages/sdk/src/internal/instances.ts` | Global/private instance construction | U | Retain | Use host `LocationServiceMap`; no parallel node. |
| `packages/core/src/effect/resource-coordination.ts` | Resource identity/borrow lifetime | L | Retain-local | Must outlive dependent sessions/requests/instances. |
| `packages/core/src/session/generation-admission.ts` | Process-wide gate, reservation/lease/fairness | L | Retain-local | One effective gate; no per-graph gate. |
| `packages/core/src/config/fallback-runtime-intent.ts` | Revisioned non-durable intent | L | Retain-local | Stage after validation before exclusive gate. |
| `packages/core/src/config.ts` | Discovery/watcher/reload; order reservation, sparse commit, outcomes | U+ | Adapt | Keep upstream reload owner; `Config.update` reserves, validates, stages, patches latest, renames and completes via reload/revision-aware reconciliation. |
| `packages/core/src/session/execution.ts` | Protected admission, move/reload handoff | O | Adapt | Current runner `Position`; outer interruptibility restore. |
| `packages/core/src/session/run-coordinator` | Shared admission through terminal settlement | U+ | Retain/adapt | No early release. |
| `packages/server/src/handlers/config.ts` | Endpoint failure mapping | U+ | Adapt | Preserve declared `ConfigUpdateFailure` codes; no `Effect.orDie` loss. |
| `packages/protocol/src/groups/config.ts` | Declared HTTP 500 contract | U+ | Retain | Constructor-backed `TaggedError`; generated clients. |
| Old eager per-build coordination construction | Historical eager graph values | R | Retire | Borrow only the two contract-bearing values in the effective host. |
| Old SDK replacements callback | Historical graph glue | R | Retire | Use `LocationServiceMap`/`Instance.node.replace`. |
| Old detached prompt supervisor | Historical prompt owner | R | Retire | Keep V2 acceptance/wake and coordinator lifetime. |

## S4 — Compaction publication

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/core/src/bus.ts` | `publishAll` same-aggregate durable transaction, sequence, projector order, individual replay | U | Retain | Keep upstream implementation untouched. |
| `packages/core/src/session/compaction.ts` | Candidate identity, summary/native evidence, exact `Ended`/`Published` writer, eligible native SSE request | U+ | Adapt | One `publishAll` tuple batch; durable payload evidence; `Published` authority. |
| `packages/core/src/session/projector.ts` | Transactional projection/replay; `Ended` completion, `Published` authority, deletion guard | U+ | Adapt | Whole-batch rollback; no precommit notification/epoch; log-independent removal. |
| `packages/core/src/session/history.ts` | One eligibility meaning; cutoff and retained-range replay | U+ | Adapt | All markers absent for legacy; complete published pair for fork format; no uncertain cutoff. |
| `packages/client/src/solid/data.ts` | Client event projection | U+ | Adapt | Exact-row pending `Ended`; `Published` authority; genuine legacy behavior. |
| `packages/core/src/session/compaction-background.ts` | Background precomputation | U | Retain | Speculative/incomplete never authoritative. |
| `packages/core/src/session/compaction-subagents.ts` | Subagent checkpoint content | U | Retain | Checkpoint content, not publication authority. |
| Session deletion/fork owners | Durable deletion evidence, destination remap, child-copy cutoff | U+ | Adapt | All resurrection guards; keepID must belong to the eligible copied set. |
| Session event/schema owners | Event manifest, durable payload evidence | U+ | Adapt | Additive payload using the authoritative schema; no whole-envelope change. |
| V1 physical synthetic user/assistant/part compaction representation | Historical pair shape | R | Retire | The logical pair is one compaction row; no separate physical summary row. |
| Per-token publication/removal consistency loop | Historical shape | R | Retire | Keep rare bounded reconciliation. |

## S5 — Runner, recovery, telemetry

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/core/src/session/runner/index.ts` | `Position`, boundary semantics | U | Retain | Fresh/Continue/BetweenTurns; no historical args. |
| `packages/core/src/session/inbox.ts` | `plan`/`boundary`, control/steer precedence | U | Retain | Preserve move/reload continuation; manual InboxDelivered+Started batch. |
| `packages/core/src/session/runner/llm.ts` | Retry scheduling, recovery decision, context/primary preparation | O | Adapt | Separate recovery; re-resolve after backoff/prep/dispatch. |
| `packages/core/src/session/runner/step.ts` | Physical attempt, selected-sender acceptance, tool safety | O | Adapt | Actual dispatch attribution; cancellation/blocked/unsafe guards. |
| `packages/core/src/session/runner/publish-llm-event.ts` | `finish`, `LiveToolMetadata`, durable result/repair | O | Adapt | No `step-finish` restoration/double-finalize; settled vs resulted. |
| `packages/ai/src/route/client.ts` / `executor.ts` / `transport/http.ts` | Preparation then actual HTTP sender | U+ | Adapt | Acceptance after last awaited hook/body conversion; injected fetch and middleware recursion scoped. |
| `packages/core/src/aisdk.ts` | Compatibility SDK preparation/`doStream`/fetch wrapper | U+ | Adapt | Existing AsyncLocalStorage context; no claimed interception outside supplied fetch. |
| `packages/core/src/session/model-transport.ts` | Native WS queue/handshake/send, delivery facts | U+ | Adapt | `not-sent` vs ambiguous; one generation through fallback; revalidate replacement HTTP. |
| Local attempt/telemetry owner | Attempt lifecycle, normalized telemetry | L | Retain-local | One session event path; stale suppression; no durable Step field. |
| Provider adapters | MLX/Splash data | L | Retain | Peer adapters; no provider-specific UI pipeline; readiness detached. |
| Old runner force/continuation/drain argument architecture | Historical runner shape | R | Retire | Preserve the behavioral guarantees in the current owners. |
| Telemetry in the durable Step publisher | Historical tempting shape | R | Retire | Keep observational publication outside durable Step facts. |

## S6 — Composer, model pair, timeline

| Owner | Contract carried | Class | Disposition | Notes |
| --- | --- | --- | --- | --- |
| `packages/app/src/composer/selection.ts` | Model-pair exchange driver and pure rules | O | Adapt | Retain one action-scoped exchange; no global queue. |
| `packages/app/src/session/composer/selection.ts` | Session composer selection resolution | U | Retain | Small target owner; do not restore L's full composer file shape. |
| `packages/app/src/providers/models/fallback-update.ts` | Fallback persistence ordering | U+ | Adapt | Owner-local serialization; late results cannot overwrite newer intent. |
| `packages/app/src/providers/models/selection.tsx` | Selection UI/owners | U+ | Adapt | Preserve per-session primary/global fallback; no primary-save failure cross-owner restore. |
| `packages/app/src/session/telemetry.ts::createTelemetryOwner` | Session-scoped telemetry state | L | Retain-local | One owner; browser memory; epoch reset. |
| `packages/app/src/session/timeline/telemetry.ts` | Timeline telemetry | U+ | Adapt | Both timelines consume same state. |
| `packages/session-ui/src/timeline/generation-telemetry.ts` | Normalized presentation | U+ | Adapt | One compact slot; no permanent row; Working retained. |
| Lab fixtures | Composer/timeline coverage | U | Adapt | Semantic matching, not rename-only. |
| L `recordFailure`/payload matcher/workspace observation/compensation settlement | Primary-save-triggered exchange restore | C | Retire only that trigger | Direct owner rollback, proven fallback-precommit compensation, reconciliation and C/B remain. |
| Duplicate live rate beside Working | Optional secondary consumer | C | Retire | Working itself remains. |
| Optional completed-header rate | Redundant presentation | C | Retire | Hover/Copy/duration/touch remain. |

## Cross-cutting

| Owner | Contract carried | Class | Disposition |
| --- | --- | --- | --- |
| `AGENTS.md` | Root governance deletion retained by operator decision; package-local instructions remain | U+ | Preserve deletion; no restore, regeneration, relocation or duplication |
| `packages/protocol` generated OpenAPI | Public schema agreement | U | Generate |
| `packages/client` generated Promise/Effect | Generated client agreement | U | Generate |
| Package test scripts | Current runner contract | U | Reconcile per package |
| `specs/016...` artifacts | Traceability/evidence | L | Preserve; feature 016 remains historical migration evidence |
| `maintenance/fork-contract.md`, `fork-keepers.md`, `fork-seams.md` | Ongoing maintenance contract | L | Draft in feature 016; activate after final Convergence |
