# Tasks: Composer Generation Telemetry

**Input**: Design documents from `specs/014-composer-generation-telemetry/`

**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `data-model.md`, `quickstart.md`

**Tests**: Required by the specification and this preflight. Tests stay close to their architectural boundary.

**Organization**: The three approved boundaries are the implementation phases. `[Story]` labels preserve user-story traceability.

**Format**: `- [ ] [TaskID] [P?] [Story?] Description with file path`

**Remediation note**: T023–T026 are the new narrow lifecycle extension. They are listed first in Boundary A because schema, producer, and generated types precede the reducer/selector work. Existing task IDs T001–T022 are retained; optional-header coverage is folded into T018.

## Phase 1: Setup

**Purpose**: Verify the feature context and existing baseline without changing production code.

- [X] T001 Verify feature 014 pointer, current checkout, and the narrow lifecycle authorization boundaries; run the **existing** baseline commands only: `packages/app/src/session/timeline/telemetry.test.ts`, `packages/session-ui/src/timeline/generation-telemetry.test.ts`, `packages/util/src/session-turn.test.ts`, `packages/core/test/session-telemetry.test.ts` and `packages/core/test/session-runner.test.ts`, `packages/ai/test/mlx-telemetry.test.ts` and `packages/ai/test/splash-telemetry.test.ts`, `packages/schema/test/event.test.ts`, and the existing composer/message-projection/mobile component specs. Record current passes/failures in a baseline note. Do **not** run planned files that do not yet exist (`packages/app/src/session/telemetry.test.ts`, `packages/app/src/session/telemetry-owner.test.ts`) as baseline tests.
  - **Slice 1 baseline (2026-11-28)**: all applicable baseline suites passed with no pre-existing failure: schema event tests 6/6; core telemetry + runner 297/297; AI MLX + Splash telemetry 17/17; app timeline telemetry 4/4; Session UI generation telemetry 3/3; util SessionTurn 9/9; composer component spec 39/39; message-projection + mobile component specs 24/24. Planned selector/owner test files were not run because they do not yet exist.

---

## Phase 2: Boundary A — Shared ownership and attempt-qualified lifecycle selection (Foundational)

**Goal**: One ephemeral session-owned telemetry state with a real attempt-qualified lifecycle, correct start buffering, identity/scope rejection, cache behavior, and active selection.

**Checkpoint**: Schema/producer/selector/owner tests pass independently; no composer or metadata changes are needed to prove them.

