# Implementation Plan: Composer Generation Telemetry

**Branch**: `014-composer-generation-telemetry` | **Date**: 2026-11-28 | **Spec**: [spec.md](./spec.md)

**Input**: Reconciled feature specification from `specs/014-composer-generation-telemetry/spec.md`

**Status**: S1 and S2 accepted; S3 accepted with F-01 closed; S4 implemented and
pending independent S4 review. Full-feature convergence remains a separate
mandatory gate.

## Summary

Correct attempt-scoped generation telemetry presentation without rebuilding telemetry collection:

- Extend the existing ephemeral `session.telemetry` snapshot with one optional, monotonic `generationState` (`awaiting-output`, `output-started`, `stream-ended`). Remove every timestamp-based attribution heuristic.
- Move the ephemeral normalized telemetry owner from the timeline controller to the common session model, with subscription-scope and connection-epoch guards.
- Select the active physical attempt from `attemptSequence`, `attemptID`, phase, and `generationState`, not from projected AssistantMessage timestamps, retry deadlines, or broad session busy state.
- Add one compact live slot to the existing composer: desktop before Send/Stop; touch pinned outside the scrollable model-controls content.
- Keep the existing conventional inline Working telemetry only as an optional live secondary presentation using the same live measurement. Keep any existing `Used N Thought` completed-rate integration as a completed-generation presentation that may persist after live telemetry ends.
- Remove the permanent `session-generation-rate` row.
- Replace the affected Web response metadata’s turn-level throughput with the owning request’s request-local final decode rate, using native-over-estimated provenance and the existing shared formatter.
- For genuine existing multi-request groups, select the latest successfully completed represented request before looking up its telemetry; missing telemetry omits rather than borrows.
- Preserve desktop hover metadata, touch hidden-speed behavior, tool-only omission, duration, Copy, and both timeline implementations.

The backend estimator, provider adapters, measurement algorithms, arbitration, durable Step events, terminal settlement, and upstream turn arithmetic remain reused. The only backend change is the narrow lifecycle field and its existing producer boundaries.

## Technical Context

**Language/Version**: TypeScript in the existing OpenCode V2 monorepo; SolidJS UI; Bun test runner; Playwright component tests.

**Primary Dependencies**: Existing `session.telemetry` schema and client generated types, existing app reducer, `generation-telemetry.ts` formatters, `SessionModel`, `MessageTimeline`, both timeline row renderers, `ComposerEditor`, `beginsOutput` from the existing LLM event publisher, and `SessionTurn` duration helpers.

**Storage**: Browser memory only for active and completed request-local telemetry. No new durable field, database schema, event type, replay, restoration, or persistence.

**Testing**: Bun unit tests for schema, reducer, selectors, formatters, and producer lifecycle; Playwright component tests for composer, response metadata, mobile metadata, and both timelines; existing provider/core/schema suites preserved. The runner lifecycle test uses actual mock provider events and a blocked existing tool fixture.

**Target Platform**: OpenCode V2 Web/Desktop app. Primary target is the foreground session; telemetry loss on session switch, reload, or reconnect is accepted.

**Project Type**: Existing monorepo web/desktop application. No new package or service.

**Performance Goals**: Bounded steady-state presentation updates under existing publication semantics; no token-by-token or repeated numeric-width churn; no additional inference request, polling, timers, or provider mutation.

**Constraints**: One authoritative owner and normalized event path; one optional additive ephemeral lifecycle field; never average attempts; latest represented successful request for grouped final metadata; no new rows, controls, durable Step fields, persistence, new event types, or provider-specific UI pipeline.

**Scale/Scope**: One foreground composer slot; optional existing inline Working/header presentation; both timeline implementations; desktop, narrow desktop, touch, docked touch, and RTL. No inactive-session retention.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Assessment |
|---|---|
| I. Preserve Existing User-Visible Behavior | Pass. The specification explicitly authorizes the `session-generation-rate` removal and response-speed replacement; all unrelated composer and timeline behavior stays. |
| II. Upstream- and Architecture-First Reuse | Pass. Reuses `session.telemetry`, the existing reducer, estimator, provider adapters, `generation-telemetry.ts`, `beginsOutput`, and `SessionTurn.duration`; no second measurement system. |
| III. One Authoritative Owner | Pass. `useSessionModel()` owns the ephemeral state and subscription. The composer and both timelines consume it; no second store. |
| IV. Ordered Asynchronous Updates and Stale-Result Suppression | Pass by design; producer validation pending. Attempt identity/sequence plus monotonic `generationState` replace projected timestamps; stale callbacks are scope-guarded. |
| V. Domain Invariants Across Boundaries | Pass by design. Canonical `AttemptTelemetryState`, `LiveTelemetry`, `TimelineTelemetry`, final candidate facts, and `ComposerTelemetry` are explicit in `data-model.md`. |
| VI. Data Honesty and Provenance | Pass. Native over estimate, approximate marker preserved, invalid values omitted, no average, no turn aggregate. |
| VII. Bounded Change Scope | Pass. Three boundaries: owner/lifecycle, composer presentation, final metadata/row removal. The lifecycle extension is additive and narrowly scoped. |
| VIII. Deterministic Tests | Pass by design; implementation validation pending. New selector/owner/composer/metadata tests use injected state; producer lifecycle uses mock provider events and a blocked tool, not live inference. |
| IX. Preservation of Existing Test Assertions | Pass with deliberate migration. Only the turn-speed footer assertion, obsolete target selection, and the runner retry test’s intermediate-event observation are migrated; every listed retry assertion remains. |
| X. Evidence-Driven Change | Pass. The lifecycle field is justified by the proven absence of attempt identity on durable Step events and the proven publication-time nature of telemetry envelopes. No measurement/timing correction is claimed. |
| XI. Accessibility, Responsiveness and UI Stability | Pass. Accessible text, no hover-only live value, existing focus order, bounded updates, one-time reflow, no reserved idle width. |
| XII. Constitution Governance | Pass for the remediated design; implementation validation remains. No principle is waived. |
| XIII. Attempt-Scoped Telemetry Lifecycle | Pass by design. `attemptID`, `attemptSequence`, and `generationState` live on the same ephemeral snapshot; no durable Step schema or second projector. |
| XIV. Correct Attribution Over Metric Availability | Pass by design. Live selection fails closed when lifecycle applicability is absent; grouped final selection is independent of telemetry availability and omits rather than borrows. |
| XV. Provider-Native Provenance and Metric Arbitration | Pass. Existing arbitration; native authoritative provider-reported value; approximate flag preserved. |
| XVI. Telemetry Is Observational | Pass. The lifecycle boundary publications remain nonblocking and failure-isolated; no new inference, polling, provider option, or failure path. |
| XVII. Provider Compatibility | Pass. MLX, opt-in Splash, fallback estimation, and dispatch remain unchanged. |
| XVIII. Streaming Before Polling | Pass. Existing stream-carried telemetry and the existing first-output predicate only. |
| XIX. Telemetry Presentation Stability and Bounded Overhead | Pass under the explicitly adopted presentation-domain interpretation. One normalized contract; composer primary; optional inline secondary. |
| XX. Telemetry-Specific Regression Coverage | Pass by design; validation pending. Existing provider/core/reducer suites retained; new schema lifecycle, producer lifecycle, retry migration, selector, owner, composer, and final-metadata coverage mapped below. |

