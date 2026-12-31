# S3 Contract — Configuration, Resource Coordination and Prompt Lifetime

**Slice**: S3
**Primary owners**: `packages/core/src/effect/{app-node-builder.ts,resource-coordination.ts}`, `packages/core/src/location-services.ts`, `packages/core/src/instance.ts`, `packages/sdk/src/internal/host.ts`, `packages/sdk/src/internal/instances.ts`, `packages/server/src/routes.ts`, `packages/server/src/workerd.ts`, `packages/core/src/session/{generation-admission.ts,execution.ts}`, `packages/core/src/config/fallback-runtime-intent.ts`, `packages/core/src/config.ts`, `packages/server/src/handlers/{config.ts,session.ts}`, `packages/protocol/src/groups/{config.ts,session.ts}`, `packages/core/src/session/inbox.ts`, `packages/core/src/session/session.ts`.

## Required invariants

1. One effective process-wide generation gate coordinates generation and destructive config application across relevant graphs; unrelated graph resources are not shared.
2. Resource identity uses verified filesystem namespace and canonical Config directory. Path aliases coordinate; distinct namespaces/directories remain independent.
3. Both public SDK entry points use `sdk/src/internal/host.ts::create`. Resolve effective Global and FSUtil after relevant standard/profile overrides and prove identity on the actual writer, not merely a requested directory string.
4. Borrow one resource-qualified `SessionGenerationAdmission` and `FallbackRuntimeIntent` pair and bind the same values to Config and Execution. The borrow outlives dependent host instances and operations. Separate namespace/canonical identity, same-resource sharing, distinct-resource isolation and release ordering remain.
5. A workerd/read-only/inline/injected profile is not assumed to have a stable writable filesystem identity. Preserve read-only/inline/injected behavior; do not create a mutable isolated substitute. Ordinary inference remains usable without a mutable config writer. Any unresolved custom-profile applicability is a bounded capability prerequisite.
6. Reservation, grant, lease transfer, release, writer fairness, interruptibility, and outer interruptibility restore remain.
7. Successfully accepted V2 `POST /api/session/:sessionID/prompt` input retains the declared `data: SessionInbox.User` response, operates beyond HTTP request scope under operation-local ownership, preserves inherited runtime context, and schedules execution through the existing wake boundary unless `resume: false`; `resume: false` stays parked. Cancellation releases exactly once and request closure does not cancel accepted work. Do not restore the old detached prompt supervisor or obsolete SDK graph callback.
8. Commit order is reserved before validation; accepted intent stages only after validation and before exclusive admission; persistence follows initiation order; late older validation cannot overwrite newer intent.
9. `Config.update` retains upstream discovery/watcher/integration/publication owners. The writer validates, applies a sparse patch against the latest committed JSONC under the writer lease, writes a unique temp, preserves mode where applicable, renames atomically, and reaches an attributable coherent-publication boundary through the existing reload owner or revision-aware sibling reader reconciliation/protection. A queued debounced reload is not completion.
10. Sparse patches apply against the latest committed document at the serialized boundary. Preserve unrelated external watch updates and integration-policy reload behavior.
11. Atomic validate/unique temp/mode/rename/invalidate; forward-only cleanup; identity-checked eviction; true no-op.
12. `PATCH /api/experimental/config` exposes declared `CONFIG_COMMITTED_BUT_UNPUBLISHED` / `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE` HTTP 500 codes in generated Promise/Effect clients; generic 500 cannot fabricate; diagnostic-only success retains 204. Do not invent a mandatory postpublication operation merely to make a declared failure reachable. This contract is separate from prompt acceptance.
13. HTTP client disconnect remains distinct from actual server cancellation.
14. Generation participation is acquired in the existing coordinator-owned operation, preserving durable acceptance, `resume: false`, interruptibility, operation-local scope and ownership through terminal settlement and move/reload.
15. No durable fallback intent, second coordination service, per-graph gate, second execution supervisor, or legacy prompt endpoint.

## Upstream behavior to retain

`Instance.node.replace` + `LocationServiceMap`; Stage-1 `globalScope`; private/default scope ordering; `locations.instances`; `Instance.layer`; `LayerNode.compileChild`; standard overrides; runtime profiles; simulation; workspace providers; CodeModeApi; Config discovery/JSONC editing/watched reload/integration policy; V2 prompt route/data response and `resume: false` behavior.

## Positive assertions

- Dual-host same-resource coordination; alias identity; distinct namespace isolation; private SDK instance.
- One borrowed coordination pair serves both Config and Execution with correct lifetime/release ordering.
- Out-of-order validation; earlier failure/later success; later precommit failure; sparse fields; independent outcomes.
- V2 prompt acceptance beyond HTTP scope; `resume: false` parked; actual interrupt of parked work; parked interruption; no leaked lease; no partial commit.
- Real PATCH abort before rename; one post-rename commit; forward-only cleanup; attributable publication.
- Declared configuration HTTP 500/204 contract and generated client observability.
- Workerd/inline/read-only profile: no mutable isolated writer; ordinary inference still runs.

## Negative assertions

- No per-graph gate, staging behind gate, older cleanup over newer intent, stale-snapshot patch, direct target write, early invalidation, post-commit rollback, identity-unchecked eviction, merged outcomes, fabricated generic 500, or client-disconnect-as-server-cancel.
- No request-close cancellation of accepted V2 work; no `resume: false` scheduling; no restoration of V1 `prompt_async` or literal 204 as a parity requirement.
- No debounced-reload-as-completion, no mutable substitute for an unsupported config profile, no second prompt supervisor or SDK graph callback.

## Validation

Core config/fallback/admission/resource-coordination/app-node-builder/run-coordinator/prompt/execution; SDK embedded; server config/session-instances/defect-response/workerd and V2 session-prompt lifetime. Exact commands in `quickstart.md`.

## Unresolved

- Exact effective host resolve/borrow step and first executable edit.
- Exact Config.update attributable-publication boundary.
- Any genuinely unsupported custom profile capability.
- Exact V2 prompt lifetime regression fixture; no runtime claim.
