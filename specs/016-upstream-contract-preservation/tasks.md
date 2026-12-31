# Tasks: Contract-Preserving Upstream Integration

**Feature**: `specs/016-upstream-contract-preservation`
**Input**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `quickstart.md`, `contracts/`, `audit/preservation-contract.md`
**Pinned**: base `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`; local `75eac78b27f20096e95b832034208aab0882693f`; target `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
**Status**: ACCEPTED in the operator-approved development scope (2026-12-02). S1–S6 independent reviews and scoped Convergence are complete. Residual F04 is an OPEN Desktop release gate, not PASS. T108 maintenance is active. Historical Analyze HOLD and the actual gate sequence remain recorded.

## How to read this task list

- Every task is a future migration action. None is executed by Tasks.
- `Type:` classifies the task as preserving an existing valid baseline contract, restoring an applicable contract lost before integration, adapting a contract to a changed upstream owner, preserving an accepted limitation, revalidating a changed boundary, or awaiting a bounded evidence/operator decision.
- Paths are current pinned-local or feature-016 documentation paths. A path in a task is not proof that the file will remain at that path after integration; it is the evidence/owner location to inspect.
- `[P]` means parallelizable with other `[P]` tasks in the same phase when their files do not conflict.
- Story labels map to the specification's user stories: US1 TLS/admission, US2 configuration/prompt lifetime, US3 recovery/transport, US4 compaction, US5 telemetry, US6 composer/final rate, US7 public contracts/upstream, US8 evidence/review, US9 model pair.
- The structural validator is authoritative for inventory shape only:
  `python3 specs/016-upstream-contract-preservation/scripts/validate-traceability.py`

---

## Phase 1: Setup, baseline freeze and gate record

**Purpose**: Freeze the Tasks-phase inventory, preserve the planning artifacts and record the pre-implementation gates. No source or branch action.

- [x] T001 Verify the pinned base/local/target objects and record the exact revision triple in `specs/016-upstream-contract-preservation/tasks.md`; do not checkout, fetch or mutate refs. (type: preserve)
- [x] T002 [P] Preserve all feature 016 planning artifacts outside any future integration worktree, including `specs/016-upstream-contract-preservation/contracts/traceability-ledger.json`, `source-coverage.json`, `baseline-discrepancies.json`, `assertion-preservation.json` and `changed-path-disposition.json`. (type: preserve)
- [x] T003 [P] Re-run `specs/016-upstream-contract-preservation/scripts/validate-traceability.py` and confirm set equality for 120 documents, 511 requirements, 348 task records, 271 commit blocks, 4,385 document blocks, 557 changed paths, 167 fork test/fixture paths, 155 feature 016 FR/NR/SC, 79 acceptance scenarios and 13 CP clauses. (type: revalidate)
- [x] T004 [P] Record the selected controlled upstream-first transplant direction, the fallback rebase alternative, original-ref preservation, AGENTS.md disposition and the no-execution boundary in `specs/016-upstream-contract-preservation/plan.md`; do not authorize or execute either strategy. (type: preserve)
- [x] T005 [P] Confirm the feature 016 amendment set in `specs/016-upstream-contract-preservation/contracts/source-coverage.json` remains limited to AMD-001–AMD-008 and that no current-code contradiction was silently promoted to supersession. (type: revalidate)
- [x] T006 [P] Confirm the baseline discrepancy records BL-01–BL-06 plus CMP-BL-01/02/03 and TEL-BL-01 in `specs/016-upstream-contract-preservation/contracts/baseline-discrepancies.json` retain their exact observed behavior, cause, severity, proposed disposition and recommended treatment. (type: revalidate)
- [x] T007 [P] Confirm the accepted OD-1 decision in `specs/016-upstream-contract-preservation/spec.md` and `contracts/traceability-ledger.json` is not reopened and that BL-04 remains an accepted deviation. (type: preserve)
- [x] T008 Record the pre-implementation gate state in `specs/016-upstream-contract-preservation/review-record.md`: Tasks complete as planning inventory; independent Analyze returned HOLD with IA-01–IA-08 and documentation remediation is recorded; targeted independent closure pending; implementation HOLD; no Git action. (type: preserve)

**Checkpoint**: Planning artifacts are frozen and structurally valid. No implementation is authorized.

---

## Phase 2: Foundational evidence, decisions and Analyze gate

**Purpose**: Resolve or explicitly bound the material baseline questions and obtain independent Analyze of the complete inventory. These gates block all slices.

- [x] T009 Run targeted independent closure of the changed IA-01–IA-08 decisions in `spec.md`, `plan.md`, `tasks.md`, `contracts/traceability-ledger.json`, `contracts/source-coverage.json`, `contracts/assertion-preservation.json` and `contracts/baseline-discrepancies.json`; verify the amended compaction, model-pair, dispatch, timing, managed-service and config decisions and their keepers. Do not repeat the full historical census or implement. (type: awaiting bounded evidence)
- [x] T010 Record the approved BL-01 amendment in `specs/016-upstream-contract-preservation/spec.md` and `contracts/baseline-discrepancies.json`: preserve 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family headers, explicit numeric/false precedence, no implicit total. Do not restore 150,000 ms. (type: preserve)
- [x] T011 Record the approved BL-06 amendment in `specs/016-upstream-contract-preservation/spec.md` and `contracts/baseline-discrepancies.json`: retain V2 `POST /api/session/:sessionID/prompt` and `data: SessionInbox.User`, preserve lifetime/`resume: false`, and do not restore the V1 `prompt_async`/literal 204 contract. (type: preserve)
- [x] T012 Record the approved BL-02 decision and bounded evidence in `specs/016-upstream-contract-preservation/spec.md`, `contracts/baseline-discrepancies.json` and `contracts/s1-transport-telemetry.md`: eligible native local-Splash SSE compaction receives the same request-local adaptive policy; non-SSE, remote, explicit-override and hook-supplied summaries do not. Restoration is an S1 implementation action, not a pre-migration fix. (type: restore)
- [x] T013 Record the approved BL-03 decision and bounded evidence in `specs/016-upstream-contract-preservation/spec.md`, `contracts/baseline-discrepancies.json` and `contracts/s1-transport-telemetry.md`: adaptive support is limited to the native eligible SSE route; arbitrary AI SDK compatibility routes keep fixed timing and explicit overrides; no second watchdog or custom SDK algorithm. (type: preserve accepted limitation)
- [x] T014 Reconfirm BL-04 and BL-05 in `specs/016-upstream-contract-preservation/spec.md` and `contracts/baseline-discrepancies.json`: OD-1 remains accepted; adaptive Splash remains opt-in; no default-promotion work is authorized. (type: preserve accepted limitation)
- [x] T015 Record the exact harness separation: pinned local `packages/app/package.json:23` uses `--conditions=solid`; target line 24 uses `--conditions=browser`. TBV-08 baseline uses solid; migrated validation uses browser. Do not modify the local harness before baseline checks. (type: preserve)
- [x] T016 Verify every slice has a first executable action and a known evidence prerequisite outside this task list. If a slice still lacks the exact API/seam evidence required by CP-13, record the bounded pre-implementation blocker in `contracts/assertion-preservation.json` and do not start that slice. (type: awaiting bounded evidence)

**Checkpoint**: The planning inventory is ready for independent Analyze; approved operator decisions are recorded and remaining evidence prerequisites are explicit. Implementation still HOLD until Analyze and explicit authorization are recorded.

---

## Phase 3: S1 — Transport, executor and provider telemetry transport

**Goal**: Preserve per-read SSE liveness, explicit total timeout, adaptive Splash timing, cancellation classification and MLX/Splash transport on the current `RequestExecutor`.

**Independent Test**: Run `packages/ai/test/http-timeout.test.ts`, `request-transport.test.ts`, `mlx-telemetry.test.ts`, `splash-telemetry.test.ts`, `promise.test.ts` and the core provider/model-resolver/aisdk/transport suites after the slice compiles. Verify healthy/silent/total/cancel/disabled controls, adaptive arithmetic/clamp, one watchdog, MLX executor/credential/redirect/cancellation and Splash opt-in/no extra request.

- [x] T017 [P] [US3] Prepare the exact existing `RequestExecutor.withBodyTimeouts` body-read policy seam and first directly executable adaptive edit in `packages/ai/src/route/executor.ts` and `packages/ai/src/route/transport/http.ts`; record the seam in `contracts/assertion-preservation.json`. Do not add a transport-level watchdog. (type: awaiting bounded evidence)
- [x] T018 [US3] Preserve ordinary timeout normalization, header/total minimum, status classification and statuses 101/204/205/304 bypass in `packages/ai/src/route/executor.ts` and `packages/ai/src/route/transport/http.ts`. (type: preserve)
- [x] T019 [US3] Restore/adapt the request-scoped adaptive per-read policy at the existing `withBodyTimeouts` body-read owner and the eligible native compaction request path in `packages/core/src/session/model-request.ts`/`compaction.ts`, without replacing the generic body wrapper or stacking a second watchdog. (type: restore)
- [x] T020 [US3] Preserve per-read idle failure, explicit whole-request deadline, disabled `false` semantics and abort-vs-consumer-cancellation classification in `packages/ai/src/route/transport/http.ts` and `packages/ai/src/schema/options.ts`. (type: preserve)
- [x] T021 [P] [US3] Preserve the adaptive algorithm and cache identity: 300,000 ms initial, five ≥100 ms nonempty samples, longest exclusion, 10x basis, 30,000–300,000 ms clamp, fixed pending-read deadline, loopback/effective-endpoint check, and explicit numeric precedence in `packages/ai/src/route/transport/http.ts`, `packages/core/src/provider.ts`, `packages/core/src/model-resolver.ts`, `packages/core/src/session/model-request.ts` and `packages/core/src/aisdk.ts`. Keep arbitrary AI SDK compatibility routes on fixed timing. (type: preserve)
- [x] T022 [US5] Preserve MLX as a peer adapter: configured RequestExecutor, executor-wide/scoped/prepared hooks, injected transports, credential/transport identity, redirect rejection, actual cancellation and Bun request-timeout disabling in `packages/ai/src/telemetry/mlx.ts` and the configured executor/platform; preserve adapter transport and cleanup in S1. Actual runner attachment, independent supervision and the held-readiness first-send/settlement keeper belong to S5 T072/T075. (type: adapt)
- [x] T023 [US5] Preserve Splash telemetry opt-in, two-boundary stripping, raw-frame observation of the already-selected stream, no `return_progress`, no extra request/poll and no runtime switch in `packages/ai/src/telemetry/splash.ts` and provider/request control owners; verify raw-frame equivalence in S1. Actual attempt-local Step attachment belongs to S5 T072, using the existing selected-native `includeRaw` path when equivalent. (type: preserve)
- [x] T024 [US3] Preserve exactly one bounded terminal diagnostic summary per applicable stream (not fewer), passive sink isolation, no per-chunk logging and expired-callback timer discipline in `packages/ai/src/route/transport/http.ts` and `packages/ai/src/route/executor.ts`. (type: preserve)
- [x] T025 [US3] Preserve the approved BL-01 defaults in `packages/core/src/provider.ts`, `packages/core/src/model-resolver.ts` and the target executor: 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family headers, explicit numeric/false precedence, no implicit total. Do not restore 150,000 ms. (type: preserve)
- [x] T026 [P] [US3] Rehome/extend the AI liveness assertions in `packages/ai/test/http-timeout.test.ts` and `packages/ai/test/request-transport.test.ts`, plus the eligible native compaction adaptive evidence in `packages/core/test/session-compaction.test.ts`/`session-model-transport.test.ts`, for healthy, silent, total, cancel, disabled, adaptive, fresh-sample and non-SSE/override controls; preserve old/new identity in `contracts/assertion-preservation.json`. (type: revalidate)
- [x] T027 [P] [US5] Rehome the MLX/Splash assertions in `packages/ai/test/mlx-telemetry.test.ts` and `packages/ai/test/splash-telemetry.test.ts`; preserve credential rotation, feed reuse, redirect and no-extra-request semantics. (type: revalidate)
- [x] T028 [US8] Update the S1 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`; record pre-existing BL-01/BL-02/BL-03 evidence separately from any migration-induced regression. (type: revalidate)
- [x] T029 [US8] Perform independent S1 review and targeted slice-close-hold only if a finding fails; record the verdict in `specs/016-upstream-contract-preservation/review-record.md`. Do not waive a failed finding by aggregate success. (type: revalidate)

