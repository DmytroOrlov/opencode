# S6 Execution — Composer, Model-Pair Ownership and Timeline

Date: 2026-12-02
Branch: `rebase`
Working tree above accepted S5: `d8d1c702a5`
Historical baseline L: `75eac78b27f20096e95b832034208aab0882693f`
Pinned upstream U: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
S5 reviewed baseline: `20da784c57d1bfc65e275a0e0d98ad6d2859e6fe`
Evidence directory: `opencode-016-s6-run/`

## Prerequisites

`.specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks` resolved the feature and all supporting artifacts. The structural validator passed before the first edit. No Git state-changing command, checkout, worktree or Convergence run was performed.

## First edit — prepared telemetry graft

The supplied script applied exactly and all nine digests matched:

- `session/telemetry.ts` `ff7583b8a2f1e5e4baedaa98db78d58507e413d4bfeffebf9d8cd0c37ffe91ae`
- `session/timeline/telemetry.ts` `6a943ee398dfd0150d5c83c97b01a9483da78f1eb83575dd43298a3a2802dff9`
- `session/telemetry.test.ts` `c27224d5c9bbbe4877ec27ece407039e39fcaa83cf2ad0544a2c09a6f994a830`
- `session/telemetry-owner.test.ts` `390a70c7fe2686c454970677fed6a2203140cc5145a4efff25510449a89b46a1`
- `session/timeline/telemetry.test.ts` `99564b618b131804951ef3ec77d324efa09c847bfb68109525f6aa02c6f4dfb9`
- `session-ui/timeline/generation-telemetry.ts` `94e3f31311ce5f147d81527b560850b44d98d69f9d0e41315a8a548e851226bb`
- `session-ui/timeline/generation-telemetry.test.ts` `4ad63d98d387adc5663806307baedfad4818b35a2063a883d53d42848d7b9686`
- `composer/telemetry-story.ts` `04aa4a0ada3746da9d4439f7a38144638ffc8cafeb209333ca3a90db21a0f81e`
- transformed `session/model.ts` `eefa5ebd3969baf9a7426afd1b8ea530a0c0c08f170fbba58aca307a8b4fd0c3`

The App owner/reducer suite then passed 48 tests / 0 fail / 186 assertions; Session UI generation telemetry passed 11 / 0 / 71. The restored `workingMeasurement` helper and its pure tests remain causal evidence; the duplicate live rate beside Working was not restored.

## Model pair and fallback ownership

The historical pure pair rules and action-scoped exchange were adapted into the current owners:

- `sameModelIdentity` ignores variant; swap is symmetric; unrelated selection changes one slot.
- Named variant wins; unsupported carried variant is omitted; model-only fallback selection writes no variant key; preview reads the same `pairVariant` as the write.
- `composerFallbackStatus` distinguishes explicit `None` from inactive `Same model`; the saved collision value is not rewritten and becomes effective when the collision ends.
- Primary remains `input.model ?? local.model`; the global fallback owner is created beside it.
- Exchange identity binds to the actual composer session/workspace/server, not an assumed draft route ID.
- Immediate display is synchronous; persistence is per owner. There is no global queue, cross-owner lock, second pair store or transaction.
- The primary owner keeps its current speed/variant inheritance and usage-limit badge; the fallback owner serializes config writes with one per-server WeakMap revision chain.
- The retired D-M shapes are absent: no `recordFailure` in the selection contract, no record-document observation/compensation, no coalesced-primary-save cross-owner restore.

### Fallback rejection classification

`config-outcome.ts` now has three outcomes:

1. `precommit` — only a declared typed rejection (`InvalidRequestError`, `UnauthorizedError`, `ForbiddenError`, `LocationNotFoundError`). The owner drops its own optimistic value and reports once; a still-current exchange restores only its displaced primary.
2. `committed` — the generated committed codes or `ConfigConfirmationFailure`. The owner reports once and reads the authoritative config; no compensating write.
3. `ambiguous` — uncoded 500/network rejection/cancellation. The owner reports once and reconciles; it never treats absence of a code as rollback proof.

