# Implementation Plan: Contract-Preserving Upstream Integration

**Branch**: `016-upstream-contract-preservation` (Spec Kit label; reviewed checkout `dev` at `679013234e21b1eaccbb9f42e80e5c10ceecaf36`; no branch action taken)

**Date**: 2026-12-01

**Spec**: [spec.md](spec.md)

**Input**: Feature 016 specification, Constitution 2.1.0, and the independently verified architecture evidence for base `7828491cc9`, local `75eac78b27`, and target `9e65f320a0`.

## Summary

Integrate the four local commits into the pinned upstream architecture without restoring the fork's historical implementation shapes. The plan uses the current upstream owners for request execution, host/resource construction, session inbox/runner, projector, Desktop lifecycle, and composer selection. It preserves the fork's verified TLS policy, managed admission and PTY authority, one process-wide generation gate, operation-local prompt lifetime, recovery and transport liveness, crash-safe compaction publication, attempt-scoped telemetry, and composer/final-rate presentation.

The work is decomposed into six coherent slices: S1 transport/executor/telemetry transport; S2 TLS/admission/Desktop/PTY; S3 configuration/resource coordination/prompt lifetime; S4 compaction publication; S5 runner/recovery/telemetry; S6 composer/model-pair/timeline. S1 enables S2 and S5, S3 enables recovery, S4 enables S5, and S5 enables S6.

Independent Analyze returned HOLD with IA-01–IA-08 and a minimum-surface supplement. This plan revision is the coordinator's documentation remediation: compaction option B, narrow model-pair compensation, telemetry presentation reduction, retained capabilities, historical recovery policy, and the selected upstream-first transplant direction. It does not claim Analyze PASS or authorize implementation.

The selected Git integration is a controlled upstream-first transplant on an isolated branch, using the four local commits as provenance and patch sources, with slice checkpoints. It is a planning choice, not executed; a literal four-commit rebase is no longer the preferred direction for this one-time topology. Neither strategy is executed during Plan or this remediation.

**Phase 0/1 status**: Research and design artifacts are complete as documentation. Tasks was generated later as a planning inventory and received the targeted post-Tasks HOLD closure plus the IA-specific amendment. No source change, branch action, dependency installation, runtime validation, Analyze PASS or implementation occurred.

## Technical Context

| Area | Context |
| --- | --- |
| Language/runtime | TypeScript/ESM monorepo. Bun 1.4.4, Node SEA 26.4.0, Electron 44.9.1, browser renderer, Effect-based services. |
| Primary dependencies | Existing workspace packages `@opencode/ai`, `core`, `server`, `protocol`, `client`, `sdk`, `app`, `session-ui`, `desktop`, `cli`, `tui`, and `util`. No dependency addition. |
| Storage/configuration | Existing SQLite/session event persistence, existing global Config file, existing service registration and PTY state. No new durable store. The durable compaction change is the existing `Compaction.Ended`/`Compaction.Published` pair in one `Bus.publishAll` batch, additively carrying projection-required checkpoint evidence in the durable `Ended` payload plus a narrow compaction-specific removal identity when no existing durable record proves the required semantics. |
| Testing | Current package scripts: core `bun run script/test.ts`; SDK `bun run ../core/script/test.ts --timeout=5000`; server `bun run ../core/script/test.ts`; AI `bun test --timeout 30000 --only-failures`; app unit `bun test --conditions=browser --only-failures --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts ./src`; package typechecks and `check:generated` for protocol/client. |
| Target platform | Source and deterministic tests are cross-platform. Final runtime/artifact evidence is limited to the platforms actually exercised. Historical TLS/Desktop evidence is macOS arm64, Bun 1.4.4, Node SEA 26.4.0, packaged Electron; it does not cover untested platforms, signing, or notarization. |
| Project type | Monorepo: CLI, local server/Web UI, embedded SDK, Desktop Electron shell, shared schema/client, session UI. |
| Performance | No per-token compaction/publication checks, no extra inference request or provider polling, no new health poller, no per-request full trust-set verification, and no telemetry-caused generation delay. Adaptive read timing remains per-response and bounded. |
| Constraints | One effective generation gate; one normalized telemetry owner; one authoritative model-pair owner per slot; no global model-pair action queue; no second admission state machine or transport proxy; no durable fallback intent; no hand-reconstructed generated output; preserve all existing assertions and complete commit-message provenance. |
| Scale/scope | 852 upstream commits, 147 intersecting paths, 52 overlapping-range/insertion-boundary paths; 5,398 selected source blobs and 3,913 test-inventory paths from independent evidence. These are migration-risk indicators, not conflict or assertion counts. |

## Constitution Check

*Gate: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle/domain | Pre-research gate | Post-design check |
| --- | --- | --- |
| I. Existing user-visible behavior | Preserve all binding fork behavior unless explicitly amended. | Pass. S1–S6 transplant behavior into current owners; no new product feature. |
| II. Upstream/architecture-first reuse | Use current upstream owners and legitimate capabilities. | Pass. S1 uses `RequestExecutor`; S3 uses host/LocationServiceMap; S4 uses current projector/background compaction; S5 uses Position/inbox; S6 uses current composer owners. |
| III. One authoritative owner | No duplicate gate, telemetry, admission, config, publication or model-pair owner. | Pass. One gate, one telemetry owner, one publication authority (exact Ended/Published pair), one action-scoped exchange phase; no second store/queue. |
| IV. Ordered asynchronous updates | Stale results cannot overwrite newer intent; generation-qualified dispatch. | Pass. S2 generation retirement; S3 revisioned intent/order reservation; S5 attempt supersession; S6 per-owner ordering and newer-selection supersession. |
| V. Domain invariants across boundaries | Schema, resolution, generated clients, and rendering agree. | Pass. S1 preserves request HTTP shape; S4 publication schema; S6 public contract/generated outputs. |
| VI. Data honesty/provenance | Native vs estimated, verified vs requested, committed vs staged remain distinct. | Pass. S1 telemetry/trust provenance; S3 runtime vs committed intent; S5 native timing; S6 approximate/final rate. |
| VII. Bounded change scope | No speculative abstraction, repository-wide cleanup, or old architecture restoration. | Pass. Six slices, current owners, no new product surface. |
| VIII. Deterministic tests | Changed behavior has deterministic primary coverage. | Pass as plan. Quickstart names deterministic suites and separates runtime/artifact lanes. No execution claimed. |
| IX. Preserve assertions | No deletion/weakening; rehome with old/new mapping. | Pass as plan. Tasks must inventory 511 historical identifiers and map assertions; no green aggregate claim. |
| X. Evidence-driven change | Each change is tied to a contract or reproduced failure. | Pass. Each slice names source contracts and failure modes. |
| XI. Accessibility/responsiveness | Composer/timeline behavior preserved. | Pass. S6 covers keyboard, focus, responsive, touch, RTL/LTR, both timelines. |
| XII. Governance | No silent narrowing; gates and reviews. | Pass. OD-1 option A recorded; Plan does not authorize implementation; Tasks/Analyze remain. |
| XIII–XX. Telemetry domain | Attempt ownership, attribution, provenance, observation, provider compatibility, streaming, bounded presentation, regression coverage. | Pass as plan. S1/S5/S6 preserve one attempt owner, MLX/Splash adapters, normalized path, and composer/final-rate rules. |