**Checkpoint**: S1 compiles and its focused suites pass with the required positive/negative assertions. No double watchdog; no adaptive default; no MLX/Splash inference from provider ID.

---

## Phase 4: S2 — TLS trust, managed admission, Desktop and PTY

**Goal**: Preserve verified trust, managed admission, generation retirement, Electron hooks and persistent PTY authority on the current Desktop lifecycle.

**Independent Test**: Exercise selector-free bundled startup, explicit system, dirty recovery/fail-closed, managed matching/opposite/unknown, refusal no spawn/stop/replace/handoff, retired SDK zero new work, credential revocation, both hooks, independent unmarked traffic, PTY ticket/post-ticket/handshake/frame boundaries, post-observation zero frames, and the residual OD-1 interval.

- [x] T030 [P] [US1] Prepare the exact current `BackgroundService`/`ApplicationLifecycle`/`Shutdown`, `service-probe.ts` and `windows/security.ts` seam evidence and first executable edit in `packages/desktop/src/main/service/background-service.ts`, `background-service-machine.ts`, `packages/client/src/service-probe.ts` and `packages/desktop/src/main/windows/security.ts`. (type: awaiting bounded evidence)
- [x] T031 [P] [US1] Preserve the TLS verifier and bootstrap core: selector parsing before protected work, effective-set verification, evidence invalidation, SEA detection and approved runtime flags in `packages/util/src/tls-ca.ts`, `packages/cli/src/bootstrap.ts` and `packages/cli/src/util/process.ts`; remove the inherited unconditional `--use-system-ca` from `packages/cli/script/build.ts` and `packages/cli/src/node/target.ts` while retaining unrelated required flags. (type: preserve)
- [x] T032 [US1] Adapt managed connection discovery/adoption/reuse and the Desktop sidecar lifecycle to the current `BackgroundService` construction; extend shared authenticated probe evidence/decision for both Promise and Effect clients, treat the early Desktop probe as candidate-only, and require checked acquisition before credential/ready publication in `packages/cli/src/services/server-connection.ts`, `standalone.ts`, `packages/client/src/{promise,effect}/service.ts`, `packages/client/src/service-probe.ts` and `packages/desktop/src/main/service/background-service.ts`. (type: adapt)
- [x] T033 [US1] Preserve generation retirement and synchronous credential revocation at the Desktop main-process denial boundary in `packages/desktop/src/main/service/sidecar-credentials.ts` and `background-service-machine.ts`; keep ordered `SidecarChanged` publication; retain the originating SDK generation through queued requests, PTY ticket preparation, post-ticket validation, upgrade and frame dispatch. (type: preserve)
- [x] T034 [US1] Preserve both Electron hooks and exact generation/origin HTTP(S)/WS/WSS checks in `packages/desktop/src/main/windows/security.ts`; keep independent unmarked traffic and ticket-authenticated WS without borrowed Basic credentials. (type: preserve)
- [x] T035 [US1] Preserve persistent PTY authority captured before async preparation, ticket/post-ticket checks, handshake marker and send guard in `packages/client/src/solid/pty.ts`; apply OD-1 only to already-established sockets and claim no upper bound or synchronous cutoff. (type: preserve accepted limitation)
- [x] T036 [US1] Preserve the observational CA badge and health identity in `packages/app/src/runtime/server/health-machine.ts`, `health.ts`, `packages/app/src/shell/titlebar/titlebar.tsx`, `packages/server/src/server-info.ts` and `packages/protocol/src/groups/server.ts`; keep optional `tlsCaMode` and no second poller. (type: preserve)
- [x] T037 [US1] Complete the CP-03 connector trust matrix inventory for provider inference, AI SDK, native WSS, provider discovery/auth, MLX feeds, MCP transports, plugin acquisition/update, workers and managed subprocesses; record the actual connector/fixture evidence in `contracts/assertion-preservation.json` and keep ordinary HTTPS evidence from discharging native WSS, npm, MCP, Electron or packaged-artifact claims. Do not rerun unaffected lanes mechanically. (type: awaiting bounded evidence)
- [x] T099 [US1] Add and run the checked-owner negative controls: early probe with zero credential/ready publication; unmatched, wrong-owner, redirected and malformed authenticated evidence; registration change during acquisition with no stop/spawn/PTY effect; ordinary stop reselection not treated as owner proof; both Promise and Effect clients. (type: revalidate)
- [x] T038 [P] [US1] Rehome the CLI TLS/connection assertions in `packages/cli/test/tls-ca-mode.test.ts`, `tls-ca-mode.integration.test.ts`, `tls-ca-mode.network-gates.test.ts`, `server-connection.test.ts`, `standalone.test.ts` and `service-lifecycle.test.ts`; preserve fixture and native-artifact command semantics. (type: revalidate)
- [x] T039 [P] [US1] Rehome the Desktop/PTY assertions in `packages/desktop/src/main/service/admission-integration.test.ts`, `background-service-machine.test.ts`, `sidecar-credentials.test.ts`, `packages/desktop/src/main/windows/security.test.ts`, `packages/client/test/solid-pty.test.ts`, `service-decision.test.ts` and `service-reconnect.test.ts`. (type: revalidate)
- [x] T040 [P] [US1] Rehome the App/SDK health and admission assertions in `packages/app/src/runtime/server/admission-consumption.test.ts`, `health.test.ts`, `health-machine.test.ts`, `packages/app/src/shell/titlebar/titlebar-ca-badge.test.ts` and `packages/sdk/test/tls-ca-attestation.test.ts`. (type: revalidate)
- [x] T041 [US1] Preserve `ServerInfo` controlled-managed vs embedded distinction and current evidence reporting at response construction in `packages/server/src/server-info.ts` and `packages/server/src/handlers/server.ts`. (type: adapt)
- [x] T042 [US8] Update the S2 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`; record the OD-1 residual interval as accepted evidence boundary, not a defect. (type: revalidate)
- [x] T043 [US8] Perform independent S2 review and targeted slice-close-hold only if a finding fails; record the verdict in `review-record.md`. (type: revalidate)

**Checkpoint**: S2 compiles and focused CLI/server/Desktop/client/App/SDK suites pass. Actual Electron/Desktop evidence is required for any packaged or WS/WSS claim; the OD-1 interval remains measured, not bounded.

---

## Phase 5: S3 — Configuration integrity, generation admission and prompt lifetime

**Goal**: Preserve one process-wide gate, resource identity, ordered config commit, staged fallback intent and accepted prompt lifetime on the current host/instance architecture.

**Independent Test**: Use two live hosts through the public embedded SDK and production route roots with separate application builds targeting the same global configuration. Verify dual-host admission, alias identity, distinct namespace isolation, out-of-order validation, earlier failure/later success, later precommit failure, sparse fields, parked interruption, no leaked lease, accepted prompt beyond HTTP scope and declared HTTP 500/204 outcomes.

- [x] T044 [P] [US2] Prepare the exact host-inheritance, effective Global/FSUtil identity and Config.update publication seam evidence in `packages/core/src/effect/app-node-builder.ts`, `location-services.ts`, `instance.ts`, `packages/sdk/src/internal/host.ts`, `packages/sdk/src/internal/instances.ts`, `packages/server/src/routes.ts`, `packages/core/src/config.ts` and `packages/core/src/session/execution.ts`; record the first executable edit and whether the profile has a verified writable config resource. (type: awaiting bounded evidence)
- [x] T045 [US2] Preserve the approved BL-06 V2 contract in `packages/core/src/session/session.ts`, `packages/core/src/session/inbox.ts`, `packages/server/src/handlers/session.ts` and `packages/protocol/src/groups/session.ts`: `POST /api/session/:sessionID/prompt` returns `data: SessionInbox.User`; no V1 `prompt_async`/literal 204 restoration. Depends on T011. (type: preserve)
- [x] T046 [US2] Preserve `ResourceCoordination` and `SessionGenerationAdmission`: one effective gate, namespace/canonical-directory identity, reservation/grant/lease/fairness/interruptibility and outer interruptibility restoration in `packages/core/src/effect/resource-coordination.ts`, `packages/core/src/session/generation-admission.ts` and `packages/core/src/session/run-coordinator.ts`; borrow one resource-qualified admission/intent pair before dependent consumers and bind the same values to Config and Execution. (type: preserve)
- [x] T047 [US2] Adapt the config transaction to the current Config/host ownership: reserve order before validation, validate, stage fallback intent before exclusive admission, acquire in the coordinator-owned operation, apply sparse latest-document patch, write unique temp, preserve mode, rename, and publish coherently through the existing reload owner or revision-aware sibling reconciliation in `packages/core/src/config.ts`; preserve unrelated external watch updates and the 500/204 outcomes without inventing a mandatory postpublication operation. (type: adapt)
- [x] T048 [US2] Preserve `FallbackRuntimeIntent` as revisioned process-local intent with committed revision separate from staged intent, and preserve recovery's intent-then-committed-then-legacy resolution in `packages/core/src/config/fallback-runtime-intent.ts` and `packages/core/src/session/runner/llm.ts`. (type: preserve)
- [x] T049 [US2] Adapt accepted prompt lifetime and the chosen HTTP route in `packages/core/src/session/session.ts`, `packages/core/src/session/inbox.ts`, `packages/server/src/handlers/session.ts` and `packages/protocol/src/groups/session.ts`; ensure acceptance returns before generation and cancellation releases exactly once. If the operator selects restoration, this task restores the lost 204 contract; otherwise it records the approved amendment. Depends on T045. (type: restore)
- [x] T050 [US2] Preserve the declared `CONFIG_COMMITTED_BUT_UNPUBLISHED` / `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE` HTTP 500 identities, generic-failure distinction and 204 diagnostic-only success in `packages/server/src/handlers/config.ts`, `packages/protocol/src/groups/config.ts` and generated clients. (type: preserve)
- [x] T051 [P] [US2] Rehome the core config/admission/resource assertions in `packages/core/test/config/config.test.ts`, `config/fallback-runtime-intent.test.ts`, `session-generation-admission.test.ts`, `effect/resource-coordination.test.ts`, `effect/app-node-builder.test.ts`, `session-run-coordinator.test.ts`, `session-prompt.test.ts` and `session-execution.test.ts`. (type: revalidate)
- [x] T052 [P] [US2] Rehome the SDK embedded and server config assertions in `packages/sdk/test/embedded.test.ts`, `packages/server/test/config.test.ts`, `session-instances.test.ts` and `defect-response.test.ts`. (type: revalidate)
- [x] T053 [US2] Run the dual-host public SDK integration scenario for same-resource coordination, alias identity, distinct namespace isolation, private SDK instance, accepted prompt beyond HTTP scope, real PATCH abort, one post-rename commit and declared config outcomes; record it in `contracts/assertion-preservation.json`. (type: revalidate)
- [x] T100 [US2] Add the workerd/read-only/inline/injected profile control: no mutable isolated config writer is created, ordinary inference still runs, and any unresolved custom-profile applicability is recorded as a bounded capability prerequisite rather than repository-wide discovery. (type: revalidate)
- [x] T054 [US8] Update the S3 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`; record BL-06 separately from migration-induced regressions. (type: revalidate)
- [x] T055 [US8] Perform independent S3 review and targeted slice-close-hold only if a finding fails; record the verdict in `review-record.md`. (type: revalidate)