A reconciliation GET releases the optimistic value only after it succeeds; a failed read keeps the unconfirmed value visible. One report per write; no retry loop.

## One live slot, both timelines

- Active Session telemetry flows `SessionModel.telemetry.live` → `ActiveSessionComposerRegion` → `Composer` → `ComposerEditor`.
- Desktop renders one compact slot immediately before Send/Stop; touch renders the same value in the existing touch bar's trailing action region. Shell mode has no live slot.
- Stream-ended removes the slot without reserved width, even while Working/tools continue. There is no Working-dependent duplicate rate.
- Both timeline renderers now pass the session owner's `attempt` callback through the row renderer.
- Final metadata uses the response footer's own successfully completed represented physical attempt. The upstream turn aggregate (`SessionTurn.tokensPerSecond`) is no longer called by either presentation path. A missing/failed attempt omits the rate; no older attempt, turn average, sibling rate or zero is substituted.
- Copy, whole-turn duration, hover/focus/touch behavior and sources remain the current owners. No permanent completed-rate row or redundant completed-header rate was added.

## Lab fixtures

Current Lab identities:

- `opencode-composer-flow--telemetry-lifecycle` = `TelemetryLifecycle`
- `opencode-composer-touch--telemetry-docked`
- `opencode-composer-touch--telemetry-undocked`
- `ModelAndVariant`, `RightToLeft`, `NarrowLayout`, `ToolbarOverflow` retained, plus fallback `model/off/inactive/unavailable`, `fallbackVariant`, `fallbackHidden` args.
- `QuoteAttachments` restored for the current message projection keeper.

`telemetry-story.ts` drives the real reducer and `selectLiveAttempt` through none, prefill 37/100, output gap, estimated/native decode, same formatted value, large localized value, stream-ended and complete. The touch Lab exposes the same step selector for the docked/undocked cases.

## Validation

| Gate                                 | Result                              | Exit | Log                                                 |
| ------------------------------------ | ----------------------------------- | ---- | --------------------------------------------------- |
| App unit (8 files)                   | 215 pass / 0 fail / 786 assertions  | 0    | `app-unit.log`                                      |
| App browser fixture                  | 32 pass / 0 fail / 113 assertions   | 0    | `app-browser-model-selection-fixture.log`           |
| App browser wrapper                  | 1 pass / 0 fail                     | 0    | `app-browser-model-selection.log`                   |
| App composer component               | 51 pass / 0 fail                    | 0    | `app-composer-components.log`                       |
| Session UI generation telemetry      | 11 pass / 0 fail / 71 assertions    | 0    | `session-ui-generation-telemetry.log`               |
| Session UI components                | 28 pass / 0 fail                    | 0    | `session-ui-components.log`                         |
| S5 `core/test/aisdk.test.ts`         | 51 pass / 0 fail / 179 assertions   | 0    | `s5-evidence/core-aisdk.log`                        |
| S5 native HTTP/WSS/schema reader     | 11 pass / 0 fail / 34 assertions    | 0    | `s5-evidence/core-session-model-transport-live.log` |
| S5 client service decision/reconnect | 37 pass / 0 fail / 276 assertions   | 0    | `s5-evidence/client-service.log`                    |
| S5 CLI server connection             | 15 pass / 0 fail / 128 assertions   | 0    | `s5-evidence/cli-server-connection.log`             |
| S5 SDK TLS attestation               | 6 pass / 0 fail / 150 assertions    | 0    | `s5-evidence/sdk-tls-ca-attestation.log`            |
| S5 MLX/Splash telemetry              | 19 pass / 0 fail / 97 assertions    | 0    | `s5-evidence/ai-mlx-splash-telemetry.log`           |
| S5 core telemetry/runner             | 272 pass / 0 fail / 1324 assertions | 0    | `s5-evidence/core-telemetry-runner.log`             |
| App E2E composer                     | 39 pass / 2 fail                    | 1    | `app-e2e-composer-current.log`                      |

