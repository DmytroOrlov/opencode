# Data Model: Migration-Friendly Fork (017)

No new persisted data model. This feature introduces no schema, event, wire format, generated-client or storage change (FR-050, SC-011). The entities below are transient, in-memory observations and derived facts over existing state. Field definitions that already exist in code are summarized only where ownership or derivation changes.

## Entities

### RecoveryObservation (new, transient — Config owner)

Produced once per recovery resolution by `ConfigFallback.observeRuntime` in `packages/core/src/config/fallback.ts`; consumed by the session runner. Not persisted, not an event, not a service.

| Field | Type / meaning | Constraint |
| --- | --- | --- |
| `selection` | `ConfigModel.Selection` or `null` — effective fallback selection (staged value, committed value, legacy default for absent, or explicit `null` = disabled) | Shallow copy taken at observation time; later intent changes never mutate it |
| `isCurrent` | `Effect<boolean>` — re-executes against the fallback intent owner on every execution | Must consult the intent owner each run; capturing a boolean at construction is a defect (fails suspended-preparation witnesses). Committed tier also compares `committedRevision()`; staged choice requires same revision + same value (model key + variant); cleared staging makes a staged choice stale even though its revision may be retained |
| `preparationKey` | `string` — `JSON.stringify([revision, tier-tuple])`; tier tuple is `["committed", committedRevision]`, `["staged-disabled"]`, or `["staged", modelKey, variant ?? null]` | Stable while the observation is unchanged; changes with revision (including identical selection), tier or variant. Key equality must not be conflated with served-model identity |

Lifetime: from recovery resolution until the pending send is accepted or superseded. Retained even when no fallback candidate is eligible (null/unresolvable/current-model/already-attempted) so a newer accepted intent can still supersede the pending original send.

### Candidate (runner-local, existing shape narrowed)

| Field | Type / meaning |
| --- | --- |
| `ref` | Served `Model.Ref` actually resolved for this generation (model + variant) — owned by recovery/context resolution, distinct from Config provenance |
| `observation` | The `RecoveryObservation` that justified choosing this candidate |

Runner preparation identity (not persisted, equality-only): `JSON.stringify([modelKey(ref), ref.variant ?? null, observation.preparationKey])`. Physical attempted-model identity remains `modelKey` alone in the turn-scoped `attempted` set; failed-preparation identity is the composite above in the transient `failedPreparations` set, cleared on accepted dispatch. Supersession by newer revision (identical selection included) or newer variant yields a different composite key and therefore reconsideration; unchanged observation yields the same key and termination without re-preparation.

### Publisher tool state (existing, unchanged) + derived predicate

Per-call state in `publish-llm-event.ts` keeps its current fields: `called`, `settled` (early duplicate-execution guard, committed synchronously), `resulted` (affirmative durable-result evidence, set only after the result event publishes), `terminal` (terminal failure published by execution or repair), `providerExecuted`, plus progress/input excerpts.

- **Derived fact (new)**: `allCalledToolsHaveResults() ≡ !∃ called tool with !resulted`. Uncalled partial input contributes nothing; provider-returned error results count (provider answered durably); synthetic repair (`terminal` without `resulted`) does not count.
- **Compatibility surface (retained)**: `ToolFacts` settlement counts remain available; the runner no longer reconstructs the predicate from them.
- **Independent veto (unchanged, runner-owned)**: joined tool-fiber failure (`tools.failure`) vetoes retry/fallback regardless of the publisher fact. The publisher fact alone never authorizes recovery.

### Attempt telemetry state (existing narrowed to one authority)

Per physical attempt in `step.ts`: `telemetryOpen`, `telemetryCompleted`, `generationState`, `prefill?`, `decode?` (`TelemetryMeasurement` with `source: "provider-native" | "estimated"`), serialized publication queue, claimed attempt identity/sequence.

