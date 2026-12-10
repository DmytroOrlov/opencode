# Feature Specification: Always-Visible Composer Generation Telemetry and Consistent Final Generation Rate

**Feature Directory**: `specs/014-composer-generation-telemetry`

**Feature Branch**: `014-composer-generation-telemetry`

**Created**: 2026-11-28

**Status**: Draft — post-Analyze remediation recorded 2026-11-28; implementation not authorized.

**Input**: User description: "Correct generation telemetry visibility and final generation rate consistency in OpenCode V2. Provide one stable composer telemetry slot for available request-local prefill progress and live decode speed throughout active generation, remove the permanent transcript generation-rate row, and keep an authoritative final generation rate in existing response metadata without conflating it with turn-level throughput."

## Product Intent

Generation telemetry already collects the two measurements users need while a model works: request-local context processing progress during prefill, and decode speed during reasoning, text generation, and tool-input generation. The defect is presentation, not collection. The existing live value is attached to a Working/status row whose visibility is controlled by unrelated transcript conditions, so telemetry can disappear exactly when reasoning becomes visible answer text. The completed-generation rate was also added as a second, permanent transcript row beside the existing response-metadata throughput, producing two same-unit values with different provenance and no explanation.

This feature makes the composer the permanent, primary presentation surface for live generation telemetry:

- One compact slot in the existing composer control bar shows request-local prefill progress while prefill applies.
- The same slot shows the active attempt's available decode rate throughout reasoning, text generation, and tool-input generation.
- The slot disappears when no valid and applicable measurement exists for an admitted physical generation, including after completion, cancellation, failure, discard, or while the session is merely busy with tools or retry backoff.
- The existing inline Working/status telemetry remains an optional **live** secondary presentation where it already appears naturally. It may continue to appear or disappear under existing timeline conditions; it is not extended, duplicated, or given a new row.
- An existing `Used N Thought` header may preferably retain a compact **completed-generation** final rate after live telemetry ends, when attribution is reliable and the existing layout permits a small change. It is not a live surface and adds no header, row, or vertical space.
- The permanent transcript generation-rate row is removed.
- A successfully completed generation's authoritative request-local decode rate remains available through the existing desktop response-hover metadata, with native-versus-estimated provenance preserved. Touch metadata behavior remains unchanged, tool-only responses omit the rate, and turn-level aggregate throughput is not displayed as response speed.

"Always visible" means continuously visible whenever a valid, applicable measurement exists for the current active generation phase and physical attempt. It does not authorize invented values, stale values between attempts, extrapolated progress, or telemetry while idle. Sharing the unit `tok/s` does not make a request-local decode rate, an estimated decode rate, and turn-level response throughput interchangeable.

The feature is presentation-led. It adds one narrow, attempt-qualified lifecycle field to the existing ephemeral telemetry snapshot so live presentation does not depend on projected timestamps. Telemetry ownership, admission and supersession, provider compatibility, native-versus-estimated arbitration, publication bounds, terminal settlement, lifecycle cleanup, and inference isolation remain intact.

## Clarifications

### Session 2026-11-28

- Q: When a completed response has both a provider-native per-attempt decode rate and the existing turn-level throughput, which value should be the single authoritative `tok/s` in response metadata, and how should the other be handled? → A: Show only request-local model generation throughput. While authoritative provider-native measurements are unavailable, display the existing estimated throughput derived from the observable model output stream. As soon as a valid provider-native measurement becomes available for the same request, it takes precedence over the estimate. After completion, display the authoritative final request-local decode rate in the existing response hover metadata. If native telemetry is unavailable, use the valid request-local estimate with its approximate marker. Do not display turn-level aggregate throughput, either as a primary or secondary metric. Reuse the existing telemetry estimator, provider adapters, arbitration, and attempt lifecycle. Browser-memory-only retention is sufficient.
- Q: On touch and narrow layouts, where should the live telemetry slot live so it stays continuously visible without removing or relabeling existing controls? → A: Use option 1 as the primary placement: before Send/Stop on desktop and pinned outside the scrollable model-controls content on touch. Do not enforce exactly one visible live telemetry indicator. Retain the existing inline Working/status telemetry as an optional secondary presentation wherever it already fits naturally. Both locations consume the same authoritative attempt-scoped state, use identical measurement semantics, and display consistent values. The composer is the primary continuously visible surface; the secondary indicator may appear or disappear according to existing timeline behavior. Do not extend its visibility conditions or introduce additional rows just to display telemetry. Preserve existing controls, labels, and layout. Keep the changes minimal and make either presentation location independently removable later. After generation completes, remove all live indicators and the permanent completed-generation rate row. Retain the authoritative request-local final rate in existing response hover metadata; an existing `Used N Thought` header may also retain that completed final rate when attribution is reliable and no header, row, or vertical space is added.
- Q: Where must the final request-local generation rate remain accessible: desktop hover metadata only, or also in touch text responses and tool-only responses? → A: Preserve existing telemetry presentation wherever it fits naturally into existing UI elements without adding rows or increasing vertical space. Mandatory changes are: remove the standalone completed-generation tok/s row; keep the authoritative request-local final rate in existing response hover metadata; keep live telemetry continuously available in the composer. The existing `Used N Thought` header may preferably retain a compact **completed-generation** rate after completion when attribution is unambiguous and the existing layout permits a small change; it is an optional completed secondary presentation, not a mandatory new UI feature, and it does not disappear merely because live telemetry ended. Live composer and conventional Working telemetry use the authoritative live measurement. The completed header and hover metadata use the authoritative final measurement for the same represented request. Presentations representing different legitimately distinct requests need not display identical values. Do not redesign touch metadata or introduce new tool-only metadata surfaces solely for this feature. Preserve existing behavior where practical. Prefer minimal changes to existing components. Additional transcript rows, inconsistent values for the same request, and independent measurement pipelines are not acceptable.
- Q: When a turn contains multiple physical generation attempts, which attempt's request-local rate should be shown in the existing response footer? → A: Use the current or most recent physical generation attempt represented by the existing UI row or group. During generation, display the current attempt's request-local rate. After completion, display the latest successfully completed attempt's final rate represented by that row or group. If multiple generations are stacked or grouped into one existing UI element, display only the latest relevant attempt's rate, never an average across attempts. Respect current upstream grouping and footer ownership semantics. Do not introduce additional metadata rows, split existing groups, or redesign the timeline. If attribution is ambiguous, omit the rate rather than assigning an unrelated measurement. Provider-native measurements take precedence over estimates for the same attempt.
- Q: Does retaining the conventional timeline's inline telemetry while making the composer the primary live surface satisfy Constitution XIX, or does XIX require a maintainer-approved amendment or exception before implementation? → A: Adopt the presentation-domain interpretation of Constitution XIX. The normalized attempt-scoped telemetry path is the authoritative contract, not a restriction on visual placement. The composer is the primary live telemetry surface; existing inline timeline telemetry may remain as a secondary presentation wherever it fits naturally. All presentation surfaces consume the same authoritative measurements without independent calculations, duplicated state, or provider-specific UI pipelines. No constitutional amendment or exception is required. Preserve all existing telemetry guarantees.

**Established product decisions** (not reopened):

- The composer is the permanent, primary live presentation surface.
- Prefill progress and decode rate share one stable telemetry slot.
- The composer remains visible whenever a valid measurement applies to the active generation phase and physical attempt.
- Existing inline Working/status telemetry may remain as an optional secondary presentation under its existing visibility behavior; it must not be extended or duplicated just to keep telemetry visible.
- The existing `Used N Thought` header may preferably retain the completed-generation final rate after live telemetry ends when attribution is unambiguous and no row or vertical space is added. It is a completed presentation, not a live one; an active composer rate does not overwrite it, and it agrees with hover metadata when both represent the same request.
- All presentations consume the same authoritative attempt-scoped state. Live surfaces representing the same attempt display consistent live values; completed surfaces representing the same request display consistent final values. Different legitimately represented requests need not display identical values.
- The permanent completed-generation transcript row is removed.
- Final response metadata reports request-local decode throughput only, never turn-level aggregate throughput.
- The authoritative final request-local rate remains in existing desktop response hover metadata. Touch metadata behavior is not redesigned; tool-only responses do not gain a new metadata surface.
- The conventional timeline and the experimental upstream New timeline both remain supported.
- Constitution XIX is read in the presentation domain: the normalized attempt-scoped path is the authoritative contract, not a restriction on the primary visual location. No amendment or exception is required.
- All presentation surfaces consume the same authoritative measurements without independent calculations, duplicated state, or provider-specific UI pipelines.
- Existing telemetry ownership, attribution, provenance, provider compatibility, lifetime, and inference-isolation guarantees remain intact.

**Post-Analyze remediation (2026-11-28)**. The completed Analyze rejected implementation readiness because projected timestamps (`session.telemetry` envelope `created`, `retry.at`, and AssistantMessage `firstToken`/`streamed`/`completed`) do not establish physical-attempt identity. The approved remediation removes those heuristics and extends the existing ephemeral attempt-scoped telemetry snapshot with one optional, monotonic `generationState` field. The extension is additive and does not add a telemetry event type, durable Step field, second projector, polling, inference request, or persistent history. The narrow backend authorization is limited to this lifecycle extension and its generated client types and focused tests. This is not a general relaxation of the prior UI-only plan.

The remaining unknowns in this specification are evidence questions about existing measurement semantics, lifecycle selection, layout capacity, and governance. They are not product ambiguities and must not be resolved by assumption. See **Unresolved Evidence Questions**.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Continuously observe context processing progress (Priority: P1)

As a user waiting for a generation to begin, I want to see available request-local prefill progress in the composer so that I can distinguish context processing from model generation and from other waiting states.

**Why this priority**: Prefill can dominate the wait before any reasoning or text appears. Without a stable composer value, the user cannot tell whether the request is processing context, queued, or stalled.

**Independent Test**: Inject a deterministic sequence of accepted normalized prefill observations for one admitted physical attempt and inspect the composer slot at each checkpoint. No live server, GPU, or provider is required.

**Acceptance Scenarios**:

1. **Prefill before output.** Given an admitted physical attempt with accepted prefill observations and no reasoning or text part yet, when the observations arrive, then the composer slot displays `context N%` derived from processed and total context for that request and remains visible without requiring transcript output.
2. **Cached and uncached processing.** Given a request whose context includes cached and uncached tokens, when valid progress observations arrive, then the displayed percentage reflects the accepted processed-versus-total progress for that request and never the cache-hit share or context-window utilization.
3. **Progressive updates.** Given accepted observations at 12%, 37%, and 91%, when each arrives within publication bounds, then the slot progresses through those values in order without fabrication or extrapolation and without requiring user interaction.
4. **Missing, malformed, duplicate, and non-monotonic observations.** Given absent progress, a total of zero, a non-finite value, a duplicate observation, or a regressing observation, when the composer renders, then no invalid percentage is shown and the last valid accepted value, if any, remains until a newer valid observation or a phase change replaces it.
5. **Transition to decoding.** Given visible prefill progress and a subsequent accepted decode measurement, when decoding begins, then the decode rate replaces the percentage in the same slot and obsolete prefill progress is not retained as an indication of ongoing context processing.
6. **Retry and fallback begin their own prefill.** Given a retry or fallback that starts a new physical attempt and publishes its own valid prefill observations, when that attempt is admitted, then the composer shows that attempt's progress and never inherits the prior attempt's percentage.
7. **Either timeline implementation.** Given the conventional timeline or the experimental New timeline, when the same normalized observations arrive, then the composer produces equivalent prefill presentation.
8. **Scrolled away from the active turn.** Given that the user has scrolled away from the latest response, when valid prefill observations arrive, then the composer remains visible and updates normally.
9. **Desktop and touch composer.** Given the desktop control bar or the touch composer in docked or undocked form, when prefill observations arrive, then the same measurement is available without hover and without opening another surface.
10. **No provider progress.** Given a provider that supplies no usable prefill observations, when generation proceeds, then the composer shows no fabricated percentage and later decode presentation is not blocked.

---

### User Story 2 - Continuously observe generation speed (Priority: P1)