T048 delivers the tested resolver in `ConfigFallback.resolveRuntime`. S5 owns its invocation at the recovery sender and the candidate freshness check. See [S3 execution](audit/s3-execution.md).

**Checkpoint**: S3 compiles and focused config/admission/prompt suites pass. No per-graph gate, no durable intent, no prompt hang, no leaked lease, no missing 204/declared-error contract.

---

## Phase 6: S4 — Durable compaction publication

**Goal**: Preserve the final durable `SessionEvent.Compaction.Published` boundary and all projection/deletion/fork guarantees while retaining upstream background compaction and subagent checkpoints.

**Independent Test**: Inject interruption before/after identity, summary, publication and failure cleanup; reopen with prior/complete-unpublished/failed/cancelled/deleted/forked states; verify prior projection, pending work, current response, replay idempotence, deletion guards, fork remap, Unicode/reader-equivalent content and bounded cost.

- [x] T056 [P] [US4] Prepare the exact target projector transaction/replay, `Bus.publishAll`, `SessionMessageUpdater`, `SessionHistory`, fork and client-reducer seam evidence in `packages/core/src/session/projector.ts`, `compaction.ts`, `history.ts`, `packages/core/src/bus.ts`, `packages/schema/src/session-event.ts` and `packages/client/src/solid/data.ts`; record the first executable edit. (type: awaiting bounded evidence)
- [x] T057 [US4] Preserve the existing durable `Compaction.Ended`/`Compaction.Published` pair with exact candidateID/summaryID identity in `packages/schema/src/session-event.ts` and `packages/core/src/session/compaction.ts`; use `Bus.publishAll` for the successful terminal batch and do not add a second publication event or new representation. (type: preserve)
- [x] T058 [US4] Adapt projector validation/replay into the current event dispatch in `packages/core/src/session/projector.ts`: `Ended` completes an exact unpublished row without authority/epoch; `Published` validates the exact pair and advances authority/epoch; a second-projector rejection rolls back projection, event log and sequence for the whole batch; no precommit notification. (type: adapt)
- [x] T059 [US4] Preserve separate model-visible, pending-work and current-response projections, strict legacy/new-format eligibility (all markers absent for legacy; complete published pair for fork format), strict successful finish and malformed-new-format non-legacy behavior in `packages/core/src/session/history.ts`, `projector.ts`, `compaction.ts` and the Solid reducer. (type: preserve)
- [x] T060 [US4] Preserve durable deletion evidence, owner-level uniqueness, type guards, one-compaction-per-owner, child-copy fork remap, reader-equivalent content, published full summary without tail, `context: 0` unknown and bounded consistency cost in `packages/core/src/session/projector.ts`, `history.ts` and `compaction.ts`. (type: preserve)
- [x] T061 [P] [US4] Rehome the core compaction/projector/fork assertions in `packages/core/test/session-compaction.test.ts`, `session-native-compaction.test.ts`, `session-compaction-transport.test.ts`, `session-projector.test.ts`, `session-create.test.ts`, `session-history.test.ts` and `session-fork.test.ts` where present. (type: revalidate)
- [x] T062 [P] [US4] Rehome the schema event assertions in `packages/schema/test/session-event.test.ts` and `event-manifest.test.ts`, and the client Solid reducer assertions, preserving decode/encode, manifest identity and exact-row pending versus published authority; when the authoritative event schema changes, own the `packages/protocol`/`packages/client` regeneration and two-generation check in this slice. (type: revalidate)
- [x] T063 [US4] Run the targeted crash/replay matrix and background/subagent checkpoint preservation for S4; record exact evidence in `contracts/assertion-preservation.json`. Do not add per-token consistency checks. (type: revalidate)
- [x] T101 [US4] Add the durable `Ended` payload for projection-required retained-range/checkpoint evidence using the authoritative schema; preserve metadata decoding where present, reject conflicting evidence, and do not change the whole Bus envelope or enable global event logging. (type: adapt)
- [x] T102 [US4] Add the log-independent compaction removal guard: prefer an existing durable record only when its retention/identity semantics are proven, otherwise a narrow compaction-specific identity/removal record; test log on/off, process reopen, fresh-sequence recreation and rollback when the deletion transaction fails. (type: restore)
- [x] T103 [US4] Add the S4 negative-control matrix: second-projector batch rollback, `Ended`-only replay, separate pair delivery, wrong/missing/stale/deleted identity at a fresh sequence, durable metadata replay, genuine full legacy versus unprovable old checkpoint, invalid marker combinations, child-copy cutoff/unsettled `keepID`, earlier valid checkpoint after failed/unpublished candidate. (type: revalidate)
- [x] T064 [US8] Update the S4 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`. (type: revalidate)
- [x] T065 [US8] Perform independent S4 review and targeted slice-close-hold only if a finding fails; record the verdict in `review-record.md`. (type: revalidate)

**Checkpoint**: S4 compiles and compaction/projector/history/fork suites pass. No incomplete, failed, cancelled, unpublished or deleted compaction becomes authoritative; replay is idempotent.

---

## Phase 7: S5 — Runner, recovery and physical-attempt telemetry

**Goal**: Treat runner recovery and attempt telemetry as one migration on the current `Position`/inbox boundary, preserving physical dispatch and settlement semantics.

**Independent Test**: Drive the production runner with non-retryable failure, exhausted budget, backoff changes, actual dispatch, tool settlement/unknown effect/cancellation, retries reusing one AssistantMessage, fallback transitions, terminal native timings, malformed data and late callbacks. Record exact request/attempt/span counts and published telemetry.

- [x] T066 [P] [US3] Prepare the exact selected-sender, `ai.loop` step-event, `endsTurnTool`, `Position`/inbox, finish-flattening and durable-publisher seam evidence in `packages/core/src/session/runner/index.ts`, `llm.ts`, `step.ts`, `publish-llm-event.ts`, `packages/core/src/session/inbox.ts`, `packages/ai/src/route/client.ts`, `packages/ai/src/route/executor.ts`, `packages/ai/src/route/transport/http.ts`, `packages/core/src/aisdk.ts`, `packages/core/src/session/model-request.ts` and `packages/core/src/session/model-transport.ts`; record the first executable edit. (type: awaiting bounded evidence)
- [x] T067 [US3] Preserve recovery independence from retry, exact non-retryable/exhausted-budget counts, backoff re-resolution, original failure identity and no fallback after cancellation or unsafe tool outcome in `packages/core/src/session/runner/llm.ts` and `retry.ts`. (type: preserve)
- [x] T068 [US3] Preserve tool safety: unstarted replay, settled continuation without re-execution, unknown executing stop, durable `resulted` distinct from `settled`, repair-before-step-failure and one external action in `packages/core/src/session/runner/publish-llm-event.ts` and `step.ts`; keep the actual publisher/runner keeper, not a mock classifier. (type: preserve)
- [x] T069 [US3] Preserve physical attempted identity and preparation snapshots: credit only at accepted dispatch, transient failed-preparation exclusion by model/variant/revision, reconsider newer variant/identical selection, clear on dispatch, and immutable in-flight attempt in `packages/core/src/session/runner/llm.ts` and `step.ts`; place one per-generation freshness acceptance at the actual selected sender after the last awaited hook/body conversion, including injected fetch and native WS paths, without inheriting into recursive middleware. (type: preserve)
- [x] T070 [US3] Preserve `Fresh`/`Continue`/`BetweenTurns`, steer/control precedence, move/reload continuation, `endsTurnTool`, `needsContinuation` and flattened finish reason/detail/raw in `packages/core/src/session/runner/index.ts`, `step.ts`, `publish-llm-event.ts` and `packages/core/src/session/inbox.ts`. (type: preserve)
- [x] T071 [US5] Adapt attempt registration/dispatch/output-start/stream-end/settlement/failure/interruption/discard and optional monotonic `generationState` to the current runner in `packages/core/src/session/runner/step.ts`, `telemetry.ts` and `packages/schema/src/session-event.ts`. (type: adapt)
- [x] T072 [US5] Preserve native terminal arbitration, provisional-until-success, repeated-terminal invalidation, MLX/Splash peer ownership and observational telemetry in `packages/core/src/session/runner/step.ts`, `telemetry.ts`, `packages/ai/src/telemetry/mlx.ts` and `splash.ts`. Integrate both adapters from S1 here; MLX auth/readiness must not gate actual first send or prompt settlement; use scoped cancellation and omit missed-start native observations. (type: preserve)
- [x] T073 [P] [US3] Rehome runner/recovery/tool assertions in `packages/core/test/session-runner.test.ts`, `session-runner-retry.test.ts`, `session-runner-tool-events.test.ts`, `session-step.test.ts`, `session-handoff-real.test.ts` and `session-model-transport-live.test.ts`; preserve CP-05/CP-06/CP-08 keeper identities. (type: revalidate)
- [x] T074 [P] [US5] Rehome telemetry assertions in `packages/core/test/session-telemetry.test.ts`, `packages/ai/test/mlx-telemetry.test.ts`, `packages/ai/test/splash-telemetry.test.ts`, `packages/app/src/session/telemetry.test.ts`, `timeline/telemetry.test.ts` and `telemetry-owner.test.ts`. (type: revalidate)
- [x] T075 [US5] Run the targeted same-message retry, terminal timing, blocked-tool, stalled publisher, indefinitely held MLX auth/readiness with independent first-send/settlement, and attempt-sequence keepers; record exact request/attempt counts in `contracts/assertion-preservation.json`. (type: revalidate)
- [x] T104 [US3] Add the dispatch/settlement negative-control matrix: paused auth, paused hook, injected fetch, queue/handshake suspension, no-send fallback, definitive WS rejection then HTTP, ambiguous delivery no replay, retired generation, recursive middleware, both H4 revisions, and the durable tool failure keeper with one external execution/request and zero retry/fallback/durable success. (type: revalidate)
- [x] T105 [US5] Add the telemetry reader/MLX controls: native HTTP/WSS/schema clients distinguish service refusal from absence; MLX readiness held indefinitely does not delay first send; warm-feed attribution; cancellation/cleanup; missed-start omission; observational publication stays outside the durable Step publisher. (type: revalidate)
- [x] T076 [US8] Update the S5 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`; separate pre-existing gaps from migration regressions. (type: revalidate)
- [x] T077 [US8] Perform independent S5 review and targeted slice-close-hold only if a finding fails; record the verdict in `review-record.md`. (type: revalidate)