- [X] T023 [US4] Add the optional `generationState` field immediately after `phase` in `packages/schema/src/session-event.ts` using the existing optional-schema helper: `awaiting-output | output-started | stream-ended`. Extend `packages/schema/test/event.test.ts` with accepted values, unknown-value rejection, a legacy payload without the field, existing phase/measurement validation, and ephemeral durability. Add explicit lifecycle schema assertions in `packages/schema/test/session-event.test.ts` so coverage does not rely only on the generic event test. Cite `data-model.md` `AttemptTelemetryState.generationState`, `AttemptTelemetryState.measurements`, `Measurement.prefill-progress.processed`, `Measurement.prefill-progress.total`, `Measurement.decode-rate.tokensPerSecond`, `Measurement.source`, and `Measurement.approximate`. Do not change durable Step schemas.
- [X] T024 [US4] Add the attempt-local monotonic `generationState` in `packages/core/src/session/runner/step.ts`; capture it in every telemetry data snapshot; transition to `output-started` after the `providerFailed` guard and before the snapshot wait using the existing `beginsOutput(event)` predicate; transition to `stream-ended` immediately after the superseded-dispatch check and before `publisher.streamed()` and tool waiting, including interrupted admitted streams. Export/reuse `beginsOutput` from `packages/core/src/session/runner/publish-llm-event.ts` without duplicating or broadening classification. Preserve admission guard, identity, measurement snapshot, arbitration, nonblocking publication, failure isolation, terminal finalizer, tools, retry, cancellation, and provider request counts. Do not move the queue into the durable Step publisher or await telemetry publication. Cite `data-model.md` `AttemptTelemetryState.generationState`.
- [X] T025 [US4] Run the established `packages/client` generator once; verify `SessionTelemetry.data` carries optional `generationState` with exactly `awaiting-output | output-started | stream-ended`; inspect the generated diff for scope and unrelated drift; capture the generated file set and content hashes including untracked files; run the generator again; verify the second generation produces no additional content or file-set changes; run applicable client/schema typechecks and tests. Do not hand-maintain competing generated definitions. Update only generated outputs under `packages/client/src/promise/generated`, `packages/client/src/effect/generated`, and `packages/client/src/effect/api`. The ordinary `check:generated` command is only valid when its clean-index preconditions are satisfied; do not stage or commit merely to make it pass. Cite `data-model.md` `AttemptTelemetryState.generationState`.
- [X] T026 [US4] Add producer lifecycle coverage in `packages/core/test/session-runner.test.ts` using actual mock provider events and a blocked existing tool fixture: `start/awaiting-output`, prefill/`awaiting-output`, `output-started` possibly without TPS, `stream-ended` before the blocked tool is released, late terminal native/`stream-ended` using the existing provider observation fixture if the mock runner supports it (otherwise the smallest existing compatible seam or complementary deterministic tests, documenting which production boundary each proves), `complete` after settlement. Preserve the existing observational-failure tests (`keeps telemetry publication failure observational`, `does not wait for a stalled telemetry completion publisher`) and extend lifecycle boundary publication failure/stall coverage where needed without changing inference outcomes. Deliberately migrate `keeps retry telemetry scoped to distinct attempts sharing one assistant message`: preserve first start/discard identity, second start/complete identity, same AssistantMessage, distinct attempt IDs, increasing sequence, and two actual provider requests; separately assert the new intermediate lifecycle snapshots and their attempt ownership. Do not delete intermediate observation paths merely to recover the old queue shape.
- [X] T002 Update `packages/app/src/session/timeline/telemetry.ts` and `packages/app/src/session/timeline/telemetry.test.ts`: preserve `event.measurements` on `start`, record `event.generationState`, reject stale starts, enforce monotonic generation state for the same attempt, reject lifecycle regressions, and keep the complete-to-discard tombstone assertion. Cite `data-model.md` `AttemptTelemetryState.attemptID`, `AttemptTelemetryState.attemptSequence`, `AttemptTelemetryState.phase`, `AttemptTelemetryState.generationState`, and `AttemptTelemetryState.measurements`.
- [X] T003 Add `packages/app/src/session/telemetry.ts` with `LiveTelemetry` and `selectLiveAttempt`. Implement the normatively ordered selector: highest `attemptSequence`; nonterminal phase; established `generationState`; `stream-ended` suppression; valid decode over prefill; `output-started` gap; otherwise valid prefill; otherwise omit; no older fallback; missing state fails closed. Cite `data-model.md` `LiveTelemetry.attemptID`, `LiveTelemetry.attemptSequence`, `LiveTelemetry.phase`, `LiveTelemetry.generationState`, and `LiveTelemetry.measurement`.
- [X] T004 Add selector tests in `packages/app/src/session/telemetry.test.ts` for prefill before materialization, start snapshots with measurements, current output-start gap, both measurements in one snapshot, delayed prefill after decode, same-message A→B retry, `stream-ended`, late terminal native, legacy missing state, 100% prefill while awaiting output, discard, and no older fallback. Cite `data-model.md` `LiveTelemetry.phase`, `LiveTelemetry.generationState`, and `LiveTelemetry.measurement`.
- [X] T005 Add a small testable `createTelemetryOwner` factory in `packages/app/src/session/telemetry.ts`; wire it into `packages/app/src/session/model.ts`; remove the telemetry signal/subscription from `packages/app/src/session/timeline/controller.tsx`. Accept the minimum reactive inputs: `sessionID`, `sessionKey`, `events`, and location/directory scope where required. Keep `server.connected` observable on the server-wide stream. Reset by session identity key before subscription replacement. Hold an identity subscription-scope token and verify it in every callback. Treat the connection epoch as an ordered reset boundary: clear state on `server.connected` and keep the current telemetry subscription active; if a telemetry callback captures the epoch, renew/resubscribe it when the epoch advances. Do not invent a per-event transport epoch. Filter by `sessionID` and applicable location; expose `telemetry.live`/`telemetry.attempt`. Do not add a message-history accessor. Cite `data-model.md` `TelemetryOwner.sessionID`, `TelemetryOwner.sessionKey`, `TelemetryOwner.events`, `TelemetryOwner.location`, and `AttemptTelemetryState.generationState`.
- [X] T006 Update `packages/app/src/session/timeline/cache.ts` and `TimelineSessionSource` wiring so an active cached timeline receives `telemetry.live()` and `telemetry.attempt(id)`, while inactive cached views receive `undefined`. Do not reset the common owner on timeline visibility changes. Cite `data-model.md` `SessionModelTelemetry.live` and `SessionModelTelemetry.attempt`.
- [X] T007 Add `packages/app/src/session/telemetry-owner.test.ts` exercising the actual owner factory, cache gating, and consumer boundary with a fake event transport. Prove identity reset, one subscription set, scope-token rejection after A→B→A, cleanup on disposal, active cached live access, inactive/cross-session isolation, timeline-remount preservation, composer/Working agreement, Fixture E timeline-switch/reasoning/scroll behavior where the boundary applies, and the existing fifty-switch zero-extra-subscription invariant. Add the deterministic reconnect sequence: owner selected; `server.connected`; attempt A starts and displays; `server.connected`; A clears; attempt B starts and displays normally; an obsolete identity-scope callback is invoked; B remains unchanged. The owner must remain functional after reconnect, not merely empty. No new global harness.
- [X] T008 [US2] Update the conventional inline `workingText` in `packages/app/src/session/timeline/message-timeline.tsx` to use the shared live accessor when its attempt matches the active assistant. Reuse the existing `formatThinkingTelemetry` call with the selected `LiveTelemetry.measurement`; do not require T009’s new formatter. Keep `showWorking()` unchanged. Add a focused assertion that retained inline telemetry is not disabled and does not display stale post-stream values. Cite `data-model.md` `LiveTelemetry.measurement`.

