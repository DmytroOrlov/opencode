# Phase 1 Data Model: Composer Generation Telemetry

**Feature**: `specs/014-composer-generation-telemetry`
**Date**: 2026-11-28 (post-Analyze remediation)

## Model scope

This is an ephemeral presentation model over the existing normalized `session.telemetry` event. It does not add persistence, durable session fields, a second reducer, a second subscription, or a second measurement pipeline.

The only wire/schema addition is one optional, attempt-local lifecycle field on the existing ephemeral telemetry snapshot: `generationState`. It is additive; existing payloads without it remain decodable. It is independent of measurement provenance and terminal settlement.

## Canonical entities

### AttemptTelemetryState

The pure reducer state, keyed by AssistantMessage identity.

```ts
type GenerationState = "awaiting-output" | "output-started" | "stream-ended"

type AttemptTelemetryState = {
  assistantMessageID: string
  attemptID: string
  attemptSequence: number
  phase: "start" | "prefill" | "decode" | "complete" | "discard"
  generationState?: GenerationState
  measurements: readonly Measurement[]
}
```

| Field | Type / constraint | Meaning |
|---|---|---|
| `assistantMessageID` | map key; AssistantMessage identity | Owning AssistantMessage |
| `attemptID` | event ID allocated by `claimAttempt()` | Physical attempt identity |
| `attemptSequence` | positive integer, process-local admission order | Rejects delayed starts and superseded attempts |
| `phase` | `start \| prefill \| decode \| complete \| discard` | Normalized attempt lifecycle phase |
| `generationState` | optional `awaiting-output \| output-started \| stream-ended` | Attempt-qualified generation boundary; monotonic within one attempt |
| `measurements` | ordered normalized measurements | Accepted prefill progress and/or decode rate; a `start` snapshot preserves buffered measurements |

**Reducer rules**:

- A `start` snapshot is accepted only when it is for the current session and its `attemptSequence` is greater than the stored sequence for that AssistantMessage. It replaces the attempt identity and stores `event.measurements`; it does **not** force an empty array. This preserves measurements buffered before the dispatch claim.
- A `start` snapshot records `event.generationState` when present. Absence means lifecycle applicability is not established for that snapshot; it must not be replaced by an inferred timestamp or message fact.
- Subsequent snapshots must match both `attemptID` and `attemptSequence`. Mismatches are ignored.
- `generationState` is monotonic for one attempt: `awaiting-output` → `output-started` → `stream-ended`. A later snapshot must not regress a stored state. If the incoming snapshot omits the state, the stored state is retained for that same attempt.
- A `complete` snapshot retains measurements and the established generation state for final metadata.
- A `discard` snapshot clears measurements but retains the attempt identity/sequence tombstone so an older terminal event cannot revive the attempt.
- An older attempt's terminal event cannot terminate or mutate a newer attempt.
- Connection-epoch reset and session-identity reset produce empty state.

Source: `packages/app/src/session/timeline/telemetry.ts` (pure reducer).

### GenerationState

One optional, additive field on the existing ephemeral `session.telemetry` event:

```ts
generationState: Schema.Literals([
  "awaiting-output",
  "output-started",
  "stream-ended",
]).pipe(optional)
```

Semantics:

- `awaiting-output`: the admitted request has not reached the existing first-output boundary.
- `output-started`: the existing `beginsOutput(event)` boundary has been observed.
- `stream-ended`: the provider stream has ended; final attempt settlement may still be pending.

The producer supplies the field on every telemetry snapshot. It is monotonic within one physical attempt. Boundary-only snapshots may use the existing nonterminal `decode` phase even when no valid TPS sample exists. `phase === "decode"` therefore does **not** assert a valid decode-rate measurement.

Schema optionality preserves decoding of existing payloads. If an older producer omits the field, no attempt-qualified lifecycle fact may be invented. Completed telemetry remains usable for final metadata; strict live presentation fails closed because lifecycle applicability is not established.