**Post-design re-check**: The remediated design keeps one owner, one event path, one formatter path, and one additive ephemeral lifecycle field. No durable Step change, measurement change, persistence change, or provider-specific pipeline is introduced. **Implementation validation is still required; this plan does not claim that a new Analyze run has passed. Complexity Tracking: none.**

## Project Structure

### Documentation (this feature)

```text
specs/014-composer-generation-telemetry/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
packages/schema/
├── src/session-event.ts                 # optional generationState on ephemeral Telemetry
├── test/event.test.ts                   # schema lifecycle assertions
└── test/session-event.test.ts           # additive lifecycle schema coverage

packages/core/src/session/runner/
├── publish-llm-event.ts                # export/reuse beginsOutput; no classification change
└── step.ts                             # attempt-local generationState + two boundaries
packages/core/test/
└── session-runner.test.ts              # producer lifecycle + migrated retry observation

packages/client/src/
├── promise/generated/types.ts           # generated SessionTelemetry data field
├── effect/generated/                    # generated output
└── effect/api/                          # generated output

packages/app/src/
├── session/
│   ├── model.ts                         # ephemeral owner + selectors wiring
│   ├── telemetry.ts                     # NEW session-level selector and owner factory
│   ├── screen.tsx                       # unchanged call path; composer receives model
│   ├── composer/
│   │   ├── region.tsx                   # pass live telemetry to Composer
│   │   └── session-composer-region.tsx  # unchanged dock/composer behavior
│   └── timeline/
│       ├── telemetry.ts                 # reducer: start measurements + generationState
│       ├── telemetry.test.ts             # reducer coverage
│       ├── controller.tsx               # remove owner subscription; source from model
│       ├── cache.ts                     # gate telemetry for inactive cached view
│       └── message-timeline.tsx          # use model accessor for inline/secondary
├── composer/
│   ├── composer.tsx                     # pass telemetry accessor
│   └── editor/editor.tsx                # desktop actions + touch model-row slot
└── session/composer/region.tsx          # existing component wiring

packages/session-ui/src/
├── timeline/generation-telemetry.ts     # live formatter + final-rate selector
├── timeline/generation-telemetry.test.ts
├── timeline/session-timeline-row.tsx    # final rate + remove permanent row
├── timeline-next/row.tsx                # same
├── timeline/session-timeline.tsx        # optional telemetry prop for deterministic stories
├── message/message-content.tsx          # final rate prop + shared formatter
├── message/current-message.tsx          # prop plumbing
├── timeline-next/tools/assistant-content.tsx
├── storybook/current-session-story.tsx  # deterministic telemetry fixture plumbing
└── component-tests/                     # composer, metadata, mobile specs
```

**Contracts**: No new external API endpoint or durable wire contract is added. The only wire addition is the optional ephemeral `generationState` field on the existing `session.telemetry` event; generated client types follow from that schema. The internal consumer types are documented in `data-model.md`; a separate `contracts/` directory is intentionally omitted.

## Reconciliation Applied Before Planning

The specification and checklist were corrected for:

1. Composer availability: measurement plus rendered composer preconditions; hidden/replaced composers and docks do not render telemetry; SC-024 is zero when preconditions fail.
2. Prefill-to-decode gap: obsolete prefill removed, slot absent until first valid TPS; Fixture F updated to `generationState`.
3. Stream end versus settlement: live ends at attempt-qualified `stream-ended`, before tools/finalization; Fixture D updated; late terminal native does not resurrect live.
4. State lifetime: active presentation ends at generation boundary; completed measurements remain in the ephemeral owner; timeline remount does not dispose it; session/epoch reset clears; owner disposal cleans up.
5. Timeline allowances: shared ownership, composer live, inline synchronization, permanent-row removal, and request-local final metadata are explicitly permitted.
6. Facts: EQ-1 TTFT exclusion is conditional; IC-7 reload claim corrected; tool-only final target assumption removed; FR-029 limited to affected Web metadata; provider-native is authoritative provider-reported, with `approximate` preserved.
7. Bounded updates: steady-state bounded; step-finish/finish/finalization/native terminal samples remain legitimate; one-time appearance reflow allowed.
8. Evidence gates: EQ-5/EQ-6 are resolved by the remediated owner/lifecycle design, subject to implementation validation; EQ-2/EQ-3 remain separate real-provider evidence; EQ-4 remains deferred with a Splash smoke item.