No constitutional exception is requested. The only approved narrowing is OD-1 option A for already-established WebSocket frames, recorded in the specification.

## Project Structure

### Documentation (this feature)

```text
specs/016-upstream-contract-preservation/
├── spec.md
├── checklists/requirements.md
├── review-record.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── maintenance/
│   ├── fork-contract.md
│   ├── fork-keepers.md
│   └── fork-seams.md
├── audit/
│   ├── review-inputs.md
│   ├── reviews/
│   ├── preservation-contract.md
│   └── source-index.json
└── contracts/
    ├── s1-transport-telemetry.md
    ├── s2-tls-admission-pty.md
    ├── s3-config-admission-prompt.md
    ├── s4-compaction-publication.md
    ├── s5-runner-recovery-telemetry.md
    ├── s6-composer-model-pair.md
    ├── source-ownership-map.md
    ├── slice-dependency-map.md
    ├── traceability-schema.md
    └── traceability-schema.json
```

### Source code (repository root)

The plan touches existing owners only. Exact paths and dispositions are in [source-ownership-map.md](contracts/source-ownership-map.md).

| Slice | Primary source owners |
| --- | --- |
| S1 | `packages/ai/src/route/{executor.ts,executor-service.ts,transport/http.ts}`, `packages/ai/src/schema/options.ts`, `packages/core/src/{provider.ts,model-resolver.ts,aisdk.ts}`, `packages/core/src/session/model-request.ts`, `packages/ai/src/telemetry/{mlx.ts,splash.ts}` |
| S2 | `packages/cli/src/services/{server-connection.ts,standalone.ts}`, `packages/server/src/server-info.ts`, `packages/desktop/src/main/service/{background-service.ts,background-service-machine.ts,sidecar-credentials.ts}`, `packages/desktop/src/main/windows/security.ts`, `packages/client/src/solid/pty.ts`, App SDK/client admission and health owners |
| S3 | `packages/core/src/effect/{app-node-builder.ts,resource-coordination.ts}`, `packages/core/src/location-services.ts`, `packages/core/src/instance.ts`, `packages/core/src/session/{generation-admission.ts,execution.ts}`, `packages/core/src/config/fallback-runtime-intent.ts`, `packages/core/src/config.ts`, `packages/sdk/src/internal/instances.ts` |
| S4 | `packages/core/src/session/{compaction.ts,projector.ts,compaction-background.ts,compaction-subagents.ts}`, session event/schema owners |
| S5 | `packages/core/src/session/runner/{index.ts,llm.ts,step.ts,publish-llm-event.ts}`, `packages/core/src/session/inbox.ts`, local attempt/telemetry owners |
| S6 | `packages/app/src/session/composer/selection.ts`, `packages/app/src/providers/models/{fallback-update.ts,selection.tsx}`, `packages/app/src/session/telemetry*.ts`, `packages/session-ui/src/timeline/generation-telemetry.ts`, Lab fixtures |

**Structure Decision**: Use the current upstream owner in every slice. Local modules are retained only where they own a fork-only contract (TLS verification, ResourceCoordination, GenerationAdmission, FallbackRuntimeIntent, attempt telemetry, compaction publication). No historical package layout, V1 route, or obsolete entrypoint is restored.

## Git Integration Strategy

### Strategy comparison

| Strategy | Description | Advantages | Risks | Decision |
| --- | --- | --- | --- | --- |
| 1. Controlled sequential rebase | Rebase the four local commits onto target, resolving semantic conflicts in order. | Preserves literal four-commit sequence and messages. | The same volatile owners (executor, runner, projector, Desktop service, composer) would be rewritten across TLS, resilience, and telemetry commits; repeated conflict resolution can obscure slice boundaries. | Not selected for this one-time topology. |
| 2. Upstream-first controlled transplant | Start from target, preserve the four commits as provenance/patch sources, and apply coherent slice checkpoints. | Avoids repeated rewrites of the same functions; aligns checkpoints with S1–S6; easier rollback per slice; explicit adoption/retirement decisions. | Is not literal ancestry; requires a provenance map and explicit authorization; the operator retains the root AGENTS.md deletion. | **Selected as the planning direction by D-G.** Not executed. |

### Approved planning strategy

Use **Strategy 2**, the controlled upstream-first transplant, for this one-time integration. The operator selected it as an explicit planning choice instead of a literal sequential rebase. It preserves the original commit SHA references and full commit messages as provenance; it does not claim literal four-commit ancestry.

### Proposed topology

The S1 close-hold executed in the actual repository root `~/git/opencode` on branch `rebase`; no additional `016-integration` worktree exists. The topology below is retained as the original planning proposal and provenance, not as a description of the active execution directory.