- **Removed**: `providerDecodeAccepted` boolean.
- **Derived authority**: provider-native decode is accepted iff `decode?.source === "provider-native"` while `telemetryOpen`. Estimate suppression (telemetry observer and generic fallback `suppressed`) reads exactly this. `decode` is assigned synchronously on accepted observation and cleared only after observation closes (discard/finalize), preserving delayed-publication and late-callback isolation. No new measurement, event or persistence.

### Completed probe evidence + shared interpretation (existing facts, new composition)

Existing `ProbeResult`/`LocalService` facts from `service-probe.ts`: registration `info` (id/version/url/pid/password), `timedOut`, `observed`, usable `tlsCaMode`, decoded service state/compatibility. Both clients additionally hold the existing ensure-local timeout accumulator `{ info, count }`, scoped by full `sameOwner` identity (password included) and reset on `sameObservedRegistration` mismatch or non-timeout.

- **Derived tagged result (new, synchronous, Effect-free)**: stale observation (fresh reread does not match the registration the probe completed against) | policy refusal (typed, observed-only under a required mode) | current checked result. Absence shortcuts (absent registration / absent current in `discover`) stay outside the interpreter at the discover boundary.
- No registration format, credential flow, public option or lifecycle state is added; PTY preparation/completion, replacement, recruitment and termination rereads remain later owner checks.

### HTTP response-body path (existing, test-only — no model change)

Executor ordering is retained: timed response construction (`withBodyTimeouts`, finite chunk policy) precedes `statusError` consumption of the unsuccessful body. FR-054 adds no entity; its witness observes (a) pending-read arrival, (b) deadline firing, (c) bounded completion, (d) preserved HTTP status semantics.

## Ownership Relationships

| Fact | Sole owner after 017 | Consumer | Must not be reconstructed by consumer |
| --- | --- | --- | --- |
| Effective fallback selection + currency + preparation tier | Config fallback/intent owner (`observeRuntime`) | Session runner recovery | Provenance, staged/committed revision comparison, freshness branching |
| Served model/variant, eligibility, retry/backoff, dispatch credit | Session runner / attempt dispatch seam | — (terminal owners) | Config selection logic |
| Durable-result existence per called tool | Tool publisher (`allCalledToolsHaveResults`) | Runner recovery gate (with joined-fiber veto) | Settlement-count classification |
| Retry/fallback/continuation/cancellation/ambiguity decisions | Session runner (`step.ts`) | Runner loop | Publisher outcome categories |
| Accepted decode authority | Accepted `decode` measurement in attempt state | Estimate suppression, fallback estimator | Duplicate acceptance flag |
| Completed-probe interpretation (stale/refused/current) | `service-probe.ts` shared interpreter | Promise + Effect `discover`/`ensure` | Independent ordering of freshness, refusal, timeout accounting |
| Lifecycle effects + final rereads | Each runtime client / Desktop / PTY owners | — | Shared interpreter (no universal lifecycle authority) |
| Unsuccessful body timing | Native executor (`withBodyTimeouts` before `statusError`) | HTTP callers | Test watchdog or ad-hoc timers |

## State Transitions (existing lifecycles, unchanged)

- **Fallback observation**: current → stale (newer staged revision, tier change, commit-revision change, or staging cleared) — evaluated lazily per `isCurrent` execution; no subscription or stored transition.
- **Preparation**: resolved → superseded (discarded, zero credit) | dispatched (composite key consumed, `attempted` credited, failed set cleared) | failed-undispatched (composite key recorded until an accepted dispatch or a materially different observation).
- **Tool call**: called → settled (guard) → resulted (durable) | settled-without-result (repair makes `terminal` only) | unresolved; enrolled in `allCalledToolsHaveResults` from `called` until `resulted`.
- **Telemetry attempt**: preparing (unclaimed, publication buffered) → claimed/dispatched → completed (sealed measurements) | discarded (closed before clearing; late callbacks inert).
- **Managed probe interpretation**: completed → stale | refused | current; current may still be followed by ensure-local timeout accumulation or later-await invalidation, each rechecked at its owner.