As a user watching an active response, I want the available decode speed in a stable composer location throughout reasoning, answer text, and tool-input generation so that the value does not vanish when transcript content changes.

**Why this priority**: The current measurement disappears when visible answer text begins because it is coupled to Working-indicator visibility. This is the verified core presentation defect.

**Independent Test**: Drive one admitted attempt through reasoning, collapsed and expanded reasoning, reasoning-to-text transition, visible text with Working suppressed, and tool-input generation using deterministic normalized observations. Inspect the composer at every phase and under both timeline settings.

**Acceptance Scenarios**:

1. **Reasoning generation.** Given accepted decode measurements while reasoning is streaming, when each measurement is published, then the composer displays the rate continuously.
2. **Collapsed and expanded reasoning.** Given reasoning that is collapsed or expanded by the user, when disclosure state changes, then the composer rate neither disappears nor resets.
3. **Reasoning-to-text transition.** Given reasoning followed by visible answer text, when the first visible text part appears, then the composer rate remains continuously visible.
4. **Visible text with Working suppressed.** Given a streaming assistant message with non-empty visible text for which the Working indicator is suppressed, when a valid decode measurement exists, then the composer rate remains visible independent of `showWorking()`.
5. **Tool-input generation.** Given decode activity that consists of tool-input deltas, when valid measurements are published, then the composer displays the rate without requiring a text part or completed tool call.
6. **Native live telemetry when supported.** Given a provider that supplies a valid request-local native live decode measurement, when it is accepted for the active attempt, then the composer may display it as exact according to existing provenance rules.
7. **Estimated live telemetry when native is unavailable.** Given only estimated decode measurements, when they are published, then the composer displays the rate with the existing approximate marker and never presents it as exact.
8. **Native and estimated arbitration.** Given an accepted native decode measurement for the same attempt as an estimate, when both have been observed, then the native measurement takes precedence for presentation and no average or blended value is shown.
9. **Either timeline implementation.** Given either timeline implementation, when the same decode observations arrive, then the composer shows equivalent decode presentation.
10. **Timeline switching during generation.** Given an active generation with visible composer telemetry, when the user switches timeline implementations, then the composer value does not disappear or reset because of remounting.
11. **No permanent transcript telemetry.** Given an active generation, when the user inspects the transcript, then no permanent generation-rate row is added and no additional transcript telemetry is required.
12. **Delayed prefill after decode.** Given an accepted decode measurement for the active attempt, when a delayed or duplicate prefill observation for the same attempt arrives, then it does not replace the decode value.
13. **Optional live secondary presentation.** Given a valid decode measurement and an existing inline Working/status presentation that disappears under its current visibility conditions, when visible answer text appears, then the composer remains visible and any live secondary value still shown is identical to the composer value; no new status row or visibility extension is introduced. A completed `Used N Thought` header may separately retain a final rate after the live value ends.

---

### User Story 3 - Obtain one semantically correct final generation rate (Priority: P1)

As a user inspecting a completed response, I want its available final generation rate to be truthful, attributable, and available through the existing response metadata rather than through a competing permanent transcript row.

**Why this priority**: Two same-unit values with different calculation semantics are currently presented as if they were the same measurement. Hiding one without preserving an authoritative final value would lose useful information.

**Independent Test**: Use Fixture B and controlled completed-attempt records to inspect response metadata, transcript layout, and provenance labels. No live inference is required.

**Acceptance Scenarios**:

1. **Successful single attempt with native terminal rate.** Given one successfully completed physical attempt with a valid attributable provider-native terminal decode measurement, when the response metadata is shown, then that native rate is presented as the generation's authoritative decode rate.
2. **Successful single attempt with estimated terminal rate.** Given one successfully completed attempt without usable native terminal telemetry but with a valid estimated terminal measurement, when the response metadata is shown, then the estimated rate is presented with its approximate marker.
3. **Live estimate differs from final native rate.** Given a live estimate of 46.9 and a final native value of 48.0 for the same attempt, when generation completes, then the final native value may replace the live value and the difference is treated as an expected provenance transition, not a defect.
4. **Turn-level aggregate excluded.** Given existing turn-level throughput of 48.0 and a completed native attempt decode rate of 46.9, when response metadata is displayed, then only the request-local 46.9 rate is shown and the 48.0 turn aggregate is absent; no turn-level aggregate is presented as a primary or secondary speed.
5. **Multiple physical generations and tool steps.** Given a turn containing several physical attempts, tool calls, or multiple AssistantMessages, when final metadata is shown, then the displayed rate is the latest successfully completed attempt represented by the existing UI row or group, remains attributed to that attempt, is not labeled as throughput of the whole turn, and is never an average across attempts. A selected successful request with no retained telemetry is omitted rather than replaced by an older request’s rate. If attribution is ambiguous, the rate is omitted.
6. **Retry and fallback.** Given a failed, discarded, or superseded attempt followed by a successful retry or fallback, when the successful response completes, then the successful attempt's own final measurement is authoritative and no prior attempt's rate is attached to it.
7. **Tool-only generation.** Given a successful generation that produced tool inputs without a text footer, when the response is inspected, then no artificial response row and no new tool-only metadata surface are created. Because no existing metadata footer exists, final speed is honestly omitted.
8. **Failed or interrupted generation.** Given a failed, cancelled, or discarded attempt, when the response is inspected, then its measurements do not supply the authoritative final rate of a successful response.
9. **Missing valid measurements.** Given a completed attempt with no valid terminal decode measurement, when metadata renders, then no zero, synthetic, or guessed rate is shown.
10. **Reload and reconnect.** Given a page reload or connection epoch change after completion, when browser-memory attempt telemetry is unavailable, then no supposedly native or estimated request-local rate is reconstructed from durable message fields, no turn-level aggregate is substituted, and the speed is omitted honestly.
11. **Either timeline implementation.** Given either timeline implementation, when completed-response metadata is accessed, then the same final-rate semantics apply.
12. **Existing metadata access.** Given desktop hover metadata, when the user inspects a completed text response, then the final request-local rate and existing duration and copy actions remain available. When the existing `Used N Thought` header is present and attribution is reliable, it may retain that completed final rate after live telemetry ends without adding a header, row, or vertical space; an active composer rate does not overwrite it. Given touch, existing metadata behavior remains unchanged: duration and copy remain available and the speed remains hidden as today; this feature does not redesign touch metadata.

---

### User Story 4 - Prevent stale and misattributed telemetry (Priority: P1)

As a user, I want the composer and final metadata to show only telemetry belonging to the correct physical generation attempt so that retries, fallback, background work, and late events cannot mislead me.

**Why this priority**: A continuously visible value is worse than an absent value if it is stale or belongs to another attempt, session, or request.

**Independent Test**: Use Fixtures C and D plus isolation scenarios to deliver late and cross-context events, then assert the composer and final metadata never accept them for the wrong attempt.

**Acceptance Scenarios**:

1. **Retry reusing the same AssistantMessage identity.** Given an older attempt and a newer admitted attempt for the same AssistantMessage, when late events from the older attempt arrive, then they cannot update the composer or terminate the newer presentation.
2. **Retry using another AssistantMessage identity.** Given a retry that creates a different AssistantMessage, when the new attempt is admitted, then only the new attempt's measurements appear and the old message's telemetry is not shown as live.
3. **Primary-to-fallback transition.** Given a failed primary attempt and an admitted fallback attempt, when the fallback begins prefill or decoding, then the composer shows only the fallback's applicable measurements.
4. **Late lifecycle events.** Given a newer attempt already active, when late `start`, `prefill`, `decode`, `complete`, or `discard` events from an older attempt arrive, then none changes the active presentation or the newer attempt's final metadata.
5. **Superseded before dispatch.** Given a logical request that is superseded before a physical provider request is admitted, when the composer renders, then no active generation telemetry appears solely because the logical turn exists.
6. **Cancellation during prefill or decode.** Given cancellation during either phase, when the attempt ends, then live telemetry is removed promptly and is not retained as an idle value.
7. **Provider stream ends before tool settlement.** Given a decoded provider stream whose attempt-qualified `generationState` is `stream-ended`, when local tool execution continues and the attempt has not completed, then live telemetry is already removed, no late terminal native measurement resurrects it, and the completed attempt may later supply final metadata. The completed rate is never displayed as live generation speed.
8. **Retry backoff without active generation.** Given a retry waiting to be re-admitted, when no physical attempt is decoding, then no previous rate is shown as live.
9. **Concurrent sessions.** Given two foreground-capable sessions generating concurrently, when each receives telemetry, then neither composer displays the other session's measurement.
10. **Subagent and background requests.** Given subagent or background generation, when it publishes telemetry, then it does not leak into the foreground composer unless it is the admitted foreground attempt.
11. **Session switching.** Given a session switch during generation, when the new session has no active admitted attempt, then no prior session's telemetry remains visible.
12. **Connection epoch reset.** Given a connection epoch change, when telemetry state resets, then no pre-reset measurement survives as live or final authority.
13. **Timeline remounting.** Given a timeline remount caused by settings or layout change, when the active attempt continues to publish, then the composer retains the same session-owned telemetry without unintended loss.
14. **Bounded state and listeners.** Given repeated attempts, completions, discards, session changes, and timeline switches, when the feature settles, then state and listeners remain bounded without measurable accumulation.

---

### User Story 5 - Preserve compact composer operation (Priority: P2)

As a user, I want the telemetry slot to fit the existing composer without displacing model selection, variants, attachments, Send/Stop, queue/steer, or touch controls.

**Why this priority**: Live telemetry must not degrade the primary input workflow or create a new control row.

**Independent Test**: Render the composer at desktop, narrow desktop, and mobile widths, in docked and undocked touch modes, with long model names and overflowing selectors, then verify control access, focus order, geometry, and idle cleanup.

**Acceptance Scenarios**:

1. **Primary model selector.** Given the telemetry slot is active, when the composer is inspected, then the primary model selector remains visible or reachable through its existing scrollable region.
2. **Primary reasoning variant.** Given a model with multiple variants, when telemetry is active, then the primary variant selector remains accessible and unchanged.
3. **Fallback model selector.** Given a configured fallback, when telemetry is active, then the fallback selector remains accessible and unchanged.
4. **Fallback reasoning variant.** Given a fallback with multiple variants, when telemetry is active, then the fallback variant selector remains accessible and unchanged.
5. **Model swapping.** Given the telemetry slot is active or idle, when the user selects an opposite-slot model and an automatic swap occurs, then the existing swap behavior is preserved.
6. **Persisted fallback selection.** Given a saved explicit no-fallback value, when telemetry renders and later completes, then the stored fallback is not modified.
7. **Send, Stop, queue, steer, and alternate delivery.** Given an active generation, when telemetry updates, then Stop and alternate-delivery controls remain operable; given an idle composer, then Send and alternate delivery remain operable.
8. **Attachments.** Given attachments in the prompt, when telemetry is active, then attachment controls and rendered attachments remain accessible.
9. **Narrow desktop and touch.** Given a narrow desktop window and selectors wider than their viewport, when telemetry updates, then the slot stays in the non-scrolling desktop actions region. Given touch, then the slot stays pinned at the trailing edge of the model-controls row, outside that row's scrollable content. In both cases it does not disappear with selector overflow.
10. **Mobile portrait.** Given mobile portrait, when telemetry is available, then the measurement is visible without hover and without opening a drawer or tooltip.
11. **Docked and undocked touch bar.** Given the touch composer docked or undocked, when telemetry is available, then the measurement is reachable and the existing touch controls remain usable.
12. **Keyboard navigation and focus.** Given keyboard navigation, when the telemetry slot appears or disappears, then focus is not stolen and the existing tab order remains usable.
13. **Accessible measurement.** Given assistive technology, when telemetry is available, then the measurement text and provenance are exposed without requiring hover.
14. **Stable control-bar height.** Given an idle, prefilling, decoding, and completed composer, when telemetry appears and disappears, then the existing control-bar height is unchanged.
15. **No new layout space after completion.** Given completion, cancellation, or failure, when live telemetry is removed, then no empty slot, spacer, margin, or reserved width remains.

