# Phase 0 Research: Composer Generation Telemetry

**Feature**: `specs/014-composer-generation-telemetry`
**Date**: 2026-11-28 (post-Analyze remediation)
**Status**: Planning research complete for the deterministic presentation correction and the narrow attempt-qualified lifecycle extension.

## Scope and method

This research is limited to the boundaries named by the reconciled specification and the verified evidence in the current checkout. It does not repeat broad repository discovery, launch a story server, or reopen the answered product decisions.

The implementation is a presentation and ownership correction, plus one additive ephemeral lifecycle field. The backend estimator, provider adapters, normalized `session.telemetry` event, reducer, attempt arbitration, durable Step events, terminal settlement, and upstream turn arithmetic remain reused.

## R1. Where the ephemeral telemetry owner belongs

**Decision**: Move the subscription and authoritative ephemeral state into `useSessionModel()` (`packages/app/src/session/model.ts`), which is created once by `SessionPage` and shared by the screen, composer, and both timeline implementations.

**Rationale**:

- The composer and both timelines already receive the same `SessionModel`.
- `SessionPage` is the common route boundary; timeline remounts do not recreate it.
- The session model owns session identity and can filter `session.telemetry` by `sessionID`.
- A small `createTelemetryOwner` factory keeps identity reset, subscription scope, and cleanup testable without a new application harness.
- It can reset on `server.connected` and clear on owner disposal.
- It avoids a new application-global store, context hierarchy, or second controller.

**Alternatives considered**:

- Keep the state in the timeline controller: rejected because switching the New timeline setting remounts the controller, loses live telemetry, and duplicates listeners.
- Add a new global store: rejected as unnecessary ownership duplication.
- Keep one subscription per timeline and mirror into the composer: rejected because it creates competing consumers and stale-attribution risk.
- Pass AssistantMessage history into the owner: rejected because generation state is now carried by the same attempt-scoped snapshot and projected timestamps are not attempt identities.

**Lifecycle**:

- The owner is created by `useSessionModel()` and can survive route/session-identity changes; do not depend on component disposal.
- The stored state is tied to the current session identity key (server/directory/session) and current connection epoch.
- On identity change, atomically replace the state with an empty state for the new identity before installing/replacing subscriptions. Reads return empty when the stored identity does not match.
- Filter incoming `session.telemetry` by the current `sessionID` and, where the event source provides it, the current directory/location. Keep `server.connected` observable on the server-wide stream.
- Hold an identity subscription-scope token. Every callback verifies its captured token before writing; a callback captured during A must not write into a newly selected A after A→B→A.
- Treat the connection epoch as an ordered reset boundary, not a permanent callback gate. `server.connected` clears state and advances the epoch while the current telemetry subscription remains active. If a callback captures the epoch, renew it when the epoch advances; do not leave a permanently stale captured epoch and do not invent a per-event transport epoch.
- A connection epoch reset clears the current ephemeral state.
- Owner disposal unsubscribes listeners and drops state.
- Completed attempts remain in the current owner so response metadata can read them; they expire with the owner/identity.
- No persistence, replay, restoration, inactive-session retention, background subscription cache, or eviction service is introduced.

## R2. Active attempt selection

**Decision**: Derive live presentation from the highest admitted `attemptSequence` in the session's ephemeral state, using the attempt-qualified phase and monotonic `generationState`. Do not use projected AssistantMessage timestamps, `retry.at`, map iteration order, the last visible assistant, or the broad session busy flag.

**Rules**:

1. Find the attempt with the highest `attemptSequence` across the owner's state.
2. Require phase `start`, `prefill`, or `decode`.
3. Require an established `generationState`. If absent, return no live value; do not infer it.
4. If `generationState === "stream-ended"`, return no live value.
5. If a valid applicable decode-rate exists, return it. Decode always wins over prefill, including both measurements in one snapshot and a later prefill snapshot.
6. If `generationState === "output-started"` and no valid decode rate exists, return no live value (the gap). A `decode` boundary snapshot without TPS is the same gap.
7. Otherwise return the latest valid prefill-progress measurement. An accepted `context 100%` remains visible while `awaiting-output`.
8. Otherwise return no live value.

Never fall back to a lower sequence.

**Consequences**:

- A late prefill or decode from an older attempt cannot become live.
- A late terminal native measurement after `stream-ended` does not resurrect live telemetry.
- Tool execution, retry backoff, and settlement do not show a previous request's rate as live.
- A newer attempt whose assistant row is not yet materialized can show prefill from its admitted snapshot.
- A same-message retry can show B's prefill even while the projected message still carries A's retry/streamed facts, because those facts are not read.
- An older producer that omits `generationState` produces no live value; completed final telemetry remains usable.
- A newer terminal attempt suppresses an older non-terminal record.

**Reducer decision**:

- Keep `packages/app/src/session/timeline/telemetry.ts` and its existing tests as the pure reducer, with two narrow corrections:
  - The `start` branch preserves `event.measurements` instead of forcing `[]`. This is required because an observer such as MLX can attach and buffer measurements before the dispatch claim; the start event carries the accumulated snapshot.
  - The reducer stores `generationState` when present and enforces monotonicity for the same attempt. A later snapshot may not regress `stream-ended` to an active state.
- Do not add terminal-absorption or other transition changes.
- The existing complete-to-discard tombstone assertion stays unchanged.
- Add tests for a start snapshot carrying prefill/decode and generation state, a stale start, monotonic state, legacy missing state, and the complete-to-discard tombstone.

**Evidence boundary**:

- Splash frames occur after dispatch, but MLX attaches before the final dispatch claim and can suspend; do not claim pre-claim buffering is impossible.
- `session.telemetry` envelope `created` is publication time, not admission.
- `retry.at` is a scheduled deadline.
- AssistantMessage `firstToken`/`streamed`/`completed` are projected lifecycle facts without attempt identity.
- Event-ID lexicographic order is not a lifecycle-membership guarantee.

**Alternatives considered**:

- Select the last visible assistant message: rejected because prefill can precede assistant materialization and a late older message can win.
- Trust the latest telemetry event only: rejected because an older same-message decode can remain while a newer terminal attempt is the latest admission.
- Use `admittedAt`/`retry.at`/message timestamps/event IDs: rejected by the Analyze findings.
- Add `attemptID` to durable Step events: rejected in favor of one additive ephemeral lifecycle field on the existing normalized telemetry snapshot.

## R3. Final metadata ownership and grouping

**Decision**: For an ordinary footer, use the owning AssistantMessage and its telemetry. For a genuine existing multi-request group, select the latest successfully completed represented request independently of telemetry availability, then look up that request's telemetry.

**Rules**:

- Ordinary footer: keep the existing `copyContentID` gate; resolve `ref().messageID`; require the owning assistant message and no relevant error; look up telemetry for that exact message; require `phase === "complete"` and a valid decode-rate; otherwise omit. Do not select the turn's last assistant.
- Genuine group: use existing row-group references and projection message order; dedupe by message id. Exclude explicit failures/discards and demonstrably incomplete requests. Do **not** exclude a successfully completed request merely because telemetry is missing.
- Select the latest successfully completed represented request before looking up its rate.
- If the selected request has no valid retained `complete` measurement, omit. Do not scan backward for an earlier successful rate.
- Do not average attempts. Do not substitute turn throughput.
- If success or relative order is ambiguous, omit.
- An unrelated later tool-only request is not a represented text-footer candidate.
- The optional existing `Used N Thought` header is a completed-generation final-rate presentation. It uses the same selected attempt/measurement as the footer for the same request, may retain the final rate after live telemetry ends, and must not be overwritten by an active composer rate. Otherwise record the exact omission reason.

**Rationale**:

- It preserves current upstream grouping and footer ownership.
- It handles retries, fallback, multiple AssistantMessages, and grouped tool/text rows without inventing new grouping semantics.
- It prevents a tool-only later attempt from being attached to an earlier text footer merely because it has a rate.
- It prevents a newer successful request with missing telemetry from silently borrowing an older rate.

**Alternatives considered**:

- Filter candidates by telemetry `complete` before determining ownership: rejected because it drops a newer successful request whose telemetry is missing and selects an older rate.
- Use the entire turn's last assistant message: rejected because the footer may belong to an earlier text group and tool-only attempts have no footer.
- Reuse the old tool-or-text target selection: rejected because it attached the permanent row to a separate target and is not footer ownership.
- Display both attempt and turn throughput: rejected by the binding clarification; turn aggregate is not displayed.

## R4. Composer and retained inline presentation