```text
9e65f320a0 (target upstream)
  └── 016-integration  (clean starting point; isolated branch/worktree)
       ├── chore(spec-kit): preserve fork governance and the approved root AGENTS.md deletion
       │     provenance: 89d58e32b38ca82170b69c50bf1fe6554f85ace3
       ├── S1 transport, executor and telemetry transport
       ├── S2 TLS, managed admission, Desktop and PTY
       ├── S3 configuration, resource coordination and prompt lifetime
       ├── S4 compaction publication
       ├── S5 runner, recovery and attempt telemetry
       ├── S6 composer, model-pair and timeline
       └── provenance consolidation (documentation only)
             records e3bf79ba280bf373980f271204eae8e1694dcfb0
                     f77f69205ac2945ec27a0be196137c2671ab2318
                     75eac78b27f20096e95b832034208aab0882693f
                     89d58e32b38ca82170b69c50bf1fe6554f85ace3
             with complete messages and commit-to-policy/keeper mapping
```

- Each slice checkpoint carries a `Provenance:` trailer naming the source commit(s) and the specification requirements it preserves.
- The final provenance consolidation is documentation-only. It records the four original messages verbatim and maps adopted, transplanted, adapted, retired and amended behavior. It does not claim that the literal four-commit sequence was preserved.
- Future commits should be dependency-ordered policy-sized changes with their owning schema/generated output. A shared sender seam lands with its first actual consumer, not as speculative infrastructure.

### Commit-to-policy provenance

| Original commit | Policies / keepers to preserve | Disposition in transplant |
| --- | --- | --- |
| `89d58e32b38ca82170b69c50bf1fe6554f85ace3` Spec Kit | Constitution/Spec Kit gates, analyze/checklist/task workflow, root AGENTS.md deletion decision | Preserve as governance commit/provenance; retain the operator-approved root deletion; package-local instructions remain |
| `e3bf79ba280bf373980f271204eae8e1694dcfb0` TLS | K-TLS-01–03; verified trust, checked managed admission, generation retirement, Electron/PTY authority; OD-1 | Transplant into S2 owners; keep S2 keepers |
| `f77f69205ac2945ec27a0be196137c2671ab2318` resilience | K-CFG-01–03, K-REC-01–03, K-TRN-01, K-CMP-01–05; prompt lifetime, config ordering, recovery, transport liveness, compaction publication | Transplant/adapt into S1/S3/S4/S5 owners; keep existing keeper identities |
| `75eac78b27f20096e95b832034208aab0882693f` telemetry | K-REC-02–04, K-TEL-01–03, K-MP-01–03; attempt ownership, dispatch, MLX/Splash, presentation, model pair | Transplant/adapt into S1/S5/S6 owners; D-M/D-T narrow the approved branches |

Every slice checkpoint's `Provenance:` trailer names the source commit(s), the adopted/transplanted/adapted/retired behavior, and the keeper families it carries. The final consolidation records this mapping and the original messages; it does not claim literal ancestry.

### Protection and rollback

- Before any checkout or integration, preserve the staged feature 016 documents and the Plan/Tasks artifacts outside the integration worktree. No automatic stash, reset, clean, forced update, or push. The separate Spec Kit tooling commit at HEAD (`679013234e21b1eaccbb9f42e80e5c10ceecaf36`) and the staged feature 016 files are part of the protected state; preserve the index and the existing Spec Kit integration commit.
- The actual execution topology is the repository root `~/git/opencode` on branch `rebase`; no additional integration worktree is used. Leave `dev`, `origin`, `upstream` and the Spec Kit integration commit unchanged.
- Record explicit original refs for the four source commits before any integration action. Slice evidence is recorded in the active branch; no automated Git state change was performed for S1 close-hold.
- Root `AGENTS.md` deletion is an explicit operator decision and remains preserved. Do not restore, regenerate, relocate or duplicate its contents. Package-local `AGENTS.md` files remain valid; the constitution, Spec Kit, Analyze, review and Convergence gates remain intact. Historical reports that recommended reconciliation are historical evidence only.
- Keep the current Codex integration and mandatory independent review gates where compatible.
- No commit, branch, rebase, merge, cherry-pick, checkout, reset, stash, transplant, worktree creation, or push is authorized by this Plan.

## Slice Plan

The normative [CP preservation annex](audit/preservation-contract.md) supplies the detailed historical negative controls and the mandatory source-closure gate. Slice summaries are routing aids, not complete executable patches. Before implementation each exact seam and first executable edit must be prepared using verified evidence; the first substantive implementation action is the edit, not discovery. D-G selects the planning topology; execution still requires explicit operator authorization.

### S1 — AI transport, executor and provider telemetry transport

**Goal**: Preserve per-read SSE liveness, explicit total timeout, approved provider defaults, adaptive Splash timing (including eligible native compaction), cancellation classification, and MLX/Splash telemetry transport on the current `RequestExecutor`.

**Current owners**: `packages/ai/src/route/executor.ts`, `executor-service.ts`, `transport/http.ts`, `packages/ai/src/schema/options.ts`, `packages/core/src/provider.ts`, `model-resolver.ts`, `aisdk.ts`, `packages/core/src/session/model-request.ts`, `packages/ai/src/telemetry/{mlx.ts,splash.ts}`.

**Local guarantees**: pending-read idle deadline distinct from explicit whole-request deadline; healthy stream survives idle threshold; silent read becomes retryable transport failure; abort remains cancellation; approved 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family headers, explicit numeric/false precedence and no implicit total; adaptive Splash is opt-in, loopback-scoped, per-response, 300,000 ms initial, 30,000–300,000 ms calibrated, fixed per read; eligible native local-Splash SSE compaction receives the same request-local policy; arbitrary AI SDK compatibility stays fixed; exactly one terminal summary; MLX uses configured executor/hooks/injected transport/credential identity/redirect rejection/actual cancellation; Splash observes selected stream without new requests.

**Upstream behavior to retain**: `executeOnce` clock/timeout normalization, header/total minimum, configured HTTP client/middleware, body chunk/total deadlines, status classification, statuses 101/204/205/304 bypass, `withBodyTimeouts`, `CurrentTimeout`/`CurrentMiddleware` clearing, `executor-service.ts` ownership of `rootCause/httpError/responseStream/responseBytes/responseText`, stream/text/JSON/formData consumers.