### Measurement

Existing union:

- `prefill-progress`: `processed`, `total`, `source` (`provider-native`/`estimated`), `approximate`
- `decode-rate`: `tokensPerSecond`, `source` (`provider-native`/`estimated`), `approximate`

Validation:

- Prefill requires finite non-negative `processed`, finite positive `total`, and `processed <= total`.
- Decode requires finite, strictly positive `tokensPerSecond`.
- A provider-native measurement with `approximate: true` remains approximate.
- Invalid measurements are omitted, never zero.
- Prefill never establishes decode authority.

### LiveTelemetry

The presentation-only live view. It is derived from the highest admitted attempt in the current session owner, not from projected AssistantMessage timestamps.

```ts
type LiveTelemetry = {
  assistantMessageID: string
  attemptID: string
  attemptSequence: number
  phase: "start" | "prefill" | "decode"
  generationState: GenerationState
  measurement: Measurement
}
```

Rules, in normative order:

1. Select the highest `attemptSequence` across the current session owner's attempt state.
2. Require the attempt's `phase` to be nonterminal (`start`, `prefill`, or `decode`).
3. Require an established `generationState`. If it is absent, return `undefined`; do not infer it.
4. If `generationState === "stream-ended"`, return `undefined`.
5. If a valid applicable decode-rate exists in the snapshot, return it. A valid decode rate always wins over prefill, including when the same snapshot contains both measurements and when a later prefill snapshot follows an accepted decode.
6. If `generationState === "output-started"`, return `undefined` when no valid decode rate exists. This is the output-start/prefill gap. A snapshot with `phase === "decode"` and no valid rate is also the gap.
7. Otherwise, return the latest valid prefill-progress measurement. An accepted `context 100%` observation remains visible while the attempt is still `awaiting-output`; it is not hidden merely because it reached 100%.
8. If none exists, return `undefined`.

Never fall back to a lower `attemptSequence`. Never use `retry.at`, message-error timing, envelope `created`, or event-ID lexicographic order as a lifecycle boundary.

### FinalRateCandidate

Final metadata is not a general turn selector. Both existing renderers own a concrete text part and message.

```ts
type FinalRateCandidate = {
  id: string
  error: boolean
  completed: boolean
  finish?: string
  telemetry?: TimelineTelemetry
  order: number
}
```

`completed` comes from the represented AssistantMessage completion fact. It is **not** equivalent to the runner's stricter successful-settlement gate. Retained telemetry `phase === "complete"` remains necessary to display an authoritative final measurement.

Rules:

- **Ordinary single footer**: use the footer's existing owning `ref().messageID`. Require the owning AssistantMessage and no relevant error. Look up that exact message's telemetry. Require `phase === "complete"` and a valid attributable decode rate. Otherwise omit the speed. Do not select the turn's last assistant merely because it is last.
- **Genuine existing multi-request group**: build candidate order from the existing group references and projection message order; dedupe by `id`. Do not infer order from measurements.
- Exclude explicitly failed or discarded candidates (`error`, telemetry `discard`). Exclude demonstrably incomplete candidates (no completion fact).
- Do **not** require telemetry availability to keep a candidate in consideration. A successfully completed represented request without retained telemetry must remain a candidate.
- Select the latest successfully completed represented request before looking up its rate.
- If the selected request lacks its own retained `complete` telemetry or a valid decode rate, omit. Do not borrow an older successful request's rate.
- If success or relative order cannot be established, omit. Missing telemetry is attribution uncertainty, not evidence of failure.
- An unrelated later tool-only request is not a represented text-footer candidate.
- Never average attempts or substitute turn-level throughput.
- The optional existing `Used N Thought` header is a **completed-generation** presentation. When present and small to integrate, it uses the same selected attempt/final measurement as the footer, may retain that final rate after live telemetry ends, and adds no header, row, or vertical space. It must agree with hover metadata when both represent the same request. Different represented requests may legitimately have different rates. An active composer rate for another request must not overwrite an earlier completed header’s final rate.
- Live and completed presentation lifecycles are distinct: the composer and conventional Working label are live; hover metadata and the optional header are completed. A transition from a live estimate to the final native rate for the same attempt is an expected provenance change. A completed rate is not revived as live.