**S5 target-closure note (2026-12-02)**: T066–T076 and T104 are complete. T105 now closes with the actual S5 SDK gate plus the S6 reader owner and its native reader controls: `test/aisdk.test.ts` 51 pass / 0 fail / 179 assertions; native HTTP/WSS/schema `session-model-transport-live.test.ts` 11 pass; client service decision/reconnect 37 pass; CLI server connection 15 pass; SDK TLS attestation 6 pass; MLX/Splash 19 pass; core telemetry/runner 272 pass; restored App reader/owner/selector 48 pass and Session UI generation telemetry 11 pass. The authoritative S5 core gate remains 329 pass / 0 fail / 1537 assertions. Evidence is under `opencode-016-s6-run/s5-evidence/`. The coordinator independently accepted the S5 corrective source and additional evidence after verifying all 34 reviewed source identities with zero mismatches; T077 closed on that recorded verdict in `review-record.md`.

**Checkpoint**: S5 compiles and runner/recovery/telemetry suites pass. No fallback-in-retry-loop, unknown-effect replay, settled-result discard, cancelled restart, in-flight retarget, message-scoped telemetry, last-event-wins or telemetry-caused failure.

---

## Phase 8: S6 — Composer, model-pair ownership and timeline

**Goal**: Rehome model-pair and telemetry presentation contracts into the current app owners without a global action queue or second store.