**Disposition**: retain `executor.ts` and `executor-service.ts`; select the adaptive read policy inside the existing `withBodyTimeouts` body-read owner rather than adding a transport-level watchdog; retain MLX/Splash adapters with readiness outside the inference critical path; prefer the target selected-native `includeRaw` path for Splash. Retire any old SSE-only transport wrapper that would create a second watchdog.

**First executable action**: apply the coordinator-provided S1 RequestInit preservation/redirect patch at `packages/ai/src/route/executor.ts` and `packages/core/src/effect/app-node-platform.ts`; then implement the selected SSE policy in `withBodyTimeouts`. The S1 execution packet supplies the exact edits and remaining bounded validation. Do not start discovery from this summary.

**Required assertions**: healthy stream beyond idle threshold without total deadline; silent pending read; explicit total deadline expiring despite body activity; cancellation without recovery; disabled timeout; adaptive samples/outlier/clamp/fixed read; exactly one terminal summary per applicable stream (not fewer); approved provider defaults and target family headers; eligible native compaction adaptive policy and fresh samples; non-SSE/remote/override/hook summary not adaptive; AI SDK compatibility fixed timing; no double watchdog; MLX executor hooks/credentials/redirect/cancellation; MLX readiness held indefinitely does not delay first send or settlement; warm-feed attribution and missed-start omission; Splash opt-in/no `return_progress`/no extra request; raw-frame equivalence or the smallest documented hook.

**Focused commands**: AI `http-timeout`, `request-transport`, `mlx-telemetry`, `splash-telemetry`, `promise`; core `provider`, `model-resolver`, `aisdk`, `session-model-transport`, `session-model-transport-live`, `session-compaction` for the eligible adaptive path. Exact commands in [quickstart.md](quickstart.md).

**Dependencies/buildable boundary**: independent; S1 must compile and pass focused AI/core suites before S2/S5 consume transport.

**Unresolved detail**: exact target executor body-read policy seam and the exact current compaction-to-transport propagation seam; provider/header defaults are approved. No runtime claim.

### S2 — TLS verification, managed admission, Desktop and PTY

**Goal**: Preserve verified bundled/system trust, managed admission, generation retirement, Electron request hooks, and persistent PTY authority on the current Desktop service lifecycle.

**Current owners**: `packages/cli/src/services/{server-connection.ts,standalone.ts}`, `packages/server/src/server-info.ts`, `packages/desktop/src/main/service/{background-service.ts,background-service-machine.ts,sidecar-credentials.ts}`, `packages/desktop/src/main/windows/security.ts`, `packages/client/src/solid/pty.ts`, App SDK/client admission and authenticated health owners.

**Local guarantees**: verified trust before protected work; managed listener/acquisition matching; refusal distinct from absence; generation retirement and credential revocation; both Electron hooks; ticket/post-ticket/PTY frame checks; OD-1 option A only for established sockets; independent remote/embedded authority. The early Desktop probe may identify a candidate but MUST NOT publish credentials or ready authority before checked acquisition. The shared authenticated service evidence/decision owner is extended for both Promise and Effect clients. Automatic replacement MUST prove the checked registration still identifies the owner before PTY effects and termination; the ordinary stop path's reselection is not such proof. Explicit administrative stop remains independent. The originating SDK generation survives queued requests, PTY ticket preparation, post-ticket validation, upgrade and frame dispatch. Remove the inherited unconditional `--use-system-ca` from the target executable build/target flags while retaining unrelated required flags.

**Upstream behavior to retain**: `BackgroundService` depends on `ApplicationLifecycle`/`Shutdown`, service-stop registration, `getKeepServiceRunning`, relaunch, update handoff, development reuse; `windows/security.ts` `onBeforeSendHeaders`; controlled/embedded ServerInfo distinction; contender-pool discovery, reconnect, resume and the existing Desktop probe/ensure/machine path.

**Disposition**: retain local TLS/bootstrap/attestation modules; adapt `BackgroundService` construction to upstream lifecycle and preserve the synchronous `SidecarCredentials.deny` → ordered `SidecarChanged` publication; retain `onBeforeRequest` and `onBeforeSendHeaders`; retain PTY guard and generation markers; no new admission state machine/proxy/per-frame IPC. Extend the existing shared probe/decision owner instead of creating a second authority.

**First executable action**: extend the existing `service-probe.ts` result/decision and both client ensure paths with authenticated policy and owner-qualified replacement, then integrate the local deny callback and both hooks without restoring the old lifecycle.

**Required assertions**: selector-free bundled; dirty recovery/fail-closed; managed matching/opposite/unknown; early probe with zero credential/ready publication; refusal no spawn/stop/replace/handoff; changed registration does not stop an unchecked owner; retired SDK zero new work; credential revocation; both hook callbacks; independent unmarked requests; PTY ticket/post-ticket/upgrade/frame boundaries; post-observation zero frames; residual interval documented; no unconditional system-CA flag.

**Focused commands**: CLI TLS suites, server-connection/standalone/lifecycle; Desktop admission/background/machine/security/plugin/renderer; client solid-pty/reconnect; App admission/health/CA badge; SDK TLS attestation. Exact commands in quickstart.

**Dependencies/buildable boundary**: S1 for transport contracts; S2 must compile and pass focused CLI/server/Desktop/client/app/SDK suites before S3/S5.

**Unresolved detail**: actual Electron hook coverage and packaged Desktop/PTY evidence; residual pre-observation interval; native HTTP/WSS/MCP/npm/Bun/SEA/Electron trust lanes remain distinct; no runtime claim.

### S3 — Configuration integrity, resource coordination and prompt lifetime

**Goal**: Preserve one process-wide generation gate, resource identity, ordered config commit, staged fallback intent, and accepted prompt lifetime on the upstream host/instance architecture.

**Current owners**: `packages/core/src/effect/{app-node-builder.ts,resource-coordination.ts}`, `location-services.ts`, `instance.ts`, `packages/sdk/src/internal/instances.ts`, `packages/core/src/session/{generation-admission.ts,execution.ts}`, `packages/core/src/config/fallback-runtime-intent.ts`, `packages/core/src/config.ts`.