### Composer live slot

Presentation state:

| Field | Meaning |
|---|---|
| rendered | Only when the normal composer is rendered |
| value | `context N%` or formatted `tok/s` from `LiveTelemetry` |
| placement | Desktop actions before submit; touch model-controls row outside scrollable content |
| presence | Absent when `LiveTelemetry` is undefined; no placeholder or reserved width |
| accessibility | Plain accessible text; no focus capture or hover-only requirement |

### State transitions

```text
start / awaiting-output
  -> prefill / awaiting-output (any accepted progressive observations)
  -> decode / output-started (boundary may carry no valid TPS)
  -> decode / stream-ended (boundary; provider stream ended)
  -> complete (successful settlement; retains measurements)
  -> discard (clears measurements; retains ordering tombstone)

connection epoch reset -> empty state
session switch / owner disposal -> empty state
```

The generation state owns live presentation boundaries:

- `stream-ended` ends live presentation even if `complete`/`discard` has not arrived.
- `complete`/`discard` remains the final-metadata authority.
- A late terminal native measurement after `stream-ended` updates completed data but never live data.
- Exceptional paths that do not reach the ordinary stream-end boundary still suppress live presentation through `complete`/`discard` terminal handling.

## Consumer interfaces

### Session model owner

```ts
type TelemetryOwner = {
  sessionID: Accessor<string | undefined>
  sessionKey: Accessor<string>
  events: Pick<OpenCodeEventStream, "on">
  location?: Accessor<string | undefined>
}

createTelemetryOwner(input: TelemetryOwner): {
  live: Accessor<LiveTelemetry | undefined>
  attempt: (assistantMessageID: string) => AttemptTelemetryState | undefined
  dispose: () => void
}
```

| Field | Type / constraint | Meaning |
|---|---|---|
| `TelemetryOwner.sessionID` | reactive current session ID | Filters telemetry; reads require a match |
| `TelemetryOwner.sessionKey` | reactive identity key (server/directory/session) | Keys reset and read isolation |
| `TelemetryOwner.events` | existing server event stream `on` interface | One telemetry subscription and `server.connected` observation |
| `TelemetryOwner.location` | optional reactive directory/location | Filters location-scoped telemetry where the event source provides it |

The owner internally holds an identity subscription-scope token and connection-reset state. They are invariants, not public inputs. Every callback verifies its captured identity token before writing; the connection epoch is a reset boundary, not a permanent callback gate.

`telemetry` on `SessionModel`:

```ts
type SessionModelTelemetry = {
  live: Accessor<LiveTelemetry | undefined>
  attempt: (assistantMessageID: string) => AttemptTelemetryState | undefined
}
```

| Field | Type / constraint | Meaning |
|---|---|---|
| `SessionModelTelemetry.live` | accessor; `undefined` when no attributable live attempt | Single active-attempt selector |
| `SessionModelTelemetry.attempt` | lookup by AssistantMessage identity | Session-qualified completed/live attempt state for renderers |