### Edge Cases

- Prefill finishes between two publication intervals and no progress observation is observed; the composer omits progress rather than showing 0% or 100%.
- A provider reports `total = 0`, a negative value, a non-finite value, or processed greater than total; the normalized owner rejects or clamps according to existing semantics, and the composer never displays an invalid percentage.
- A duplicate prefill observation arrives after decode has started; it must not replace the current decode rate.
- A completed attempt has only an estimated measurement; final metadata presents the estimate with its marker rather than omitting a usable value.
- A completed attempt has no terminal decode measurement; no final rate is fabricated and no zero is displayed.
- A newer represented request succeeds but its retained telemetry is missing; a genuine group omits the rate rather than showing an older successful request’s rate.
- A newer represented request is explicitly failed, discarded, or demonstrably incomplete; it is not a successful candidate, and the latest earlier successful represented request may supply its own retained rate.
- Durable message data can produce a turn-level throughput value but no request-local final rate remains; response metadata omits speed rather than substituting the aggregate.
- A native terminal measurement arrives only at finalization, never as a continuously updating live value; the live presentation remains estimated until the valid native value replaces it.
- A terminal native measurement arrives during successful finalization after `generationState` is already `stream-ended`; it updates final metadata but never resurrects live telemetry.
- A delayed native measurement arrives for an attempt already superseded; it is rejected for both live and final presentation.
- An older producer omits `generationState`; no live telemetry is inferred, while completed telemetry with a valid terminal rate remains usable for final metadata.
- A tool-only generation has no text footer to host existing response metadata; the feature must not create a new response row or new tool-only metadata surface to force a throughput value. Final speed is omitted.
- Touch response metadata keeps its existing behavior: duration and Copy remain available, speed remains hidden, and this feature does not redesign that presentation.
- The session is busy with tool execution, permission/form waiting, compaction, queued work, or retry backoff but no physical generation is decoding; no rate is shown.
- A question, permission, form, websearch, shell, voice, or other existing composer presentation replaces the normal composer; no telemetry is forced into that surface, and the replaced composer is not treated as a missing-measurement failure.
- A steered or queued request has a logical turn but no admitted physical request; it must not appear as active telemetry.
- A foreground session is switched while another session's attempt continues in the background; the background measurement never appears in the newly foregrounded composer.
- A connection epoch resets during an active turn; stale telemetry is cleared and only new post-reset events may appear.
- The conventional Working label and the composer both show a request-local value; the values are identical, and the Working label may disappear under its existing conditions while the composer remains.
- The New timeline does not display inline telemetry; the composer remains the primary surface and no parity row is forced into the status lane.
- The existing `Used N Thought` header is visible and the layout permits a compact completed rate; it may retain the final request-local rate after live telemetry ends without adding a row or vertical space. If attribution is ambiguous or the header is absent, it is omitted and existing hover metadata remains the completed surface. A later active composer rate does not overwrite an earlier completed header’s final rate.
- A same-message retry admits a new attempt while the projected AssistantMessage still carries the previous attempt's `retry`, `firstToken`, `streamed`, or `completed` facts. Those projected timestamps are not used for live selection; the new attempt's own `generationState` carries `awaiting-output`, then `output-started`, then `stream-ended`.
- A `start` event carries measurements buffered by an observer attached before the dispatch claim; those measurements survive and remain attributable to that attempt.
- An accepted `context 100%` prefill observation remains displayed while the attempt is `awaiting-output`; it is not hidden solely because it reached 100%. It is removed when `generationState` becomes `output-started` (with no valid rate), when a valid decode rate becomes available, or when the stream ends.
- A normalized snapshot contains both prefill and decode measurements, or a delayed prefill arrives after decode; the valid decode rate remains authoritative and prefill cannot displace it.
- Current output has started but no valid decode measurement exists; obsolete prefill is removed and the slot is temporarily absent.
- The timeline is switched or remounted during prefill or decode; the composer retains the session-owned value and no additional subscription is created.
- The user scrolls away from or returns to the active response; the composer value is unaffected.
- The composer is narrow enough that the telemetry slot and controls compete for width; essential controls must remain reachable and telemetry must not create overflow outside the existing scrollable region.
- The interface direction is RTL or LTR; the slot must follow the resolved reading direction without overlapping Send/Stop.
- A provider supports native prefill progress but no native live decode rate; prefill is shown when available and decode falls back to estimation or is omitted honestly.
- Telemetry event parsing, subscription, formatting, or cleanup fails; generation output and completion remain unaffected.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The composer MUST provide one primary live generation telemetry slot for the foreground session. The existing conventional inline Working/status telemetry MAY remain as an optional **live** secondary presentation where it already appears naturally and MUST use the same authoritative live measurement and provenance as the composer. The existing `Used N Thought` header MAY preferably retain a compact **completed-generation** final rate after live telemetry ends, when attribution is reliable and the existing layout permits a small change. Apart from those existing elements, no other live telemetry surface may be introduced in the transcript, reasoning header, sidebar, or context-utilization indicator. All presentations MUST consume the same authoritative attempt-scoped state; live surfaces representing the same attempt must agree, and completed surfaces representing the same request must agree. Presentations for different legitimately represented requests need not display identical values. A live secondary presentation MAY appear or disappear under its existing visibility behavior; it MUST NOT be extended or duplicated to keep telemetry visible. A completed header rate does not disappear merely because live telemetry ended, and an active composer rate MUST NOT overwrite it.
- **FR-002**: On desktop, the primary slot MUST reside in the composer's existing bottom control bar, inside the non-scrolling actions region immediately before the Send/Stop control. On touch, the primary slot MUST be pinned at the trailing edge of the existing model-controls row, outside that row's scrollable content. Both placements MUST remain present when the model-selector region overflows horizontally, and neither may add a row, remove a control, or relabel an existing control. Available telemetry MUST remain fully formatted; it MUST NOT be abbreviated or hidden merely because the model selectors overflow. Existing model-selector horizontal scrolling remains allowed.
- **FR-003**: When the relevant composer is rendered, the primary slot MUST be visible if and only if the foreground session has an active admitted physical generation attempt with at least one valid measurement applicable to that attempt's current phase. It MUST be absent while idle, when no valid measurement exists, and whenever the composer is not rendered or is replaced by a question, permission, form, shell, voice, or other existing composer presentation. A hidden or replaced composer MUST NOT be forced to render for telemetry, and no telemetry may be introduced into an unrelated dock or dialog.
- **FR-004**: Primary live telemetry visibility MUST depend on the active attempt and its applicable measurements, not on Working-indicator visibility, reasoning disclosure, visible answer text, transcript scroll position, or the selected timeline implementation. The optional live Working presentation MAY follow the existing Working/status visibility behavior; that behavior MUST NOT be extended solely to keep telemetry visible. The completed `Used N Thought` header is not a live presentation and is governed by completed-generation attribution, not by `showWorking()`.
- **FR-005**: During applicable prefill, the slot MUST display request-local context processing progress as a `context N%` value derived from accepted processed and total context counts. The percentage MUST be a floor of processed divided by total, clamped to 0 through 100.
- **FR-006**: Prefill progress MUST NOT be synthesized when valid observations are absent, MUST NOT represent context-window utilization, available context capacity, cached-token share, or overall generation completion, and MUST be omitted when the normalized owner has no valid accepted observation.
- **FR-007**: Accepted prefill observations MUST update the slot progressively for both cached and uncached context. Duplicate, malformed, stale, or non-monotonic observations MUST NOT cause a fabricated or regressing value.
- **FR-008**: On transition to decoding, a valid decode measurement MUST replace prefill progress in the same slot. If `generationState` is `output-started` but no valid decode measurement has yet been accepted, the slot MUST be absent rather than retaining obsolete prefill progress or showing a placeholder. Absence or invalidity of prefill observations MUST NOT prevent or delay later decode-rate presentation. A boundary snapshot may use phase `decode` with no valid TPS; the presence of the `decode` phase does not assert a valid rate.
- **FR-009**: During active decoding, the slot MUST display the active attempt's available decode rate with localized numeric formatting, exactly one decimal place, the existing `tok/s` unit, and the existing approximate marker when the measurement is estimated or approximate.
- **FR-010**: When the composer is rendered and a valid decode measurement applies, it MUST remain continuously visible throughout reasoning generation, collapsed and expanded reasoning, reasoning-to-text transition, visible answer generation regardless of Working visibility, and tool-input generation. The requirement does not force a replaced composer or an unrelated dock to display telemetry.
- **FR-011**: The latest valid applicable decode measurement MUST remain displayed between bounded telemetry updates until a newer valid measurement, a phase change, attempt termination, or loss of attribution invalidates it.
- **FR-012**: When model generation ends, the primary composer slot and the optional live Working telemetry MUST be removed without leaving empty layout space, a placeholder, or reserved width. The generation boundary is the attempt-qualified `generationState` becoming `stream-ended`, not successful attempt settlement; tool execution, permission waits, retry backoff, or finalization may continue after live telemetry is removed. Completion, cancellation, failure, discard, supersession, and departure from the active attempt also remove live presentation. The existing `Used N Thought` header MAY retain a completed-generation final rate when attribution is reliable and the existing layout permits it; that completed value does not keep any live surface alive. The permanent transcript generation-rate row remains removed.
- **FR-013**: Steady-state live telemetry updates in both presentations MUST remain bounded/coalesced under the existing publication semantics. Legitimate one-time `step-finish`, `finish`, finalization, and provider-native terminal publications MUST NOT be forced into a single strict 250ms interval. Telemetry MUST NOT cause token-by-token layout churn, repeated numeric-width churn, control movement, or scroll instability. A one-time horizontal reflow when the slot appears or disappears is permitted; an idle reserved width is not required.
- **FR-014**: Active presentation MUST be selected from the physical attempt admitted by the existing generation lifecycle, using the attempt-qualified `attemptSequence`, `attemptID`, phase, and `generationState` carried by the normalized telemetry snapshot. A logical turn or planned request that has not been physically admitted MUST NOT appear as an active generation.
- **FR-015**: The composer MUST distinguish physical generation from broad session activity. No rate or progress may be shown as live in either presentation during tool execution, retry backoff, permission or form waiting, pending work, fallback preparation, compaction, queued work, or an unresolved steered request unless a physical attempt is actively publishing an applicable measurement.
- **FR-016**: A newly admitted attempt MUST begin with only its own measurements. Neither presentation may inherit prefill progress or decode rate from a previous attempt, retry, fallback, or completed generation.
- **FR-017**: The composer, the optional live conventional inline presentation, the optional completed header, and both timeline implementations MUST consume one authoritative normalized session-scoped telemetry presentation state whose lifetime is independent of a particular timeline implementation. The composer MUST NOT own a second reducer, subscription, cache, or authoritative store, and the primary, optional live secondary, and optional completed presentations must be independently removable without changing the measurement owner.
- **FR-018**: Both the conventional timeline and the experimental upstream New timeline MUST remain supported and MUST consume the same authoritative state. The conventional timeline MAY retain its existing inline telemetry as the optional secondary presentation; the New timeline status lane is not required to add inline telemetry. Neither timeline is removed, replaced, merged, or forcibly enabled.
- **FR-019**: Switching timeline implementations or remounting a timeline MUST NOT clear valid session-owned live telemetry from the composer, completed measurement lookup needed by response metadata, duplicate listeners, or create a second authoritative state owner. Any live secondary presentation MAY disappear or reappear under its existing timeline conditions. A completed header rate belongs to its represented request and does not become live or gain authority from remounting.
- **FR-020**: Telemetry for another session, subagent, background request, or concurrently running attempt MUST NOT appear in the foreground composer, any live secondary inline presentation, any completed header, or another attempt's final metadata.
- **FR-021**: Cancellation during prefill or decode MUST remove both live presentations promptly and MUST NOT preserve the cancelled measurement as an idle or current rate.
- **FR-022**: A connection epoch reset MUST clear the current session-scoped presentation so that pre-reset measurements cannot remain live in either presentation or become final authority. The ordered `server.connected` boundary MUST be observed on the server-wide stream; after clearing, the current telemetry subscription MUST continue accepting subsequent valid starts. It MUST NOT be left permanently gated on a stale captured epoch. A session identity change MUST reset the presentation for the newly selected identity before subscription replacement; reads MUST NOT expose the previous session's measurements while the transition settles.
- **FR-023**: The permanently visible completed-generation transcript element identified by `session-generation-rate` MUST be removed, together with its transcript row and any transcript height or spacing that existed solely for it. The row's target-part selection mechanism may be retired or repurposed only if its attribution coverage is preserved.
- **FR-024**: A successfully completed attempt's authoritative final decode rate MUST remain available in the current ephemeral session owner and through the existing desktop response-hover metadata rather than being discarded with the removed row. Completion MUST remove live presentation without clearing the completed measurement before the existing response metadata can present it. The final rate MUST NOT be presented as a new permanent transcript row, and touch metadata must not be redesigned to host it.
- **FR-025**: For a response produced by one successfully completed physical attempt, presentation MUST prefer a valid, attributable provider-native terminal decode measurement from that request, described as an authoritative provider-reported value rather than universal physical ground truth. If none is usable, a valid estimated terminal measurement MUST be used with its approximate marker. A normalized provider-native measurement that carries `approximate: true` MUST retain the approximate marker.
- **FR-026**: An estimated final measurement MUST never be presented as exact, and a native measurement MUST never be averaged with an estimate to produce a reconciled value.
- **FR-027**: Native and estimated measurements for the same semantic quantity MUST NOT be shown as two competing unlabeled final rates. Any transition from a live estimate to a final native value is an expected provenance change.
- **FR-028**: For turns containing multiple physical attempts, tool calls, retries, fallback, or multiple AssistantMessages, the displayed final rate MUST be the latest successfully completed physical attempt represented by the existing UI row or group. Failed, discarded, and demonstrably incomplete attempts are not successful candidates. A successfully completed represented request without retained telemetry MUST remain in consideration; it MUST NOT be dropped merely because its telemetry is missing. Select the latest successful represented request before looking up its rate. If that selected request has no valid retained `complete` measurement, the rate MUST be omitted rather than borrowed from an earlier successful request. Attribution MUST follow existing upstream grouping and footer ownership. If success or relative order cannot be established, the rate MUST be omitted. The rate MUST NOT be labeled as the throughput of the entire turn, and no additional metadata rows, group splits, or timeline redesign may be introduced to display it.
- **FR-029**: Turn-level aggregate throughput derived from durable message and turn data MUST NOT be displayed in the affected Web response generation-rate presentation as a primary or secondary speed. This does not prohibit the existing upstream throughput utility, its tests, or unrelated TUI and other consumers.
- **FR-030**: Measurements from failed, cancelled, discarded, superseded, or interrupted attempts MUST NOT supply the authoritative final rate of a successful response or be associated with a later retry or fallback response. A genuinely completed earlier physical generation may retain its own meaningfully attributed metadata, but that metadata MUST NOT be presented as telemetry for the currently active attempt.
- **FR-031**: Request-local attempt telemetry is retained in browser memory only. After reload or reconnect, when it is unavailable, no supposedly native or estimated request-local rate may be reconstructed from durable message fields, no turn-level aggregate may be substituted, and unavailable final speed MUST be omitted rather than shown as zero.
- **FR-032**: A successful tool-only generation MUST NOT retain or recreate the removed permanent generation-rate row and MUST NOT gain a new tool-only metadata surface. Because no existing metadata footer exists, its final speed is omitted rather than attached to an artificial row or new affordance.
- **FR-033**: Existing response duration, copy action, metadata visibility, and metadata accessibility MUST be preserved on desktop. Touch metadata behavior MUST remain unchanged: duration and Copy remain available, speed remains hidden, and no touch metadata redesign is introduced.
- **FR-034**: Numeric formatting MUST preserve locale-aware grouping and decimal separators, one decimal place for decode rates, the approximate marker for estimates, and omission of invalid values. Invalid values include non-finite, zero, negative, and semantically unavailable rates.
- **FR-035**: Retaining telemetry in the conventional Working label MUST NOT extend or redefine its existing visibility, and MUST NOT change ordinary Working, retry, background-task, permission, or other timeline status behavior. The New timeline status lane is not required to add inline telemetry.
- **FR-036**: The primary telemetry slot MUST NOT create a new control row, remove or relabel an existing control, overlap essential controls, or introduce horizontal overflow outside the existing horizontally scrollable model-selector region. It MUST NOT abbreviate or hide available telemetry solely because selectors overflow; the existing selector scroll remains the overflow mechanism.
- **FR-037**: The feature MUST cover desktop, narrow desktop, mobile portrait, and docked and undocked touch composer layouts while preserving primary and fallback model selectors, their variants, attachments, Send, Stop, queue, steer, and alternate delivery.
- **FR-038**: The measurement MUST be accessible as text without requiring hover, a tooltip, or another overlay, MUST not steal focus when it appears or disappears, and MUST preserve existing keyboard focus order and touch operability.
- **FR-039**: The composer control-bar height MUST remain stable across idle, prefill, decode, and completed states. After live telemetry is removed, no empty slot, margin, padding, spacer, or reserved width may remain.
- **FR-040**: In RTL and LTR layouts, the slot MUST follow the resolved reading direction and place the measurement correctly relative to Send/Stop or the model-controls row trailing edge without overlap.
- **FR-041**: The feature MUST NOT change backend telemetry collection, provider observers, measurement algorithms, durable Step schemas or projectors, durable persistence, tool execution, or retry policy, except for the narrow, evidence-required attempt-qualified lifecycle extension defined by FR-053. That exception is limited to the existing ephemeral `session.telemetry` schema, its existing producer snapshot and two one-time lifecycle boundaries, reuse of the existing first-output predicate, required generated client types, and focused regression tests. It is not a general relaxation of backend restrictions.
- **FR-042**: Existing provider-native versus estimated arbitration MUST remain intact: a valid attributable native decode measurement takes precedence over an estimate of the same metric for the same attempt; prefill does not establish decode authority; successful attempts finalize observers before publishing complete; unsuccessful attempts discard their measurements.
- **FR-043**: Telemetry MUST remain observational. Collection, parsing, publication, formatting, subscription, and cleanup failures MUST NOT fail, cancel, delay, or otherwise alter inference. The feature MUST NOT add an inference request, provider polling, a tokenizer-based UI estimator, or a provider-option mutation solely for presentation.
- **FR-044**: Existing MLX telemetry, explicitly opt-in Splash-native telemetry, generic fallback estimation, bounded publication, provider stream liveness, adaptive SSE timeout behavior, compaction behavior, and session-resilience behavior MUST remain supported. The feature MUST NOT promise native live decode rate from a provider that only supplies a terminal value.
- **FR-045**: Both timeline implementations MUST preserve all unrelated row rendering, projection, settings, scrolling, and disclosure behavior. The following agreed presentation changes are allowed: shared telemetry ownership, composer live presentation, synchronization of retained inline telemetry, removal of the permanent rate row, and request-local final metadata in both timelines. The conventional inline telemetry's existing visibility remains unchanged, but that is not permission to retain stale telemetry during tool execution or after stream completion. Neither timeline is redesigned beyond these changes.
- **FR-046**: The normalized `session.telemetry` path MUST remain the single presentation contract for the primary composer slot, the optional live Working presentation, and the optional completed header. No provider-specific telemetry pipeline, second authoritative presentation store, duplicate event type, or duplicate reducer may be introduced.
- **FR-047**: Lifetime boundaries MUST be explicit: active-generation presentation ends at the actual generation boundary; completed measurements may remain in the current ephemeral session owner for response metadata; required attempt-ordering information remains while needed to prevent stale attribution; a timeline remount or visibility change does not dispose or reset the common session owner; a session identity change resets state for the new identity before subscriptions are replaced, and reads are isolated by the stored identity; connection-epoch reset clears the current state; disposal of the owning scope removes its listeners and state. The owner MUST carry an identity subscription-scope token that every callback verifies before writing, so a callback from an obsolete identity cannot mutate a re-created identity after A→B→A. The connection epoch is an ordered reset boundary, not a permanent callback gate: if a callback captures the epoch, the owner MUST renew that callback when the epoch advances, or use an equivalent mechanism that keeps the current telemetry subscription active after reconnect. No per-event transport epoch may be invented. Do not depend on route/component disposal for session switching. State, listeners, timers, and measurements MUST remain bounded by the existing session/message lifetime, with no arbitrary retention cache, persistent history, replay, restoration, background subscription cache, or new eviction service.
- **FR-048**: Existing behavioral test assertions MUST be preserved. Intentionally obsolete presentation assertions may be replaced only with equivalent or stronger coverage of composer telemetry and the final-metadata contract; assertion count or strength for unaffected behavior MUST NOT be reduced.
- **FR-049**: The feature MUST NOT add a new composer control, picker, drawer, tooltip requirement, or permanent transcript surface solely to expose telemetry. The optional live secondary presentation is an existing timeline label, and the optional completed presentation is an existing timeline header; neither is a new surface.
- **FR-050**: If no valid authoritative request-local final measurement exists, the final metadata MUST omit the value rather than display zero, a synthetic native value, a value borrowed from another attempt, or a turn-level aggregate derived from durable message data.
- **FR-051**: The optional live conventional Working label MUST use the same authoritative live measurement and provenance as the composer while it is visible. The optional existing `Used N Thought` header is a completed-generation presentation: it MUST use the authoritative final rate for its represented request, MAY retain that rate after live telemetry ends, and MUST agree with existing hover metadata when both represent the same request. It MUST NOT add a header, row, or vertical space, and MUST be independently removable without changing the primary slot or the measurement owner. A later active composer rate MUST NOT overwrite an earlier completed header’s final rate. Presentations for different legitimately represented requests need not display identical values. If attribution is ambiguous or the existing layout cannot accommodate the completed header, it MUST be omitted and the concrete omission reason recorded.
- **FR-052**: A `start` telemetry event carrying valid buffered measurements for its admitted attempt MUST retain those measurements in the presentation state rather than replacing them with an empty measurement list. The measurements remain attempt-qualified; stale or lower-sequence starts must not replace a newer attempt's measurements.
- **FR-053**: The existing ephemeral `session.telemetry` snapshot MUST support an optional `generationState` with exactly `awaiting-output`, `output-started`, or `stream-ended`. The updated producer MUST supply the field on every snapshot; schema optionality preserves decoding of older payloads. It MUST be monotonic within one physical attempt and independent of measurement provenance and terminal settlement. The producer MUST set `output-started` at the existing first-output predicate and `stream-ended` after the provider stream ends and before local tool settlement. The existing phase literals remain unchanged. Boundary-only snapshots MAY use the nonterminal `decode` phase without a valid TPS sample. No new event type, durable Step field, second projector, polling, inference request, or persistent history may be introduced.
- **FR-054**: When no attempt-qualified `generationState` has been established for the current attempt (including an older producer that omits it), live presentation MUST fail closed rather than infer a lifecycle fact from envelope time, projected message time, `retry.at`, event-ID order, or measured values. Completed telemetry with a valid terminal decode rate remains usable for final metadata. The feature MUST NOT claim mixed-version runtime compatibility beyond what focused tests establish.