---

## Phase 3: Boundary B — Composer and existing inline presentation

**Goal**: One compact composer slot for prefill/decode with existing controls preserved and the same attempt-qualified value in retained inline telemetry.

**Checkpoint**: Composer component tests pass independently with injected telemetry; no final-metadata changes are required.

- [X] T009 [P] [US1] Extend `packages/session-ui/src/timeline/generation-telemetry.ts` and its test with a shared live-value formatter for `context N%` and formatted decode rates. Reuse `formatGenerationRate`/prefill calculation; preserve approximate and locale behavior. Tests cover formatting, validity, locale, and provenance only. Do not test attempt selection, output-start gaps, or lifecycle precedence in the formatter. Cite `data-model.md` `LiveTelemetry.measurement`, `Measurement.prefill-progress.processed`, `Measurement.prefill-progress.total`, `Measurement.decode-rate.tokensPerSecond`, `Measurement.source`, and `Measurement.approximate`.
- [X] T010 [US2] Add the composer telemetry accessor plumbing through `packages/app/src/session/composer/region.tsx`, `packages/app/src/composer/composer.tsx`, and `packages/app/src/composer/editor/editor.tsx`. Render `data-slot="composer-telemetry"` in desktop `composer-actions` after alternate delivery and immediately before submit, and as a non-scrolling sibling after `composer-controls` on touch. Show the full formatted value; do not abbreviate or hide it merely because selectors overflow. Do not modify `ComposerEditorTouchBar`. Cite `data-model.md` `ComposerTelemetry.live`.
- [X] T011 [US1] Add deterministic telemetry states to `packages/app/src/composer/composer.stories.tsx` and `packages/app/src/composer/composer-touch.stories.tsx`: prefill, estimated decode, native decode, output-start gap, stream-ended cleanup, long labels, alternate delivery, narrow desktop, touch working/steer/queue, RTL. Cite `data-model.md` `ComposerTelemetry.live`.
- [X] T012 [US5] Add focused component coverage in `packages/app/component-tests/composer.spec.ts`: one slot, correct prefill/estimate/native formatting, gap absence, no reserved width after completion, desktop/touch placement, controls/labels preserved, focus not stolen, accessible text, no horizontal escape outside existing scroll regions, bounded steady-state updates with no repeated numeric-width/token churn, and one-time appearance reflow. Cite `data-model.md` `ComposerTelemetry.live`.