**Decision**:

- Pass a small `liveTelemetry` accessor from `SessionModel` through `ActiveSessionComposerRegion` → `Composer` → `ComposerEditor`.
- Desktop: render `data-slot="composer-telemetry"` inside the existing non-scrolling `data-slot="composer-actions"`, after alternate delivery when present and immediately before submit. Show the full formatted value; do not abbreviate or hide it merely because selectors overflow.
- Touch: render the same slot as a non-scrolling sibling after `data-slot="composer-controls"` in the existing `h-11` model-controls row, leaving `ComposerEditorTouchBar` unchanged.
- Use the existing shared formatter; add a small live-value formatter that returns `context N%` or the formatted rate. The formatter does not perform lifecycle selection.
- Keep the conventional inline Working telemetry (`workingText`) as an optional live secondary presentation, but source its value from the same owner selector. Reuse the existing `formatThinkingTelemetry` call with the selected measurement; T009’s new formatter is not required for this path. Do not extend `showWorking()`.
- Prefer a compact completed final TPS inside an existing `Used N Thought` header only when the header already exists, attribution is reliable, and integration is small. It may persist after live telemetry ends, must agree with hover metadata for the same request, and must not be overwritten by an active composer rate. Do not add a header, row, or vertical space.
- Do not add telemetry to the New timeline status lane or create a new row.

**Rendered constraints** (verified previously):

- Desktop 752px: 664px scrollable controls, 28px Send-only actions. A 65.6px chip expands actions and shrinks controls.
- Desktop 372px: 173px controls viewport, 941px scroll width, 138.8px actions. The chip leaves roughly 66px for the scrollable controls; existing horizontal scrolling is required.
- Touch 390px: four 44px icon controls; steer/queue alternate and submit leave effectively no flexible touch-bar space.
- Touch model row: 358px controls; a 65.6px chip leaves about 284px and a 6px scroll overflow. The touch bar stays unchanged.

**Alternatives considered**:

- Replace or extend the touch action bar: rejected because it removes or relabels controls.
- Put the chip in the scrollable model controls: rejected because it would disappear on overflow; it must be outside the scroll content.
- Extend `showWorking()` to keep inline telemetry visible: rejected by the approved product decision and the verified defect.
- Abbreviate or hide telemetry when selectors overflow: rejected; existing scroll remains.

## R5. Bounded updates

**Decision**: Preserve existing bounded steady-state publication. Do not impose a single strict 250ms ceiling on legitimate lifecycle/terminal publications.

- `DECODE_THROTTLE_MS = 250` and `MIN_INTERVAL_MS = 50` remain the estimator's timing semantics.
- Unthrottled `step-finish`, `finish`, `finalize`, and provider-native terminal samples are legitimate.
- The lifecycle boundary snapshots (`output-started`, `stream-ended`) are one-time transitions, not steady-state churn.
- The presentation must not cause token-by-token or repeated numeric-width churn.
- One-time horizontal reflow when the slot appears/disappears is allowed; no idle reserved width is required.
- Styling should use the existing faint metadata typography and `white-space: nowrap`.

## R6. Evidence disposition

| ID | Disposition | Planning consequence |
|---|---|---|
| EQ-1 | Resolved | `SessionTurn.tokensPerSecond` is turn aggregate over selected assistant steps; TTFT exclusion is conditional on `time.firstToken`. It is not request-local decode rate and is excluded from affected response metadata. |
| EQ-2 | Open, real-provider evidence | Do not claim the historical 48.0/46.9 frame is correlated. Keep a real Splash smoke-validation item. Do not block the authorized deterministic presentation/lifecycle correction. |
| EQ-3 | Open, measurement backend gate | A speculative measurement/timing backend change requires concrete evidence. The narrow lifecycle extension is separately justified and does not depend on EQ-3. |
| EQ-4 | Deferred with justification | No measurement/timing backend change is planned. Record the deferral and retain the real Splash smoke item; revisit if EQ-2/EQ-3 produces a concrete timing or aggregation discrepancy. |
| EQ-5 | Resolved by revised plan; implementation validation pending | `useSessionModel()` owns the identity-keyed subscription/state with identity scope token and ordered epoch reset; `TimelineSessionSource` carries `live` and `attempt`; active cached view receives live access, inactive views read `undefined`. |
| EQ-6 | Resolved by revised plan through additive `generationState`; implementation validation pending | Highest admitted `attemptSequence` plus attempt-qualified monotonic generation state; no timestamp, retry.deadline, message-error, or event-ID heuristic; missing state fails closed for live. |
| EQ-7 | Product rule resolved; implementation algorithm corrected | Latest successfully completed represented request; failed/discarded/incomplete excluded; no fallback when the selected request lacks telemetry; no averaging. |
| EQ-8 | Resolved for placement; detailed tests remain | Desktop before submit; touch pinned outside model-control-scroll; test docked/undocked, RTL, focus, and widths. |

