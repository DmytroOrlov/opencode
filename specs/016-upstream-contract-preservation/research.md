# Phase 0 Research — Contract-Preserving Upstream Integration

**Feature**: 016
**Pinned base**: `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`
**Pinned local**: `75eac78b27f20096e95b832034208aab0882693f`
**Pinned target**: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
**Date**: 2026-12-01

This research consolidates independently verified architecture evidence supplied with the planning request. It does not repeat repository-wide discovery, execute integration, or claim compiled/tested behavior. The independent inventory contains 5,398 selected source blobs, 3,913 test-related paths, and 511 distinct historical FR/NR/SC identifiers (512 indexed occurrences (511 actual definitions plus one reaffirmation)). Test-inventory paths are not test-case counts or assertion-survival evidence.

## A. Evidence status and integration shape

| Item | Status |
| --- | --- |
| Base/target ancestry and local commit identity | Verified against committed objects. |
| 852 upstream commits, 147 intersecting paths, 52 overlapping-range/insertion-boundary paths | Static migration-risk indicators, not Git conflict counts. |
| Selected local/base/target source snapshots | Verified and available as planning evidence. |
| Import/symbol map | Bounded; not a repository-wide dependency proof. |
| Compiled/tested target integration | Not established. |
| Runtime/artifact validation | Not performed in Plan. |
| Historical assertion survival | Not established; Tasks/Analyze inventory required. |

**Decision — behavior-first ownership.** Use the current upstream owner wherever it can preserve the same observable guarantee. Retain fork-only modules only where they own a contract that upstream does not provide. Do not restore historical file layout, V1 entrypoints, or old service lifecycle.

**Decision — six coherent slices.** S1 transport/executor/telemetry transport; S2 TLS/admission/Desktop/PTY; S3 config/resource coordination/prompt lifetime; S4 compaction publication; S5 runner/recovery/telemetry; S6 composer/model-pair/timeline. Dependencies: S1→S2/S5, S3→S5, S4→S5, S5→S6.

## B. S1 — AI transport, executor and provider telemetry transport

### Verified target facts

`packages/ai/src/route/executor.ts::executeOnce` reads the clock, normalizes `RequestTimeout` with `timeoutConfig`, computes header deadline as the minimum of header and explicit total budget, executes the configured HTTP client or middleware, applies body chunk/total deadlines, and classifies provider HTTP status. `withBodyTimeouts` uses `raw.stream`, `Stream.timeoutOrElse`, an independent absolute total deadline, `Stream.interruptWhen`, and `Stream.toReadableStreamEffect`. Statuses 101, 204, 205, and 304 bypass body wrapping. The executor supports stream, text, JSON, and formData consumers. `RequestExecutor.withTimeout` supplies `CurrentTimeout`; execution clears `CurrentMiddleware` and `CurrentTimeout` so nested requests do not inherit outer scoped options accidentally. `executor-service.ts` owns `rootCause`, `httpError`, `responseStream`, `responseBytes`, and `responseText`.

`packages/core/src/provider.ts::timeouts(settings, family?)` lets explicit valid settings win; header default is 300,000 ms except gemini/deepseek families at 600,000 ms; generic chunk default is 900,000 ms; whole-request timeout has no default. Local adaptive eligibility requires `splashAdaptiveSseTimeout === true` and no explicitly decoded chunk timeout. `model-resolver.ts` deliberately passes `chunk: splashAdaptiveSseTimeout ? undefined : chunkTimeout` so the ordinary 900,000 ms default does not disable adaptation. `aisdk.ts` passes `model.family`. `session/model-request.ts` uses `request.http?.headers`, `request.http` options, and `affinity`, not historical top-level headers or `promptCacheKey`. Local adaptive endpoint derives from the effective route after the model.request hook.

### Decisions