**Independent Test**: Drive both composer layouts, both timelines, normal/new-session/draft/session-without-ID flows, rapid selections, opposite-slot exchange, variants, explicit None/inactive Same model, hidden/default models, primary acknowledgment expiry, fallback-only failure, primary-record failure, exchange half-failure, late results, reload and reconnect. Inspect live slot count, final metadata, accessibility, focus, responsive/touch and RTL/LTR.

- [x] T078 [P] [US9] Prepare the exact Lab fixture mapping, current `selection.ts`/`fallback-update.ts`/`selection.tsx` seam and app unit condition evidence in `packages/app/src/session/composer/selection.ts`, `packages/app/src/providers/models/`, `packages/app/src/session/` and `packages/session-ui/src/`; record the first executable edit. (type: awaiting bounded evidence)
- [x] T079 [US9] Adapt the existing pure pair rules and one non-durable action-scoped exchange phase into the current composer owner; preserve provider+model identity, symmetric exchange, variant rules, None/Same-model, owner-local direct failure, proven fallback-precommit compensation, authoritative reconciliation of ambiguous outcomes, and no second store/queue/lock/transaction; do not transplant the coalesced-primary-save-triggered cross-owner restore. (type: adapt)
- [x] T080 [US9] Preserve fallback-owner serialization, stale-result suppression and config reconciliation in `packages/app/src/providers/models/fallback-update.ts` and `selection.tsx`; keep immediate user-action-order display, owner-local primary rollback, no global action queue and one failure report. (type: preserve)
- [x] T081 [US6] Preserve the one session telemetry owner, compact composer slot, prefill/decode continuity, stream-end cleanup, no permanent completed-rate row and no Working/scroll/timeline dependence in `packages/app/src/session/telemetry.ts`, `timeline/telemetry.ts` and `packages/session-ui/src/timeline/generation-telemetry.ts`; omit the optional duplicated live rate beside Working while retaining Working itself. (type: preserve)
- [x] T082 [US6] Preserve final response metadata: latest successfully completed represented physical attempt, approximation marker, Copy, whole-turn duration, touch behavior, omission when ambiguous and no turn aggregate/average/borrow in `packages/session-ui/src/timeline/session-timeline-row.tsx` and `timeline-next/row.tsx`; omit the optional redundant completed-header presentation without removing hover/Copy/duration/touch. (type: preserve)
- [x] T083 [US7] Rehome Storybook-to-Lab fixtures semantically with equal or stronger assertions in `packages/app/src/composer/`, `packages/app/e2e/`, `packages/app/test-browser/` and `packages/session-ui/component-tests/`; do not restore historical Storybook paths. (type: revalidate)
- [x] T084 [P] [US9] Rehome composer selection/variant/ordering assertions in `packages/app/src/session/composer/selection.test.ts`, `packages/app/src/providers/models/variant.test.ts` and `packages/app/test-browser/model-selection.test.ts`; preserve the documented C/B sequence, stale-result suppression, direct one-slot failure isolation, still-current fallback-precommit compensation, ambiguous-outcome reconciliation, superseded non-restoration, coalesced-primary-save owner-local behavior and one-report policy. (type: revalidate)
- [x] T106 [US9] Add the S6 branch-specific negative controls for the narrowed compensation scope: coalesced primary workspace save failure does not restore fallback; uncoded network rejection/client cancellation is not precommit proof; committed/ambiguous outcome is not rolled back; superseded exchange writes nothing; newer intent wins; unrelated agent/preferences/visibility survive; failed compensation is reported once. (type: revalidate)
- [x] T085 [P] [US6] Rehome app/session-ui telemetry and timeline assertions in `packages/app/src/session/telemetry.test.ts`, `telemetry-owner.test.ts`, `timeline/telemetry.test.ts`, `packages/session-ui/src/timeline/generation-telemetry.test.ts` and the mobile/projection component specs. (type: revalidate)
- [x] T086 [P] [US7] Run component/browser/desktop/narrow/mobile/touch/RTL/LTR coverage for the composer and both timelines; record fixture semantics and exact controls/focus evidence in `contracts/assertion-preservation.json`. (type: revalidate)
- [x] T087 [US8] Use the target app unit harness condition in `packages/app/package.json` (`--conditions=browser`) for migrated validation; keep the pinned local baseline on `--conditions=solid`. Do not modify the local harness before baseline checks. (type: revalidate)
- [x] T088 [US8] Update the S6 rows and assertion families in `contracts/traceability-ledger.json` and `contracts/assertion-preservation.json`; record any Lab fixture rename as old/new semantic mapping, not coverage. (type: revalidate)
- [x] T089 [US8] Perform independent S6 review and targeted slice-close-hold only if a finding fails; record the verdict in `review-record.md`. (type: revalidate)