### Negative Requirements

Each negative requirement is independently testable and remains in force even when a positive requirement above is satisfied.

- **NR-001**: No invented prefill percentage may be displayed when valid progress is absent.
- **NR-002**: Prefill progress MUST NOT be presented as, or confused with, context-window utilization, available capacity, or cached-token share.
- **NR-003**: Otherwise valid primary composer telemetry MUST NOT disappear because `showWorking()` becomes false; an optional secondary inline presentation may follow its existing visibility behavior.
- **NR-004**: Primary composer telemetry MUST NOT disappear solely because reasoning is disclosed or collapsed, the transcript is scrolled, or a timeline implementation is selected.
- **NR-005**: An estimated decode rate MUST NOT be presented as exact.
- **NR-006**: A native rate MUST NOT be synthesized from durable message data.
- **NR-007**: NaN, Infinity, negative, zero, or otherwise unavailable decode measurements MUST NOT be displayed as a valid rate.
- **NR-008**: A delayed prefill observation MUST NOT replace a valid current decode measurement.
- **NR-009**: A previous attempt's measurement MUST NOT be attributed to a new attempt.
- **NR-010**: A completed decode rate MUST NOT be presented as live while tools execute or a retry waits for backoff.
- **NR-011**: A discarded attempt MUST NOT supply authoritative final metadata.
- **NR-012**: Request-local decode rate MUST NOT be conflated with turn-level throughput, and turn-level throughput MUST NOT be displayed in response metadata as a primary or secondary generation speed.
- **NR-013**: Native and estimated measurements MUST NOT be averaged merely to reconcile a difference.
- **NR-014**: No duplicate authoritative session telemetry store may be created.
- **NR-015**: No duplicate provider-specific UI pipeline may be created.
- **NR-016**: Switching timeline implementations MUST NOT multiply listeners or subscriptions.
- **NR-017**: No permanent `session-generation-rate` element may remain.
- **NR-018**: No residual transcript height, spacing, or placeholder may remain solely for the removed element.
- **NR-019**: Existing response duration, copy action, or metadata accessibility MUST NOT be lost.
- **NR-020**: No new composer control row may be created.
- **NR-021**: Send/Stop, model selectors, variants, attachments, or alternate-delivery controls MUST NOT be overlapped or made unreachable.
- **NR-022**: State, listeners, timers, or measurements MUST NOT accumulate without bound.
- **NR-023**: Telemetry MUST NOT cause token-by-token presentation churn.
- **NR-024**: Telemetry MUST NOT create a new inference request.
- **NR-025**: Telemetry MUST NOT add provider polling.
- **NR-026**: Provider options MUST NOT be mutated solely for UI presentation.
- **NR-027**: Telemetry MUST NOT cause inference failure, cancellation failure, or material generation delay.
- **NR-028**: The optional live secondary presentation MUST NOT be extended beyond the existing conventional Working label. The optional completed secondary presentation MUST NOT be extended beyond the existing `Used N Thought` header. Neither may add a new row, header, or second authoritative presentation store.
- **NR-029**: Touch response metadata MUST NOT be redesigned or made to show speed solely for this feature; its existing hidden-speed behavior remains.
- **NR-030**: No new tool-only metadata surface may be introduced solely to display a final speed.
- **NR-031**: A valid measurement buffered before an admitted attempt's `start` event MUST NOT be dropped solely because the event phase is `start`, and it MUST NOT be attributed to a different attempt.
- **NR-032**: Live lifecycle applicability MUST NOT be inferred from telemetry envelope creation time, AssistantMessage `firstToken`/`streamed`/`completed`, `retry.at`, message-error timing, or event-ID lexicographic order. No established `generationState` for the current attempt MUST NOT produce a live value.
- **NR-033**: `phase === "decode"` MUST NOT be treated as proof that a valid decode-rate measurement exists.

