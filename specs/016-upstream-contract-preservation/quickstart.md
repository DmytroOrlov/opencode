# Phase 1 Quickstart — Validation and Staged Execution Gates

**Feature**: 016
**Status**: Plan/design only. None of these commands was run during Plan.

## Preconditions

- Start from the repository root.
- Use the current package runner scripts and the pinned toolchain for the claimed artifact.
- Record command, working directory, OS, architecture, runtime/artifact identity, result, and unexecuted lanes.
- Preserve actual exit codes. Do not pipe through `tee`, `grep`, `head`, or a success-producing fallback.
- Root `test` intentionally exits 1; do not run tests from root.
- App unit harness separation: pinned local `packages/app/package.json:23` uses `--conditions=solid`; target line 24 uses `--conditions=browser`. Pinned-local baseline checks use `solid`; migrated/target validation uses `browser`. Do not modify the local harness before baseline checks and do not silently restore `solid` after migration.
- No source/test/branch action is authorized by this quickstart; it is an implementation-phase validation guide.

## T0 — Static and generated-contract gates

```sh
(cd packages/ai && bun run typecheck)
(cd packages/core && bun run typecheck)
(cd packages/sdk && bun run typecheck)
(cd packages/server && bun run typecheck)
(cd packages/cli && bun run typecheck)
(cd packages/desktop && bun run typecheck)
(cd packages/app && bun run typecheck)
(cd packages/session-ui && bun run typecheck)
(cd packages/protocol && bun run typecheck)
(cd packages/client && bun run typecheck)
```

Generated checks, run only when the authoritative schema changes:

```sh
(cd packages/protocol && bun run check:generated)
(cd packages/client && bun run check:generated)
```

Expected: exit 0; no generated diff. A hand-edited generated client is a failure.

## T1 — Focused deterministic suites by slice

### S1 — transport/executor/telemetry transport

```sh
(cd packages/ai && bun test --timeout 30000 --only-failures \
  test/http-timeout.test.ts \
  test/request-transport.test.ts \
  test/mlx-telemetry.test.ts \
  test/splash-telemetry.test.ts \
  test/promise.test.ts)

(cd packages/core && bun run script/test.ts \
  test/provider.test.ts \
  test/model-resolver.test.ts \
  test/aisdk.test.ts \
  test/session-model-transport.test.ts \
  test/session-model-transport-live.test.ts \
  test/session-compaction.test.ts)
```

Required controls: exactly one body owner (`withBodyTimeouts`), one idle policy per pending read, independent explicit total; healthy stream beyond idle without total; silent pending read; explicit total despite body activity; cancellation without recovery; disabled timeout; adaptive samples/outlier/clamp/fixed read; exactly one terminal summary per applicable stream; approved 900,000 ms generic/opencode-go chunk, 300,000 ms local header and target Gemini/DeepSeek 600,000 ms family headers; eligible native local-Splash SSE compaction adaptive policy; non-SSE/remote/explicit-override/hook summary not adaptive; arbitrary AI SDK compatibility fixed timing; no second watchdog; MLX hooks/credentials/redirect/cancellation; MLX readiness/auth held indefinitely does not delay first send or settlement; warm-feed attribution and missed-start omission; Splash opt-in/no extra request/raw equivalence.

### S2 — TLS/admission/Desktop/PTY

```sh
(cd packages/cli && bun run test \
  test/tls-ca-mode.test.ts \
  test/tls-ca-mode.integration.test.ts \
  test/tls-ca-mode.network-gates.test.ts \
  test/server-connection.test.ts \
  test/standalone.test.ts \
  test/service-lifecycle.test.ts)

(cd packages/server && bun run ../core/script/test.ts test/process.test.ts)
(cd packages/desktop && bun test --timeout 30000 \
  src/main/service/admission-integration.test.ts \
  src/main/service/background-service-machine.test.ts \
  src/main/service/sidecar-credentials.test.ts \
  src/main/windows/security.test.ts)
(cd packages/client && bun test --timeout 5000 \
  test/solid-pty.test.ts \
  test/service-decision.test.ts \
  test/service-reconnect.test.ts)
(cd packages/app && bun test --conditions=browser --only-failures --isolate \
  --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts \
  src/runtime/server/admission-consumption.test.ts \
  src/runtime/server/health.test.ts \
  src/runtime/server/health-machine.test.ts \
  src/shell/titlebar/titlebar-ca-badge.test.ts)
(cd packages/sdk && bun run ../core/script/test.ts --timeout=5000 test/tls-ca-attestation.test.ts)
```