**S6 execution note (2026-12-02)**: T078–T088 and T106 close on actual focused evidence. App unit 215 pass / 0 fail / 786 assertions; browser fixture 40 pass / 0 fail / 142 assertions through the real composer owner after the speed-identity closure; selection/variant 70 pass / 0 fail / 224 assertions; composer component 51 pass; Session UI generation telemetry 11 pass; Session UI components 28 pass. The two recorded composer E2E caret cases were diagnosed as a platform chord fixture issue: Chromium on macOS does not bind `Meta+Home`; the platform document-start chord is `Meta+ArrowUp` (established by a plain contenteditable control in the same runtime). The fixture now uses that chord while preserving every expected string and caret assertion, and the complete composer E2E file passes 41 / 0. T089 remains the independent review; T077 closed on the coordinator verdict.

**Checkpoint**: S6 compiles and app/session-ui focused suites pass. No same model in both slots, separate swap/clear, variant borrowing, global queue, second store, permanent rate row, Working-dependent live telemetry, turn aggregate or borrowed final rate.

---

## Phase 9: Polish, cross-cutting validation and convergence

**Purpose**: Complete evidence accounting, generated checks, full focused validation and independent convergence after all applicable slices.

- [x] T090 [P] Run T0 static gates for affected packages using `quickstart.md`; record command, working directory, runtime, OS, architecture, result and unexecuted lanes. (type: revalidate)
- [x] T091 [P] Run T1 focused deterministic suites for S1–S6 using `quickstart.md`; preserve actual exit codes and do not pipe through `tee`, `grep`, `head` or success-producing fallbacks. (type: revalidate)
- [x] T092 [P] Run T2 integration gates for dual-host config, Desktop admission/PTY, Electron hooks, runner/inbox and compaction crash/fork using `specs/016-upstream-contract-preservation/quickstart.md`. (type: revalidate)
- [x] T093 [P] Run T3 generated-contract checks in `packages/protocol` and `packages/client` for every authoritative schema change; verify source/generated agreement and no hand-reconstructed output. (type: revalidate)
- [x] T094 [P] Run T4 runtime/artifact lanes in `specs/016-upstream-contract-preservation/quickstart.md` only for the platforms/artifacts actually claimed; record historical evidence as historical and never as a newly built artifact. (type: revalidate)
- [x] T095 [P] Complete evidence accounting in `contracts/baseline-discrepancies.json` and `contracts/assertion-preservation.json`: pre-existing defects (BL-01/BL-06, CMP-BL-01/02/03, TEL-BL-01 and any bounded evidence gap) are separate from migration-induced regressions. (type: revalidate)
- [x] T096 [P] Verify in `specs/016-upstream-contract-preservation/contracts/assertion-preservation.json` that zero existing fork/upstream assertions were deleted, weakened, skipped, disabled or silently rewritten; verify every intentionally changed assertion has old/new identity and an authorizing requirement. (type: revalidate)
- [x] T107 [US8] Complete the durable maintenance drafts `maintenance/fork-contract.md`, `maintenance/fork-keepers.md` and `maintenance/fork-seams.md`; preserve exact archived 001–016 references and original commit messages, and do not mark future target seams or runtime results as verified. (type: preserve)
### Final convergence execution note (2026-12-02)