### Task-preflight corrections (P1–P8)

- **P1:** The cached timeline's `telemetry.live` is active-gated, not always undefined. Active cached conventional timelines receive the same live value as the composer; inactive views receive undefined.
- **P2:** Session identity changes explicitly reset state by session key before subscription replacement; reads require the stored identity to match. An identity subscription-scope token prevents obsolete callbacks from writing after A→B→A. The connection epoch is an ordered reset boundary; the current telemetry subscription remains active after `server.connected`, and an epoch-capturing callback is renewed if used.
- **P3:** Attempt selection uses the attempt-local `generationState` carried by the same snapshot. It does not use `admittedAt`, envelope `created`, `retry.at`, projected `firstToken`/`streamed`/`completed`, or event-ID order.
- **P4:** `output-started` suppresses obsolete prefill after output begins; a valid decode measurement remains authoritative; `stream-ended` suppresses all live presentation. A `decode` boundary snapshot may carry no TPS.
- **P5:** The reducer's start branch preserves `event.measurements` and `event.generationState`; MLX can buffer before the claim.
- **P6:** `TimelineTelemetry` includes identity/sequence/phase/measurements; both renderers, including the New timeline story, receive telemetry; ordinary footers use their owning message; genuine groups apply the latest-successful rule independently of telemetry availability.
- **P7:** Mobile tests preserve both the formatted `toHaveText` value and the hidden visibility assertion; absent telemetry is tested separately.
- **P8:** Validation commands are subshell-scoped or root-relative; targeted package commands are used; Constitution XII is added to the Constitution Check.

## Key Design Decisions

### D1. Shared ephemeral owner

- Add a telemetry signal and subscription in `useSessionModel()`.
- Store the current session identity key (server/directory/session) with the state. On identity change, atomically replace state with an empty state for the new identity before replacing subscriptions; reads return empty unless the stored identity matches.
- Filter `session.telemetry` by the current `sessionID` and, where the event source provides it, the current directory/location. Keep `server.connected` observable on the server-wide stream.
- Hold an identity subscription-scope token; every callback checks its captured token before writing. On `server.connected`, clear the current identity’s ephemeral state in stream order and keep the current telemetry subscription active. If a telemetry callback captures the connection epoch, renew/resubscribe it when the epoch advances; do not leave a permanently stale captured epoch. Do not invent a per-event transport epoch.
- Expose `telemetry.live` and `telemetry.attempt(id)` on `SessionModel`.
- Remove the telemetry signal/effect from `createTimelineController`.
- Extend `TimelineSessionSource` with `telemetry: SessionModel["telemetry"]`.
- Add `liveTelemetry` to controller `data` for the conventional inline label; keep `data.telemetry` for row renderers.
- `createTimelineCache` passes a gated lookup that preserves live access for the active cached view:
  - `live: () => active() ? session.telemetry.live() : undefined`
  - `attempt: (id) => active() ? session.telemetry.attempt(id) : undefined`
- A hidden timeline does not reset/dispose the common owner; no inactive retention/replay.

### D2. Active attempt selection

New `packages/app/src/session/telemetry.ts`:

```ts
selectLiveAttempt(state: State): LiveTelemetry | undefined
```

Rules, in normative order:

1. Select the highest `attemptSequence` across state entries.
2. Require phase `start`, `prefill`, or `decode`.
3. Require an established `generationState`. If absent, return `undefined`; do not infer it.
4. If `generationState === "stream-ended"`, return `undefined`.
5. If a valid applicable decode-rate exists, return it. Decode always wins over prefill, including both measurements in one snapshot and a later prefill snapshot.
6. If `generationState === "output-started"`, return `undefined` when no valid decode rate exists. A `decode` snapshot with no valid rate is the same gap.
7. Otherwise return the latest valid prefill-progress measurement. An accepted `context 100%` remains visible while `awaiting-output`.
8. Otherwise return `undefined`.

Never fall back to a lower sequence.

Reducer: the start branch preserves `event.measurements` and records `event.generationState`; subsequent snapshots retain attempt identity/sequence, enforce monotonic generation state, retain completed measurements, clear measurements on discard while retaining the ordering tombstone, and ignore old terminal events for newer attempts.

There is no `admittedAt`, no `retry.at` comparison, no message-timestamp comparison, and no event-ID order heuristic.

### D3. Final metadata

New shared selector in `generation-telemetry.ts`:

```ts
type FinalRateCandidate = {
  id: string
  error: boolean
  completed: boolean
  finish?: string
  telemetry?: TimelineTelemetry
  order: number
}

selectFinalGenerationRate(
  entries: readonly FinalRateCandidate[],
): Extract<Measurement, { metric: "decode-rate" }> | undefined
```

Rules:

- **Ordinary single footer**: use the existing `copyContentID` gate and the owning `ref().messageID`. Require the owning AssistantMessage and no relevant error. Look up telemetry for that exact message. Require `phase === "complete"` and a valid decode-rate; otherwise omit. Do not choose the turn’s last assistant.
- **Genuine existing multi-request group**: dedupe by message id; order from existing group refs/projection. Exclude explicitly failed/discarded requests and demonstrably incomplete requests. Do not exclude a successfully completed request merely because telemetry is missing. Select the latest successfully completed represented request first; then look up its telemetry. If that request has no valid retained `complete` measurement, omit; do not borrow an older rate.
- If success or relative order cannot be established, omit.
- Never average attempts or use turn throughput.
- An unrelated later tool-only request is not a represented text-footer candidate.
- The optional existing `Used N Thought` header is a completed-generation presentation. It uses the same selected final attempt/measurement as the footer when the existing header and group structure support a small integration, may retain that rate after live telemetry ends, and must agree with hover metadata for the same request. Different represented requests need not match, and an active composer rate must not overwrite the completed header. Otherwise the exact omission reason is recorded.