### Key Entities and Measurement Distinctions

- **Session Telemetry Attempt**: The ephemeral, normalized record for one physical generation attempt. It owns session identity, AssistantMessage identity, attempt identity, attempt sequence, lifecycle phase, attempt-qualified generation state, and accepted measurements. It is not durable session history.
- **Generation State**: The optional monotonic `awaiting-output | output-started | stream-ended` field on the existing ephemeral telemetry snapshot. It distinguishes prefill, output started, and stream ended within one physical attempt without using projected timestamps or retry deadlines. It is independent of measurement provenance and terminal settlement.
- **Physical Generation Attempt**: The concrete provider request admitted by the existing generation lifecycle. Admission, supersession, retry, fallback, finalize, and discard remain owned by that lifecycle.
- **Prefill Progress Measurement**: A request-local observation of processed and total context for the active attempt. Its percentage describes progress through the current request's context-processing phase only.
- **Decode Rate Measurement**: A request-local tokens-per-second value for one attempt, carrying `provider-native` or `estimated` provenance and an approximate indicator. It covers reasoning, text, and tool-input generation.
- **Turn-Level Throughput (excluded)**: A value derived from durable message and turn data, describing an aggregate of assistant decode intervals across a turn. It is not request-local decode telemetry, is not interchangeable with it, and is not displayed in response metadata under this feature.
- **Final Generation Rate**: The authoritative request-local decode rate selected for a successfully completed response. It prefers a valid native terminal measurement for that request, otherwise a valid request-local estimate; it is never a turn-level aggregate.
- **Composer Telemetry Slot**: The primary live presentation surface in the composer, shared by prefill and decode and absent when no applicable measurement exists. It is distinct from the optional existing inline Working/status presentation, which consumes the same state.
- **Timeline Projection**: Either the conventional timeline or the experimental New timeline. Both are consumers of the normalized presentation state, not owners of a second telemetry store. The conventional timeline may retain its existing inline telemetry as an optional secondary presentation; the New timeline is not required to add one.
- **Active Presentation Selection**: The foreground session's currently admitted physical attempt and its applicable measurement, established by planning without duplicating the existing generation lifecycle.

| Category | Ownership and source | Measurement interval | Presentation rule |
|---|---|---|---|
| Request-local provider-native decode rate | Active physical attempt, provider-native terminal telemetry | That request's decode interval | Authoritative provider-reported value; preferred final decode rate for the same attempt; preserve `approximate: true` |
| Request-local estimated decode rate | Active physical attempt, generic estimation | That request's observed output deltas | Always marked approximate (`~`) |
| Turn-level throughput | Durable message and turn data | Aggregate of assistant decode intervals across a turn | Not displayed in response metadata; never used as generation speed |
| Prefill progress | Request-local provider-native progress | Current request's context-processing phase | `context N%`; never context-window utilization |
| Context-window utilization | Existing context indicator, separate feature | Conversation context capacity | Not used by this feature and not substituted for prefill progress |

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001 (Fixture A, prefill sequence)**: With the deterministic Fixture A prefill sequence, the composer displays `context 12%`, `context 37%`, and `context 91%` in that order in the single slot, with zero fabricated values and zero values derived from context-window utilization.
- **SC-002 (Fixture A/F, phase transition)**: When a valid decode measurement is already available at the phase transition, it replaces prefill progress directly in the same slot. When decoding has started but no valid rate exists yet, the obsolete prefill value is removed and the slot is temporarily absent; zero placeholders, fabricated rates, or retained prefill values appear. The first valid decode measurement then appears without artificial delay; a delayed prefill observation changes zero composer values.
- **SC-003 (Fixture A, provenance)**: Estimated measurements display the approximate marker in 100% of estimated states; a provider-native measurement displays the approximate marker only when its normalized measurement carries `approximate: true`, and otherwise displays no marker. A valid native measurement takes precedence over the earlier estimate with zero averaged or blended values.
- **SC-004 (Fixture A, continuity)**: The decode value remains present through reasoning, reasoning-to-text transition, and visible text with Working suppressed; zero disappearance events occur because of transcript disclosure or `showWorking()`.
- **SC-005 (Timeline equivalence)**: Fixtures A, C, D, E, F, and G produce equivalent composer states under both timeline implementations. Fifty timeline switches during one active generation produce zero telemetry loss events and zero additional authoritative subscriptions.
- **SC-006 (Completion cleanup)**: After provider-stream end (even while tool settlement is pending), completion, cancellation, failure, or discard, the live slot count is zero, composer control-bar height equals the idle baseline, and the number of permanent generation-rate elements in the transcript is zero.
- **SC-007 (Fixture B, final consistency)**: For a single successful attempt with a 46.9 native rate and 48.0 turn throughput, the authoritative request-local decode rate presented is 46.9. The 48.0 turn aggregate is absent from response metadata; zero turn-level values are shown as primary or secondary speed.
- **SC-008 (Fixture C, stale rejection)**: After a newer attempt starts, late events from the old attempt cause zero composer updates, zero premature termination of the newer presentation, and zero changes to the newer final metadata.
- **SC-009 (Fixture D, generation versus waiting)**: Live telemetry is removed when attempt-qualified `generationState` becomes `stream-ended`, before tool settlement finishes. A prior decode rate is displayed during zero tool-execution or retry-backoff intervals, a late terminal native measurement resurrects zero live values, the owning completed attempt retains its final measurement, discarded telemetry contributes zero authoritative final values, and the replacement attempt supplies its own final measurement.
- **SC-010 (Fixture E, timeline independence)**: Switching timelines, collapsing or expanding reasoning, and scrolling away and back cause zero loss of valid composer telemetry; exactly one authoritative session telemetry owner and subscription set remain.
- **SC-011 (Invalid data)**: Across missing, malformed, duplicate, non-monotonic, non-finite, zero-total, zero-rate, negative-rate, and unavailable cases, the composer and final metadata display zero invalid percentage or rate strings and zero invented values.
- **SC-012 (Idle and non-generation states)**: While idle, and during tool execution, retry backoff, permission or form waiting, pending work, and queued work without an active admitted physical attempt, the live telemetry slot count is zero. Compaction with no attributable foreground physical generation also shows zero. Compaction that is accompanied by an actual foreground physical generation may display that attempt's already-supplied applicable measurements through the existing normalized path; no compaction collector or new inference request is added.
- **SC-013 (Isolation)**: Concurrent sessions, subagents, background requests, session switching, and connection epoch reset produce zero cross-session or cross-attempt live or final attributions. After a reconnect, the current telemetry subscription continues accepting subsequent valid starts: an initial attempt is cleared by `server.connected`, a later attempt displays normally, and an obsolete identity-scope callback cannot change it.
- **SC-014 (Layout)**: At desktop, narrow desktop, and mobile widths, and in docked and undocked touch modes, including RTL and LTR directions, one hundred percent of the listed essential controls remain reachable with their existing labels, the desktop slot stays in the non-scrolling actions region, the touch slot stays pinned outside the model-controls scroll content, the telemetry value remains fully formatted rather than abbreviated, zero new control rows are created, and zero overflow occurs outside the existing scrollable region.
- **SC-015 (Accessibility)**: The measurement is exposed as accessible text without hover in one hundred percent of tested desktop, keyboard, touch, and assistive-technology scenarios; focus order and focus ownership are unchanged when the slot appears or disappears.
- **SC-016 (Final metadata)**: A native terminal request-local rate is shown exactly once within the existing desktop hover metadata as the single-attempt authoritative decode rate; a request-local estimated terminal rate is shown with its marker; response duration and copy actions remain available at widths of 1000 and 390 pixels in the existing desktop-hover layout, including while hovering over Copy response. An optional existing `Used N Thought` header may retain the same completed-generation measurement and provenance for the same request after live telemetry ends; this does not create a second authoritative rate and does not add a header, row, or vertical space. An active composer rate does not overwrite that completed header rate. Touch metadata behavior is unchanged.
- **SC-017 (Tool-only)**: A tool-only successful generation produces zero permanent transcript generation-rate rows, zero artificial response rows, and zero new tool-only metadata surfaces. Its final speed is absent rather than fabricated or attached to a new affordance.
- **SC-018 (Reload and reconnect)**: After reload or reconnect, zero request-local native or estimated rates are reconstructed from durable fields, zero turn-level aggregates are substituted, and unavailable final speed is omitted rather than shown as zero.
- **SC-019 (Inference isolation)**: Telemetry success, malformed telemetry, subscription failure, and cleanup failure produce identical request counts, provider options, output, and terminal outcomes; the feature adds zero inference requests and zero provider polling.
- **SC-020 (Bounded updates and resources)**: Under a deterministic ten-second stream, steady-state presentation updates remain bounded by existing publication semantics while legitimate step-finish, finish, finalization, and provider-native terminal samples are preserved. Control-bar height does not change; one-time horizontal reflow when the slot appears or disappears is allowed; repeated numeric-width or token-by-token churn is zero; after one hundred attempt/listener lifecycle cycles there is no unbounded state, listener, timer, or measurement growth.
- **SC-021 (Existing coverage)**: All existing behavioral assertions for unaffected telemetry reduction, shared formatting, response metadata, mobile timeline, provider telemetry, core lifecycle, and schema behavior remain passing. The existing `60.0 tok/s` turn-speed assertion is an intentionally replaced presentation assertion; it must be replaced with equal or stronger request-local final-rate coverage. The existing runner two-attempt retry test keeps every listed assertion while separately accepting the new intermediate lifecycle snapshots; it must not delete intermediate observation merely to recover the old queue shape. The mobile assertion that response speed is hidden remains in force because touch metadata is not redesigned. Zero other assertions are deleted or weakened for unaffected behavior.
- **SC-022 (Localized formatting)**: German locale formatting produces `~1.234,6 tok/s` for the established value; one-decimal formatting, approximate marking, and omission of invalid values are preserved across locales.
- **SC-023 (Multi-attempt final semantics)**: In turns with multiple physical attempts, any displayed final rate belongs to the latest successfully completed request-local attempt represented by the existing UI row or group; failed, discarded, and incomplete attempts are not successful candidates. Zero turn-level aggregate values are displayed, zero request-local values are averaged or silently combined, and a selected successful attempt with no valid retained rate produces omission rather than borrowing an earlier rate or showing an unrelated value.
- **SC-024 (Primary and optional secondary)**: When the relevant composer is rendered and an applicable measurement exists for the attributable active request, exactly one primary composer live telemetry presentation exists. When those preconditions do not hold, including missing measurements and composer-replacing docks, dialogs, shell, or voice states, the primary presentation count is zero. The conventional inline Working presentation, while visible, uses the same live measurement and provenance as the composer. The existing `Used N Thought` header is a completed-generation presentation: it may retain a compact final rate after live telemetry ends, must agree with hover metadata when both represent the same request, and need not match an active composer representing a different request. An active composer rate does not overwrite the completed header rate. Zero other live telemetry surfaces exist.
- **SC-025 (Timeline status and header preservation)**: While generation is active, the conventional inline live telemetry retains its existing visibility behavior, and ordinary Working, retry, background-task, permission, and other existing timeline indicators render in the same states with the same unrelated behavior as the baseline. The optional `Used N Thought` header completed rate adds no header, row, or vertical space. On stream end/completion, the primary live slot and conventional live telemetry are removed; the completed header rate and existing hover metadata may remain for their completed request. Ordinary status behavior is unchanged.
- **SC-026 (One normalized contract)**: Ownership inspection and runtime instrumentation show exactly one normalized telemetry state owner and one subscription set serving the composer and both timelines, zero provider-specific UI pipelines, zero additional authoritative stores, and zero additional telemetry event types.
- **SC-027 (Attempt-qualified lifecycle)**: A production lifecycle observation with mock provider events observes one physical attempt publishing `awaiting-output`, `output-started` (possibly without a TPS sample), and `stream-ended` before a blocked local tool settles, with the same attempt identity throughout; a late terminal native measurement retains `stream-ended`, and `complete` still follows successful settlement. No additional provider request or attempt credit is created.
- **SC-028 (Legacy fail-closed behavior)**: A decoded telemetry payload without `generationState` produces zero live composer or inline values, while a completed payload with a valid terminal rate remains usable for final metadata. No lifecycle fact is inferred from timestamps, `retry.at`, or event-ID order.

