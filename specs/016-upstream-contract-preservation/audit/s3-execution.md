# Feature 016 S3 execution

Executed 2026-12-02 on `rebase`, starting at `42a6f71335e5f30bea2fc2b1c2af8ee826dbc379`. The package tree matched accepted S2 commit `44fa57d37cf030f6135ca0ffad14f311c1707c6c`. The seed verified the package diff SHA-256 `47af2a20dc785c3320fab2c2a35004b58e071043d7901e6b610821fbf0438587` against S1. The pinned upstream and local bases were `9e65f320a08ceb93528a22d718a4b3504a6a09b5` and `75eac78b27f20096e95b832034208aab0882693f`.

Spec Kit prerequisites resolved this feature and its supporting artifacts. The requirements checklist remains 15/16 under the documented S1 exception for measurable outcomes. Existing ignore files were inspected. No implementation hook was registered. The working tree carries the edits. T055 remains open for independent review.

## Implementation and proof

| Obligation | Implementation and evidence |
| --- | --- |
| T044, T046 | The first source write was the prepared seed. It copied filesystem provenance, resource coordination, generation admission, runtime intent and fallback modules, plus the three owner test modules, from pinned L. The run coordinator received the historical terminal/lease delta. The native owner tags its genuine filesystem delegate. `makeRoutes` resolves the effective Global and FSUtil after standard and profile overrides, proves the directory on that writer, and binds the exact FSUtil and canonical Global to dependent services. Namespace plus directory device/inode identifies the native resource, with the strict native realpath fallback. Both SDK entry points build through EmbeddedHost. The outer borrowed pair is inherited by Config and Execution, including private instances, through the unchanged LocationServiceMap and compileChild graph. The native symlink, distinct directory, foreign backing store, transparent wrappers, sibling close and private teardown keepers exercised actual queues, writes and revision lines. |
| T047, T051 | Current discovery, integrations and rollback, overlays, watch reconciliation and WellKnown/credential refresh were retained. The writer reserves before decoding and validation, stages a validated fallback before waiting for predecessors, acquires exclusive participation, revalidates a sparse edit against the latest JSONC, writes a unique same-directory temp, applies mode, renames, records the committed revision, and synchronously installs and announces the refreshed state. Protected sibling readers reconcile against that revision. The restored fault-injection keepers cover out-of-order validation, earlier and later failures, sparse edits, mode, true no-op, reader freshness, publication and interruption. Advisory reload follows the publication boundary. |
| T045, T049 | BL-06 retains the V2 prompt response with the admitted inbox item. The public Effect SDK fixture awaits the actual router response while an exclusive holder keeps generation parked. After response completion, one accepted inbox ID is delivered exactly once by the original host. A separate request with `resume: false` stays durable without a wake. Actual session interruption cancels a parked acquisition, leaves the held document intact and permits later work. The run coordinator keeps the shared lease through terminal settlement and observes interruption once. Core tests cover failure settlement and the move/reload and subagent behaviors. |
| T048 | `ConfigFallback.resolveRuntime(intent, readCommitted)` returns the selection and staged revision, with a separate committed revision on the committed tier. Tests cover staged value and null without a disk read, committed value and null, legacy absence and an intent change during a held protected read. The canceled cross-host writer keeper resolves the subsequent committed selection. S5 owns invocation and candidate freshness at the live recovery sender. |
| T050, T052, T053 | Historical SDK and server keepers exercise production filesystem counts, queued writes, same/different resources, actual HTTP PATCH abort, forward completion after rename and distinct outcome attribution. Generated Promise and Effect clients exercise both declared codes and empty success against production routes. Generic 500 remains uncoded. The V2 acceptance route continues to return its existing data contract. |
| T100 | Workerd explicitly disables the stock writer and reports ambient TLS while retaining server authentication. Workerd rejects a mutable config PATCH and completes a provider-backed session using a fixture fetch. Inline, explicit read-only and unproven injected filesystem profiles reject stock writes, preserve directory contents and complete session inference. A custom Config writer that bypasses the proven FSUtil and Global requires its own evidence of equivalent backing identity and shared lease participation. |

## Validation

| Gate | Pass | Fail | Assertions | Evidence |
| --- | ---: | ---: | ---: | --- |
| Core required S3 focused gate | 245 | 0 | 1204 | `core-final.json` |
| Overlay, reload, location ownership, compile-child and subagent keepers | 39 | 0 | 152 | `core-retained-final.json` |
| Public SDK embedded suite | 33 | 0 | 304 | `sdk-gate.json` |
| Server config, instances, defects and Workerd | 30 | 0 | 255 | `server-gate.json` |
| Controlled and embedded server TLS reporting | 14 | 0 | 225 | `server-tls-final.json` |
| SDK TLS attestation | 6 | 0 | 150 | `sdk-tls-final.json` |
| **Total** | **367** | **0** | **2290** | |

Bun 1.4.4 on macOS arm64. Six native watch tests timed out in the sandbox, where a direct `fs.watch` probe received no events. The native-watch diagnostic passed 89 tests and 496 assertions outside the sandbox, and the final Core gates passed in that environment without changing the native watch assertions.

All seven affected package typechecks, focused Prettier and oxlint checks, and the working diff check passed. The authoritative protocol and client generators ran twice. Both file sets and all 45 generated file hashes matched. Raw argv, cwd, Bun version, exit code, stdout, stderr and tracked/untracked change hashes are in `/private/var/folders/yg/jt10cw_114z0fdrh_bmbzlsh0000gn/T/opencode-016-s3-run`. The final package snapshot covers 36 paths with digest `9964bf41daace667172dcb590fcd6b0541dde00d4c95a767f6d917b8ef3f7bee`.

T054 records S3 execution in the assertion and traceability artifacts. T055 independent review, actual live fallback dispatch in S5, and final Convergence remain separate. Packaged Desktop F04 retains its operator-approved deferral to Convergence.