---

## Phase 4: Boundary C — Final metadata and permanent-row removal

**Goal**: Request-local final rate in both timelines’ existing footers; permanent row removed; touch and tool-only behavior preserved; ordinary footer ownership kept simple.

**Checkpoint**: Both timelines render deterministic request-local metadata; the permanent row is absent; mobile value/hidden assertions and desktop migration pass.

- [X] T013 [P] [US3] Add the shared `TimelineTelemetry` view (`attemptID`, `attemptSequence`, `phase`, `measurements`) to `packages/session-ui/src/timeline/session-timeline-row.tsx` and the New renderer input in `packages/session-ui/src/timeline-next/row.tsx`. Add optional telemetry props to `packages/session-ui/src/timeline/session-timeline.tsx`, `packages/session-ui/src/timeline-next/stories/session-timeline.tsx`, and `packages/session-ui/src/storybook/current-session-story.tsx`. Keep app-specific owner types out of session-ui. Cite `data-model.md` `TimelineTelemetry.attemptID`, `TimelineTelemetry.attemptSequence`, `TimelineTelemetry.phase`, and `TimelineTelemetry.measurements`.
- [X] T014 [US3] Add `selectFinalGenerationRate` to `packages/session-ui/src/timeline/generation-telemetry.ts` and tests in `packages/session-ui/src/timeline/generation-telemetry.test.ts`. Input is `FinalRateCandidate` facts: id, error, completed, finish, optional telemetry, order. For ordinary footer use one owning candidate; for genuine groups dedupe, preserve group order, exclude explicit failure/discard/incomplete, keep a successfully completed request even when telemetry is missing, select latest successful before looking up telemetry, and omit if that selected request lacks `complete` telemetry or a valid rate. Never scan backward. Cite `data-model.md` `FinalRateCandidate.id`, `FinalRateCandidate.error`, `FinalRateCandidate.completed`, `FinalRateCandidate.finish`, `FinalRateCandidate.telemetry`, and `FinalRateCandidate.order`.
- [X] T015 [P] [US3] Update `packages/session-ui/src/timeline/session-timeline-row.tsx`: remove `generationRates()` and the permanent `session-generation-rate` element and its exclusive spacing; use the ordinary footer’s owning `ref().messageID` for single-part ownership; compute the shared final rate from existing group refs/error/completion facts for genuine groups; pass the measurement; preserve `SessionTurn.duration` and footer ownership. Cite `data-model.md` `FinalRateCandidate.completed` and `FinalRateCandidate.telemetry`.
- [X] T016 [US3] [P] Update `packages/session-ui/src/timeline-next/row.tsx` with the same final-rate selection and footer pass-through; consume the New renderer telemetry input added in T013. Keep the New timeline grouping and unrelated behavior unchanged. Cite `data-model.md` `FinalRateCandidate.completed` and `FinalRateCandidate.telemetry`.
- [X] T017 [US3] Replace the affected `turnTokensPerSecond` input with `finalGenerationRate` in `packages/session-ui/src/message/message-content.tsx`, `packages/session-ui/src/message/current-message.tsx`, and `packages/session-ui/src/timeline-next/tools/assistant-content.tsx`; format with `formatGenerationRate`, preserve duration/Copy/hover and touch CSS. Cite `data-model.md` `FinalRateCandidate.telemetry`.
- [X] T018 [P] [US3] Add deterministic metadata fixtures/stories in `packages/session-ui/src/timeline/timeline-row.stories.tsx` and update `packages/session-ui/component-tests/session-message-projection.spec.ts` + `packages/session-ui/component-tests/session-timeline-mobile.spec.ts`: reply-local 46.9 native, earlier request-local 48.0 not borrowed, old turn aggregate 60.0 absent from the reply footer; estimated and approximate-native; missing/discarded/grouped/ambiguous/incomplete; latest successful with no telemetry omits rather than borrows; single footer ownership; unrelated later tool-only; ordinary single text footer; completed header/hover same measurement for the same request; completed header may retain its final rate after live telemetry ends and is not overwritten by an active composer rate; different represented requests may differ; duration/Copy/hover/bounds; mobile `toHaveText` request-local value and `toBeHidden()` both preserved; absent telemetry separate; reload/reconnect no reconstruction. If the existing `Used N Thought` header/group structure supports a small attributable integration, implement the completed-rate integration in the existing header at `packages/session-ui/src/timeline-next/tools/context-group.tsx` and verify it uses the same completed selected measurement/provenance, persists after live telemetry, is not overwritten by an active composer rate, and adds no header/row/vertical space; otherwise record the precise omission rationale in `plan.md`. Cite `data-model.md` `FinalRateCandidate.telemetry`.
- [X] T019 [US4] Add selector/fixture coverage for Fixtures C, D, F, and G in `packages/app/src/session/telemetry.test.ts` and `packages/session-ui/src/timeline/generation-telemetry.test.ts`: stale A events, stream-ended before tool settlement, late native no resurrection, prefill-to-first-TPS gap, same-message retry projection, legacy missing state, cancellation during prefill and decode, and no cross-attempt final attribution. Do not duplicate T004’s selector cases; cross-reference them. Do not add new grouped/tool-only surfaces.
---