- **Keep executor ownership of ordinary timeout policy.** Adaptive and observational policy is a request-scoped extension selected at the existing `withBodyTimeouts` body-read owner, not a replacement transport and not a stacked watchdog.
- **One idle watchdog per pending read.** Do not install both the generic body wrapper and an SSE-only wrapper with independent idle timers. The executor remains the single owner of header, chunk and explicit total deadlines, including non-SSE consumers and bodyless statuses.
- **Preserve explicit total semantics.** A whole-request deadline is unbounded unless explicitly configured. Read-idle failure and total-deadline expiry remain distinct. Disabled timeout does not disable an independent explicit total.
- **Preserve adaptive Splash exactly.** 300,000 ms initial; five qualifying nonempty reads of at least 100 ms; exclude the longest; multiply the second-largest by ten; clamp 30,000–300,000 ms; fixed for each pending read; per-response; explicit numeric chunk timeout prevents adaptation; `false` disables read-idle; SDK cache identity includes the adaptive option before it is stripped.
- **BL-02/BL-03 approved scope.** Eligible native local-Splash SSE compaction receives the same request-local adaptive policy; non-SSE, remote, explicit-override and hook-supplied summaries do not. Adaptive support is native-eligible-SSE only; arbitrary AI SDK compatibility stays fixed. No second watchdog or custom SDK adaptive implementation.
- **Preserve MLX as a peer adapter, detach readiness.** Use the configured executor and executor-wide/scoped/prepared-request hooks, injected transports, redirect rejection, actual cancellation, and feed reuse keyed by identical transport and credential identity. Preserve `RequestInit` while disabling Bun's request timeout for the long-lived feed. Independently supervise feed auth/readiness with bounded cleanup; never block first send or settlement; omit native metrics if the start boundary was missed.
- **Preserve Splash observation.** It observes the already-selected raw stream, remains opt-in, does not add `return_progress`, does not add a request/poll, and does not force a runtime. Prefer the target `includeRaw` path when payload/order/recognition are equivalent.
- **BL-01 approved default amendment.** Preserve 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family headers, explicit numeric/false precedence and no implicit total. Do not restore the historical 150,000 ms default.

### Rejected alternatives

- A second SSE-only transport with its own idle watchdog.
- A generation-wide elapsed-time limit.
- Replacing the generic body wrapper.
- Reconstructing provider telemetry endpoints separately from dispatch.
- Rewriting MLX to share Splash's implementation shape.
- Treating the 900,000 ms generic chunk default as the adaptive ceiling.

### Evidence gaps

- Exact first executable body-read policy edit in the target executor for adaptive per-read policy.
- Exact compaction-to-transport propagation seam for eligible native local-Splash SSE requests.
- Raw-frame equivalence for the relevant native OpenAI Chat stream; otherwise the smallest observational hook.
- No compiled/tested target behavior yet.

## C. S2 — TLS verification, managed admission, Desktop and PTY

### Verified target facts

Key owners are `packages/cli/src/services/server-connection.ts`, `standalone.ts`, `packages/server/src/server-info.ts`, `packages/desktop/src/main/service/{background-service.ts,background-service-machine.ts,sidecar-credentials.ts}`, `packages/desktop/src/main/windows/security.ts`, `packages/client/src/solid/pty.ts`, and App SDK/client admission/health owners. Upstream `BackgroundService` depends on `ApplicationLifecycle` and `Shutdown`, registers service-stop behavior, and respects `getKeepServiceRunning`. Local `BackgroundService` supplies a deny callback that synchronously calls `SidecarCredentials.deny(denial)` and then broadcasts `SidecarChanged` when ready. `windows/security.ts` has `onBeforeSendHeaders`; the fork additionally requires `onBeforeRequest`. Both are required because the second rechecks authority after admission can change between callbacks.

### Decisions

- **Retain the local verified trust core** (bootstrap, verifier, attestation, launch policy) and adapt it to the current entrypoints. Remove the inherited unconditional `--use-system-ca` from the relevant target executable flags while retaining unrelated required flags.
- **Retain the local deny callback boundary**: synchronous credential revocation followed by ordered renderer publication.
- **Integrate into upstream BackgroundService lifecycle**: keep `ApplicationLifecycle`/`Shutdown`, keep-running, relaunch, update handoff, and development reuse. Do not restore the old service lifecycle.
- **Guard the fast probe.** The Desktop early probe (`main/index.ts` → `sidecar-probe.ts` → client discover → `service-probe.ts::probeResult`) is candidate-only. Extend the shared authenticated evidence/decision for both Promise and Effect clients; do not publish credentials or ready authority before checked acquisition; do not follow redirects; keep refusal versus absence distinct.
- **Bind replacement to the checked owner.** Automatic replacement must prove the checked registration still identifies the owner before PTY effects and termination; ordinary stop reselection is not proof. Explicit administrative stop stays independent.
- **Keep both Electron request hooks.** Preserve generation-qualified markers, independent unmarked requests, ticket-authenticated WebSocket semantics, and the PTY frame guard. Preserve the originating SDK generation through queue, ticket, post-ticket, upgrade and frame dispatch.
- **Apply OD-1 option A exactly.** The only narrower behavior is the documented pre-observation interval for already-established sockets. No new admission state machine, transport proxy, or per-frame synchronous IPC.
- **Preserve ServerInfo distinctions** between controlled managed listeners and independently embedded hosts.
- **Keep connector trust lanes distinct.** Native HTTP, native WSS, custom SDK/mTLS, MCP, npm Arborist/Pacote, Bun/SEA and Electron are separate evidence boundaries.

