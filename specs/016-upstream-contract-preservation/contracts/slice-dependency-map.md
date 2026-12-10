# Slice Dependency and Validation Map

**Feature**: 016
**Purpose**: Plan-level dependency, checkpoint, and validation map. It does not define Tasks or claim execution.

## Dependency graph

```text
S1 Transport/executor/telemetry transport
 ├──> S2 TLS/admission/Desktop/PTY
 └──> S5 Runner/recovery/telemetry
S3 Config/resource coordination/prompt lifetime
 └──> S5
S4 Compaction publication
 └──> S5
S5
 └──> S6 Composer/model-pair/timeline
```

S1 and S3 and S4 may be implemented in parallel only if their buildable boundaries remain independent. S5 consumes all three. S6 consumes S5's authoritative telemetry/recovery semantics.

## Slice checkpoints

| Slice | Buildable boundary | Required focused gates before next slice | Checkpoint rollback |
| --- | --- | --- | --- |
| S1 | `ai` + `core` transport/telemetry compile; one body owner; no double watchdog; approved defaults and native-only adaptive scope; MLX readiness outside dispatch | AI `http-timeout`, `request-transport`, `mlx-telemetry`, `splash-telemetry`, `promise`; core `provider`, `model-resolver`, `aisdk`, `session-model-transport`, `session-model-transport-live`; eligible native compaction adaptive evidence; MLX adapter transport and cleanup. Actual runner readiness independence is an S5 acceptance control | Revert S1 checkpoint only; no source outside S1. |
| S2 | `cli` + `server` + `desktop` + `client` + `app` + `sdk` TLS/admission compile; checked shared probe and owner-qualified replacement | CLI TLS/server-connection/standalone; server process; Desktop admission/machine/security/probe; client PTY/reconnect/promise/effect; App admission/health/badge; SDK attestation | Revert S2 checkpoint; preserve S1. |
| S3 | `core` host/config/admission + `sdk` embedded compile; one borrowed coordination pair; V2 prompt data/lifetime contract | Core config/fallback/admission/resource-coordination/app-node-builder/run-coordinator/prompt/execution; SDK embedded; server config/session-instances/defect-response/workerd and V2 prompt lifetime | Revert S3 checkpoint; preserve S1/S2. |
| S4 | `core` compaction/projector/schema compile; exact pair, one batch, durable payload, log-independent removal, child-copy cutoff | Core compaction/native/transport/projector/create/history/fork/event-manifest; schema event tests; client Solid compaction projection | Revert S4 checkpoint; preserve S1–S3. |
| S5 | `core` runner/inbox/step/telemetry compile; actual selected-sender acceptance, durable settlement and nonblocking MLX runner attachment | Core step/runner/retry/tool-events/telemetry/handoff-real/model-transport-live; AI loop/event/provider adapters; sender-level negatives | Revert S5 checkpoint; preserve S1–S4. |
| S6 | `app` + `session-ui` composer/telemetry compile; D-M failure classes and D-T presentation | App selection/variant/telemetry/timeline; component composer; browser model selection; session-ui generation-telemetry/projection/mobile; Lab fixtures | Revert S6 checkpoint; preserve S1–S5. |

## Adjustment rule

S1–S6 are the preferred decomposition, not a six-commit mandate. Adjust only for a concrete dependency, compilation boundary, or demonstrated workload reason. Do not split by individual requirement IDs or files. S2 may use two implementation checkpoints (CLI/server admission, then Desktop/PTY) if a single agent invocation cannot complete both; the checkpoint is not a separate architectural slice. S5 must remain one coherent runner/recovery/telemetry slice.

## Validation tiers

| Tier | Scope | Exit criterion |
| --- | --- | --- |
| T0 Static | Affected-package typecheck; generated checks where schema changed | Exit 0; no generated diff. |
| T1 Deterministic | Focused package suites per slice | Exit 0; required positive/negative assertions present. |
| T2 Integration | Dual-host SDK/config; Desktop admission/PTY; Electron hooks; runner/inbox; compaction crash/fork | Exit 0; decisive negative controls pass. |
| T3 Generated | Protocol/client `check:generated` | Exit 0; source/generated agreement. |
| T4 Runtime/artifact | Actual supported TLS runtime and Desktop artifacts | Only claimed platforms/artifacts; no lane silently waived. |
| T5 Review | Slice review; targeted close-hold for failures; final Convergence | Zero unresolved mandatory findings. |

## Cross-slice invariants

- No slice may introduce a second admission gate, telemetry owner, publication authority, model-pair store, or transport watchdog.
- No slice may hand-edit generated clients.
- No slice may weaken an existing assertion except the precise approved D-M/D-T scope amendments; rehomed assertions require old/new mapping.
- No slice may treat a source seam as compiled/tested behavior.
- S2's OD-1 option A boundary is fixed; no slice may expand it.
- S3 binds one identity-qualified coordination pair to Config and Execution; no slice may create a per-build or per-consumer substitute.
- S4 keeps the exact Ended/Published pair and `Published` authority; no slice may add a new terminal format or enable the global event log to satisfy deletion.
- S5 credits dispatch only at the actual selected sender; no slice may treat preparation, `doStream` or middleware recursion as physical dispatch.
- S6's FR-070/FR-075 per-owner ordering and D-M failure classes are fixed; no slice may add a global action queue, cross-owner settlement barrier, or coalesced-primary-save cross-owner restore.