## Phase 5: Polish and Cross-Cutting Validation

**Purpose**: Assertion migration, focused validation, and final review.

- [X] T020 [P] Update `specs/014-composer-generation-telemetry/quickstart.md` with the final executable command list and Fixture A–G/legacy mapping; record any intentionally migrated assertion from the old `60.0 tok/s` turn-speed, missing-upstream-timing, and runner retry tests. Preserve `SessionTurn` arithmetic, provider/core, duration, Copy, hover/focus, bounds, and touch-hidden coverage.
- [X] T021 Run the focused schema/generated/unit/producer/component commands from `quickstart.md`, including the two-generation hash/file-set consistency procedure for generated client files; record exact evidence and any unrun check in `specs/014-composer-generation-telemetry/quickstart.md`. Verify no `session-generation-rate` element, no tool-only surface, no durable Step/schema/persistence change beyond the authorized ephemeral field, no duplicate owner/subscription, no timestamp/retry/event-ID attribution, monotonic `stream-ended` with late-native suppression, and preserved observational-failure behavior.
- [X] T022 Review the final diff against `spec.md` FR-001–FR-054, NR-001–NR-033, SC-001–SC-028 and the Fixtures A–G/legacy mapping; record the requirement-to-task mapping and any remaining evidence gap in `specs/014-composer-generation-telemetry/plan.md`. This is implementation self-review only. Independent post-implementation convergence remains mandatory and is not satisfied by T022.

---

## Implementation Slices and Independent Acceptance Gates

The implementation slices below partition the existing tasks without
changing their requirements, dependencies, or architectural boundaries.

Each slice requires independent acceptance before the next slice begins.
Implementation checkboxes alone are not acceptance evidence.
The operator records the independent verdict and final task status.

### S1 — Attempt-Qualified Backend Lifecycle