### Rejected alternatives

- Restoring the old background-service lifecycle.
- Removing `onBeforeRequest` because `onBeforeSendHeaders` exists.
- Treating a successful ticket request as authorization for a later upgrade.
- A synchronous per-frame IPC cutoff.
- Using endpoint URL equality instead of generation qualification.

### Evidence gaps

- Actual Electron hook coverage for WS/WSS.
- Packaged Desktop/PTY evidence and the residual pre-observation interval.
- No runtime/artifact validation in Plan.

## D. S3 — Configuration, resource coordination and prompt lifetime

### Verified target facts

`packages/core/src/effect/app-node-builder.ts` binds `Instance.node.replace(instances)` plus replacements through `LocationServiceMap`. Both public SDK entry points use `sdk/src/internal/host.ts::create`; `server/src/routes.ts` applies standard and profile replacements before building the host. `location-services.ts` builds one shared host context in a Stage-1 `globalScope` and supplies it to default and private instances; private/default scopes close before Stage-1 globals. `packages/sdk/src/internal/instances.ts::node` uses `makeGlobalNode` with `Instance.Service`, `layer(options)`, and `deps: [LocationServiceMap.node]`. Private instances use `locations.instances((ref, key, host) => ...)` and `Instance.layer(ref, { plugins, host })`. `instance.ts` uses `LayerNode.compileChild(graph, { host, replacements })`. `server/src/workerd.ts` defines an inline-config profile rather than a normal local writable filesystem configuration.

Local owners `resource-coordination.ts`, `generation-admission.ts`, and `fallback-runtime-intent.ts` do not exist upstream. Local embedded route construction verifies the effective Global/FSUtil authority, calls `FSUtil.identifyConfigResource(fs, global.config)`, and borrows the pair with `ResourceCoordination.borrow(identity.namespace, identity.directoryKey)`. The final replacements inject the verified filesystem, canonical Config directory, admission, and fallback-intent pair. The borrow finalizer must outlive dependent sessions, requests, default instances, and private instances.

Upstream `config.ts` already owns `reloadUnlocked`, serialized reload, the debounced reload stream and integration results. `Config.update` currently performs a layer-local locked direct write of `shell` and schedules `requestReload`. The fork transaction reserves order before validation, stages validated fallback intent before exclusive admission, awaits predecessors, acquires the exclusive lease, applies the sparse patch to the latest document, records commit revision, and uses `reserve/stageValidated/awaitPredecessors/acquireExclusive/recordCommit/clearIfCurrent/retire`. `SessionRunCoordinator` owns shared admission through the whole busy period including terminal settlement. `execution.ts` must adapt to the current runner `Position` without losing protected admission or recursive move/reload handoff.

### Decisions

- **Use the new host context** to borrow and propagate one identity-qualified `ResourceCoordination`/`GenerationAdmission`/`FallbackRuntimeIntent` pair; do not restore the former SDK-specific replacements callback or eager per-build construction.
- **Prove identity on the actual writer.** Resolve effective Global and FSUtil after overrides; path text alone is not resource identity.
- **Retain the local coordination services** and their resource identity proof; bind the same values to Config and Execution and keep the borrow alive.
- **Retain the config transaction** and ordering boundaries; adapt `Config.update` to upstream discovery/watcher/integration/publication owners and an attributable completion path.
- **Preserve operation-local prompt scope** and outer interruptibility restoration; keep V2 acceptance/wake and coordinator lifetime.
- **Do not assume every profile is mutable.** workerd/inline/read-only profiles preserve their behavior and do not silently create a mutable isolated config writer.
- **No new coordination service, durable intent, second gate, detached prompt supervisor or legacy graph callback.**