`TimelineTelemetry` is the minimal shared session-ui view: `attemptID`, `attemptSequence`, `phase`, `measurements`. Rows pass `row.group.type === "part" ? [row.group.ref] : row.group.refs` and resolved message error/completion facts. The footer part remains `copyContentID`; no new row/group. The New timeline story consumer `packages/session-ui/src/timeline-next/stories/session-timeline.tsx` passes deterministic telemetry into `createNextTimelineRowRenderer`.

### D4. Composer and inline presentation

- Desktop: `data-slot="composer-telemetry"` inside `data-slot="composer-actions"`, after alternate delivery when present and immediately before submit. Full formatted value; do not abbreviate or hide it merely because selectors overflow.
- Touch: same slot as a `shrink-0` sibling after `data-slot="composer-controls"` in the existing `h-11` model-controls row; `ComposerEditorTouchBar` is untouched. It stays outside the scrollable content.
- Shared live formatter: `context N%` for prefill, formatted rate for decode. The formatter does not perform lifecycle selection.
- `ComposerEditor` shows only when the value is defined; no placeholder/reserved width.
- Optional conventional inline `workingText` uses the same `LiveTelemetry` only when its assistant identity matches the active assistant, reusing the existing `formatThinkingTelemetry` call and selected measurement; T009 is not required for this path. `showWorking()` is not changed.
- Optional `Used N Thought` integration is preferred only when the existing header exists, attribution is reliable, and integration is small. It is a completed-generation final-rate presentation that may persist after live telemetry ends; it is not a live surface. No new header, row, or vertical space. An active composer rate must not overwrite it.
- No New-timeline status telemetry is required.

### D5. Bounded updates and layout

- Keep existing 250ms/50ms estimator constants and unthrottled terminal samples.
- No token-by-token or repeated width churn; one-time slot appearance reflow is acceptable.
- Desktop narrow widths may require existing model-control scroll; no control removed/relabelled, no telemetry abbreviation.
- Touch chip reduces model-control width; no touch-bar label change.

### D6. Attempt-qualified lifecycle extension

**Schema** (`packages/schema/src/session-event.ts`): add immediately after `phase`:

```ts
generationState: Schema.Literals([
  "awaiting-output",
  "output-started",
  "stream-ended",
]).pipe(optional),
```

Use the existing optional-schema helper. No durable Step schema/projector change.

**Producer** (`packages/core/src/session/runner/step.ts`): add one attempt-local variable:

```ts
let generationState: NonNullable<SessionEvent.Telemetry["data"]["generationState"]> = "awaiting-output"
```

Capture it in every `data` snapshot before enqueueing on the existing promise chain. The admission guard, attempt identity, measurement snapshot, arbitration, nonblocking publication, and failure isolation remain unchanged. Do not move the queue into the durable Step publisher and do not await telemetry publication.

**Output boundary**: after the existing `publisher.record().providerFailed` guard and before the snapshot wait, reuse the exact `beginsOutput(event)` predicate from `publish-llm-event.ts` (export it or expose an equivalent small seam; do not duplicate/broaden classification):

```ts
if (claimed !== undefined && generationState === "awaiting-output" && beginsOutput(event)) {
  generationState = "output-started"
  queueTelemetry("decode")
}
```

Do not require a TPS sample. Do not move `fallback.push`, `publisher.publish`, the durable first-token event, the snapshot wait, or tracing timestamps.

**Stream-end boundary**: immediately after the superseded-dispatch check and before `publisher.streamed()` and tool waiting, including interrupted admitted streams:

```ts
if (claimed !== undefined && generationState !== "stream-ended") {
  generationState = "stream-ended"
  queueTelemetry("decode")
}
```

The boundary snapshot captures `stream-ended` immediately. Every later measurement snapshot retains it, including a terminal native observation during successful finalization. The existing terminal finalizer remains unchanged: finalize observers, then `queueTelemetry("complete")` after `telemetryCompleted`; unsuccessful attempts still `queueTelemetry("discard")`. `complete` still means successful physical-attempt settlement; `stream-ended` only ends live generation presentation.

Exceptional paths that do not reach the ordinary stream-end boundary are suppressed by existing `complete`/`discard` terminal handling.

**Client/generated types**: run the existing `packages/client` generator; do not hand-maintain competing generated definitions. Regenerate `src/promise/generated`, `src/effect/generated`, and `src/effect/api`. During the intentional uncommitted schema change, validate with the two-generation file-set/hash procedure in the Validation Plan, not by treating `check:generated`’s index diff as a failure. A payload without the optional field is decodable, but no live lifecycle fact is inferred: live presentation fails closed; completed telemetry with a valid terminal rate remains usable. No broader mixed-version compatibility is claimed without tests.

**Backend authorization boundary**: allowed only for the existing ephemeral telemetry schema, its existing runner snapshot and two one-time boundaries, reuse of `beginsOutput`, generated client types, and focused tests. Not allowed: durable Step schemas/projectors, provider adapters, measurement algorithms, new event types, polling/inference requests, tool execution/retry policy, or persistent message/history changes.

## Exact File-Level Edit Map