T090 passed all ten quickstart package typechecks plus the changed-package checks for Schema, UI, Util, TUI and GUI Plugins; every command exited 0 on the final snapshot. T091 executed the deduplicated S1–S6 focused inventory once: Core S1 155, S3 245, S4 160 and S5 318 tests; AI 103; CLI 157; Server 30; Desktop 33; Client S2 46 and S4 76; SDK 35 and TLS 6; Schema 6; App S2 56 and S6 118; browser fixture 41 / 148 assertions; Session UI generation 11 and components 28; App composer components 52; complete composer E2E 41. Every recorded suite exited 0 with zero failures. T092 controls are covered by those suites and the App/Session UI component surfaces, including selected-sender/ambiguous WS keepers, durable tool settlement, dual-host coordination and Config transactions, V2 accepted-prompt lifetime, compaction publication/replay/deletion/fork, TLS refusal/registration ownership/credential retirement, and both timelines/composer layouts. T093 generated protocol and client outputs matched across two generations: 12 generated paths, digest `14c84232116e3f22b465d09a46da621c24cddafcc3ac410e0c090c8603afe980`, with no generated status change. T095/T096 accounting is recorded in the two contract files. T098 is confirmed in `plan.md` and `review-record.md`. T107 drafts are complete and remain inactive pending T097/T108.

T094 is partially executed and remains open: final macOS arm64 Bun and Node SEA artifacts were built and passed their native matrices; the final dev package built, packed, launched, adopted matching bundled sidecars, refused system/unknown sidecars, reconnected after owner loss, denied a replacement generation, and ran a packaged CLI PTY. Packaged Electron HTTPS/WS(S) denial/injection and Desktop renderer PTY attachment/denial/recovery were not executed because packaged dev disables remote debugging by design and macOS System Events/AX automation permission is absent. The full disposition is in `audit/convergence-execution.md`.

- [x] T097 Run independent final Convergence on the complete implementation, evidence, assertion inventory, generated outputs and runtime/artifact scope; record the verdict in `specs/016-upstream-contract-preservation/review-record.md`. record zero unresolved mandatory findings or keep HOLD. (type: revalidate)
- [x] T098 Confirm in `specs/016-upstream-contract-preservation/plan.md` and `review-record.md` that the selected upstream-first transplant direction (D-G), the fallback rebase alternative, original four-commit provenance, AGENTS.md disposition, index/Spec Kit protection and the no-execution boundary remain intact; do not execute either strategy. (type: preserve)
- [x] T108 [US8] After final Convergence, activate the three maintenance documents as the ongoing contract, retain feature 016 as historical migration evidence, and switch ordinary integration screening to changed-seam triage plus affected keepers rather than a full historical audit. (type: preserve)

