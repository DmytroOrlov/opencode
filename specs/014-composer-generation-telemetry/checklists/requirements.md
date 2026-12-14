# Specification Quality Checklist: Always-Visible Composer Generation Telemetry and Consistent Final Generation Rate

**Purpose**: Validate specification completeness and quality before proceeding to planning
**Created**: 2026-11-28
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details beyond the authorized ephemeral lifecycle contract and existing observable contract markers
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic (no implementation details)
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details beyond the authorized lifecycle contract leak into specification

## Notes

### Validation result

**Specification-quality gates pass for document completeness after the 2026-11-28 post-Analyze remediation. This is not an Analyze pass, not a producer/selector/consumer implementation validation, and not a declaration of implementation readiness.**

The specification contains 5 prioritized user stories, 54 functional requirements, 33 independently testable negative requirements, 28 measurable success criteria, 64 numbered acceptance scenarios, deterministic Fixtures A through G, and a legacy fail-closed case. No clarification markers, placeholder sections, or unstated product assumptions remain.

The approved remediation removes `admittedAt`, `retry.at`, projected AssistantMessage timestamp matching, and event-ID ordering from live selection. It adds one optional, monotonic `generationState` (`awaiting-output | output-started | stream-ended`) to the existing ephemeral `session.telemetry` snapshot. The field is additive; no durable Step schema, event type, second projector, polling, inference request, tool/retry change, or persistent history is introduced.

### Content-quality evidence

- Product intent states the user-selected composer surface, the one-slot prefill/decode model, the visibility rule, the removal of the permanent transcript row, and the final-metadata requirement without selecting a component architecture.
- Requirements describe observable behavior, semantic guarantees, and acceptance conditions. Verified source paths and the `generationState` producer contract appear in Source Traceability and the narrow FR-041/FR-053 exception so the attribution defect is traceable.
- **Rendered UI Constraints** records measured story geometry and a labelled conceptual telemetry chip used only to test fit. It is evidence for placement, not a commitment to a component, width, or styling.
- `session-generation-rate`, `session.telemetry`, `generationState`, and `data-slot` references identify existing contract or acceptance markers that the feature must remove, preserve, or add. They are not new presentation abstractions.
- No new public API endpoint, durable schema, database field, event type, or persistence layer is proposed. The only schema addition is the optional ephemeral lifecycle field on the existing `session.telemetry` event; generated client types follow from that schema.
- Generated-client validation for this intentional uncommitted schema change runs the established generator twice, verifies the optional `generationState` union, inspects scope/drift, and compares the generated file set and content hashes. The ordinary clean-index `check:generated` command is only valid when its preconditions are satisfied; files are not staged or committed merely to make it pass.

### Requirement coverage evidence

- FR-001 through FR-013 (composer slot, prefill, decode, visibility, continuity, cleanup, bounded updates) map to US1, US2, SC-001 through SC-006, SC-011, SC-012, and SC-020.
- FR-014 through FR-022 (admission, active-attempt selection, generation-versus-waiting, isolation, cancellation, epoch reset, timeline lifetime) map to US2, US4, Fixtures C through E, SC-008 through SC-013, and SC-024.
- FR-023 through FR-034, FR-050 through FR-052 (removed row, request-local-only final metadata, native preference, estimates, multi-attempt semantics, reload, tool-only omission, formatting, optional live Working and completed header presentations, buffered start measurements) map to US3, Fixture B, SC-006, SC-007, SC-016 through SC-018, SC-021 through SC-023.
- FR-035 through FR-040 (status preservation, composer controls, responsive and touch layouts, accessibility, height stability, RTL) map to US5, SC-014, SC-015, SC-025.
- FR-041 through FR-049 (narrow backend exception, arbitration, observational safety, provider compatibility, both timelines, one normalized contract, bounded cleanup, tests, no new controls) map to SC-005, SC-010, SC-019, SC-020, SC-021, SC-025, SC-026.
- FR-053 and FR-054 (attempt-qualified generation state; legacy fail-closed behavior) map to SC-027 and SC-028 and the producer/schema/selector task block T023–T026 and T002–T004.
- NR-001 through NR-033 are independently testable through Fixtures A through G, the legacy case, and the invalid-data, isolation, layout, lifecycle, and inference-isolation scenarios. Fixture F covers the real prefill-to-first-TPS gap. Fixture G covers same-message retry admission and generation-state boundaries. The legacy case covers missing `generationState`.
- Constrained-field citations are explicit in the task map: `AttemptTelemetryState.*` in T002/T023/T024/T025, `LiveTelemetry.*` in T003/T004, `Measurement.*` (including `source`, `approximate`, and validation fields) in T009/T023, `TimelineTelemetry.*` in T013, `FinalRateCandidate.*` in T014/T015/T016/T018, `TelemetryOwner.*` in T005, `SessionModelTelemetry.*` in T006, and `ComposerTelemetry.live` in T010–T012. Optional-header/hover coverage is folded into T018.