| File | Change |
|---|---|
| `packages/schema/src/session-event.ts` | Add optional `generationState` after `phase`; keep phase literals and measurements unchanged. |
| `packages/schema/test/event.test.ts` | Preserve existing telemetry assertion; add accepted values, unknown-value rejection, legacy payload decoding, phase/measurement validation, ephemeral durability. |
| `packages/schema/test/session-event.test.ts` | Add explicit additive lifecycle schema coverage so the telemetry contract does not rely only on the generic event test. |
| `packages/core/src/session/runner/publish-llm-event.ts` | Export/reuse `beginsOutput`; do not change classification. |
| `packages/core/src/session/runner/step.ts` | Add attempt-local `generationState`, snapshot capture, output-started boundary, stream-ended boundary; preserve finalizer, arbitration, tools, retry, cancellation. |
| `packages/core/test/session-runner.test.ts` | Add producer lifecycle test with mock provider events and blocked tool; migrate the two-attempt retry observation while preserving every listed assertion; keep observational-failure tests. |
| `packages/client/src/promise/generated/types.ts` | Regenerated `generationState` field. |
| `packages/client/src/effect/generated/*`, `packages/client/src/effect/api/*` | Regenerated outputs. |
| `packages/app/src/session/timeline/telemetry.ts` | Preserve start measurements and generation state; monotonic state; keep identity/sequence/epoch/complete/discard semantics. |
| `packages/app/src/session/telemetry.ts` | New `LiveTelemetry`, `selectLiveAttempt`, and testable `createTelemetryOwner`; no message accessor. |
| `packages/app/src/session/model.ts` | Import owner; reset by identity; identity scope token and ordered epoch reset; expose `telemetry.live` and `telemetry.attempt`. |
| `packages/app/src/session/timeline/controller.tsx` | Remove telemetry signal/effect and SDK event imports; extend `TimelineSessionSource`; return `data.telemetry`/`data.liveTelemetry`. |
| `packages/app/src/session/timeline/cache.ts` | Active-gated `telemetry.live`/`attempt`; inactive views read `undefined`. |
| `packages/app/src/session/timeline/message-timeline.tsx` | Inline `workingText` uses `props.data.liveTelemetry` when its assistant ID matches; keep `showWorking()` unchanged. |
| `packages/app/src/session/composer/region.tsx` | Pass `session.telemetry.live` to `Composer`. |
| `packages/app/src/composer/composer.tsx` | Add telemetry accessor prop; pass to `ComposerEditor`. |
| `packages/app/src/composer/editor/editor.tsx` | Add `ComposerTelemetry` prop; desktop actions slot; touch model-row slot; use shared formatter; do not modify touch bar. |
| `packages/session-ui/src/timeline/generation-telemetry.ts` | Extract prefill formatter; add `formatLiveTelemetry`; add `selectFinalGenerationRate`; retire target selection. Keep `formatGenerationRate`/`formatThinkingTelemetry`. |
| `packages/session-ui/src/timeline/session-timeline-row.tsx` | Extend `TimelineTelemetry`; remove `generationRates()` and permanent `session-generation-rate`; single-footer ownership plus conservative group selection; keep duration. |
| `packages/session-ui/src/timeline-next/row.tsx` | Same final-rate integration; preserve New grouping. |
| `packages/session-ui/src/timeline-next/tools/context-group.tsx` | Optional completed final-rate integration in the existing `Used N Thought` header only when attribution is reliable and the change is small; no new header/row/space, otherwise record omission rationale. |
| `packages/session-ui/src/message/message-content.tsx` | Replace `turnTokensPerSecond` with `finalGenerationRate`; use `formatGenerationRate`; preserve speed slot, duration, copy, hover, bounds. |
| `packages/session-ui/src/message/current-message.tsx` | Rename/pass final generation rate prop. |
| `packages/session-ui/src/timeline-next/tools/assistant-content.tsx` | Rename/pass final generation rate prop. |
| `packages/session-ui/src/timeline/session-timeline.tsx` | Optional `telemetry` prop for deterministic story fixtures. |
| `packages/session-ui/src/timeline-next/stories/session-timeline.tsx` | Optional telemetry prop; pass to `createNextTimelineRowRenderer`. |
| `packages/session-ui/src/storybook/current-session-story.tsx` | Pass optional telemetry fixture. |
| `packages/session-ui/src/timeline/timeline-row.stories.tsx` | Deterministic native/estimated/missing/grouped metadata fixtures for both renderers. |
| `packages/app/src/composer/composer.stories.tsx` | Desktop prefill/decode/gap/native/estimated/overflow/narrow states. |
| `packages/app/src/composer/composer-touch.stories.tsx` | Touch working/steer/queue states; preserve action controls. |
| `packages/app/src/session/timeline/telemetry.test.ts` | Add start-measurement and generation-state coverage. |
| `packages/session-ui/src/timeline/generation-telemetry.test.ts` | Preserve format tests; replace target-selection test with live formatting/final-selection tests. |
| `packages/session-ui/component-tests/session-message-projection.spec.ts` | Replace `60.0` turn-speed assertion with `46.9` native, estimated, missing/ambiguous, turn-absent, duration/copy/hover/bounds. |
| `packages/session-ui/component-tests/session-timeline-mobile.spec.ts` | Preserve both formatted value and hidden-speed assertions. |
| `packages/app/component-tests/composer.spec.ts` | Slot presence/absence, prefill/decode/gap, estimated/native, desktop/touch placement, controls, no reserved width, bounded updates. |
| `packages/util/src/session-turn.test.ts` | No change; preserve arithmetic and conditional TTFT coverage. |
| Provider/core/schema tests | Preserve MLX/Splash/core/schema assertions; add the narrow lifecycle coverage above. |