**Local guarantees**: shared gate; reservation/grant/lease/fairness/interruptibility; outer interruptibility restore; operation-local prompt scope; initiation-order commit reservation; validation before staging; early intent; sparse latest-document patches; independent outcomes; resource identity via verified filesystem namespace/canonical directory; distinct namespace isolation. Both public SDK entry points use `sdk/src/internal/host.ts::create`; the effective host graph resolves Global and FSUtil after standard/profile overrides. Borrow one resource-qualified `SessionGenerationAdmission` and `FallbackRuntimeIntent` pair, bind the same values to Config and Execution, and keep the borrow alive past dependent host instances and operations. Config.update retains upstream discovery/watcher/integration/publication owners and adapts only the writer: reserve order, validate before staging, stage fallback intent before exclusive admission, apply the sparse patch against the latest committed JSONC, atomic rename, and attributable coherent publication through the existing reload/revision-aware sibling reader path. A queued debounced reload is not completion. A read-only/inline/injected profile such as workerd does not silently create a mutable isolated substitute; ordinary inference remains usable without a mutable config writer.

**Upstream behavior to retain**: `Instance.node.replace` bindings, `LocationServiceMap` host context, Stage-1 globalScope, private/default instance scope ordering, `locations.instances`, `Instance.layer`, `LayerNode.compileChild`, standard overrides, runtime profiles, simulation, workspace providers, CodeModeApi; V2 `session.prompt` acceptance/wake and coordinator-owned operation lifetime.

**Disposition**: retain local `ResourceCoordination`, `GenerationAdmission`, `FallbackRuntimeIntent`, and config transaction; adapt them into the new host context; no former SDK-specific replacements callback, no new coordination service, no durable intent, no detached prompt supervisor.

**First executable action**: resolve the effective Global/FSUtil identity in one route-build step, borrow the coordination pair before dependent consumers, and supply the same values as host replacements to Config and Execution; then adapt `Config.update` and the coordinator-owned operation.

**Required assertions**: dual-host same-resource coordination; alias identity; distinct namespace isolation; out-of-order validation; earlier failure/later success; later precommit failure; sparse patches; V2 `session.prompt` data response and accepted prompt beyond HTTP scope; `resume: false` parked; request closure does not cancel accepted work; actual interrupt of parked work; parked interruption; no leaked lease; no partial commit; real PATCH abort before rename; one post-rename commit; identity-checked cleanup; declared configuration HTTP 500/204 contract separate from prompt acceptance; unsupported profile has no mutable writer; private SDK instance shares/isoliates correctly.

**Focused commands**: core config/fallback/admission/resource-coordination/app-node-builder/run-coordinator/prompt/execution; SDK embedded; server config/session-instances/defect-response. Exact commands in quickstart.

**Dependencies/buildable boundary**: independent; S3 must compile and pass dual-host/focused config suites before S5.

**Unresolved detail**: exact Config.update publication/reconciliation boundary and any genuinely unsupported custom-profile capability; no runtime claim.

### S4 — Durable compaction publication

**Goal**: Preserve the final durable `SessionEvent.Compaction.Published` boundary and all projection/deletion/fork guarantees while retaining upstream background compaction and subagent checkpoint behavior. Use compaction option B: the exact existing `Ended`/`Published` pair, one `Bus.publishAll` batch for new successful terminal writes, and one physical compaction row.

**Current owners**: `packages/core/src/session/{compaction.ts,projector.ts,history.ts,compaction-background.ts,compaction-subagents.ts}`, `packages/core/src/bus.ts`, session event/schema/fork/client-projection owners.

**Local guarantees**: durable preparation identity before summary recognition; `Ended` writes an exact completed-unpublished row without authority; `Published` validates the exact pair and advances checkpoint authority/epoch; strict finish and reader-equivalent content; separate model/pending/current projections; transactional whole-batch rollback; durable deletion evidence independent of optional event logging; fork remap limited to the eligible copied set; durable payload evidence for replay; bounded cost.

**Upstream behavior to retain**: `compaction_jobs` checkpoint content and metadata for outstanding jobs/subagents; speculative background precomputation; current projector event-dispatch and `Bus` transaction/replay; current `SessionMessageUpdater`, `SessionHistory`, native-window decoding and fork traversal; client event routing.

**Disposition**: retain the exact pair event schemas and the upstream `Bus.publishAll` implementation untouched. Add projection-required evidence to the durable `Ended` payload additively. Add a narrow compaction-specific durable removal identity/record only if no existing durable record proves the required log-independent identity/retention semantics. Reject malformed marker combinations with one eligibility meaning across history, row decoding, fork and client projection. Do not add a new terminal event, duplicate authority, global event-log enablement or transaction subsystem. Retire the V1 synthetic physical user/assistant/part representation.

**First executable action**: amend the exact-key projector/updater rules and the durable `Ended` payload so `Ended` completes without authority, `Published` alone advances authority/epoch, and a second-projector rejection rolls back the whole local batch; then connect the single `publishAll([Ended, Published])` writer.

**Required assertions**: second-projector rejection rolls back projection, event log and sequence for the whole batch; no precommit notification; `Ended`-only replay never advances authority or epoch; separate delivery of the valid pair reaches publication; wrong/missing/stale/deleted identity at a fresh sequence rejects; deletion resurrection prevention with the event log on and off plus process reopen; rollback of removal evidence when its deletion transaction fails; durable metadata replay reconstructs the intended retained range; genuine full legacy versus unprovable old-log checkpoint; invalid marker combinations; child-copy cutoff and unsettled `keepID`; earlier valid checkpoint remains usable after a failed/unpublished candidate; target background, subagent and native checkpoint functionality survives; exact published pair and idempotence; Unicode whitespace and no per-token cost.

**Focused commands**: core compaction/native/transport/projector/create/history/fork/event-manifest; schema/session-event; client Solid reducer tests. Exact commands in quickstart.