### Ambiguity and evidence handling

- There are zero `[NEEDS CLARIFICATION]` markers. The composer surface, shared slot, visibility rule, row removal, final metadata, dual-timeline support, and preserved telemetry contracts are established user decisions.
- EQ-1 and EQ-7 are resolved. `SessionTurn.tokensPerSecond` is a turn aggregate over assistant-step decode intervals and is distinct from request-local decode rate; TTFT exclusion is conditional on `time.firstToken`. Multi-attempt final ownership is the latest successfully completed represented request, never an average; ambiguous attribution omits the rate; a selected successful request with missing telemetry omits rather than borrows.
- EQ-5 is resolved by the revised owner design: `useSessionModel` owns the state, identity-keyed reset, cache gating, identity subscription-scope token, and ordered connection-reset boundary. `server.connected` clears state while the current telemetry subscription remains active; an epoch-capturing callback is renewed if used. Implementation validation remains.
- EQ-6 is resolved by the revised plan through the additive ephemeral `generationState`; it is not resolved by timestamps, retry deadlines, message-error timing, or event-ID order. Producer and selector validation remain.
- EQ-2 and EQ-3 remain separate real-provider evidence activities. They do not block the authorized deterministic presentation/lifecycle correction; they block speculative measurement/timing corrections and any claim that the historical 48.0/46.9 frame has been reproduced. EQ-4 remains deferred with justification and a real Splash smoke item. No evidence item is marked resolved by assumption.
- The `context 100%` transition is no longer deferred: accepted 100% remains visible while `awaiting-output`, then is removed at `output-started` without a valid rate or at `stream-ended`.
- Compaction telemetry is allowed only when an actual attributable foreground physical generation already supplies applicable measurements through the existing normalized path. No compaction collector or new inference request is added.
- The optional existing `Used N Thought` header is a preferred **completed-generation** secondary presentation only when attribution is reliable and integration is small; it may retain the final rate after live telemetry ends, agrees with hover metadata for the same request, and is not overwritten by an active composer rate. Otherwise the exact omission reason must be recorded. It adds no header, row, or vertical space.

### Scope and compatibility evidence

- In-scope and out-of-scope lists bound the change to presentation, shared session-scoped state consumption, final metadata semantics, one optional ephemeral lifecycle field, generated client types, and deterministic coverage.
- The compatibility section names every referenced specification and the retained contract for `002`, `004`, `006`, `007`, `009`, `010`, `012`, and the constitution.
- The intentional behavior changes are explicit in IC-1 through IC-10, including composer-primary placement, row removal, turn-level throughput exclusion, and the attempt-qualified lifecycle state.
- The narrow backend exception is recorded in FR-041/FR-053 and does not authorize durable Step schema/projector changes, provider adapters, measurement algorithms, new event types, polling, inference requests, tool execution, retry policy, or persistent history.

### Constitutional note

- Constitution XIX is preserved under the presentation-domain interpretation explicitly adopted on 2026-11-28: the normalized attempt-scoped path remains the sole presentation contract, and the composer, optional inline presentation, and both timelines consume it. No provider-specific pipeline or second store is introduced. No amendment, exception, or waiver is proposed.
- Principles XIII, XIV, IV, and X are addressed by removing timestamp/retry/event-ID attribution and adding an attempt-qualified monotonic lifecycle field on the same normalized snapshot.
- The exclusive-primary reading was considered and rejected for this feature. This checklist does not reopen it.

### Final validation

Revalidated for artifact consistency after the post-Analyze remediation. FR-001 through FR-054, NR-001 through NR-033, and SC-001 through SC-028 are continuous and unique; no clarification markers, placeholders, or duplicate requirement identifiers remain; every negative requirement has a corresponding fixture, edge case, success criterion, or explicit producer/selector test obligation. The reconciliation corrected the attribution model, owner scope, final-rate ownership, formatter responsibility, task dependencies, validation commands, Fixture E, bounded updates, cancellation, reload, header integration, and wording.

This checklist records specification quality only. It does **not** declare a new Analyze pass, does not mark implementation tasks complete, and does not claim implementation readiness. The mandatory pre-implementation Analyze and independent post-implementation convergence gates remain in force.

### Next gate

Planning artifacts have been corrected in `plan.md`, `research.md`, `data-model.md`, and `quickstart.md`; `tasks.md` has been reconciled. T023–T026 cover the narrow schema/producer/client lifecycle extension; Boundary C remains mandatory. A fresh `/speckit.analyze` and implementation-time producer/selector/owner/consumer validation are still required before completion.