### Deterministic Regression Fixtures

These fixtures are presentation contracts. They inject normalized telemetry observations and controlled message data; they do not require live GPU inference, real latency, or a real Splash server. The presence of a native value in Fixture A is a deterministic presentation input, not a claim that the verified Splash adapter supplies continuously updating native live decode.

#### Fixture A - Continuous prefill and decode presentation

Inject one admitted physical attempt with the following normalized sequence:

```text
start / awaiting-output
prefill: context 12% / awaiting-output
prefill: context 37% / awaiting-output
prefill: context 91% / awaiting-output
decode: estimated 46.9 tok/s / output-started
decode: estimated 47.5 tok/s / output-started
decode: provider-native 48.0 tok/s / output-started
complete
```

Required observable results:

- Prefill progress is displayed in the composer while applicable.
- Decode rate replaces prefill progress in the same slot.
- Estimated values are visibly approximate.
- The valid attributable native measurement takes precedence.
- Reasoning-to-text transition does not hide the measurement.
- Both timeline implementations produce equivalent composer behavior.
- `complete` removes the live composer measurement.
- Final metadata retains the authoritative final measurement.
- No permanently visible generation-rate row remains.

#### Fixture B - Reproduce the observed dual-rate inconsistency

Construct one successful single physical generation with:

```text
Upstream response throughput: 48.0 tok/s
Completed provider-native attempt decode rate: 46.9 tok/s
```

Required observable results:

- The completed native request-local rate `46.9` is presented as that generation's authoritative decode rate.
- `48.0` turn-level throughput is not displayed in response metadata at all, neither as a primary nor a secondary speed.
- Zero turn-level aggregate values are presented as generation speed.
- No permanent `session-generation-rate` element is rendered.
- No extra transcript height exists solely for that element.

These numbers reproduce the reported UI discrepancy as a controlled fixture. They do not establish which actual provider frame produced the values in the user's observation, and they do not by themselves prove a calculation defect.

#### Fixture C - Reject stale measurements

Construct an old attempt followed by a newer attempt for the same AssistantMessage. Deliver late prefill, decode, complete, and discard events from the old attempt after the newer attempt has started.

Required observable results:

- Old measurements cannot update the current live composer value.
- Old terminal events cannot terminate the newer presentation.
- Old native rates cannot overwrite final metadata belonging to the newer attempt.
- A valid newer native rate retains authority.

#### Fixture D - Distinguish generation from waiting

Construct a turn with:

```text
attempt start / awaiting-output
prefill / awaiting-output
decode / output-started
provider stream ends / stream-ended
local tool execution continues
late valid terminal native measurement / stream-ended
attempt complete
next attempt start / awaiting-output
prefill / awaiting-output
decode / output-started
discard
retry backoff
replacement attempt start / awaiting-output
decode / output-started
complete
```

Required observable results:

- Live telemetry disappears when model generation ends at attempt-qualified `stream-ended`, even though attempt settlement and tool execution continue.
- A late terminal native measurement never resurrects live telemetry.
- Successful final telemetry remains available for the owning completed attempt after `complete`.
- Tool execution and retry backoff do not display the previous request's rate as live.
- New attempts do not inherit old measurements.
- Discarded telemetry does not become authoritative final metadata.
- The completed replacement attempt supplies its own final measurement.
- Provider-stream completion is not redefined as successful attempt settlement, and existing backend settlement/discard semantics remain unchanged.

#### Fixture E - Timeline independence

While valid active telemetry is visible:

- Switch between the conventional and New timelines.
- Collapse reasoning.
- Expand reasoning.
- Scroll away from the latest response.
- Return to the latest response.

Required observable results:

- The composer remains the stable presentation surface.
- Timeline remounting does not itself clear session-owned active telemetry.
- No duplicate authoritative telemetry subscription or state owner is created.
- No additional transcript telemetry is introduced.

## Rendered UI Constraints

The following measurements come from the existing story renderer, not a proposed implementation. The 65.6px telemetry chip used for placement measurements is a conceptual mockup of `~46.9 tok/s`; it is not a commitment to that exact width or styling.

| State | Measured constraint |
|---|---|
| Desktop, 752px composer | 664px model-controls viewport, 28px actions region containing only Send; no existing gap before Send. A 65.6px telemetry chip added before Send shrinks the model-controls viewport by the same width. |
| Desktop, 372px composer with long labels | 173px controls viewport with 941px scroll width; 138.8px actions containing Queue and Send. Adding the mock chip leaves roughly 66px for the scrollable controls. |
| Desktop, 292px narrow composer | 204px controls viewport with 365px scroll width; 28px actions. Adding the mock chip leaves roughly 138px for the scrollable controls. |
| Touch, 390px Stop state | Four 44px icon controls, about 90px flexible space, and an 89px Stop button. The mock chip fits in the model-controls row. |
| Touch, 390px steer/queue state | Four 44px icon controls plus 70–79px alternate delivery and 90–102px submit; the flexible spacer is effectively zero. A touch-bar chip would require changing labels or removing space from controls. |
| Touch model-controls row | 358px before the chip; the mock chip leaves 284px for model controls and a 6px horizontal overflow, so the existing scroll remains necessary. The touch action bar is unchanged. |
| Completed response, desktop | Speed occupies about 65.6px in the hover footer and appears only under hover or focus-within. |
| Completed response, touch | Speed has `display: none`; the always-visible footer shows duration and Copy only. |
| Question or permission dock | The composer is not rendered; the dock replaces it. |

These constraints justify the chosen responsive placement and the decision not to redesign touch metadata. Narrow desktop model selectors may require their existing horizontal scroll; they remain reachable rather than removed or relabeled.

#### Fixture F - Prefill-to-decode measurement gap

Construct one admitted attempt where output has started but the first accepted TPS sample has not arrived:

```text
attempt start / awaiting-output
prefill: context 91% / awaiting-output
output start: generationState becomes output-started
no accepted decode measurement yet
decode: estimated 46.9 tok/s / output-started
```

Required observable results:

- Prefill progress is visible while prefill applies.
- Once output has started and no valid decode measurement exists, obsolete prefill progress is removed and the slot is temporarily absent.
- No `0 tok/s`, placeholder, fabricated rate, or retained prefill value is shown.
- The first accepted decode measurement appears without artificial delay when it arrives.
- The prefill-to-decode gap is permitted by the existing minimum sample duration and throttled publication; it is not a presentation failure.

This fixture uses deterministic normalized observations and timing facts. It does not require the provider to emit a decode measurement at the exact output-start instant.

#### Fixture G - Same-message retry projection

Construct one AssistantMessage reused by two physical attempts:

```text
attempt A admitted / awaiting-output
attempt A fails before output
attempt A discarded
retry projected on assistant M
retry backoff
attempt B admitted with the same assistant M / awaiting-output
valid B prefill arrives
M may still contain A's retry/streamed facts
B begins output / output-started
B decodes
B stream ends / stream-ended
B completes
```

Required observable results:

- No rate/progress is displayed during retry backoff.
- B's valid prefill is not suppressed by A's stale projected retry/streamed facts, because live selection uses B's own `generationState`.
- B does not inherit A's measurements.
- B's own `output-started` removes obsolete prefill; B's own `stream-ended` removes live telemetry.
- Late A telemetry events cannot terminate or resurrect B's live presentation.
- B's successful final measurement remains attributable to B.

This fixture tests attempt-qualified admission and generation-state boundaries, not an artificial presentation-only shortcut.

## Compatibility and Preserved Contracts

This feature intentionally relocates one visual presentation and removes one added transcript row. It does not relax any existing telemetry, provider, lifecycle, or inference contract.

- **`specs/002-splash-telemetry`**: Preserve opt-in Splash-native telemetry, request-local prefill progress, terminal native decode preference, generic fallback estimation, normalized event flow, attribution, and the rule that prefill does not establish decode authority.
- **`specs/004-prompt-async-scope-lifetime`**: Preserve asynchronous prompt ownership, GenerationGate admission, and resource lifetime independent of the HTTP request.
- **`specs/006-provider-stream-liveness`**: Preserve provider response-header and SSE chunk-timeout behavior, retry classification, and cancellation distinction. Telemetry presentation must not alter stream liveness.
- **`specs/007-splash-adaptive-sse-timeout`**: Preserve adaptive idle-timeout opt-in, calibration, bounds, and per-request state. Composer telemetry must not influence timeout selection.
- **`specs/009-v2-fork-migration` FR-034 through FR-040 and SC-007**: Preserve attempt ownership, Splash and MLX compatibility, native-versus-estimated provenance, omission of invalid or aggregate-only values, correct attribution under concurrency and retry, observational telemetry, bounded resource lifetime, and one consistent normalized presentation contract for native and estimated values.
- **`specs/010-dual-model-composer-ux`**: Preserve composer control order, primary and fallback model and variant behavior, automatic swapping, persisted fallback selection, keyboard accessibility, focus, and compact desktop and mobile layouts.
- **`specs/012-session-resilience-parity`**: Preserve admission and supersession at the physical provider request, retry and fallback safety, cancellation, tool-execution safety, and long-running turn resilience.
- **`.specify/memory/constitution.md`**: Preserve Principles I through XII and telemetry requirements XIII through XX as analyzed in **Constitutional Interpretation and Conflict Report**.