**Dependencies/buildable boundary**: independent; S4 must compile and pass compaction/projector/client-projection suites before S5.

**Unresolved detail**: existing durable record choice for the removal guard; trusted legacy snapshot/export availability for old retained-range evidence; exact generated client/Solid reducer ownership; no runtime claim.

### S5 — Session runner, recovery and physical-attempt telemetry

**Goal**: Treat runner recovery and attempt telemetry as one migration, using the upstream `Position`/inbox boundary and preserving the fork's physical dispatch and settlement semantics.

**Current owners**: `packages/core/src/session/runner/{index.ts,llm.ts,step.ts,publish-llm-event.ts}`, `packages/core/src/session/inbox.ts`, local attempt/telemetry owner and normalized session telemetry path.

**Local guarantees**: recovery independent of retry; re-resolution after backoff/preparation/dispatch; actual dispatched identity; tool-state safety; cancellation; physical attempt ownership; late dispatch acceptance at the actual selected sender; generation state; provider-native provisional/unique terminal; stale suppression; observational telemetry; durable tool result distinct from early settlement.

**Upstream behavior to retain**: `Fresh`/`Continue`/`BetweenTurns`, `reach`/`plan`/`boundary`, forced fresh, mid-turn steer, control precedence, between-turn idle, move/reload continuation; `endsTurnTool` and `needsContinuation`; `finish`/flattened reason/detail/raw; `LiveToolMetadata`; `ai.loop` event ownership.

**Dispatch and settlement seams**: `ai/src/route/client.ts::streamRequestWith` compiles/prepares and hands off to `streamPrepared`; `transport/http.ts::jsonRequestParts` and `execute` perform auth/body and call the configured executor; `executor.ts` applies middleware before its terminal HTTP sender and `withFetch` can replace that sender; `core/src/session/model-request.ts` awaits request hooks/body conversion before invoking its handler; `core/src/aisdk.ts` builds call options, carries AsyncLocalStorage HTTP middleware context, and calls `language.doStream`; native WS preparation is in `model-transport.ts` with the actual frame sender in `transport/websocket.ts`. One per-generation acceptance operation belongs at the actual selected sender after the last awaited hook/body conversion, scoped to one generation; recursive middleware traffic does not inherit it. An arbitrary SDK may bypass the supplied fetch, so full interception is not claimed without sender evidence.

**Disposition**: retain current runner/inbox/step/event owners; adapt local recovery/attempt/telemetry to them; keep the existing publisher's `settled` duplicate guard separate from affirmative `resulted` durable evidence and repair before step failure; do not restore historical force/continuation/stepped arguments or provider-side synthetic step events; do not double-finalize. Preserve `not-sent` versus ambiguous native WS delivery, definitive rejected-frame fallback within one generation, revalidation before replacement HTTP send and no second generation identity for transport fallback.

**First executable action**: map target `Position`/inbox and step dispatch, place the late acceptance operation at the native/HTTP/SDK/WS selected sender, preserve the publisher's durable-result repair, then map attempt registration/output/stream-end/settlement/discard onto the current event owners.

**Required assertions**: non-retryable fallback; backoff re-resolution; in-flight immutability; tool states; cancellation; `endsTurnTool`; inbox boundaries; move/reload; finish flattening; late dispatch with paused auth/hook, injected fetch, queue/handshake suspension, no-send fallback, definitive WS rejection then HTTP, ambiguous delivery no replay, retired generation and middleware recursion; preparation failure earns no attempt identity; both H4 revisions with two failed preparations, one primary request/span and one retry event; durable tool failure keeper with one external execution, one provider request, zero retry/fallback/durable success, one terminal failure and repair before step settlement; telemetry attempt lifecycle; stale suppression; terminal timing; MLX/Splash; no extra request.

**Focused commands**: core session-step/runner/retry/tool-events/telemetry/handoff-real/model-transport-live; AI loop/event/provider adapters. Exact commands in quickstart.

**Dependencies/buildable boundary**: S1 + S3 + S4; S5 must compile and pass runner/telemetry suites before S6.

**Unresolved detail**: exact nonnative/compatibility package whose first send is not yet proven; no runtime claim.

### S6 — Composer, model-pair ownership and timeline

**Goal**: Rehome the fork's model-pair and telemetry presentation contracts into the current app owners without a global action queue or second store.

**Current owners**: `packages/app/src/session/composer/selection.ts`, `packages/app/src/providers/models/{fallback-update.ts,selection.tsx}`, `packages/app/src/session/telemetry-owner.test.ts`, `telemetry.test.ts`, `packages/app/src/session/timeline/telemetry.test.ts`, `packages/session-ui/src/timeline/generation-telemetry.test.ts`, Lab fixtures.

**Local guarantees**: provider-plus-model identity; symmetric exchange; variant rules; explicit None vs inactive Same model; per-owner persistence ordering; newer selection supersedes pending exchange compensation; no global queue/barrier; one session telemetry owner; one compact slot; no permanent rate row; no Working-dependent visibility; final rate latest successful represented attempt. The approved narrow reduction removes only the exchange-specific two-owner restoration triggered by a coalesced primary workspace save failure; direct owner rollback, proven fallback-precommit compensation, authoritative reconciliation, newer-intent protection, collision rules and one report remain. The optional duplicated live rate beside Working and the optional redundant completed-header presentation are omitted.

**Failure-class contract**: distinguish (a) direct one-slot failure, (b) still-current exchange with proven fallback precommit failure, (c) committed or ambiguously committed server outcome, (d) superseded exchange, and (e) coalesced primary workspace failure under the approved scope. Uncoded network rejection or client cancellation is not proof of precommit failure; use authoritative reconciliation. No retry loop, no false durable restoration, one report.

**Upstream behavior to retain**: current smaller `selection.ts` owner, Lab fixture moves (R100 and deletion+new), browser/component lanes, both timeline implementations, existing persistence/fallback serializer, working indication, desktop hover, Copy, duration and touch behavior.

**Disposition**: retain current app owners; rehome the retained pure exchange helpers and telemetry owner; do not transplant the L primary-save-triggered exchange compensation plumbing (`providers/models/selection.tsx` `recordFailure` path and composer workspace observation/compensation settlement). Update Lab fixture references; no historical Storybook path restoration; no second reducer/store.