No durable Step schema, projector, provider adapter, measurement algorithm, tool execution, retry policy, or persistence file is planned for change.

## Consumer Interfaces

- `AttemptTelemetryState.generationState?`: `awaiting-output | output-started | stream-ended`.
- `SessionModel.telemetry.live`: `Accessor<LiveTelemetry | undefined>`.
- `SessionModel.telemetry.attempt(id)`: ephemeral attempt lookup.
- `TimelineSessionSource.telemetry`: the same session-owned interface.
- Controller `data.telemetry`: attempt lookup for row renderers.
- Controller `data.liveTelemetry`: active accessor for the conventional inline label.
- `ComposerTelemetry.live`: accessor passed to `Composer`/`ComposerEditor`.
- `finalGenerationRate?: Extract<Measurement, { metric: "decode-rate" }>` through both row renderers into `AssistantTextContent`.
- Optional `SessionTimeline.telemetry` test/story prop.

## Implementation Boundaries

### Boundary A — Shared ownership and attempt-qualified lifecycle selection

- Add the optional ephemeral `generationState` schema field and focused schema coverage.
- Add the attempt-local producer state and the two one-time boundaries; reuse `beginsOutput`; preserve terminal finalization and observational failure behavior.
- Regenerate client types.
- Extend the reducer with start measurements and monotonic generation state; remove timestamp heuristics.
- Add `session/telemetry.ts` selectors and `createTelemetryOwner` with identity scope token, ordered epoch reset, and no message accessor.
- Move subscription/state to `useSessionModel`; reset by identity key and connection epoch; gate reads.
- Remove controller-owned subscription.
- Preserve active cached timeline `live` access; gate inactive cached reads.
- Add selector/owner/producer integration tests for lifecycle boundaries, materialization, output start, stream end, late terminal native, same-message retry, start snapshots, delayed prefill, both measurements, supersession, discard, identity switch, cache isolation, connection reset, legacy fail-closed, and Fixture E.

### Boundary B — Composer presentation and inline synchronization

- Add live formatter.
- Wire `SessionModel` → region → Composer → ComposerEditor.
- Desktop actions slot; touch model-row pin; full formatted telemetry; existing scroll preserved.
- Keep `showWorking()` unchanged; inline uses same live value when attributable.
- Add composer stories/tests for prefill/decode/gap/estimated/native, controls, no idle width, narrow/touch, bounded updates, and accessibility.

### Boundary C — Final metadata and permanent-row removal

- Add final-rate selector/helper.
- Remove `generationRates()` and `session-generation-rate` JSX/spacing.
- Replace footer prop and formatting in both timelines.
- Preserve duration/copy/hover/bounds; touch speed stays hidden.
- Use owning-message single-footer ownership; conservative existing-group selection; no fallback when selected telemetry is missing.
- Update assertion migration matrix and deterministic fixtures, including the optional completed header/hover same-measurement, persistence after live end, no active-composer overwrite, and mobile value/hidden pair. Implement the small existing-header integration when supported; otherwise record the omission rationale.

Boundary C is mandatory. Boundary A+B alone is not the completed feature.

## Validation Plan

### Focused unit / producer / schema

```sh
(cd packages/app && bun test --conditions=solid --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts \
  src/session/telemetry.test.ts src/session/telemetry-owner.test.ts src/session/timeline/telemetry.test.ts)
(cd packages/session-ui && bun test src/timeline/generation-telemetry.test.ts)
(cd packages/util && bun test src/session-turn.test.ts)
(cd packages/core && bun run test test/session-telemetry.test.ts test/session-runner.test.ts)
(cd packages/ai && bun test test/mlx-telemetry.test.ts test/splash-telemetry.test.ts)
(cd packages/schema && bun test test/event.test.ts test/session-event.test.ts)
```

### Generated-client validation

The ordinary `packages/client` `check:generated` command compares generated files against the Git index. It is not a valid pass/fail gate while this feature intentionally carries uncommitted schema/generated changes. Do not stage or commit files to make it green. Use this procedure instead:

1. Run `(cd packages/client && bun run generate)`.
2. Verify `packages/client/src/promise/generated/types.ts` contains optional `generationState` with exactly `awaiting-output | output-started | stream-ended`.
3. Inspect `git status --short` and the generated diff for scope and unrelated drift under `src/promise/generated`, `src/effect/generated`, and `src/effect/api`.
4. Capture the generated file set and content hashes, including untracked generated files.

```sh
(cd packages/client && find src/promise/generated src/effect/generated src/effect/api -type f -print0 | sort -z | xargs -0 shasum -a 256) > "${TMPDIR:-/tmp}/feature-014-generated.before"
```

5. Run `(cd packages/client && bun run generate)` again.
6. Capture the same set/hashes and verify no additional content or file-set changes.

```sh
(cd packages/client && find src/promise/generated src/effect/generated src/effect/api -type f -print0 | sort -z | xargs -0 shasum -a 256) > "${TMPDIR:-/tmp}/feature-014-generated.after"
diff -u "${TMPDIR:-/tmp}/feature-014-generated.before" "${TMPDIR:-/tmp}/feature-014-generated.after"
```

7. Run applicable client/schema typechecks and tests:
   `(cd packages/client && bun run typecheck && bun test)` and
   `(cd packages/schema && bun run typecheck && bun test test/event.test.ts test/session-event.test.ts)`.

The standard `check:generated` command may still be used when its clean-index preconditions are actually satisfied. Do not misreport expected generated changes as a generation failure.

### Component browser

```sh
(cd packages/app && bun run test:components -- component-tests/composer.spec.ts)
(cd packages/session-ui && bun run test:components -- \
  component-tests/session-message-projection.spec.ts \
  component-tests/session-timeline-mobile.spec.ts)
```