Additional preserved guarantees:

- One authoritative physical-attempt lifecycle and one normalized `session.telemetry` event path.
- One authoritative session-scoped presentation state; no second reducer or subscription for the composer.
- Existing provider-native versus estimated arbitration and bounded publication.
- Existing MLX telemetry, explicitly opt-in Splash telemetry, and generic fallback estimation.
- Request-local attribution, connection epoch isolation, and admission supersession.
- Tool execution and cancellation semantics, provider stream liveness, existing SSE timeouts, and compaction behavior.
- Both timeline implementations remain supported. The conventional inline telemetry remains as an optional live secondary presentation with unchanged visibility; the New timeline status lane remains unchanged. An existing `Used N Thought` header may retain a compact completed-generation final rate without becoming a live surface.
- Existing touch response metadata behavior, including hidden speed, remains unchanged; no tool-only metadata surface is added.
- No new database schema, durable telemetry event, public API endpoint, durable API field, persistence layer, or durable Step field. One optional additive `generationState` field is added to the existing ephemeral `session.telemetry` event under the narrow FR-041 exception; generated client types are updated from the existing schema.
- No deleted V1 runtime abstraction is reintroduced.

## Intentional Behavior Changes

These changes are intentional and are the specification's authority for updating affected presentation assertions.

| ID | Prior behavior | New behavior |
|---|---|---|
| IC-1 | Live telemetry was appended to the conventional timeline's Working label and was absent from the New timeline's status lane. | The composer becomes the primary live presentation. The conventional inline label is retained as an optional live secondary presentation; the New timeline status lane remains unchanged. |
| IC-2 | Working visibility conditions could suppress live telemetry when visible answer text appeared. | Working visibility remains independently defined. Primary composer telemetry no longer depends on it; the optional inline presentation may still be suppressed by it. |
| IC-3 | The conventional timeline rendered a permanent `session-generation-rate` row for completed attempts, preferring the last tool or text target. | That row and its target-selection presentation are removed; no transcript height is reserved for it. |
| IC-4 | Completed response metadata showed turn-level aggregate throughput, and the permanent row exposed a separate request-local rate. | Response metadata shows only the completed request-local rate; turn-level aggregate throughput is removed from the metadata presentation. |
| IC-5 | The live estimate and final native rate could differ with no explanation. | A live request-local estimate may legitimately be replaced by a final native value; provenance explains the transition. |
| IC-6 | Switching timeline implementations could change live telemetry availability. | Both timelines consume the same session-owned state, and switching does not affect live composer telemetry. |
| IC-7 | After reload, previously visible upstream speed could be reconstructed from durable message data and mistaken for current attempt telemetry. | Request-local telemetry is retained in browser memory only and expires with its owner; after reload no request-local rate is reconstructed or substituted. Any durable upstream throughput remains a different metric and is not displayed in the affected response metadata. |
| IC-8 | No composer space was used for telemetry. | One compact slot is added inside the existing control bar without a new row; it disappears completely when unused. |
| IC-9 | Existing response metadata exposed `SessionTurn.tokensPerSecond` turn-level aggregate throughput as `tok/s`. | Turn-level aggregate throughput is no longer displayed; the response speed is request-local only. |
| IC-10 | Live presentation inferred output/stream boundaries from projected AssistantMessage timestamps and retry state, which are not physical-attempt identities. | The existing ephemeral telemetry snapshot carries an attempt-qualified monotonic `generationState`; live selection uses it and fails closed when it is absent. |
| IC-11 | Completed telemetry was not retained in the existing `Used N Thought` header. | The existing header may retain a compact completed-generation final rate after live telemetry ends, without adding a header, row, or vertical space. It agrees with hover metadata for the same request and is not overwritten by a later active composer rate. |

This feature intentionally retains telemetry text in the ordinary conventional Working label as an optional live secondary presentation. It does not extend the label's visibility or change the Working indicator's unrelated text, animation, retry, background-task, permission, or other status behavior. An existing `Used N Thought` header may separately retain a compact completed-generation final rate after live telemetry ends; it adds no header, row, or vertical space and does not turn the header into a live surface. The New timeline status lane remains unchanged.

## Scope, Assumptions, and Dependencies

### In Scope

- Always-visible available request-local context processing progress in the composer.
- Always-visible available decode rate throughout active generation.
- One shared prefill/decode telemetry slot.
- Reasoning-to-text presentation continuity.
- Tool-input generation presentation.
- Independence from timeline visibility, selection, and lifecycle.
- Both upstream timeline implementations.
- Desktop and touch composer layouts.
- Correct final generation-rate semantics and provenance.
- Integration with existing response metadata.
- Removal of the permanent transcript generation-rate row.
- Shared session-scoped telemetry presentation ownership.
- Correct attempt-qualified lifecycle and attribution presentation.
- One optional additive `generationState` on the existing ephemeral telemetry snapshot, its existing producer boundaries, generated client types, and focused producer tests.
- Deterministic regression coverage.
- Corrections to additional telemetry defects only when established by targeted evidence.

### Out of Scope

- General composer redesign.
- Timeline replacement or redesign.
- A new telemetry dashboard or sidebar.
- GPU-wide or server-wide throughput monitoring.
- Context-window utilization redesign.
- New Splash protocol extensions.
- Artificial native live TPS for providers that do not report it.
- Unjustified fallback-estimator redesign.
- New telemetry polling infrastructure.
- New persistence architecture.
- Unrelated public API changes.
- Unrelated provider dispatch, retry, fallback, or inference changes.
- Constitution changes intended to bypass existing guarantees.

### Assumptions

- The composer is the selected permanent live presentation surface.
- One compact slot can fit the existing composer control bar without a new row at supported widths. At narrow desktop widths it may reduce the model-selector viewport and require the existing horizontal scroll; no control is removed or relabeled. On touch it may reduce model-controls width while the touch bar remains unchanged.
- The normalized telemetry path provides measurement snapshots. The narrow remediation adds one optional attempt-qualified `generationState` to that same snapshot so live selection does not depend on projected timestamps; planning establishes the shared owner and interfaces.
- Request-local prefill progress remains provider-optional and may be absent for a provider or a short request.
- Native live decode may be unavailable even when a native terminal value exists; the feature preserves the live-estimate to final-native transition.
- Request-local telemetry is retained in browser memory only. Browser-memory-only retention is sufficient; after reload, unavailable final speed is omitted rather than reconstructed or replaced by turn aggregate throughput.
- Existing touch response metadata behavior is preserved, so final speed may be unavailable on touch where it is hidden today. Tool-only responses have no existing metadata footer and omit final speed.
- Turn-level throughput may remain available in durable message data for other existing purposes, but it is not a response-metadata speed under this feature.
- Session resilience, admission, and supersession remain the authority for which physical attempt is active.
- Planning determines the precise shared-state location and consumer interfaces. Tool-only final speed is intentionally omitted; planning does not need to invent a metadata target for it.
- The existing normalized percentage calculation, one-decimal formatting, locale handling, and approximate marker are retained.
- Both timeline implementations remain in the product for the duration of this feature.

### Dependencies

- Existing normalized `session.telemetry` event schema and attempt lifecycle.
- The additive optional `generationState` schema field, its existing producer boundaries, and regenerated client types.
- Existing app telemetry reducer and connection epoch reset behavior.
- Existing generic decode estimator and provider-native arbitration.
- Existing response metadata and duration/copy affordances.
- Existing composer control bar, touch bar, model controls, and responsive layout.
- Existing test suites listed under **Existing Regression Coverage**.

## Evidence Questions and Resolved Findings

The following findings are verified from the current checkout. Evidence disposition is explicit:

- **Before task generation:** EQ-5 (shared owner/interfaces), EQ-6 (active-attempt selection), and EQ-8 (detailed layout) MUST be closed because they determine the edit map and lifecycle architecture.
- **Real-provider evidence:** EQ-2 and EQ-3 are separate evidence activities. The proven dual-presentation defect may be planned and deterministically corrected without a historical capture. The narrow attempt-qualified lifecycle extension is authorized by its own established attribution evidence; EQ-2/EQ-3 still block speculative measurement/timing corrections and any claim that the exact historical 48.0/46.9 frame has been reproduced.
- **Revision comparison:** EQ-4 remains deferred for measurement/timing changes, with the justification recorded and a real Splash smoke item retained. The narrow lifecycle extension does not reopen measurement/timing comparison.
- **Never assumed:** no open item is marked resolved by preference or by a passing checklist.

- **EQ-1 (resolved 2026-11-28) - Turn throughput semantics**: `SessionTurn.tokensPerSecond` is a turn aggregate across assistant steps. Its numerator is `tokens.output + tokens.reasoning` summed across those steps; its denominator is the sum of `time.streamed - (time.firstToken ?? time.created)`. Time-to-first-token is excluded only when `time.firstToken` is available; otherwise the denominator falls back to the request window from `time.created`. It also excludes tool execution, permission waits, retry backoff, and prefill. `SessionTurn.duration` is a different interval: prompt creation to final completion. This confirms that turn throughput is not request-local decode rate and is excluded from the affected response metadata by FR-029.
- **EQ-2 - Real provider correlation**: Correlate one real Splash generation's request-local `prompt_progress`, terminal `timings.predicted_per_second`, normalized telemetry events, durable message timestamps, and token usage. Resolution verifies the fixture assumptions without turning them into claims about Splash's live behavior.
- **EQ-3 - Source of the observed difference**: Determine whether the observed 48.0 versus 46.9 difference is fully explained by turn-aggregate versus request-local native semantics, or whether an additional calculation, timing, lifecycle, or attribution regression exists. Resolution determines whether any measurement/timing backend correction beyond the narrow FR-041/FR-053 lifecycle extension is justified.
- **EQ-4 - Revision comparison**: Compare relevant timing and lifecycle behavior across the original telemetry feature baseline, the telemetry feature commit, the pre-resilience revision, and the current revision. Resolution identifies any regression introduced after the original feature and prevents attributing it to the wrong change.
- **EQ-5 (resolved by revised plan; implementation validation pending) - Shared presentation owner**: `useSessionModel()` owns the ephemeral state/subscription and exposes `telemetry.live`/`telemetry.attempt`. The timeline source carries the same interface; cached inactive views gate reads. The owner carries an identity subscription-scope token and treats the connection epoch as an ordered reset boundary; stale identity callbacks cannot write into a re-created identity, while the current telemetry subscription remains active after reconnect. No second reducer, subscription, or store is introduced.
- **EQ-6 (resolved by revised plan through additive `generationState`; implementation validation pending) - Active-attempt selection**: The active candidate is the highest admitted `attemptSequence` in state, restricted to nonterminal phase, with lifecycle applicability established by the attempt-qualified `generationState`. Prefill may appear before AssistantMessage materialization. No timestamp, retry-deadline, message-error, or event-ID ordering heuristic is used; no fallback to an older attempt. Missing `generationState` fails closed for live presentation and does not invalidate completed final telemetry.
- **EQ-7 (resolved 2026-11-28) - Multi-attempt final ownership**: The displayed final rate is the latest successfully completed physical attempt represented by the existing UI row or group. Multiple generations stacked or grouped into one element show only the latest relevant attempt's rate, never an average. Existing upstream grouping and footer ownership remain authoritative. Ambiguous attribution omits the rate. Tool-only responses omit final speed and gain no new surface.
- **EQ-8 (resolved for placement; tests remain) - Detailed layout verification**: Desktop before Send/Stop; touch pinned outside the model-controls scroll content. Exact widths, overflow, docked/undocked touch geometry, focus order, and RTL are implementation validation, not an open product decision.