**First executable action**: map target `selection.ts`/`fallback-update.ts` and Lab fixtures, then transplant the one action-scoped exchange phase and per-owner ordering without the retired primary-save trigger.

**Required assertions**: exchange both directions; identity collision; variant preservation/clearing/named variant; None/Same model; hidden/default; newer selection supersedes pending exchange; fallback owner serializes without late overwrite; C/B; direct fallback/primary failure isolation; still-current exchange compensation only on proven precommit failure or authoritative reconciliation; ambiguous commit not rolled back; superseded exchange does not restore; coalesced primary save failure is owner-local and may require manual correction; one report; unrelated agent/preferences/visibility survive; telemetry slot/visibility/final rate; optional duplicate consumer absent; Working/hover/Copy/duration/touch preserved; both timelines; keyboard/responsive/RTL.

**Focused commands**: app selection/variant/telemetry/timeline; component composer; browser model selection; session-ui generation telemetry/projection/mobile; Lab fixtures. Exact commands in quickstart.

**Dependencies/buildable boundary**: S5 for authoritative telemetry/recovery semantics; S6 must compile and pass app/session-ui focused suites.

**Unresolved detail**: exact Lab fixture mapping; app unit command uses `--conditions=browser` while the current local `package.json` declares `--conditions=solid`; Tasks must reconcile the script before running the migrated harness. No app/component/browser runtime claim.

## Minimum Production-Surface Disposition

The map below records actual marginal savings and ownership classes. It is not an LOC target. Every retirement keeps the required behavioral guarantee at its new owner.

| Class | Machinery | Disposition and retained guarantee |
| --- | --- | --- |
| Entirely upstream-owned | `RequestExecutor` ordinary header/chunk/total timing; `Bus` transaction/replay; `SessionMessageUpdater`; `SessionHistory`; `SessionInbox`; runner `Position`; Desktop `BackgroundService` lifecycle; client contender pool; SDK host construction; Config discovery/watcher; generated protocol/client owners; both timelines | Retain. Local code adapts at a narrow seam or supplies policy values. No duplicate owner. |
| Upstream machinery with narrow local policy extension | `withBodyTimeouts` adaptive read selection; selected-sender dispatch acceptance; `Config.update` writer; projector terminal validation; `service-probe` decision; MLX/Splash observation adapters; composer pair rules | Extend the existing owner. Preserve ordinary behavior when the local policy is absent or ineligible. |
| Necessary isolated local code | TLS bootstrap/verifier and attestation; `ResourceCoordination`/`SessionGenerationAdmission`/`FallbackRuntimeIntent`; compaction durable evidence/removal guard; attempt telemetry owner; normalized telemetry event | Keep only the contract-bearing module and its narrow wiring. No generic framework. |
| Necessary changes to volatile orchestration | `runner/llm.ts`, `runner/step.ts`, `publish-llm-event.ts`; `session/execution.ts`; `composer` exchange driver; `desktop` admission publication | Make dependency-ordered, policy-sized changes with the owning keepers. Do not transplant old orchestration wholesale. |
| Retired implementation shapes | Old fixed transport timeout wrapper; old SDK replacements callback; eager per-build coordination construction; old detached prompt supervisor; old runner force/continuation/drain argument architecture; V1 physical synthetic compaction representation; unnecessary extra raw observation hook; duplicate Working telemetry consumer; approved primary-workspace-failure exchange compensation plumbing | Retire the shape, not its guarantee. The guarantee moves to the owner named in the slice or is explicitly amended by D-M/D-T. |
| Approved capability reductions | Duplicate live rate beside Working; optional redundant completed-header rate; exchange-specific two-owner restore after coalesced primary workspace failure | Bounded, reversible UI/behavior reductions approved by D-T/D-M. All other telemetry and compensation guarantees remain. |

Actual marginal savings are recorded as removed owners/branches and avoided duplicate machinery, not as a line-count objective:

- Compaction option B avoids a new event format, discriminator, second authority, migration subsystem and new-write repair lane while retaining two logical projector transitions and individual replay.
- The model-pair reduction removes the exchange-only `recordFailure` payload matcher/workspace observation/compensation-settlement branch; direct owner rollback and proven fallback-precommit compensation remain.
- The presentation reduction removes one duplicate live consumer and one optional header presentation; the primary composer slot, both timelines, hover, Copy, duration and touch remain.
- MLX/Splash/adaptive/diagnostics retention avoids re-creating capability and compatibility later; only the MLX readiness blocking branch is removed from the critical path.
- The old transport watchdog, detached prompt supervisor, old SDK callback and old runner arguments are not reintroduced; the target owners carry the guarantees.

## Validation and Traceability Strategy

### Validation tiers

1. **Static**: affected-package typechecks, generated-contract checks, formatting/lint.
2. **Deterministic focused**: package suites named per slice, using current runner argument contracts.
3. **Integration**: dual-host SDK/config, Desktop admission/PTY, Electron hooks, runner/inbox, compaction crash/fork.
4. **Generated contracts**: `packages/protocol` `check:generated`; `packages/client` `check:generated`; source schema agreement.
5. **Runtime/artifact**: actual supported TLS runtime and Desktop artifact lanes, only for claims that depend on them. Historical evidence is reusable only with demonstrated applicability.

### Assertion and traceability mapping

- Historical inventory: 511 distinct source-qualified FR/NR/SC identifiers, 512 indexed occurrences (511 actual definitions plus one reaffirmation). Feature 016 adds 75 FRs, 58 NRs, 22 SCs (155 total).
- Tasks MUST mechanically expand the actual historical definitions, including all source-defined success criteria, approved amendments, failure modes, and acceptance scenarios.
- Requirements MAY share one decisive evidence set. No one-task-per-identifier rule.
- Changed/moved/deleted tests map old/new assertion, fixture/harness semantics, and authorizing requirement.
- Baseline defects and baseline assertion gaps are recorded separately from migration regressions.
- Exact committed blob identities classify unchanged files. Unchanged names/counts are not assertion-survival proof.
- The machine-readable schema is in [traceability-schema.md](contracts/traceability-schema.md).