**Tasks**: T001, T023, T024, T025, T026.

**Prerequisite**: Accepted final Analyze gate after R6–R9 remediation.

**Acceptance gate**:

- T001 baseline commands and results are evidenced.
- The optional ephemeral generationState schema and generated client
  contract match, including legacy decoding and invalid-value rejection.
- The producer publishes attempt-qualified output-started and
  stream-ended boundaries without changing physical request counts,
  measurement arbitration, durable events, or settlement behavior.
- Production runner tests prove stream-ended before blocked-tool
  settlement, terminal attribution, retry assertion preservation,
  and observational publication failure/stall isolation.
- Focused schema, core runner/telemetry, AI telemetry, and client tests
  pass with applicable typechecks.
- Generated outputs are verified by the approved two-generation
  file-set and content-hash comparison.
- Actual commands, exit codes, source identities, test registrations,
  decisive assertions, and diff-check evidence are available.
- No unauthorized production changes or weakened existing assertions.

The complete Boundary A checkpoint is retained and is evaluated at S2.
S1 does not require implementing the selector or session owner.

**Operator acceptance record**: S1 is accepted by the operator for S2 entry.
The prior independent S1 review returned HOLD on evidence availability and
complementary native lifecycle coverage, not on an identified production
defect. The historical final Analyze after R6–R9 was PASS with zero findings;
that historical planning result is not a new independent S1 ACCEPT and
supersedes older pre-Analyze artifact wording. Prerequisite record:
`/tmp/opencode-014-S2-review/prerequisites.md`.

### S2 — Shared Telemetry Owner

**Tasks**: T002–T008.

**Prerequisite**: Operator-accepted S1 with its source manifest and retained
execution evidence. See the operator acceptance record above; no independent
S1 ACCEPT is claimed.

**Acceptance gate**:

- Reducer preserves buffered start measurements, attempt identity,
  sequence rejection, monotonic generation state, and tombstones.
- Active selection proves decode precedence, output-start gap,
  stream-ended suppression, legacy fail-closed behavior, no stale
  resurrection, and no older-attempt fallback.
- One common session owner and subscription set serve both timelines
  and the composer accessor.
- Actual owner/cache/consumer integration proves identity isolation,
  A→B→A callback rejection, reconnect continuation, cleanup,
  timeline-remount independence, and retained Working behavior.
- Focused reducer, selector, owner, and applicable integration tests
  pass, with applicable app typechecks.
- The full existing Boundary A checkpoint is satisfied by S1 and S2
  together. Sufficient unchanged S1 evidence is retained.

**S2 evidence handoff**: implementation evidence for T002–T008, pre/post source
identities, the S2-only delta, measured gates, and the four-test preservation
mapping are in `/tmp/opencode-014-S2-review/README.md` and `manifest.json`.
Checkboxes record implementation only; independent S2 acceptance remains with
the operator.

### S3 — Live Composer Presentation

**Tasks**: T009–T012.

**Prerequisite**: Independent S2 ACCEPT.

**Acceptance gate**:

- Shared formatting preserves locale, validity, and provenance.
- Desktop and touch slots use the accepted authoritative live accessor.
- Prefill, decode, measurement gap, stream-end cleanup, and invalid
  measurement behavior are covered.
- Existing controls, labels, scrolling, accessibility, focus, RTL,
  docked/undocked touch layouts, and bounded updates are preserved.
- No new control row, idle reserved width, or duplicate state owner.
- Applicable composer component tests, formatter tests, and app/
  session-ui typechecks pass.
- The existing Boundary B checkpoint is satisfied.

**S3 evidence handoff**: implementation evidence for T009–T012, pre/post
source identities, the S3-only delta, measured geometry, screenshots, and the
benchmark disposition are in `/tmp/opencode-014-S3-review/README.md` and
`manifest.json`. Checkboxes record implementation only; independent S3
acceptance remains with the operator.