### Type/layout

```sh
bun run --cwd packages/schema typecheck
bun run --cwd packages/core typecheck
bun run --cwd packages/client typecheck
bun run --cwd packages/app typecheck
bun run --cwd packages/session-ui typecheck
git diff --check
```

Broader mandatory workflow checks remain required where the repository workflow requires them; unrelated full package suites are not run by default merely because they exist.

### Deterministic fixture mapping

| Fixture | Coverage |
|---|---|
| A | Prefill 12/37/91, estimate 46.9/47.5, native 48.0, completion cleanup |
| B | Reply footer 46.9; earlier request-local 48.0 is not borrowed; old turn aggregate 60.0 and permanent row absent |
| C | Stale old attempt cannot update newer live/final |
| D | `stream-ended` before tool settlement; late native does not resurrect; discard not final |
| E | Timeline switch/collapse/scroll independence; one owner; fifty-switch subscription invariant |
| F | Prefill-to-first-TPS gap via `output-started`; no placeholder; first valid rate appears |
| G | Same-message retry; B’s own generation state; late A cannot affect B |
| Legacy | Missing `generationState` produces no live value; completed final rate remains usable |

No live GPU or real provider is required for A–G or legacy.

## Assertion Migration Matrix

| Existing assertion | Action | Replacement / preservation |
|---|---|---|
| Response footer `60.0 tok/s` (turn aggregate) | Deliberately replace | Request-local `46.9 tok/s` native; estimated `~46.9`; missing/ambiguous omitted; turn aggregate absent |
| `selectGenerationRateTarget` tool/text selection | Retire with permanent row | New `selectFinalGenerationRate` single-footer/latest-successful/no-fallback/ambiguity tests |
| `Working · context 37%`, `Working · ~21.8 tok/s`, German locale | Preserve | Keep existing shared formatter assertions; add live-value formatter coverage |
| Reducer identity/sequence/epoch/complete/discard | Preserve; narrow start/lifecycle fix | Keep existing assertions; add start-measurement preservation, generation-state monotonicity, complete-to-discard tombstone |
| Runner two-attempt retry test (start/discard/start/complete queue consumption) | Deliberate assertion-preserving migration | Keep first/second identity, same AssistantMessage, distinct attempt IDs, increasing sequence, two provider requests; separately assert new intermediate lifecycle snapshots and their ownership |
| Runner observational-failure tests | Preserve | Keep publication-failure and stalled-completion non-await behavior; extend lifecycle failure/stall coverage |
| Mobile speed `toHaveText("·60.0 tok/s")` + `toBeHidden()` | Replace value, preserve both assertions | Deterministic request-local formatted value must still be present in DOM and hidden on touch; absent telemetry is a separate test |
| Optional `Used N Thought` completed header | Add deterministic coverage, no existing assertion removal | Same completed measurement/provenance as hover for the same request; persists after live telemetry; not overwritten by active composer; omission rationale if structure does not permit |
| Desktop missing-speed test | Migrate | Missing applicable request-local telemetry, not missing upstream timing; retain invalid/unavailable coverage |
| Schema telemetry assertion (`event.test.ts:56-82`) plus `session-event.test.ts` lifecycle coverage | Preserve and extend | Accepted generation states, unknown rejection, legacy payload, phase/measurement validation, ephemeral durability |
| Duration `5m 2s`, copy, hover/focus, bounds | Preserve | Same footer assertions, new rate value |
| `SessionTurn` arithmetic/conditional TTFT | Preserve unchanged | Keep `session-turn.test.ts`; no backend measurement change |
| Provider MLX/Splash/core arbitration | Preserve unchanged | Existing suites; no collector or measurement edits |

## Evidence Disposition

| ID | Status | Consequence |
|---|---|---|
| EQ-2 | Open, real-provider evidence | Do not claim historical 48.0/46.9 correlation; retain a real Splash smoke item. Deterministic presentation/lifecycle correction may proceed under the narrow authorization. |
| EQ-3 | Open, measurement backend gate | No measurement/timing backend change without concrete evidence. The narrow lifecycle extension is separately authorized and does not depend on EQ-3. |
| EQ-4 | Deferred with justification | No measurement/timing backend change planned; retain Splash smoke; revisit only if EQ-2/EQ-3 shows a timing/aggregation discrepancy. |
| EQ-5 | Resolved by revised plan; implementation validation pending | `useSessionModel` owner with identity-keyed reset, identity scope token, ordered epoch reset, active cached live access, inactive gating; no second store. |
| EQ-6 | Resolved by revised plan through additive `generationState`; implementation validation pending | Highest admitted sequence plus attempt-qualified monotonic state; no timestamp/retry/event-ID heuristic; missing state fails closed for live. |
| EQ-7 | Product rule resolved; implementation algorithm corrected in plan | Latest successfully completed represented request, no fallback, no average, omit ambiguous/missing. |
| EQ-8 | Resolved for placement; tests remain | Desktop actions; touch model row; docked/undocked/RTL/focus validated in component coverage. |

## S4 Implementation Self-Review (T022)

This section is implementation self-review only. It is not independent S4
acceptance and is not full-feature convergence.

### Optional completed `Used N Thought` header — omitted

The optional completed-header integration is **omitted** for a precise
structural reason:

- In `packages/session-ui/src/timeline-next/tools/context-group.tsx`, the
  thoughts-only branch (`thoughtsOnly()`) renders individual `ThoughtRow`
  components from `reasoning()`. It does not render `UsedTitle`.
- `UsedTitle` exists inside the other group-rendering branch, whose
  `activity()` fallback represents notices/events/groups. That branch is not
  the thoughts-only branch.