### Commands and exit codes

Use the commands in [quickstart.md](quickstart.md). Preserve actual exit codes; do not pipe through `tee`, `grep`, `head`, or success-producing fallbacks. Record commands, working directory, runtime, OS, architecture, result, and unexecuted lanes.

## Risks and Narrow Evidence Gaps

| Gap | Why it remains | Required evidence |
| --- | --- | --- |
| Adaptive policy seam in target `withBodyTimeouts` | The exact first edit must not replace the generic body wrapper or stack a second watchdog. | S1 implementation evidence and focused AI transport/compaction-adaptive tests. |
| Provider-family timeout precedence | Resolved by approved BL-01: 900k generic/opencode-go chunk, 300k local header, target Gemini/DeepSeek 600k family headers, explicit overrides, no implicit total. | S1 preserves the approved defaults and target family behavior. |
| Host binding of one coordination pair | The exact route-build step and private SDK profile inheritance must be proven. | S3 dual-host/private-instance/alias tests. |
| Config.update publication boundary | The existing reload owner or revision-aware sibling reconciliation must provide attributable completion. | S3 delayed validation, real abort, post-rename commit and reader evidence. |
| Compaction removal guard source | An existing durable record may or may not prove retention/identity; otherwise a narrow compaction-specific record is required. | S4 log-on/off, reopen, rollback and fresh-sequence tests. |
| Old retained-range evidence | Trusted snapshots/exports may be unavailable; missing `keepID` cannot be reconstructed. | S4 genuine full legacy versus unprovable old-log checkpoint controls and explicit recovery limitation. |
| Actual selected-sender interception | Arbitrary SDKs may use a transport outside the supplied fetch; native WS and compatibility paths differ. | S5 HTTP/native WS/compatibility/injected-fetch negative controls; record any unproven package. |
| Electron hook coverage and PTY interval | The second hook and established-frame behavior require actual Electron/Desktop evidence. | S2 deterministic and packaged Desktop/Electron evidence. |
| App unit harness condition | Verified instruction says `--conditions=browser`; local `package.json` currently declares `--conditions=solid`. | Tasks must reconcile the package script before the migrated harness runs. |
| Lab fixture mapping | Rename records mix R100 and deletion+new. | Tasks semantic fixture mapping. |
| Generated outputs | Protocol/client generation is concurrent with fork schema extensions. | Slice-owned `check:generated` evidence. |
| Runtime/artifact validation | No runtime validation occurred in Plan. | S2/S5/S6 post-authorization lanes; packaged connector lanes remain distinct. |

## Complexity Tracking

| Potential complexity | Why retained | Simpler alternative rejected because |
| --- | --- | --- |
| One generation gate plus resource coordination | Required for cross-graph admission and config safety. | Per-graph gates allow destructive config replacement beneath a live generation. |
| Separate fallback intent service | Required for early recovery visibility before durable commit. | Persisting or staging behind the gate creates a circular wait. |
| Exact Ended/Published publication authority plus projector validation | Required for crash-safe compaction without a new format. | Deriving publication from summary content or tail metadata makes incomplete work authoritative; a new terminal format adds a second authority and compatibility lane. |
| Attempt-scoped telemetry owner | Required for retry/fallback attribution. | Message-scoped state lets stale attempts publish into replacements. |
| One action-scoped model-pair exchange phase | Required for symmetric exchange and compensation without a second store. | A global queue or cross-owner barrier violates FR-070/FR-075 and adds serialization. |
| OD-1 option A established-socket boundary | Operator-approved security amendment. | A synchronous per-frame cutoff would require a new admission state machine/transport proxy, prohibited by the TLS commit. |

## HOLD and Authorization

- Plan artifacts are complete as documentation. Tasks planning inventory, the targeted post-Tasks HOLD closure and the IA-01–IA-08 documentation remediation are complete. **No implementation is authorized.**
- Next gate: **targeted independent closure** of the changed decisions, then explicit implementation authorization. No new full historical audit is requested.
- Implementation remains HOLD. Post-implementation validation, slice review, targeted slice-close-hold, and final Convergence govern closure and acceptance, not permission to start. Rebuilt target Desktop/Electron, dual-host, projector-replay, physical-attempt and Lab fixtures are post-edit acceptance evidence, not preconditions for permission to create the implementation.
- The approved Git direction is a controlled upstream-first transplant (D-G). It is not executed. No rebase, merge, cherry-pick, checkout, reset, fetch, worktree creation, transplant, branch change, dependency installation, runtime validation, database inspection, commit, or push occurred during Plan or this remediation.
- The staged feature 016 documents, the index, and the existing Spec Kit integration commit must be preserved before any integration worktree action.

## T098 — Documentation direction confirmation (2026-12-02)

This confirmation verifies the planning record; it does not execute either integration strategy.

- The selected upstream-first transplant direction remains D-G (controlled upstream-first transplant).
- The fallback rebase alternative remains recorded and unselected; no rebase, merge, cherry-pick, checkout, reset, fetch or worktree action was performed.
- Original provenance remains the four commits `89d58e32b3` (Spec Kit), `e3bf79ba28` (TLS), `f77f69205a` (resilience) and `75eac78b27` (telemetry).
- The operator-approved root `AGENTS.md` deletion remains intact; it is not restored, regenerated, relocated or duplicated.
- The staged feature 016 documents, the index and the existing Spec Kit integration commit remain protected.
- The no-execution boundary remains intact: this convergence run executed validation, builds and packaged runtime checks only, with no Git state change, branch movement, staging, commit or upstream update.

T108 remains pending until independent final Convergence (T097) accepts this record.


## Final disposition — 2026-12-02

The development integration is independently accepted within the
operator-approved F04-DEVELOPMENT-SCOPE decision in review-record.md.
The historical Plan/Analyze state above records its original stage.

T108 maintenance is active. Residual F04 is a separate mandatory
Desktop release acceptance gate. No Git integration strategy is
executed by this documentation closure.