**Operator acceptance and benchmark exception**: S2 independent review is
ACCEPT. The operator explicitly approves the incomplete Strobe experiments as
nonblocking exceptions for S2 and S3; they are not performance PASS. The
pre-edit S3 experiment `exp_6e301a` was stopped at exit 130 after ten pairs
with no verdict and must not be resumed. The optional post-edit Strobe `--check`
completed for the single workload; it is not a performance verdict.

**Post-review geometry correction**: the active slot now uses a measured 92px
minimum and reduced desktop inline margins; the composer suite covers actual
composer widths of approximately 372px (long labels plus alternate delivery),
292px (without alternate delivery), and the 280px stress case. Focus, keyboard
operation, scrolling, and partial/whole reveal limits are recorded in the S3
handoff. Final composer suite: 50 passed, 0 failed.

**Operator S3 acceptance record**: S3 is accepted by the operator for S4 entry.
The independent S3 review confirmed every functional obligation and returned
HOLD solely on F-01, because the app typecheck preceded the final test-only
correction. F-01 is closed by the operator's actual final execution:
`bun check --no-script -b` reported no type errors in 2,437 files, exit 0, with
the final test-file SHA-256
`895074a30b17dee283d96a88989cb51a3d0345df11669dd4c3429e89e6027ae4`.
The command, output, exit code, and hash are retained at
`/tmp/opencode-014-S3-review/checks/app-typecheck-final.*` and copied into the
S4 prerequisite record. No S3 validation was rerun and no further S3 review is
initiated.

### S4 — Final Metadata and Convergence Preparation

**Tasks**: T013–T022.

**Prerequisite**: Operator-accepted S3 with F-01 closed by the final
app-typecheck execution.

**Acceptance gate**:

- Both timelines use attributable request-local final metadata.
- Permanent generation-rate row and its exclusive spacing are removed.
- Latest-successful group selection, missing-measurement omission,
  provenance, and optional existing completed-header behavior comply
  with the accepted specification.
- Existing duration, Copy, hover/focus, bounds, and both mobile
  formatted-value and hidden-speed assertions are preserved.
- The optional completed Used N Thought integration is implemented
  where reliable and small, or its concrete omission rationale
  is recorded.
- Required focused validation and assertion migration are evidenced.
  Sufficient accepted evidence for unchanged dependencies is retained.
- The existing Boundary C and cross-cutting validation gates pass.
- T022 implementation self-review is complete.

S4 acceptance is not full-feature convergence. The independent
post-implementation convergence gate remains mandatory.

**S4 evidence handoff**: implementation evidence for T013–T022, pre/post source
identities, the S4-only delta, assertion migrations, and measured gates are in
`/tmp/opencode-014-S4-review/README.md` and `manifest.json`. The optional
completed `Used N Thought` integration is omitted for the structural reason
recorded in `plan.md`. Checkboxes record implementation only; independent S4
acceptance remains with the operator.

### Review protocol

- Initial acceptance: /speckit.slice-review S1, S2, S3, or S4,
  with operator-supplied evidence and mandatory review focus.
- Closure of a prior HOLD: /speckit.slice-close-hold for the same slice,
  with its prior findings, baseline, and correction delta.
- Review agents perform no Git operations, builds, test execution,
  file edits, or repeated validation of sufficient retained evidence.
- The operator supplies repository identity, source inventory,
  applicable execution evidence, and accepted prerequisite records.
- A slice is not accepted solely because its implementation tasks
  are marked complete.

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (T001)**: No dependency.
- **Boundary A (T023–T026, T002–T008)**: Depends on T001. T023 → T024/T025; T024/T025 → T026; T025 → T002 → T003 → T004; T003/T004 → T005 → T006 → T007; T005/T006 → T008. No composer/metadata work starts before T005/T006.
- **Boundary B (T009–T012)**: T009 starts after T003 (live selector/type). T010 depends on T005/T006/T009. T011/T012 depend on T010.
- **Boundary C (T013–T019)**: T013 depends on T002/T003. T014 depends on T009/T013. T015/T016 depend on T013/T014. T017 depends on T015/T016. T018 depends on T017/story fixtures and covers the optional header/hover same-measurement check. T019 depends on T004/T014/T015/T016.
- **Polish (T020–T022)**: Depends on all desired implementation and test tasks.