The restored historical E2E fallback-chip keeper now runs against the current app (its primary-chip assertion accepts the current Free badge).

The two former E2E failures were `reveals a multiline paste in the middle` (390px RTL and 1280px LTR). Diagnostic selection offsets showed the caret stayed at the end after `ControlOrMeta+Home` and after `ArrowRight`; a plain contenteditable control in the same Chromium/macOS runtime established that `Meta+Home` is unbound while `Meta+ArrowUp` is the platform document-start chord. The test fixture now selects that chord by platform, preserves every expected string and caret assertion, and the complete file passes 41 / 0.

## T105 reader evidence

T105 closes on actual runtime keepers, not generated type presence:

- native HTTP/WSS/schema clients distinguish service refusal from absence: `session-model-transport-live` 11/11;
- selected-send rejection/pre-body gate/independent hook traffic: `aisdk` 51/51;
- client decision/reconnect and CLI connection refusal: 37/37 and 15/15;
- SDK TLS attestation: 6/6;
- MLX/Splash readiness, warm-feed attribution, missed-start omission and observational publication: 19/19 plus core telemetry/runner 272/272;
- restored App reader/reducer/selector: 48/48.

This is not conflated with the App telemetry owner; the reader evidence and owner evidence are separate logs.

## Source snapshot

`opencode-016-s6-run/manifest.json` records the actual argv, cwd, Bun 1.4.4, Darwin 25.6.0 arm64, exit files, raw logs, log digests, the ordered source snapshot digest and 58 changed source identities. `fresh-execution.json` is the fresh-execution manifest used by the structural validator.

## Targeted closure — 2026-12-02

The first closure edit applied the prepared draft-owner correction with both input digests and both output digests matching, and the new draft-pair keeper passed. The selection owner now distinguishes an explicit draft owner from the surrounding route Session and accepts the same named-variant/exact-target write shape as the session owner.

Speed identity is resolved once at the wrapped primary boundary. Ordinary picker rows use the existing remembered-speed controller; an explicitly included opposite-slot identity and already-resolved exchange/compensation targets are exact. The resolved target is used for `promotesPair`, `admitsExchange`, variant preview, action claims and the actual write. The wrapped speed control routes an explicit speed choice through the same target logic. The picker uses the owner's existing full catalog `find` only for the one included identity that `listed()` omits. No second preference store or exchange redesign was introduced.

Closure evidence:

| Gate                   | Result                            | Exit | Log                                            |
| ---------------------- | --------------------------------- | ---- | ---------------------------------------------- |
| App browser fixture    | 40 pass / 0 fail / 142 assertions | 0    | `targeted-closure/app-browser-fixture.log`     |
| App browser wrapper    | 1 pass / 0 fail                   | 0    | `targeted-closure/app-browser-wrapper.log`     |
| App selection/variant  | 70 pass / 0 fail / 224 assertions | 0    | `targeted-closure/app-selection-variant.log`   |
| App composer component | 51 pass / 0 fail                  | 0    | `targeted-closure/app-composer-components.log` |
| Two caret E2E cases    | 2 pass / 0 fail                   | 0    | `targeted-closure/e2e-caret-two.log`           |
| Complete composer E2E  | 41 pass / 0 fail                  | 0    | `targeted-closure/app-e2e-composer.log`        |
| App typecheck          | 2,573 files, 0 errors             | 0    | `targeted-closure/typecheck-app.log`           |

The supplemental `typecheck:e2e` remains visible and failed with exit 2: 204 diagnostics across 142 source/UI fixture files. The diagnostics are in the pre-existing E2E/UI/theme fixture and CSS-declaration surface; none is added by the new closure test lines. It is not one of the quickstart T0 package typechecks and was not repaired as part of S6.

The coordinator independently verified the 34 reviewed S5 source identities with zero mismatches and recorded S5 ACCEPT in `review-record.md`; T077 closes. T105 remains complete. T089 remains independent S6 acceptance.

## Remaining blockers