### Rejected alternatives

- Per-graph gates.
- Staging fallback intent behind the exclusive gate.
- Persisting uncommitted intent.
- Restoring the old SDK replacement callback.
- Allowing later profile replacements to bypass a proven Config resource authority.

### Evidence gaps

- Proof that both services are inherited by every relevant child graph.
- Exact target projector/runner `Position` handoff.
- No dual-host runtime evidence yet.

## E. S4 — Durable compaction publication

### Verified target facts

Upstream does not contain the local `SessionEvent.Compaction.Published`. Local `compaction.ts` publishes `Ended` with summary/native evidence and exact candidate/summary identity, then `Published` for the same pair. Local history stores summary, native data, candidateID, summaryID and published state in one compaction row; the pair is a logical publication representation, not two physical message rows. Upstream has substantially changed `projector.ts` event-dispatch paths; `Ended` currently completes a running row and advances the instruction epoch. `Bus.publishAll` accepts durable tuples sharing one aggregate, locks it, allocates contiguous sequences, applies projectors in order, writes sequence and events transactionally, then routes/notifies individual events; replay processes one serialized event. New upstream owners `compaction-background.ts` and `compaction-subagents.ts` introduce `compaction_jobs`-controlled checkpoint content and metadata for outstanding jobs/subagents. L's projector deletion guard queries `EventTable`, while `Bus` defaults to `persist:false`; the existing resurrection fixture enables persistence. L's history predicate accepts a completed row with both IDs absent even when `published:false`, and accepts `published:true` without verifying a complete pair. The Solid reducer completes the latest running candidate on `Ended` without a `Published` authority distinction.

### Decisions

- **Option B retained representation.** Keep the exact `Ended`/`Published` pair; use one `Bus.publishAll` batch for new successful terminal writes; keep `Published` as sole authority and preserve individual delivery/replay.
- **One row, additive durable evidence.** Store summary/native/candidate/summary/published in the one compaction row; put projection-required retained-range/checkpoint evidence in the additive durable `Ended` payload for new writes.
- **Map publication checks into the current transactional projector**, including whole-batch rollback and no precommit notification.
- **Retain upstream background precomputation and subagent checkpoint content**, but not as publication authority.
- **Preserve separate model-visible, pending-work, and current-response projections**, and distinguish client early `Ended` from authority.
- **One eligibility meaning.** Genuine legacy requires all new-format markers absent; fork-format requires a complete published pair; malformed combinations never become authority.
- **Deletion guard independent of the optional event log.** Prefer an existing durable record only when retention/identity are proven; otherwise a narrow compaction-specific removal record. Do not enable global event logging.
- **Fork cutoff limited to the eligible copied set.** `keepID` must belong to the child copy; parent-only/beyond-boundary/unsettled references do not suppress child history.
- **Old evidence follows D-H.** Preserve trusted projections/full legacy checkpoints; use trusted snapshots/exports; never invent missing `keepID` or pre-upgrade deletion history.

### Rejected alternatives

- Deriving publication from summary completion, text, or tail metadata.
- A new terminal event/discriminator/migration subsystem for new writes.
- Treating background/subagent metadata as publication authority.
- Publishing speculative/incomplete summaries.
- Deferring validation to readers.
- Enabling the optional global event log to make deletion evidence work.

### Evidence gaps

- Existing durable record choice for the removal guard.
- Trusted legacy snapshot/export availability for old retained-range evidence.
- Exact generated client/Solid reducer ownership.
- No crash/replay/runtime evidence yet.

## F. S5 — Runner, recovery and physical-attempt telemetry

### Verified target facts