### Parallel Opportunities

- T024 and T025 can proceed in parallel after T023.
- T004 and T005 can proceed in parallel after T003; they touch different files.
- T009 and T013 can proceed in parallel after Boundary A because they touch formatter versus row-interface paths independently.
- T015 and T016 are independent row files after T014 and can run in parallel.
- T019 follows T004/T014/T015/T016 and is not a parallel marker; it may follow T018 only when no shared selector/formatter test file is edited concurrently. Do not duplicate T004 cases.
- T020/T021/T022 are sequential validation/reporting tasks.
- Do not run T002/T003/T009/T014 concurrently when they edit the same file. T014 must follow T009. T015 must follow T013. T019 must follow T004/T014.
- No competing agents are necessary for this feature; shared selector/formatter files and coupled renderer changes must remain single-owner work.

### Story Traceability

- **US1** (prefill): T009–T011, T018.
- **US2** (decode/continuity): T008–T012, T019.
- **US3** (final metadata): T013–T018.
- **US4** (stale/misattribution/lifecycle): T023–T026, T002–T008, T019.
- **US5** (compact composer): T010–T012.

---

## Requirement-to-Task Mapping

| Requirements | Tasks |
|---|---|
| FR-001–FR-013, FR-035–FR-040, FR-049 | T007–T012, T018; layout/accessibility/bounded updates in T012 |
| FR-014–FR-022, FR-047, FR-051 | T023–T026, T002–T008, T018, T019 |
| FR-023–FR-034, FR-050 | T013–T019 |
| FR-041–FR-046, FR-048 | T001–T003, T023–T026, T015–T018, T020–T022 |
| FR-052, FR-053, FR-054 | T023–T026, T002–T004, T019 |
| NR-001–NR-008, NR-017–NR-028 | T007–T012, T018 |
| NR-009–NR-016, NR-022, NR-028 | T003–T008, T018, T019 |
| NR-012, NR-017–NR-019, NR-029–NR-030 | T013–T019 |
| NR-031–NR-033 | T023–T026, T002–T004, T019 |
| SC-001–SC-006 | T007–T012, T015–T019 |
| SC-007–SC-010, SC-016–SC-019, SC-021, SC-023 | T007, T012–T022 |
| SC-011–SC-015, SC-020, SC-022, SC-024–SC-026 | T003–T012, T018–T019 |
| SC-027–SC-028 | T023–T026, T004, T019 |

**Intentionally migrated assertions**: the old `60.0 tok/s` turn-aggregate footer value and the missing-upstream-timing case in `session-message-projection.spec.ts` are replaced by request-local final-rate and missing-request-local-telemetry coverage. The mobile formatted-value + hidden-speed pair is preserved in substance; absence is tested separately. The runner two-attempt retry test keeps every listed assertion while separately accepting and asserting the new intermediate lifecycle snapshots. The schema telemetry assertion in `event.test.ts` is preserved and extended; `session-event.test.ts` gains additive lifecycle coverage when needed.

## Implementation Strategy

1. Complete the narrow schema/producer/client lifecycle extension and focused producer tests.
2. Complete Boundary A selectors/owner/cache independently.
3. Complete Boundary B to deliver the continuously visible composer MVP for US1/US2/US5.
4. Complete Boundary C for final metadata and permanent-row removal.
5. Run the focused validation matrix; do not broaden into backend or speculative telemetry work.

**MVP**: Boundary A + Boundary B (live composer and retained inline presentation). Boundary C is mandatory for the approved final-metadata behavior and row removal; A+B alone is not the completed feature.

**Convergence**: T022 is implementation self-review only. A separate independent post-implementation convergence gate is required before completion.