Required controls: selector-free bundled; explicit system; no inherited unconditional `--use-system-ca`; dirty recovery/fail-closed; managed matching/opposite/unknown; early Desktop probe with zero credential/ready publication; refusal no spawn/stop/replace/handoff; checked registration change during acquisition; ordinary stop reselection not owner proof; retired SDK zero new work; credential revocation; both hooks; independent unmarked requests; PTY ticket/post-ticket/upgrade/frame; originating SDK generation; post-observation zero frames; residual interval documented; both Promise and Effect clients.

### S3 — Configuration/admission/prompt lifetime

```sh
(cd packages/core && bun run script/test.ts \
  test/config/config.test.ts \
  test/config/fallback-runtime-intent.test.ts \
  test/session-generation-admission.test.ts \
  test/effect/resource-coordination.test.ts \
  test/effect/app-node-builder.test.ts \
  test/session-run-coordinator.test.ts \
  test/session-prompt.test.ts \
  test/session-execution.test.ts)

(cd packages/sdk && bun run ../core/script/test.ts --timeout=5000 test/embedded.test.ts)
(cd packages/server && bun run ../core/script/test.ts \
  test/config.test.ts \
  test/session-instances.test.ts \
  test/defect-response.test.ts)
```

Required controls: dual-host same resource; alias identity; distinct namespace isolation; private SDK instance; one borrowed coordination pair bound to Config and Execution; out-of-order validation; earlier failure/later success; later precommit failure; sparse fields; V2 `POST /api/session/:sessionID/prompt` returns `data: SessionInbox.User`; accepted input survives request-scope closure; `resume: false` stays parked; request closure does not cancel accepted work; actual interrupt of parked work; cancellation releases exactly once; parked interruption; no leaked lease; real PATCH abort before rename; one post-rename commit; attributable publication; declared configuration HTTP 500/204 contract remains separate; workerd/inline/read-only profile has no mutable writer; ordinary inference still runs.

### S4 — Compaction publication

```sh
(cd packages/core && bun run script/test.ts \
  test/session-compaction.test.ts \
  test/session-native-compaction.test.ts \
  test/session-compaction-transport.test.ts \
  test/session-projector.test.ts \
  test/session-create.test.ts \
  test/session-history.test.ts \
  test/session-fork.test.ts)
(cd packages/schema && bun test --only-failures test/event.test.ts test/session-event.test.ts)
(cd packages/client && bun test --timeout 5000 test/solid-compaction.test.ts test/solid-data.test.ts)
```

Required controls: option-B exact pair and one `publishAll` batch; second-projector rejection rolls back projection/event log/sequence; no precommit notification; `Ended`-only replay never advances authority/epoch; separate pair delivery reaches publication; wrong/missing/stale/deleted identity at a fresh sequence; deletion with event log on/off and process reopen; removal-evidence rollback; durable metadata replay; genuine full legacy versus unprovable old-log checkpoint; invalid marker combinations; child-copy cutoff/unsettled `keepID`; earlier valid checkpoint after failed/unpublished candidate; background/subagent/native checkpoint content; client early `Ended` is nonauthoritative; Unicode whitespace; replay idempotence; per-token cost.

### S5 — Runner/recovery/telemetry

```sh
(cd packages/core && bun run script/test.ts \
  test/session-step.test.ts \
  test/session-runner.test.ts \
  test/session-runner-retry.test.ts \
  test/session-runner-tool-events.test.ts \
  test/session-telemetry.test.ts \
  test/session-handoff-real.test.ts \
  test/session-model-transport-live.test.ts)
```

Required controls: non-retryable fallback; exhausted-budget fallback; backoff re-resolution; dispatched identity only at actual sender; paused auth/hook; injected fetch; queue/handshake suspension; no-send fallback; definitive WS rejection then HTTP; ambiguous delivery no replay; retired generation; middleware recursion; both H4 revisions; durable tool failure keeper with one external execution/request and zero retry/fallback/durable success; tool states; inbox Fresh/Continue/BetweenTurns; steer/control; move/reload; `endsTurnTool`; finish flattening; LiveToolMetadata; attempt lifecycle; stale suppression; terminal timing; MLX/Splash; no extra request; MLX readiness independence.

### S6 — Composer/model pair/timeline