Implementation and layout details that remain planning decisions: the exact optional completed-generation final-rate integration in the existing `Used N Thought` header when that header is present and integration is small, or the concrete omission reason if it is not; chip typography and any minimum-width treatment needed to avoid numeric-width churn; and docked touch geometry. `context 100%` no longer remains a deferred transition question: an accepted 100% observation stays visible while the attempt is `awaiting-output` and is removed when output begins without a valid rate or when the stream ends. None of these decisions may add rows, vertical space, duplicate authority, or a new telemetry surface.

## Existing Regression Coverage to Preserve

Existing tests define behavioral contracts. They MUST NOT be deleted, weakened, skipped, or changed merely to make the new implementation pass.

- **App telemetry reducer** (`packages/app/src/session/timeline/telemetry.test.ts`): attempt identity and sequence matching; rejection of stale start, decode, and complete events; connection epoch reset; preservation of completed measurements; discard clearing measurements while retaining ordering information; start measurements preserved with the attempt-qualified `generationState`; monotonic generation-state rejection of regressions; complete-to-discard tombstone unchanged.
- **Session owner integration**: one subscription set, identity-keyed reset, owner cleanup, cache-gated live/completed reads, timeline-remount preservation, no cross-session telemetry, composer/Working agreement, and the deterministic reconnect sequence where `server.connected` clears state but the current telemetry subscription continues accepting a later valid attempt.
- **Shared formatting** (`packages/session-ui/src/timeline/generation-telemetry.test.ts`): `Working · context 37%`, `Working · ~21.8 tok/s`, and `Working · 21.8 tok/s`; German locale formatting such as `~1.234,6 tok/s`; rejection of Infinity; separation of prefill from decode-rate formatting; final-rate attribution coverage. The old tool-or-text target-selection mechanism is retired with the permanent row, but its attribution coverage is replaced by latest-represented-attempt tests.
- **Response metadata** (`packages/session-ui/component-tests/session-message-projection.spec.ts`): response duration `5m 2s`; metadata visibility on hover; metadata accessibility while hovering over Copy response; metadata bounds at widths of 1000 and 390 pixels; absence of speed when applicable request-local telemetry is missing or unavailable, while retaining invalid-measurement coverage. The existing `60.0 tok/s` assertion is intentionally obsolete because it covers turn-level aggregate throughput; it must be replaced with equal or stronger request-local final-rate coverage that proves the unrelated turn aggregate is absent.
- **Mobile timeline** (`packages/session-ui/component-tests/session-timeline-mobile.spec.ts`): applicable mobile metadata and timeline assertions. Preserve both the existing formatted speed value assertion and its hidden visibility assertion with the new deterministic request-local value; an absent element is not accepted as proof of the hidden-value contract. Touch metadata is not redesigned.
- **Provider and lifecycle coverage**: applicable coverage in `packages/ai/test/mlx-telemetry.test.ts`, `packages/ai/test/splash-telemetry.test.ts`, `packages/core/test/session-telemetry.test.ts`, `packages/core/test/session-runner.test.ts`, `packages/schema/test/event.test.ts`, and `packages/schema/test/session-event.test.ts` for the additive lifecycle contract. The runner’s existing two-attempt retry test must preserve every listed assertion while separately accepting the new intermediate lifecycle snapshots and their attempt ownership. The existing observational-failure tests (`keeps telemetry publication failure observational`, `does not wait for a stalled telemetry completion publisher`) remain mandatory.
- **Turn throughput semantics** (`packages/util/src/session-turn.test.ts`): preserve the existing aggregation and first-token timing coverage even though response metadata no longer displays turn-level throughput. It remains a distinct durable metric and must not be relabeled as request-local decode rate.

The specification requires preservation of behavioral assertions, not merely a passing test count. Intentionally obsolete presentation assertions must eventually be replaced with equivalent or stronger assertions covering composer behavior and the final metadata contract.

## Source Traceability

The following verified evidence grounds the problem statement. Paths and excerpts are traceability, not a preselected implementation. They do not authorize changing these owners except where a requirement explicitly changes presentation behavior.

| Evidence | Verified relevance |
|---|---|
| Commits `3ed2e99` -> `ef11763` (`feat(opencode): add attempt-scoped generation telemetry`) | Introduced attempt-scoped prefill and decode telemetry, the Working-label integration, and the permanent `session-generation-rate` transcript row. |
| Commits `0b5e2e6` (`fix(ui): compact composer model selectors`) and `e0a11f4` (`feat(session): make long-running agent turns resilient to failures`) | Subsequent relevant changes. The presentation defects must not be attributed to the resilience patch; any additional regression remains an open question. |
| `packages/app/src/session/timeline/message-timeline.tsx` | `workingText()` correctly formats telemetry, but render visibility remains gated by `live() && showWorking()`. `showWorking` returns false when a streaming assistant message has non-empty visible text, explaining the verified disappearance. |
| `packages/app/src/session/timeline/controller.tsx` | Telemetry signal and `server.connected` / `session.telemetry` subscriptions live inside the timeline controller, coupling state lifetime to the timeline. |
| `packages/app/src/session/timeline/telemetry.ts` | Reducer indexed by AssistantMessage; rejects mismatched attempt identity/sequence; preserves start measurements and attempt-qualified generation state; enforces monotonic lifecycle state; preserves completed measurements; clears measurements on discard while retaining the ordering tombstone; resets for connection epoch. |
| `packages/session-ui/src/timeline/session-timeline-row.tsx` | Independent `generationRates()` calculation and permanent `data-component="session-generation-rate"` element. |
| `packages/session-ui/src/timeline-next/row.tsx` | New timeline status label uses `session.timeline.status.*` and does not consume the conventional timeline's telemetry label. |
| `packages/session-ui/src/message/message-content.tsx` | Current response metadata speed is derived independently from `turnTokensPerSecond` and rendered in `data-slot="text-part-meta-speed"`. The feature replaces that value with the owning attempt's request-local final rate and does not display turn-level throughput. |
| `packages/session-ui/src/timeline/generation-telemetry.ts` | Shared prefill percentage, rate formatting, approximate marker, live-value formatting, and final-rate selection after remediation. Target selection is retired with the permanent row. |
| `packages/app/src/composer/editor/editor.tsx` | Existing `h-11` control bar; scrollable `data-slot="composer-controls"`; non-scrolling `data-slot="composer-actions"`; primary/fallback model and variant controls; Send/Stop and alternate delivery; separate `ComposerEditorTouchBar`. |
| `packages/schema/src/session-event.ts` | Normalized ephemeral `session.telemetry` event and measurement schema: start, prefill, decode, complete, discard; prefill processed/total; decode tokensPerSecond, source, approximate. The narrow remediation adds optional `generationState` (`awaiting-output`, `output-started`, `stream-ended`) to this same event. |
| `packages/ai/src/telemetry/splash.ts` | Request-local `prompt_progress`; non-monotonic rejection; bounded prefill publication; terminal `timings.predicted_per_second` emitted only on successful finalization. No continuous native live decode is established. |
| `packages/core/src/session/runner/telemetry.ts` | Generic estimator covers text, reasoning, and tool-input deltas; character-based estimation; `DECODE_THROTTLE_MS = 250`; `MIN_INTERVAL_MS = 50`. |
| `packages/core/src/session/runner/step.ts` | Native-versus-estimated arbitration; native decode suppresses estimates; prefill does not establish decode authority; finalize before complete; discard on unsuccessful attempts. Planned remediation adds the attempt-local `generationState`, an output-started boundary, and a stream-ended boundary before tool settlement, without moving terminal finalization or awaiting telemetry publication. |
| `packages/core/src/session/runner/publish-llm-event.ts` | `beginsOutput(event)` is the existing first-output predicate used by the durable first-token fact. The plan reuses/export this exact predicate for the ephemeral output-started boundary; it does not duplicate or broaden event classification. |
| `packages/util/src/session-turn.ts` | EQ-1 is resolved: `tokensPerSecond` aggregates `output + reasoning` across assistant steps and divides by summed `streamed - firstToken` decode intervals. It is turn-level throughput, not request-local decode rate, and is excluded from response metadata. |

## Constitutional Interpretation and Conflict Report

Constitution XIX states:

> The normalized telemetry path in the session timeline MUST remain the presentation contract. Provider support SHOULD enrich that path; provider-specific presentation is permitted only when a metric has semantics that cannot be represented honestly in the shared model.

### Compliance analysis

The feature preserves the operative requirement of XIX:

- The normalized `session.telemetry` path remains the sole presentation contract.
- The composer, the optional conventional inline presentation, and both timelines consume the same authoritative normalized state.
- No provider-specific presentation pipeline, second store, or provider-specific metric semantics are introduced.
- Provider support still enriches the shared normalized path only.
- The composer becomes the primary visual surface, but the existing conventional inline presentation remains available as an optional secondary presentation with unchanged visibility.

The feature does not amend, weaken, or bypass the constitution. It does not introduce a second authoritative presentation store. The conventional timeline remains a consumer and retains its existing inline telemetry; the New timeline remains a consumer without inline telemetry.

### Adopted interpretation (2026-11-28)

The project adopted the presentation-domain reading of XIX in the 2026-11-28 clarification session:

- The normalized attempt-scoped telemetry path is the authoritative presentation contract; the sentence is not a restriction on the primary visual location.
- The composer is the primary live telemetry surface.
- Existing conventional inline telemetry remains an optional secondary presentation wherever it fits naturally, so the timeline still presents the normalized path.
- All presentation surfaces consume the same authoritative measurement state without independent calculations, duplicated state, or provider-specific UI pipelines.
- No constitutional amendment or exception is required.

The exclusive-primary reading was considered and rejected for this feature. If a future governance review adopts that reading, this feature would need reconsideration; under the adopted interpretation there is no conflict and no amendment.

### Principle mapping

| Principle | Preservation evidence |
|---|---|
| XIII. Attempt-Scoped Telemetry Lifecycle | FR-014, FR-016, FR-017, FR-020, FR-021, FR-042, FR-046, FR-053 preserve the single attempt lifecycle, one normalized event path, and attempt-qualified generation state. |
| XIV. Correct Attribution Over Metric Availability | FR-020, FR-028, FR-030, FR-050, FR-053, FR-054 and NR-009 through NR-011, NR-032 preserve attribution and omission over availability; missing lifecycle state fails closed. |
| XV. Provider-Native Provenance and Metric Arbitration | FR-009, FR-025 through FR-027, FR-034, FR-042 preserve provenance, native precedence, approximate marking, and non-combination. |
| XVI. Telemetry Is Observational and Must Never Break Generation | FR-043, FR-047 and NR-022 through NR-027 preserve observational behavior and bounded cleanup. |
| XVII. Provider Compatibility and Additive Telemetry Support | FR-041, FR-044, FR-053 preserve MLX, Splash opt-in, fallback estimation, and provider behavior; the lifecycle field is additive to the existing normalized path. |
| XVIII. Streaming Before Polling | FR-043, FR-053 prohibit new polling and require use of existing stream-carried measurements and the existing first-output predicate. |
| XIX. Telemetry Presentation Stability and Bounded Overhead | FR-001, FR-013, FR-017 through FR-019, FR-046, FR-053 preserve one normalized contract and bounded presentation under the adopted presentation-domain interpretation. |
| XX. Telemetry-Specific Regression Coverage | FR-048, FR-053, FR-054, SC-021, SC-027, SC-028 require preservation of existing assertions, producer lifecycle coverage, legacy fail-closed coverage, and deterministic regression coverage. |

**Conclusion**: The presentation-domain interpretation was explicitly adopted on 2026-11-28. The narrow lifecycle extension is additive to the same normalized ephemeral path and does not introduce a second store, projector, or event type. No constitutional amendment or exception is proposed, no principle is waived, and no blocking conflict remains. Implementation validation of the lifecycle contract is still required; this specification does not claim that a new Analyze run has passed. The exclusive-primary reading was considered and rejected for this feature.

## Specification Quality Checklist

The specification quality checklist is maintained separately at `specs/014-composer-generation-telemetry/checklists/requirements.md`, as required by Spec Kit conventions. It validates this document before planning and must not be embedded as requirements.