- `live` is the single active-attempt selector.
- `attempt` is the session-qualified completed/live lookup for row renderers.
- The owner is created once by `useSessionModel()`; it is not re-created by timeline remounts.
- The owner records the current session identity key (server/directory/session) with its state.
- On identity change, reset state to empty for the new identity before subscribing; reads ignore state whose stored identity does not match.
- Filter telemetry by the current `sessionID` and, where the event source provides it, the current directory/location.
- `server.connected` remains observable even though it is not a location-specific telemetry event; it resets the current identity's state and advances the connection epoch.
- The owner holds an **identity subscription-scope token**. Every callback verifies its captured token before writing; a callback captured during session A must not write into a newly selected A after A→B→A.
- The **connection epoch** is an ordered reset boundary, not a permanent callback gate. The `server.connected` listener stays on the server-wide event stream, clears the current identity's ephemeral state, and advances the epoch. If a telemetry callback captures the epoch, the owner must renew/resubscribe it when the epoch advances; otherwise the telemetry subscription remains active across the reset. No per-event transport epoch is invented.
- The location-scoped event stream may filter by directory, but `server.connected` must remain observable on the server-wide stream. The owner uses one authoritative telemetry subscription and one connection-reset subscription, not a second transport.
- Owner disposal unsubscribes listeners and drops state. Do not rely on component disposal for session switching.
- No AssistantMessage history accessor is required for live selection; generation state is carried by the same attempt-scoped snapshot.

### Timeline source

Extend `TimelineSessionSource` with:

```ts
telemetry: SessionModel["telemetry"]
```

- `createTimelineController` no longer creates a signal or subscriptions.
- Its `data.telemetry` is `input.session.telemetry.attempt`, and `data.liveTelemetry` is `input.session.telemetry.live`.
- The conventional inline `workingText` may use the same selector only when the live attempt matches its active message; it keeps its existing `showWorking()` predicate.
- The New timeline status lane remains unchanged.

Shared session-ui attempt view:

```ts
type TimelineTelemetry = {
  attemptID: string
  attemptSequence: number
  phase: "start" | "prefill" | "decode" | "complete" | "discard"
  measurements: readonly Measurement[]
}
```

Final selection uses `phase` and `measurements`; live presentation stays in the app owner. `TimelineTelemetry` remains free of app-specific owner types.

### Timeline cache

`createTimelineCache` passes a gated lookup that preserves live access for the active cached view:

```ts
telemetry: {
  live: () => (active() ? session.telemetry.live() : undefined),
  attempt: (id) => (active() ? session.telemetry.attempt(id) : undefined),
}
```

- An active cached conventional timeline receives the same live value as the composer.
- An inactive cached timeline cannot read the current session's measurement.
- Timeline visibility changes do not reset the common composer owner.
- Completed metadata in an inactive cached view may be absent; session-switch loss is accepted.
- No inactive-session retention or replay is added.

### Composer

```ts
type ComposerTelemetry = {
  live: Accessor<LiveTelemetry | undefined>
}
```

Passed through:

```text
SessionScreen
  -> ActiveSessionComposerRegion
  -> Composer
  -> ComposerEditor
```

- `ComposerEditor` formats `LiveTelemetry.measurement` with the shared formatter.
- The separate `ComposerEditorTouchBar` is not modified.

### Final metadata

Replace the affected `turnTokensPerSecond?: number` input with:

```ts
finalGenerationRate?: Extract<Measurement, { metric: "decode-rate" }>
```

Flows through:

```text
session-timeline-row.tsx / timeline-next/row.tsx
  -> SessionAssistantContent / timeline-next AssistantContent
  -> AssistantTextContent
```

- `AssistantTextContent` formats with `formatGenerationRate(...)` and keeps `data-slot="text-part-meta-speed"`.
- Both row renderers use one shared `selectFinalGenerationRate` helper.
- The old `session-generation-rate` JSX and its target-selection path are removed.
- The touch CSS remains `display: none` for speed.

## Invariants

- One authoritative ephemeral owner per active session model.
- One normalized event path and one reducer.
- No second store, subscription, estimator, provider pipeline, persistence, or replay.
- A stale or lower-sequence attempt cannot become live.
- A stream-ended attempt cannot become live again on a late terminal measurement.
- A final footer rate cannot come from an older represented request when the latest represented request has no valid rate.
- `phase === "decode"` does not imply a valid TPS sample.
- Missing `generationState` never produces a live value; completed final telemetry remains usable.
- The composer slot is absent, not zero-valued, when no applicable measurement exists.
- No reserved idle width, row, or dock is introduced.