`runner/index.ts` defines `Position = Fresh | Continue | BetweenTurns`; `reach(at, entering, promotable)` distinguishes input/control/steer boundaries; a continued turn does not promote queued next-turn prompts. `session/inbox.ts` introduces pure `plan(pending, reach)` and effectful `boundary(...)`. Manual compaction delivery batches `InboxDelivered` and `Compaction.Started` in `runner/llm.ts`. `runner/llm.ts` owns retry scheduling and prepares the primary; `runner/step.ts` calls `llm.stream` directly. `ai/src/route/client.ts` compiles/prepares lazily and hands to `streamPrepared`; the actual HTTP send is downstream in `transport/http.ts` and `executor.ts`. `withFetch` can replace the terminal sender. `core/src/session/model-request.ts` awaits request hooks/body conversion before its handler. `core/src/aisdk.ts` uses AsyncLocalStorage for HTTP middleware and calls `language.doStream`; an arbitrary SDK can bypass the supplied fetch. Native WS preparation is in `model-transport.ts`; the actual frame sender is in `transport/websocket.ts`. Upstream adds `endsTurnTool`; successful execution sets `endsTurn`, and continuation uses `needsContinuation = !endsTurn && toolChoice?.type !== "none" && record.needsContinuation`. `publish-llm-event.ts` consumes `finish` (not `step-finish`) with flattened reason/detail/raw and manages `LiveToolMetadata`. `ai.loop` step-event ownership is not automatically identical to the physical attempt boundary.

### Decisions

- **Migrate runner and telemetry together.** Do not restore the old runner first and rewrite it later.
- **Preserve Position/inbox semantics**: forced fresh, mid-turn steer, control precedence, between-turn idle, move/reload continuation.
- **Place acceptance at the actual selected sender.** One per-generation check after the last awaited hook/body conversion; not Step entry, compile or `doStream`. Recursive middleware does not inherit it.
- **Keep SDK/native paths explicit.** Use the existing AsyncLocalStorage context for the SDK wrapper; do not claim interception outside the supplied fetch without sender evidence. For native WS, keep `not-sent` distinct from ambiguous, allow definitive rejected-frame fallback within one generation, revalidate before replacement HTTP send, and keep wire counts separate.
- **Preserve `endsTurnTool` and `LiveToolMetadata`.**
- **Map attempt lifecycle explicitly**: registration, actual dispatch, first output, stream end, successful settlement, failure, interruption, discard.
- **Keep durable publisher distinction**: `settled` is the duplicate guard, `resulted` is affirmative durable evidence; repair before step failure; one external execution/request on unpublishable result.
- **Keep provider-native terminal data provisional until successful completion; repeated terminal timing invalidates native attribution; stale observers cannot publish into replacements.**
- **Keep one normalized telemetry owner/path; keep observational publication outside durable Step facts.**

### Rejected alternatives

- Mechanical restoration of force/continuation/stepped arguments.
- Provider-side synthetic step events.
- Treating `ai.loop` events, preparation or `doStream` as physical dispatch.
- Double-finalization.
- Message-scoped telemetry.
- Replaying ambiguous WS delivery or minting a second generation for transport fallback.
- Replacing the actual publisher/runner keeper with a mock classifier.

### Evidence gaps

- Exact nonnative/compatibility package whose first send is not yet proven.
- Exact WS direct-execution reachability from a controlled generation.
- `endsTurnTool` interaction with settlement.
- No runner/telemetry runtime evidence yet.

## G. S6 — Composer, model-pair ownership and timeline

### Verified target facts

Upstream `packages/app/src/session/composer/selection.ts` is substantially smaller than the local model-pair implementation. The missing fork-specific exchange helpers are not an upstream replacement. Local owners include `selection.ts`, `fallback-update.ts`, `selection.tsx`, telemetry-owner/telemetry/timeline tests, and `session-ui` generation telemetry. Upstream has moved Storybook surfaces to Lab, with some exact R100 renames and some deletion+new-file pairs. The verified app unit command uses `--conditions=browser`; the current local `package.json` still declares `--conditions=solid` for `test:unit`.

### Decisions

- **Retain current app owners** and rehome the retained exchange/telemetry helpers.
- **Corrected FR-070 governs**: immediate user-action-order display, per-owner persistence ordering, fallback-owner serialization without late overwrite, newer-selection supersession of pending exchange compensation, no global action queue or cross-owner settlement barrier.
- **Apply D-M narrowly.** Remove only the L exchange-specific two-owner restoration triggered by a coalesced primary workspace save failure. Keep direct owner rollback, proven fallback-precommit compensation, authoritative reconciliation, newer-intent protection, collision rules and one report. The historical full predicate remains causal evidence.
- **Preserve one action-scoped exchange phase**, no second store/queue/lock/transaction.
- **Preserve one session telemetry owner**, compact composer slot, no permanent rate row, no Working-dependent visibility, latest successful represented attempt for final metadata. Omit the optional duplicated live rate beside Working and the optional completed-header rate; keep Working, hover, Copy, duration and touch.
- **Match Lab fixtures semantically**, not only by rename detection.
- **Do not restore Storybook paths.**
- **Do not transplant the L primary-save compensation plumbing** (`recordFailure`, payload matcher, workspace observation/compensation settlement).