- T089 independent S6 review is not executed by this executor.
- T077 is closed on the recorded coordinator S5 ACCEPT verdict; T105 remains complete.
- The two former E2E caret cases now pass with the platform-correct document-start chord; no assertion was weakened.
- Final Convergence and the repository-wide lint gate remain separate; no packaged Desktop F04 work was done.

## Final picker seam closure — 2026-12-02

The prepared final source correction applied with exact input/output identity checks:

- `packages/app/src/composer/selection.ts` input `dbead1c9…e045f` → final `64cf03a9c723509c315d43a584f1af6a63f1a419b0484eb12b8184504a619072`
- `packages/app/src/providers/models/select-dialog.tsx` input `4c462204…0687e` → final `37add639ab97ddb84271075c9266fbe9f91fc2822f68c92b553869e524e1c3e7`

The change resolves `included()` once, appends the unlisted speed sibling to the ordinary candidates, gives the draft owner the same `find` lookup as the session owner, and uses one speed-resolved target for the pair check, preview, claim and write. No model catalog or exchange state machine was added; ordinary listing, stored visibility, speed memory and provider filtering are unchanged.

Final picker/test identities:

- `packages/app/src/composer/composer.lab.tsx` `48026809abda20b92dcde591d315a0e4635f312e538f53b3e4c8aeb0bfa6df26`
- `packages/app/component-tests/composer.spec.ts` `9afb7e6b19f91c7992d01cb5c5e75e3caea9cd124226e0300310037bfa58d2a2`
- `packages/app/test-browser/fixtures/model-selection.ts` `878fe808beea541489f3ce8ca8eee82f0a42ccc7664d834de5517a957775b18c`

Final closure evidence on the corrected source:

| Gate | Result | Exit | Log |
| --- | --- | --- | --- |
| App browser fixture | 41 pass / 0 fail / 148 assertions | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t1-s6-app-browser-fixture.log` |
| App browser wrapper | 1 pass / 0 fail | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t1-s6-app-browser-wrapper.log` |
| App selection/variant/telemetry | 118 pass / 0 fail / 410 assertions | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t1-s6-app.log` |
| App composer component | 52 pass / 0 fail | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t1-s6-app-composer-components.log` |
| Complete composer E2E | 41 pass / 0 fail | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t1-s6-app-e2e-composer.log` |
| App typecheck | 2,573 files, zero errors | 0 | `${TMPDIR}/opencode-016-convergence-run/logs/t0-final-app.log` |

The component keeper now opens the real primary picker for a hidden fallback whose identity is an unlisted speed sibling, observes the extra row through `included()`/`find`, checks the pair-variant flyout (`high`, not the composer's `balanced`), selects the row through the picker's keyboard path, and observes the picker's own selection result. The browser fixture separately checks the pair preview and write through the actual draft/session primary owner. No original keeper assertion was removed.

T089 remains independent S6 acceptance. Final Convergence T097 remains independent.

## Final source snapshot and evidence applicability — 2026-12-02

The final changed production/test snapshot (packages and script, excluding feature documents and evidence) covers 319 paths with canonical path/SHA256 digest `45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1`. The full record is `${TMPDIR}/opencode-016-convergence-run/source-snapshot.json`.

Evidence applicability:

- Reused only with unchanged source/dependency/runtime scope: accepted S1–S5 focused evidence where no subsequent source change touched the tested owner.
- Freshly executed on the final snapshot: T0 typechecks, S1–S6 focused inventory, App browser/composer/component/E2E, Session UI components, generated agreement, cumulative changed-source lint, formatting, diff checks, native Bun/SEA matrices and the packaged macOS arm64 runtime lanes recorded in `audit/convergence-execution.md`.
- Not re-executed: the previously accepted App badge E2E and other slice-specific controls whose sources did not change; they remain historical/reused evidence, not new final gates.
- Supplemental `typecheck:e2e` remains exit 2, 204 diagnostics across 142 pre-existing fixture/UI/CSS files; it is not a T0 gate and was not cleaned up.