**Checkpoint**: All applicable lanes and reviews complete; zero unresolved mandatory findings; no unexecuted lane declared passed.

---

## Dependencies and execution order

```text
Gates (Phase 1–2)
  ├──> S1 Transport/executor/telemetry transport
  │      ├──> S2 TLS/admission/Desktop/PTY
  │      └──> S5 Runner/recovery/telemetry
  ├──> S3 Config/resource coordination/prompt lifetime
  │      └──> S5
  └──> S4 Compaction publication
         └──> S5
S5
  └──> S6 Composer/model-pair/timeline
```

- Phase 1 and Phase 2 block every slice.
- S1, S3 and S4 may proceed in parallel only when their buildable boundaries remain independent.
- S2 depends on S1 for transport contracts, but its TLS/Desktop/PTY work can start after S1's transport boundary compiles.
- S5 consumes S1, S3 and S4; it must remain one coherent runner/recovery/telemetry slice.
- S6 consumes S5's authoritative telemetry/recovery semantics.
- T009 (targeted independent closure) must complete before explicit implementation authorization. T010–T015 are completed operator-decision/documentation gates; D-B/D-M/D-T/D-R/D-H/D-G are approved planning decisions; BL-02 restoration and BL-03 native-only scope remain S1 implementation obligations.
- T025 depends on T010. T045/T049 depend on T011. T012/T013 block S1 adaptive/default decisions but do not authorize implementation.
- T099 depends on T030/T032; T100 on T044/T047; T101–T103 on T057–T060; T104–T105 on T066–T072; T106 on T079/T084.
- T090–T097 depend on the applicable implementation slices; T097 is the final gate; T107 is a documentation draft and T108 activates it only after T097.

## Parallel execution examples

### S1

```text
T017 seam evidence + T026 AI liveness assertions + T027 MLX/Splash assertions can run in parallel.
T018–T024 implementation owners are file-disjoint except the shared HTTP transport; serialize edits to `packages/ai/src/route/transport/http.ts`.
```

### S2

```text
T030 seam evidence + T038 CLI assertions + T039 Desktop/PTY assertions + T040 App/SDK assertions can run in parallel.
T031/T036 (TLS core/health) and T032–T035 (Desktop/PTY) can run in parallel if their files do not overlap.
```

### S3

```text
T044 seam evidence + T051 core assertions + T052 SDK/server assertions can run in parallel.
T046/T047/T048 touch distinct core owners; T049 depends on T045.
```

### S4

```text
T056 seam evidence + T061 core assertions + T062 schema assertions can run in parallel.
T057/T058/T059/T060 are one transactional sequence; do not parallelize projector edits.
```

### S5

```text
T066 seam evidence + T073 runner assertions + T074 telemetry assertions can run in parallel.
T067–T070 and T071/T072 share `step.ts`/`llm.ts`; serialize those implementation edits.
```

### S6

```text
T078 seam evidence + T084 composer assertions + T085 telemetry assertions + T086 component/browser scenarios can run in parallel.
T079/T080 touch selection/fallback owners; T081/T082 touch telemetry/presentation owners; keep those two file groups separate.
```

## Implementation strategy

### First independently testable checkpoint

S1 is the first buildable checkpoint: transport/executor/adaptive/MLX/Splash compile and the focused AI/core suites pass. It is not a deployable MVP because the security boundary is still S2.

### Security-complete checkpoint

S1 + S2 is the first checkpoint where ordinary selector-free startup, managed admission, Electron hooks and PTY authority can be reviewed together. It still does not preserve config/prompt/compaction/telemetry/model-pair contracts.

### Full feature

S1–S6 are required. There is no product MVP that omits S3–S6: configuration integrity, compaction publication, recovery/telemetry and composer/model-pair contracts are all P1/P2 binding behavior. The safe increment is slice-by-slice evidence, not a partial feature release.

### Workload justification

- S1 is one agent-sized slice because the executor, HTTP transport and provider telemetry adapters share the timeout/stream boundary.
- S2 may use two implementation checkpoints (CLI/server admission, then Desktop/PTY) if a single invocation cannot complete both; the checkpoint is not a new architectural slice.
- S3 is one slice because gate/resource/config/prompt ownership changes share the host context.
- S4 is one slice because publication, projector, history, deletion and fork semantics share the event manifest.
- S5 must remain one coherent slice because recovery, tool settlement and attempt telemetry share physical dispatch.
- S6 is one slice because composer selection, telemetry presentation and final-rate metadata share the app/session-ui surface.

## Gate accounting and HOLD

- Tasks is complete as a planning inventory: 51 canonical contracts, full source-set coverage, ten baseline discrepancy records after the IA remediation, and 31 assertion families with focused anchors.
- **Analyze ran and returned HOLD.** The IA-01–IA-08 documentation remediation is recorded; targeted independent closure of the changed decisions is the next gate. This revision does not claim Analyze PASS.
- **Implementation is HOLD.** BL-01, BL-02, BL-03 and BL-06 remain approved contract amendments. BL-02's restoration and BL-03's native-only scope remain S1 implementation obligations. D-B, D-M, D-T, D-R, D-H and D-G are approved planning decisions only.
- **Remaining material blockers for implementation:** targeted independent closure; the bounded evidence items named in `contracts/assertion-preservation.json`; no runtime/artifact pass is claimed.
- No production code, test, historical specification, constitution, branch, ref, index or commit was changed. No rebase, merge, cherry-pick, checkout, reset, stash, fetch, dependency installation, worktree creation, database inspection, build or runtime test was executed.
- A complete planning inventory does not make implementation ready. Before integration, targeted independent closure must verify the changed decisions; then explicit implementation authorization is required.
- The accepted OD-1 limitation remains fixed. Adaptive Splash remains opt-in. BL-01/BL-06 historical discrepancy history is retained while their approved effective amendments govern; BL-02/BL-03 remain approved S1 scope/restoration obligations.

## Format validation

Every task above uses `- [ ] TNNN [P?] [US?] Description with file path` or `- [x]` for the completed operator-decision gates T010–T015; Setup and Foundational/Polish tasks omit story labels; every slice task includes a user-story label and at least one exact path.


## Final acceptance disposition

T094/T097 are closed within the explicitly approved development
scope only. Residual packaged F04 remains OPEN for Desktop release
acceptance in maintenance/fork-contract.md and fork-seams.md.

T001–T009 and T016 are reconciled against actual archived and
slice-specific evidence; no retrospective Analyze PASS is claimed.

T108 is active. Future ordinary upstream integration uses changed-seam
triage and affected keepers, not the full historical census.

See review-record.md for the independent verdict and operator decision.