### Rejected alternatives

- Global model-pair action serialization.
- Cross-owner settlement barrier.
- Cross-owner restoration from a coalesced primary workspace save failure.
- Treating an uncoded network rejection/client cancellation as precommit proof.
- Restoring the old Storybook fixture paths.
- A second telemetry reducer/store.
- Averaging or borrowing final rates.

### Evidence gaps

- Exact Lab fixture mapping.
- App unit harness condition reconciliation (`--conditions=browser` vs current local `package.json` `--conditions=solid`).
- No app/component/browser evidence yet.

## H. Spec Kit, AGENTS.md and generated outputs

**Decision — controlled upstream-first transplant.** The one-time integration uses the target as the clean starting point and preserves the four local commits as provenance/patch sources. Original SHA references and full commit messages remain. The transplant is a planning choice (D-G) and is not executed; `dev`, remotes, the existing rebase branch and the Spec Kit integration commit remain unchanged. Future commits are dependency-ordered and policy-sized, with a shared sender seam landing only with its first actual consumer.

**Decision — root AGENTS.md deletion retained (operator, 2026-12-01).** The original fork deleted root `AGENTS.md`; the operator explicitly rejects the restored root document. Preserve that deletion: do not restore, regenerate, relocate or duplicate its contents. Package-local instructions and the constitution/Spec Kit governance remain binding. Historical reports that proposed reconciliation remain historical evidence.

**Decision — generate from authoritative schemas.** `packages/protocol` uses `bun run script/generate-openapi.ts && bun run --cwd ../core generate:api-skill`; `packages/client` uses `bun run script/generate.ts`; both provide `check:generated`. Generated changes belong to the slice that changes the authoritative schema. Do not hand-reconstruct conflicting generated Promise/Effect clients or OpenAPI output.

## I. Validation harness

Verified current commands:

| Package | Owner command |
| --- | --- |
| core | `bun run script/test.ts` |
| sdk | `bun run ../core/script/test.ts --timeout=5000` |
| server | `bun run ../core/script/test.ts` |
| ai | `bun test --timeout 30000 --only-failures` |
| app unit | `bun test --conditions=browser --only-failures --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts ./src` |
| cli | `bun run test` (current package script) |
| desktop | `bun test --timeout 30000` |
| session-ui | `bun test src --only-failures` |
| protocol/client generated | `bun run check:generated` |
| root typecheck | `bun turbo typecheck --concurrency=3` |

Root `test` intentionally exits 1; do not run tests from root. Preserve actual exit codes; no `tee`, `grep`, `head`, or success-producing fallback. The app unit condition discrepancy is a Tasks reconciliation item.

## J. Remaining evidence gaps

| Gap | Classification | Resolution gate |
| --- | --- | --- |
| Adaptive first edit at `withBodyTimeouts` | Implementation detail | S1 implementation + focused AI/compaction-adaptive tests |
| Provider-family default precedence | Resolved by BL-01 | S1 preserves approved defaults and target family headers |
| Effective host borrow/bind pair | Implementation proof | S3 dual-host/private-instance/alias tests |
| Config.update publication boundary | Implementation detail | S3 delayed validation/abort/publication tests |
| Compaction removal-guard source | Implementation detail | S4 log-on/off, reopen and rollback tests |
| Old retained-range evidence | External historical evidence | S4 genuine full legacy versus unprovable old-log checkpoint |
| Actual selected sender for each supported path | Narrow static/implementation evidence | S5 HTTP/native WS/compatibility/injected-fetch controls |
| Electron hook coverage / PTY interval | Runtime/artifact evidence | S2 deterministic + packaged Desktop/Electron |
| App unit condition mismatch | Harness reconciliation | Tasks before S6 harness run |
| Lab fixture mapping | Test migration detail | Tasks semantic mapping |
| Generated output reconciliation | Generator evidence | Slice-owned `check:generated` |
| Historical assertion survival | Inventory/evidence | Tasks/Analyze |

No gap authorizes implementation during Plan. No gap reopens the approved decisions or OD-1.