- Passing a thoughts-only completed rate into `UsedTitle` would place it in an
  unreachable branch. Adding a rate to `ThoughtRow` would convert the existing
  thought label into a new rate surface and add header-specific presentation,
  which the accepted design does not authorize.
- The ordinary response footer already carries the same completed request-local
  measurement in both timelines. No replacement header, tool-only surface, or
  header-specific browser fixture was added.

### Selector shape and citations

The implemented selector returns `FinalGenerationRate`
(`assistantMessageID`, `attemptID`, `attemptSequence`, `measurement`); both
renderers consume `.measurement`. Candidate facts follow `data-model.md`
`FinalRateCandidate.id`, `.error`, `.completed`, `.finish`, `.telemetry`, and
`.order`. Renderer lookup uses `data-model.md` `TimelineTelemetry.attemptID`,
`.attemptSequence`, `.phase`, and `.measurements`. No app-specific owner type
crosses into session-ui.

### Requirement-to-owner/evidence mapping

| Requirements | Owner / evidence |
|---|---|
| FR-001–FR-013, FR-035–FR-040, FR-049 | S3 composer slot (`packages/app/src/composer/editor/editor.tsx`), S2 shared owner/Working measurement, composer story/component coverage, accepted S3 geometry and focus evidence. Unchanged by S4. |
| FR-014–FR-022, FR-047, FR-051, FR-052 | S1 lifecycle field/producer, S2 reducer/selector/owner/cache, S2 owner and reducer tests, Fixtures C/D/F/G and legacy cases in `generation-telemetry.test.ts`. S4 adds only final-attribution coverage, not lifecycle selection. |
| FR-023–FR-034, FR-050 | T013–T019: `generation-telemetry.ts` `selectFinalGenerationRate`, both row renderers, message metadata plumbing, removal of `generation-rate`, story fixtures, and component assertions. |
| FR-041–FR-046, FR-048 | Accepted S1/S2/S3 reuse: one normalized event path, one owner, no provider-specific pipeline, no durable Step/persistence change, preserved formatter/owner/runner tests. |
| NR-001–NR-008, NR-017–NR-028 | S3 composer/Working coverage, T015 permanent-row removal, T017 shared formatter, unchanged controls/layout. |
| NR-009–NR-016, NR-022, NR-028 | S2 selector/owner tests, S4 request-local ownership and no-borrow tests. |
| NR-012, NR-017–NR-019, NR-029, NR-030 | T015/T016/T018: turn aggregate absent, permanent row absent, duration/Copy preserved, touch speed hidden, no tool-only surface. |
| NR-031–NR-033 | S1 schema/producer/reducer tests retained; S4 final selection requires `phase === "complete"` and a valid decode measurement. |
| SC-001–SC-006 | S3 composer suite and accepted geometry evidence. |
| SC-007–SC-010, SC-016–SC-019, SC-021, SC-023 | T014/T018/T019: reply-local 46.9 native, earlier request-local 48.0 not borrowed, old turn aggregate 60.0 absent, provenance markers, latest-successful/no-borrow, tool-only omission, preserved duration/Copy/hover/bounds, no reconstruction. |
| SC-011–SC-015, SC-020, SC-022, SC-024–SC-026 | S2/S3 accepted evidence; S4 selector invalid-value tests and unchanged owner/single-contract evidence. |
| SC-027–SC-028 | S1/S2 lifecycle tests retained; S4 legacy completed telemetry test. |

### Intentional assertion migrations

| Existing assertion | Disposition |
|---|---|
| Response footer `60.0 tok/s` turn aggregate | Replaced by request-local `46.9 tok/s`; both timelines assert the reply footer's native value, no borrowing of the earlier request's own 48.0 rate, and absence of the old 60.0 turn aggregate from that footer; the permanent row is absent. |
| `selectGenerationRateTarget` test | Retired with its last permanent-row consumer; attribution coverage moves to `selectFinalGenerationRate` ordinary-footer and genuine-group selector tests plus permanent-row absence. |
| Missing upstream streaming time | Replaced by missing owning-request retained telemetry; duration `5m 2s` and absent-speed assertions are retained. |
| Mobile `·60.0 tok/s` + `toBeHidden()` | Formatted DOM value migrated to `·46.9 tok/s`; `toBeHidden()` is retained, not replaced with absence. |
| Runner retry/observational and `SessionTurn` arithmetic tests | Preserved unchanged from S1/S2/S3; S4 does not redefine turn throughput. |

### Actual remaining limitations

- EQ-2/EQ-3 real-provider correlation remains open; no historical Splash frame
  reproduction is claimed.
- The operator-approved incomplete Strobe comparison remains a nonblocking
  exception, not a performance PASS.
- The accepted 280px composer stress-case partial visibility remains.
- Static story fixtures do not prove real reconnect behavior; the accepted S2
  owner reconnect tests remain the evidence for that boundary.
- The optional completed header is omitted for the structural reason above.
- The S4 environment did not provide a grouped footer consumer; grouped
  selection is covered by the shared selector tests, not a manufactured UI
  surface.

### Git index

S4 preserved the user-owned staged/unstaged partition. No index mutation was
performed; evidence was generated from captured baseline/current bytes.

## Remaining Blockers

- No architectural blocker remains for the deterministic presentation correction after the remediated lifecycle contract.
- Implementation is not authorized; producer/schema/client/selector/owner/consumer validation must be performed before completion.
- Mixed-version behavior is explicitly fail-closed for live presentation; no broader compatibility claim is made without tests.
- Real-provider measurement correlation remains unverified; it blocks speculative measurement/timing changes and historical-frame claims, not the authorized lifecycle extension.
- The historical Splash 48.0/46.9 frame correlation has not been reproduced.