```sh
(cd packages/app && bun test --conditions=browser --only-failures --isolate \
  --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts \
  src/session/composer/selection.test.ts \
  src/providers/models/variant.test.ts \
  src/session/telemetry-owner.test.ts \
  src/session/telemetry.test.ts \
  src/session/timeline/telemetry.test.ts)

(cd packages/app && bun run test:components -- component-tests/composer.spec.ts)
(cd packages/app && bun test --conditions=browser --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts ./test-browser/model-selection.test.ts)
(cd packages/session-ui && bun test --only-failures \
  src/timeline/generation-telemetry.test.ts)
(cd packages/session-ui && bun run test:components -- \
  component-tests/session-message-projection.spec.ts \
  component-tests/session-timeline-mobile.spec.ts)
```

For pinned-local baseline runs, substitute `--conditions=solid`; the migrated target uses `--conditions=browser`.

Required controls: exchange both directions; identity collision; variants; None/Same model; hidden/default; newer selection supersedes pending exchange; fallback serialization without late overwrite; C/B sequence; direct fallback/primary failure isolation; still-current exchange compensation only on proven fallback precommit failure or authoritative reconciliation; ambiguous/uncancelled outcome not rolled back; superseded exchange restores nothing; coalesced primary save failure is owner-local and may require manual correction; one report; telemetry slot/visibility/final rate; Working retained and duplicate live rate/header presentation absent; hover/Copy/duration/touch retained; both timelines; keyboard/responsive/RTL; Lab fixtures.

## T2 — Integration and cross-boundary gates

- Dual-host public SDK with separate application builds and the same global Config resource: zero renames while generation holds admission; one commit after release; alias identity; distinct namespace isolation; private instance; one borrowed coordination pair.
- Private-instance inheritance of `ResourceCoordination` and `FallbackRuntimeIntent`; workerd/inline profile has no mutable writer.
- Desktop local sidecar adoption/reconnect/denial: early probe grants no readiness; synchronous credential revocation; ordered renderer publication; no cached endpoint after denial; fresh matching recovery; changed registration does not stop an unchecked owner.
- Electron hooks: both callbacks; denial between callbacks; same-address/moved-address recovery; independent unmarked requests; no extra Basic auth on ticket-authenticated connections.
- PTY: deferred ticket completion; deferred attachment preparation; zero retired tickets/upgrades; actual SDK authority; marked handshakes; post-observation zero frames.
- Compaction: crash/reopen with complete-unpublished; second-projector batch rollback; deletion with log on/off; fork child-copy cutoff; background/subagent/native checkpoint preservation; client early `Ended` nonauthority.
- Runner: actual selected-sender acceptance; injected fetch; native WS fallback/ambiguity; `endsTurnTool`; inbox boundary; move/reload; LiveToolMetadata; attempt lifecycle; durable tool repair.

## T3 — Generated contract agreement

```sh
(cd packages/protocol && bun run check:generated)
(cd packages/client && bun run check:generated)
```

Run for any authoritative schema change, including S1/S5 telemetry schema/event changes. Generated changes belong to the same slice as the schema change. No hand-reconstructed output.

## T4 — Runtime and artifact lanes

Only after implementation authorization and relevant source changes:

- Ordinary selector-free startup; dirty recovery/fail-closed; managed matching/opposite/unknown; actual private-CA HTTPS/SSE/WSS.
- Native Bun and Node SEA artifacts with embedded Web UI.
- Packaged Desktop startup/adoption/reconnect; Electron hook behavior; PTY denial/recovery; residual pre-observation interval.
- Both timeline implementations at desktop, narrow desktop, mobile portrait, docked/undocked touch, RTL/LTR, keyboard/assistive technology.

Record platform/runtime/artifact identity and result. Historical macOS arm64 evidence covers only the artifacts it exercised. No untested platform, signing, or notarization claim.

## T5 — Review and convergence

- Independent slice review after each slice.
- Targeted slice-close-hold only for failed findings; do not repeat sufficient evidence unnecessarily.
- Independent final Convergence after all applicable implementation and validation work.
- Zero unresolved mandatory findings; no optional gate silently skipped.
- Plan/Tasks/Analyze artifacts and the 511-identifier traceability ledger remain authoritative inputs.

## Exit criteria

A slice is complete only when its buildable boundary compiles, focused T1 suites pass with the required positive/negative assertions, generated checks pass where applicable, and the slice review records no unresolved mandatory finding. A runtime/artifact claim is valid only for the platform/runtime/artifact actually exercised. Source seams are not compiled/tested behavior.

The CP preservation annex supplies additional mandatory connector, runner and telemetry controls. Historical suite paths must be resolved against the target tree and slice additions before invocation; absence or zero selected tests is not PASS. For generated outputs use the historical two-generation content-and-file-set check (including untracked outputs); ordinary check:generated may require clean-index preconditions, never stage solely to pass.