## R7. Test strategy

- Schema tests for accepted generation-state values, unknown-value rejection, legacy payload decoding, phase/measurement validation, and ephemeral durability.
- Producer lifecycle test with actual mock provider events and a blocked existing tool: `awaiting-output` start/prefill, `output-started` possibly without TPS, `stream-ended` before the blocked tool is released, late terminal native with `stream-ended`, and `complete` after settlement. Same attempt identity throughout; no new provider request.
- Deliberate migration of the existing two-attempt retry test: preserve every listed assertion and separately observe the new intermediate lifecycle snapshots and their attempt ownership. Do not delete intermediate observation paths merely to recover the old queue shape.
- Pure selector tests for active attempt, generation-state precedence, both measurements, delayed prefill, no older fallback, legacy fail-closed, and same-message retry.
- Shared formatter tests for prefill, estimate, native, approximate-native, invalid values, locale. Formatting only; no lifecycle selection.
- Owner/cache/consumer integration test for identity reset, one subscription set, identity-scope-token rejection, reconnect continuation, cleanup, active cached live access, inactive/cross-session isolation, timeline-remount preservation, and composer/Working agreement.
- Composer component tests for slot presence/absence, prefill/decode/gap, estimated/native, full formatted value, no reserved width, bounded updates, desktop/touch controls, and accessibility.
- Final metadata component tests for request-local 46.9 vs a controlled 48.0 turn fixture, estimated/missing/discarded/grouped/ambiguous/incomplete, ordinary single footer, unrelated later tool-only, header/hover same measurement, duration/copy/hover/bounds, and unchanged touch hidden speed.
- Existing reducer, provider, core lifecycle, and `SessionTurn` arithmetic tests remain unchanged except for the intentional response-metadata presentation replacement, the narrow start/generation-state addition, and the deliberate runner retry-test migration.

## R8. Minimal lifecycle extension

**Decision**: Add one optional `generationState` to the existing ephemeral `session.telemetry` event, supplied by the existing runner on every snapshot. Do not add attempt identity to durable Step events and do not add a second projector.

**Why this is the smallest safe correction**:

- Physical attempt identity is already allocated by `claimAttempt()` and already carried by the telemetry snapshot.
- The missing facts are only the output and stream-end boundaries. They are generated inside the same physical attempt and can be captured in the same attempt-local snapshot.
- Durable Step events have no attempt identity and their timestamps/IDs do not establish membership. Adding identity to five durable events would be a larger, durable-contract change.
- The telemetry event already has an attempt-local publication chain and failure isolation. Capturing a monotonic local state does not add a request or await publication.
- Schema optionality keeps old payloads decodable. Live presentation fails closed when the state is absent; completed final telemetry remains usable.

**Producer boundaries**:

- Output-started: after the existing `providerFailed` guard and before the snapshot wait, reuse `beginsOutput(event)`; transition and queue `decode` only once. No TPS required.
- Stream-ended: immediately after the superseded-dispatch check and before `publisher.streamed()` and tool waiting; transition and queue `decode` once, including interrupted admitted streams. It does not wait for tools, native finalization, or durable settlement.
- Terminal finalizer unchanged: successful settlement still finalizes observers then queues `complete`; unsuccessful attempts still queue `discard`. Exceptional paths remain suppressed by terminal handling.
- All later measurement snapshots retain `stream-ended`, including late terminal native observations.

**Scope boundary**:

Allowed: existing ephemeral schema, existing runner snapshot and two boundaries, `beginsOutput` reuse, generated client types, focused tests.
Not allowed: durable Step schemas/projectors, provider adapters, measurement algorithms, new event types, polling/inference requests, tool execution/retry policy, persistent message/history changes.
