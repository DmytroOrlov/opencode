# Feature Specification: Migration-Friendly Fork — Contract-Preserving Architectural Simplification

**Feature Directory**: `specs/017-migration-friendly-fork`

**Feature Branch**: `dev-v2.4.2` (existing checkout; no branch-changing action taken)

**Created**: 2026-12-09

**Status**: Draft specification. Implementation is not authorized by this document.

**Input**: Operator-approved migration-friendly fork study: remove four identified reasoning burdens from the existing private fork — authoritative fallback observation, authoritative durable tool-result evidence, consistent managed-service observation and a single decode authority — without new user-visible functionality, without weakening any approved contract, and without claiming closure of residual release gate F04.

## Binding Simplification Decision D-017 — remove reasoning burdens without changing contracts

This is preventive, contract-preserving engineering under Constitution 3.0.0, Principle X. It is not a defect hunt, a product redesign, or an invitation to reopen unrelated architecture. The completed architectural investigation and the operator's independent source review are accepted inputs; this specification does not repeat discovery or select a different product direction. The original study and original skill draft are preserved in `research/astra-study.md` and `research/migration-friendly-fork/SKILL.md`; the operator's source-reviewed planning inputs are in `research/implementation-evidence.md`. Proposed code is not compiled or executed evidence.

Success is not a smaller diff, a renamed helper, a green aggregate test run, or a cleaner internal shape. Success is that a future maintainer or inexpensive coding agent no longer has to reconstruct a duplicated owner-specific rule, while every approved behavior remains observable at the boundary where it matters.

D-017 binds this specification, planning, task generation, implementation, review and final acceptance:

1. `specs/016-upstream-contract-preservation/maintenance/fork-contract.md`, `fork-keepers.md` and `fork-seams.md` remain the active maintenance authority. Their approved behavior, scope decisions, runtime applicability, known limitations and rejected product reductions are preserved. Previously accepted simplifications and rejected reductions are not reopened.
2. No new user-visible functionality, settings surface, event format, persistence fact, wire behavior or intentional behavioral change is authorized. Where this specification is silent, current observable behavior is the regression contract.
3. Opportunities 1, 2 and 4 are included in implementation scope at P1. Opportunity 3 is conditionally included at P2: planning must demonstrate that a shared interpretation genuinely simplifies both runtime implementations. If it would require additional modes, competing authority or more semantic coupling than it removes, the current implementation is retained and the evidence-backed disposition is recorded.
4. Removing a duplicated rule must remove the actual reasoning burden, not move the same branches into differently named helpers. A future consumer must be able to stop knowing the retired private protocol or reconstructed classification.
5. Genuinely independent authorities remain independent. The recovery owner retains served-model identity, eligibility, retry policy and physical dispatch; the managed-service runtimes retain runtime-specific cancellation, polling, lifecycle effects and final authority checks.
6. Deterministic behavioral evidence is mandatory. Preserve existing assertions and their count and strength for unaffected behavior; only the explicitly authorized, non-weakening Q1 replacements in FR-037 are permitted. A preventive refactoring is not a demonstrated existing defect and MUST NOT be justified by a fabricated baseline failure.
7. Residual release gate F04 remains OPEN. This feature neither closes it nor weakens the guarantees it protects.

## Clarifications

### Session 2026-12-09

- Q: Should feature 017 improve the PTY handshake URL assertions and composer reducer assertions by retaining them unchanged, adding portable behavioral counterparts, or replacing only the implementation-dependent assertions where equivalence or greater strength is demonstrated? → A: C — targeted replacement, operator-authorized. Only implementation-dependent assertions (serialized PTY handshake URL including query order; composer private phase/effect objects) may be replaced, and only where the behavioral replacement is demonstrably equivalent or stronger, including negative controls. Assertions that cannot meet that bar are retained. Exact contract surfaces (terminal event identities and ordering, versioned wire fields) are excluded.
- Q: Should feature 017 include Astra's portable witness for a stalled unsuccessful HTTP response body consumed inside the native executor, include it unconditionally, defer it, or include it only if no equally decisive witness exists? → A: C — include unless already covered. A targeted check applies a strict bar (promptly rejected status with pending body read, executor consumption begun, chunk deadline fired, bounded completion with correct status/error semantics); if any element is missing or the check is inconclusive, the narrow deterministic witness is included in feature 017 as test-only coverage preserving current production architecture. The historical pilot finding is not an established defect in current HEAD and must not be represented as one.
- Q: After qualifying feature 017, should the first migration experiment prioritize opportunity-1-only causal attribution, complete-feature aggregate reliability, or complete-feature testing followed by conditional opportunity-1 isolation? → A: C — complete feature first, then isolate opportunity 1 only if the result warrants further investigation. The two implementation slices and separately attributable changes are preserved under this option. The first comparison estimates aggregate effect only and establishes no individual causal contribution; any later opportunity-1 isolation is a follow-up evaluation and is not implementation acceptance.
- Q: When should the reviewed migration-friendly-fork skill become active — immediately after independent feature acceptance, experimentally on the next suitable feature, or only after evaluating its independent contribution? → A: A — adopt for ordinary fork development immediately after independent feature acceptance. Adoption does not wait for an independent-contribution evaluation. Under this option the first architecture-only migration comparison must still control skill exposure equally across both arms.

## Existing Authority and Preserved Decisions

The three active maintenance records below are authoritative within their respective responsibilities; they must not be regenerated wholesale, although applicable entries may be updated as required by FR-043:

- `specs/016-upstream-contract-preservation/maintenance/fork-contract.md` — stable behavior, hard invariants, approved scope and evidence limits.
- `specs/016-upstream-contract-preservation/maintenance/fork-keepers.md` — causal rejected-design record and decisive assertions.
- `specs/016-upstream-contract-preservation/maintenance/fork-seams.md` — current owners, APIs, runtime applicability and changed-seam review triggers.
Supporting evidence, not additional product authority: `specs/016-upstream-contract-preservation/audit/reviews/minimum-surface-followup-2026-12-01.md` — completed minimum-surface investigation. Its approved decisions are binding through the active maintenance Contract, not independently through the review.

Applicable keeper identities include:

| Keeper | Preserved obligation in this feature |
| --- | --- |
| `K-CFG-02` | Staged fallback intent remains visible before exclusive configuration admission; no circular wait; newer intent survives older cleanup. |
| `K-REC-01` | Recovery is independent of primary retry scheduling; dispatched generations are immutable; unknown effects are never replayed. |
| `K-REC-02` | Physical dispatch is credited only at the selected sender after the last awaited preparation; preparation identity stays separate from physical attempt identity. |
| `K-REC-03` | A settled tool fiber is not a durable result; unpublishable external action yields one execution, zero retry/fallback/durable success, one terminal failure and repair before step settlement. |
| `K-TLS-01` | Requested mode, public HTTPS success, process health and badges are not effective trust evidence. |
| `K-TLS-02` | The early managed-service probe is a lookup, not credential or readiness authority; replacement requires checked registration. |
| `K-TEL-01` | Telemetry belongs to one accepted physical attempt; stale attempts cannot publish into replacements; native timing is provisional. |
| `K-TEL-02` | MLX readiness is independent of inference; telemetry never gates or delays generation. |

## Opportunity Dispositions

| Opportunity | Priority | Disposition | Required proof |
| --- | --- | --- | --- |
| 1 — Authoritative fallback observation | P1 | Included | Config-owned observation supplies selection, currency and material difference; recovery consumes it without reconstructing provenance, revisions or freshness. |
| 2 — Authoritative durable tool-result evidence | P1 | Included | Publisher directly establishes whether every called tool has a durable result; runner consumes that fact without reconstructing settlement categories. |
| 3 — Consistent managed-service observation | P2 | Conditional | Planning implements sharing only if the same interpretation genuinely simplifies both Promise and Effect runtimes; otherwise the current implementations are retained and the evidence-backed disposition is recorded. |
| 4 — Single representation of decode authority | P1 | Included | Attempt retains one authoritative representation of accepted provider-native decode; observable arbitration and publication behavior are unchanged. |

## Terminology

- **Fallback observation** — the effective fallback selection established by the Config owner, together with the owner-provided facts needed to decide whether that same observation remains current and whether two observations are materially different for preparation purposes.
- **Preparation identity** — the identity of a resolved fallback selection as prepared but not necessarily dispatched. It is variant-sensitive and distinct from physical attempted-model identity.
- **Durable tool-result evidence** — the publisher-established fact that every called tool has a durably recorded result available for continuation without re-executing the tool, rather than a settlement count or a synthetic terminal repair. This fact alone does not authorize retry or fallback.
- **Decode authority** — the accepted provider-native decode measurement for one physical attempt while that attempt's observation remains open.
- **Completed probe evidence** — the identity, policy, response-state and timeout facts from one completed managed-service probe, interpreted together with the registration that was current across the probe.
- **Evidence disposition** — the recorded outcome of an opportunity or validation obligation: implemented, retained with evidence, or unresolved with a bounded limitation.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Recovery consumes Config-owned fallback observations (Priority: P1)

As a fork maintainer, a recovery decision uses one authoritative observation of effective fallback selection, so replacing or refactoring the session runner no longer requires reconstructing Config provenance, staged and committed revisions, freshness rules or failed-preparation identity semantics.

**Why this priority**: Recovery currently interprets the Config owner's private freshness protocol. A future runner replacement can silently send a superseded fallback, skip a newer valid fallback, or credit a preparation that never reached the provider.

**Independent Test**: Drive prepared fallback generations through suspended preparation, newer staged and committed revisions, identical-selection revisions, variant changes, explicit staged disablement, no-eligible-fallback decisions, accepted sends and cancellation/handoff boundaries. Record actual physical sends, attempt credit, served model and variant, preparation counts and configuration reads.

**Acceptance Scenarios**:

1. **Given** a recovery observation selected an eligible fallback and preparation is suspended, **when** a newer revision makes that observation stale before physical send, **then** the prepared generation is discarded, no stale physical send occurs, and no physical-attempt credit is recorded for the discarded preparation.
2. **Given** an earlier recovery decision observed no eligible fallback, **when** a newer valid fallback becomes effective before the original request's send is accepted, **then** the subsequently accepted request uses the newer fallback's model and variant rather than ignoring it.
3. **Given** a request has been physically accepted, **when** configuration or fallback intent changes afterward, **then** the accepted request retains its original attribution and is not retargeted.
4. **Given** a failed preparation for a fallback identity, **when** a newer variant or a newer revision with an identical selection becomes effective, **then** the identity is eligible for reconsideration. In each failed-preparation witness, observe exactly two preparations, the exact second failure, only one primary physical request, zero fallback executions, and one physical attempt with its corresponding telemetry. An unchanged failed observation terminates without repeated preparation.
5. **Given** freshness is rechecked at a consequential preparation or physical-send boundary, **when** the check runs, **then** it consults the Config-owned observation tokens rather than rereading protected configuration, and it adds no protected configuration read.
6. **Given** staged selection, explicit staged disablement, committed configuration, absent configuration with the legacy default, staging during a protected committed read, or supersession by a newer revision including an identical selection, **when** recovery resolves and rechecks intent, **then** the existing approved outcome is preserved.
7. **Given** sibling-host staging, a queued configuration writer being cancelled, or a real handoff, **when** the refactored observation path is exercised, **then** the existing staging visibility, writer cancellation and handoff guarantees remain demonstrably intact.
8. **Given** an observation yielded no eligible fallback, **when** the original primary send is still pending, **then** the observation remains retained and comparable until that send is accepted or superseded, and attempted-model identity remains separate from failed-preparation identity.

---

### User Story 2 — Recovery consumes publisher-owned durable tool-result evidence (Priority: P1)

As a fork maintainer, the tool publisher directly establishes whether every called tool has produced a durable result, and the runner consumes that affirmative fact without reconstructing publisher settlement categories.

**Why this priority**: Settlement counts are evidence categories, not a single durable-result answer. A future publisher or runner change can turn a failed result publication into replay permission, duplicate an external tool action, or report a false durable success.

**Independent Test**: Exercise uncalled partial input, called unresolved tools, provider-returned error results, synthetic failure repair, rejected result publication, joined-fiber defects, ordinary retry and distinct fallback eligibility. Record external executions, durable result events, retry scheduling, fallback dispatch, provider failure identity, terminal ordering and continuation behavior.

**Acceptance Scenarios**:

1. **Given** partial tool input that was never called, **when** recovery eligibility is evaluated, **then** the uncalled input does not falsely block an otherwise applicable recovery.
2. **Given** a called tool remains unresolved, **when** ordinary retry or distinct fallback eligibility is evaluated, **then** the unresolved call blocks the applicable recovery.
3. **Given** the provider returned a durable error result for a called tool, **when** durable-result evidence is established, **then** that result counts as a durable result and is distinguished from a synthetic failure repair.
4. **Given** a tool result publication is rejected or fails, **when** the publisher reports durable-result evidence, **then** the rejected result does not establish durable result evidence.
5. **Given** cleanup publishes a synthetic terminal repair for an unanswered tool, **when** durable-result evidence is established, **then** the repair does not make the tool appear answered.
6. **Given** an actual result publication failure with an otherwise eligible recovery path, **when** the attempt settles, **then** in separate ordinary-retry and distinct-fallback controls there is exactly one physical request, one external tool execution, zero retry/fallback dispatch, zero durable success and one terminal step failure; tool failure repair precedes step failure and the applicable original failure identity is preserved. Matching positive controls establish that recovery would otherwise be eligible.
7. **Given** any result-publication failure scenario, **when** the feature is validated, **then** there is no duplicate external tool execution and no false durable success.
8. **Given** a provider failure with a tool-result publication defect, **when** durable history is inspected, **then** the provider failure identity remains authoritative and the tool failure is recorded before the step failure.
9. **Given** a tool settled with a successfully published result, **when** the next generation continues, **then** the durable result is carried through history and the tool is not executed again.
10. **Given** a tool fiber ends in a defect, **when** recovery is evaluated, **then** the joined-fiber failure remains an independent veto regardless of what the publisher recorded.

---

### User Story 3 — The generation attempt has one decode authority (Priority: P1)

As a fork maintainer, accepted provider-native decode authority is represented once, so future telemetry refactors cannot let the accepted measurement and a duplicate acceptance flag drift apart.

**Why this priority**: The attempt currently retains both the accepted decode measurement and a boolean saying provider-native decode was accepted. While observation remains open, the boolean duplicates information already present. A future editor can update one and not the other, suppressing a legitimate estimate or allowing an estimate to overwrite native data.

**Independent Test**: Drive prefill-only observations, invalid and ambiguous native timings, accepted native decode followed by a delayed estimate publication, discarded attempts, stream end, blocked tools, abort and finalization. Record published measurements, source precedence, approximation markers and attempt attribution.

**Acceptance Scenarios**:

1. **Given** only prefill progress has been observed, **when** a decode estimate becomes available, **then** prefill alone does not suppress decode estimation.
2. **Given** native decode timing is invalid or ambiguous, **when** a legitimate decode estimate becomes available, **then** the unusable native timing does not suppress the estimate.
3. **Given** provider-native decode has been accepted, **when** a subsequent estimate is produced, including while publication is delayed, **then** the estimate cannot override the accepted native measurement and the published result retains native provenance.
4. **Given** an attempt was discarded, **when** a late observation arrives and a replacement attempt uses the same assistant identity, **then** the discarded attempt cannot publish into the replacement attempt.
5. **Given** stream end, blocked tools, attempt settlement, abort or finalization, **when** the single-authority representation is used, **then** the existing lifecycle, measurement validity, source precedence and publication behavior are preserved.
6. **Given** MLX, Splash and generic estimation behavior, **when** the feature is validated, **then** all existing provider and fallback estimation semantics remain intact.
7. **Given** the attempt state while observation remains open, **when** it is reviewed, **then** there is no independent duplicate representation of provider-native decode acceptance; arbitration derives solely from the authoritative accepted decode measurement.

---

### User Story 4 — Managed-service runtimes share completed-probe interpretation where equivalent (Priority: P2, Conditional)

As a fork maintainer, the Promise and Effect managed-service implementations consume one interpretation of equivalent completed-probe evidence, so a correction to identity, policy, timeout or registration handling does not have to be independently reconstructed in both runtimes.

**Why this priority**: Both implementations independently interpret completed probes, changed registration observations, policy refusals and timeout accumulation. Previous integration corrections affected both runtime implementations, and credential rotation or asynchronous preparation can invalidate locally plausible decisions.

**Independent Test**: Run the same controlled service scenarios through both the Promise and Effect clients, including matching and unusable policy evidence, genuine no-response recovery, credential rotation, timeout evidence across owners, registration changes during preparation, and absent/present transitions. Record actual spawn, signal, handoff and PTY effects.

**Acceptance Scenarios**:

1. **Given** a registered service presents valid evidence matching the required policy, **when** either client adopts it, **then** adoption succeeds.
2. **Given** genuine no-response recovery, **when** either client runs the existing recovery path, **then** recovery remains successful.
3. **Given** credentials rotate after an observation, **when** a later decision is made, **then** the earlier observation is invalid and cannot authorize adoption, replacement, handoff or timeout recovery.
4. **Given** timeout evidence belongs to a different owner or different credentials, **when** timeout accumulation is evaluated, **then** the evidence cannot accumulate across those boundaries.
5. **Given** registration changes during asynchronous preparation, **when** a lifecycle effect would follow, **then** the stale observation cannot authorize spawn, termination, handoff or credential publication.
6. **Given** absent-to-present and present-to-absent transitions, **when** either client interprets them, **then** absence and observed-but-unusable evidence are classified correctly.
7. **Given** a response was observed but is unusable for policy or identity, **when** adoption or replacement is considered, **then** it cannot authorize unsafe adoption or replacement.
8. **Given** actual spawn, signal and PTY behavior, **when** the applicable authority guarantees are validated, **then** the guarantees are demonstrated at the real boundary rather than only at a helper.
9. **Given** any later check before a consequential lifecycle effect, **when** the shared interpretation is introduced or retained, **then** that check remains in force.
10. **Given** planning concludes that sharing would require additional modes, competing authority or more semantic coupling than it removes, **when** the disposition is recorded, **then** the current implementations are retained and both runtime families still pass scenarios 1–9 with the evidence-backed rationale documented.

---

### User Story 5 — Evidence and contract preservation remain independently reviewable (Priority: P1)

As an operator or reviewer, I can verify that the refactoring preserved required behavior, did not weaken assertions, reached the actual behavioral owners, and resolved the two known evidence gaps without fabricating a defect or claiming an unrelated gate.

**Why this priority**: A preventive refactoring has no failing baseline. Without equivalent-before-and-after evidence, mutation controls and owner-level validation, a clean typecheck or helper-level pass can hide a semantic narrowing.

**Independent Test**: Compare the pre-change and post-change assertion inventory, run the specified deterministic scenarios against the actual owner, apply negative or mutation controls where the decisive witness was missing, and review recorded outcomes, limitations and unexecuted controls.

**Acceptance Scenarios**:

1. **Given** each changed behavior, **when** validation is designed, **then** equivalent required behavior is established before and after the refactoring without weakening existing assertions.
2. **Given** the existing test suite, **when** the change is complete, **then** FR-037 and SC-008 hold, including the recorded equivalent-or-stronger Q1 replacements and preservation of assertion count and strength for unaffected behavior.
3. **Given** a decisive witness is missing, **when** the expected existing behavior is established, **then** the new assertion is shown to distinguish a plausible incorrect implementation, for example through a negative or mutation control.
4. **Given** correctness depends on physical send, persistence, lifecycle effects or publication ordering, **when** validation is claimed, **then** it reaches that actual owner and consequential effect; a helper-level PASS is insufficient.
5. **Given** the historical newer-identical-selection failed-preparation scenario and the result-publication-failure veto scenario, **when** evidence is complete, **then** both gaps are resolved by equivalent existing assertions or additional decisive tests.
6. **Given** any validation run, **when** results are recorded, **then** actual outcomes, limitations and unexecuted controls are recorded as such, and no source-only or unexecuted lane is reported as passed.
7. **Given** the completed implementation, **when** independent final review runs, **then** it establishes the justified disposition of the entire feature without claiming closure of F04 or any unrelated release gate.
8. **Given** the migration-reliability hypothesis, **when** success is reported, **then** improved future migration reliability remains a hypothesis and no arbitrary percentage is used as an implementation acceptance criterion.

---

### User Story 6 — Reusable migration knowledge reflects the actual result (Priority: P2)

As a future fork maintainer, I can use preserved research evidence and a reviewed reusable skill that explains which decisions belong to which owner, which rules can be forgotten, which causal lessons remain, and which claims are demonstrated rather than hypothesized.

**Why this priority**: The refactoring removes dependencies. If the maintenance record or skill is regenerated into a new taxonomy, the historical causal lesson and the rule a future consumer no longer needs to reconstruct can both be lost.

**Independent Test**: Review the preserved study and skill draft, the updated Keeper and Seam entries, and the resulting skill against actual implementation evidence. Confirm that demonstrated lessons and untested migration hypotheses are distinct.

**Acceptance Scenarios**:

1. **Given** the completed architectural study and its original migration-friendly-fork skill draft, **when** the feature is complete, **then** both remain preserved as research evidence and are not rewritten to fit the outcome.
2. **Given** an applicable Keeper or Seam entry, **when** the implementation changes its owner or removes a dependency, **then** the entry is updated consistently with the resulting implementation, without regenerating the maintenance authority or introducing another documentation taxonomy.
3. **Given** a dependency disappears, **when** the maintenance record is updated, **then** the historical causal lesson and still-applicable behavioral witness are preserved, and it is made clear which rule future consumers no longer need to reconstruct.
4. **Given** the study and implementation experience, **when** the reusable skill is produced, **then** it is reviewed and grounded in both, and its central principles cover owner-local evidence, semantic coupling, forgettable rules, independent authorities, portable positive and negative assertions, plausible wrong alternatives and useful reasoning guidance.
5. **Given** a claim in the skill, **when** it is presented, **then** demonstrated engineering lessons are distinguished from untested migration-reliability hypotheses, and the guidance does not unnecessarily restrict more capable future agents.
6. **Given** the specification phase, **when** this document is produced, **then** the skill is neither installed nor rewritten.

### Edge Cases

- A configuration revision changes while model resolution for a prepared fallback is suspended.
- A staged fallback is cleared or replaced during a protected committed read, including a newer revision with the same provider, model and variant.
- An explicit staged disablement or an absent configuration that resolves to the legacy default.
- A fallback resolves to the model already in use, to an agent-overridden model, or to no eligible candidate at all.
- The latest failed preparation matches the same snapshot, a newer variant, or a newer revision with an identical selection.
- Partial tool input is present but the tool was never called.
- A called tool is unresolved, a provider returned a durable error result, result publication was rejected, or cleanup synthesized a failure repair.
- A joined tool fiber ends in a defect while the publisher reports settlement facts.
- A user cancellation, location handoff or ambiguous WebSocket delivery occurs around recovery eligibility.
- Native decode timing is absent, prefill-only, malformed, zero, ambiguous, repeated at terminal boundaries, or published after a delay.
- A discarded attempt and its replacement share the same assistant identity.
- A managed-service probe is redirected, returns an unreadable body, lacks the health route, reports a mismatched version or PID, or observes a rotating credential.
- A probe timeout is followed by a changed registration, or the registration transitions from absent to present or present to absent during asynchronous preparation.
- A lifecycle effect would follow an observation that was valid when the probe started but is stale when the effect is ready.
- Residual release gate F04 remains open while this feature is reviewed.

## Requirements *(mandatory)*

### Functional Requirements

#### A. Authoritative fallback observation

- **FR-001**: The Config fallback owner MUST be the sole authority for effective fallback selection and for the observation facts needed to determine whether that selection remains current.
- **FR-002**: A fallback observation MUST allow the recovery consumer to determine whether the same observation remains current and whether two observations are materially different for preparation purposes, without interpreting Config provenance, staged or committed revisions, or a private freshness protocol.
- **FR-003**: Rechecking observation currency MUST NOT require an additional protected configuration read.
- **FR-004**: The feature MUST preserve staged selection, explicit staged disablement, committed configuration, absent configuration with the legacy default, staging during a protected committed read, and supersession by a newer revision, including a newer revision with an identical selection.
- **FR-005**: Preparation identity MUST remain variant-sensitive. A newer variant or a newer revision with an identical selection MUST be eligible for reconsideration; an unchanged failed observation MUST terminate without repeated preparation.
- **FR-006**: Freshness MUST be checked at every consequential preparation boundary and at the physical-send boundary that accepts the generation.
- **FR-007**: An observation that yielded no eligible fallback MUST remain retained and comparable until the original request's send is accepted or superseded.
- **FR-008**: Attempted-model identity and failed-preparation identity MUST remain separate. Physical-attempt attribution MUST be immutable after acceptance.
- **FR-009**: The recovery owner MUST retain responsibility for served-model identity, eligibility, retry policy, cancellation, handoff and physical dispatch.
- **FR-010**: The feature MUST preserve existing sibling-host staging, queued-writer cancellation and real handoff guarantees.
- **FR-011**: The feature MUST NOT introduce a second fallback authority, a persisted observation store, a new configuration protocol, or a competing freshness mechanism.

#### B. Authoritative durable tool-result evidence

- **FR-012**: The durable tool publisher MUST directly establish whether every called tool has produced a durable result available for continuation without re-executing the tool. This fact alone MUST NOT authorize recovery.
- **FR-013**: The publisher's affirmative fact MUST exclude uncalled partial input, MUST treat a called unresolved tool as not having a durable result, and MUST treat a durably recorded provider-returned error result as a durable result.
- **FR-014**: A rejected result publication, a failed publication or a synthetic terminal repair MUST NOT establish durable result evidence and MUST NOT make an unanswered tool appear answered.
- **FR-015**: A joined tool-fiber failure MUST remain an independent veto on recovery regardless of the publisher's recorded result evidence.
- **FR-016**: The runner MUST consume the publisher's affirmative durable-result fact and MUST NOT reconstruct that fact from settlement-category counts.
- **FR-017**: The runner MUST retain ownership of retry, fallback, continuation, cancellation and delivery-ambiguity decisions.
- **FR-018**: Existing compatibility surfaces MUST be preserved unless their removal is separately justified. The feature MUST NOT introduce duplicate external tool execution or false durable success.
- **FR-019**: Existing provider-failure identity and the ordering in which a tool failure precedes a step failure MUST remain intact. A successfully settled tool result MUST retain its existing continuation behavior without re-execution.
- **FR-020**: The feature MUST resolve the evidence gap in which result-publication failure evidence did not by itself establish that an otherwise eligible ordinary retry and distinct fallback were both prevented.

#### C. Single representation of decode authority

- **FR-021**: Accepted provider-native decode authority MUST have one authoritative representation in the generation attempt.
- **FR-022**: While the attempt's observation remains open, the attempt MUST NOT retain an independent boolean or equivalent duplicate whose value is derivable from the accepted decode measurement.
- **FR-023**: Estimation MUST remain permitted after prefill-only observations and after invalid or ambiguous native timing. An accepted provider-native decode measurement MUST prevent a subsequent estimate from overriding it, including while publication is delayed.
- **FR-024**: A discarded attempt MUST NOT publish late observations into a replacement attempt, including when the replacement uses the same assistant identity.
- **FR-025**: Removing the duplicate representation MUST NOT change attempt lifecycle, measurement validity, source precedence, stream-end behavior, blocked-tool handling, attempt settlement, abort, finalization or publication behavior.
- **FR-026**: Existing MLX, Splash and generic estimation behavior MUST remain intact. The feature MUST NOT add a new telemetry event, persisted fact or schema.
- **FR-027**: The single-authority change MUST be verifiable by review of the attempt state and by behavioral evidence of the specified arbitration scenarios.

#### D. Consistent managed-service observation

- **FR-028**: Planning MUST evaluate whether the Promise and Effect managed-service implementations can consume the same interpretation of equivalent completed-probe evidence.
- **FR-029**: Sharing MUST be implemented only when the underlying semantics are equivalent and the shared decision genuinely simplifies both implementations. It MUST NOT introduce additional modes, competing authority or more semantic coupling than it removes.
- **FR-030**: If the condition in FR-029 is not met, the current implementations MUST be retained and the evidence-backed disposition MUST be recorded.
- **FR-031**: Any shared interpretation MUST NOT unify distinct administrative operations or introduce a universal lifecycle-action interpreter. Runtime-specific cancellation, polling, lifecycle effects and final authority checks MUST remain with their existing owners.
- **FR-032**: The feature MUST preserve valid matching-policy adoption, genuine no-response recovery, credential-rotation invalidation, owner-scoped timeout accumulation, registration-change protection, absent/present classification and refusal of observed-but-unusable evidence.
- **FR-033**: All existing later checks before consequential lifecycle effects MUST remain in force.
- **FR-034**: The applicable authority guarantees MUST be demonstrated through actual spawn, signal and PTY behavior at the boundary that matters, not only through helper-level tests.

#### E. Cross-cutting preservation, evidence and knowledge

- **FR-035**: The feature MUST NOT add user-visible functionality or intentionally change observable behavior. Every approved product behavior and legitimate inherited upstream behavior MUST remain preserved.
- **FR-036**: New or changed behavior MUST have deterministic behavioral tests covering the primary path, relevant edge cases, failure and abort handling, and regression of previously working behavior.
- **FR-037**: Equivalent required behavior MUST be established before and after refactoring. Existing assertions MUST NOT be weakened, skipped, disabled or silently rewritten. Only the Q1-authorized incidental PTY handshake serialization-order and composer private phase/effect-shape expectations MAY be replaced, with a recorded old/new mapping and decisive positive and negative controls proving equivalent or stronger product guarantees. For PTY preserve protocol, origin, prefixed pathname, exact parameter names, values and multiplicities, absence of extra credentials and socket behavior; for composer preserve actual selected values, writes, failures, ordering, reconciliation and report counts as applicable to each replaced assertion. Exact contract surfaces remain unchanged. Retain any assertion whose replacement cannot meet this bar. Constitution IX remains binding: assertion count and strength for unaffected behavior MUST be equal or greater; do not pad counts with redundant assertions.
- **FR-038**: A preventive refactoring MUST NOT be represented as a demonstrated defect and MUST NOT require a fabricated baseline failure.
- **FR-039**: Where a decisive witness is missing, the expected existing behavior MUST be established and the assertion MUST be shown to distinguish a plausible incorrect implementation.
- **FR-040**: Validation MUST reach the actual behavioral owner and its consequential effects. A helper-level PASS is insufficient where correctness depends on physical send, persistence, lifecycle effects or publication ordering.
- **FR-041**: The feature MUST resolve the two identified evidence gaps: the historical newer-identical-selection failed-preparation scenario, and the result-publication-failure veto of an otherwise eligible ordinary retry and distinct fallback.
- **FR-042**: Actual validation outcomes, limitations and unexecuted controls MUST be recorded. No unexecuted lane may be reported as passed.
- **FR-043**: The feature MUST leave applicable Keeper and Seam entries consistent with the resulting implementation. It MUST NOT regenerate the existing maintenance authority or introduce another documentation taxonomy.
- **FR-044**: Where a dependency disappears, the historical causal lesson and still-applicable behavioral witness MUST be preserved, while making clear which rule future consumers no longer need to reconstruct.
- **FR-045**: The completed architectural study and its original migration-friendly-fork skill draft MUST be preserved as research evidence and MUST NOT be rewritten to match the outcome.
- **FR-046**: A reviewed, reusable migration-friendly-fork skill MUST be produced from the study and actual implementation experience.
- **FR-047**: The skill MUST cover placing decisions with the owner that has the necessary evidence; minimizing semantic coupling rather than raw diff size; identifying the rule a future maintainer can stop knowing; preserving genuinely independent authorities; preferring portable positive and negative behavioral assertions; retaining plausible wrong alternatives, concrete failure mechanisms and triggering conditions; and keeping reasoning guidance useful without unnecessarily restricting more capable future agents. It MUST distinguish demonstrated engineering lessons from untested migration-reliability hypotheses.
- **FR-048**: The skill MUST NOT be installed or rewritten during the specification phase.
- **FR-049**: Residual release gate F04 MUST remain OPEN. The feature MUST NOT claim to close it or weaken any guarantee it protects.
- **FR-050**: The feature MUST NOT introduce new infrastructure, competing authorities, unnecessary wrappers, persisted facts, event formats or speculative extension mechanisms. The retained transport, compaction, accepted-prompt, configuration-writer and composer architectures remain outside this refactoring scope.
- **FR-051**: The operator's two-slice delivery guidance — Core (opportunities 1, 2 and 4) and Managed service (opportunity 3, subject to disposition) — MUST remain delivery guidance, not a requirement for four separate implementation stages or reviews.
- **FR-052**: Independent final review MUST establish the justified disposition of the entire feature without claiming closure of unrelated release gates.
- **FR-053**: Improved reliability of future upstream migrations MUST remain a hypothesis until independently evaluated under equivalent migration conditions. No arbitrary percentage of future migration success may be used as an implementation acceptance criterion.
- **FR-054**: Apply the Q2 conditional witness rule in Clarifications. An equally decisive existing witness must establish promptly returned unsuccessful headers, actual executor consumption reaching a controlled pending body read, firing of the applicable finite chunk deadline (without a competing header or total deadline), and bounded completion with the applicable HTTP status/error semantics before the held read is released. Retain or add this deterministic witness and the promptly completed rejection and healthy long-stream positive controls. If existing evidence is missing or inconclusive, supply only the missing coverage. Preserve current production transport architecture; if a baseline test exposes an actual contract violation, record it for separate disposition. The historical pilot finding is not an established defect in current HEAD.
- **FR-055**: The first post-qualification migration comparison follows Q3 option C: original fork versus the complete qualified feature, preserving separate attribution of the four proposals and Q1/Q2 test changes. Pin an applicable upstream interval before outcomes are known; hold model/settings, environment, prompts, budgets and other non-treatment inputs equivalent, with the new skill withheld from both arms. The comparison estimates aggregate effect of the source/test changes, not source architecture alone or individual causal contributions. Opportunity-1 isolation may follow on a separately selected comparison if warranted. No experiment gates implementation acceptance (FR-052/SC-010).
- **FR-056**: Upon independent feature acceptance (FR-052), make the reviewed migration-friendly-fork skill available for ordinary fork development and use it when relevant (Q4 option A). Do not mandate activation or delay availability for an independent-contribution experiment. Withhold the new skill from both arms of the first comparison under FR-055. Do not treat availability as demonstrated improvement in migration reliability.

### Negative Requirements

- **NR-001**: The feature MUST NOT add a new user-visible feature, setting, dashboard, provider-specific UI pipeline, persisted state, event type or wire contract.
- **NR-002**: The feature MUST NOT introduce a second owner for fallback selection or freshness, durable tool-result evidence, decode authority or managed-service lifecycle authority.
- **NR-003**: The feature MUST NOT delete, weaken, skip, disable or silently rewrite assertions for unaffected behavior. The only permitted replacement of incidental implementation expectations is the explicitly reviewed Q1 scope under FR-037; no weakening of behavioral coverage is authorized.
- **NR-004**: The feature MUST NOT invent a failing baseline test or describe a preventive refactoring as a reproduced defect.
- **NR-005**: The feature MUST NOT claim validation from a helper-only test where the required behavior depends on physical send, persistence, lifecycle effects or publication ordering.
- **NR-006**: The feature MUST NOT claim closure of F04 or any unrelated release gate.
- **NR-007**: The feature MUST NOT force a shared managed-service decision, unify distinct administrative operations or introduce a universal lifecycle-action interpreter.
- **NR-008**: The feature MUST NOT reopen previously accepted simplifications, rejected product reductions, retained transport, compaction, accepted-prompt or configuration-writer architecture, or another unrelated architecture direction.
- **NR-009**: The feature MUST NOT regenerate the existing maintenance authority or introduce another documentation taxonomy.
- **NR-010**: The feature MUST NOT install or rewrite the reusable skill during the specification phase.
- **NR-011**: The feature MUST NOT define an arbitrary percentage of future migration success as an acceptance criterion.
- **NR-012**: The feature MUST NOT permit a stale physical send or physical-attempt credit, a late observation published into a replacement attempt, or a duplicate external tool execution in any specified scenario.

### Key Entities

- **Fallback observation**: The effective fallback selection plus the Config-owned facts that establish its currency and material difference. It is consumed by recovery, not reconstructed there.
- **Preparation identity**: The variant-sensitive identity of a resolved but undispatched fallback preparation, separate from physical attempted-model identity.
- **Durable tool-result evidence**: The publisher-owned affirmative fact that every called tool has a durably recorded result available for continuation without re-executing the tool. It is not a settlement count, a synthetic repair or permission to retry.
- **Decode authority**: The accepted provider-native decode measurement for one physical attempt while observation remains open. It is the sole representation used to suppress estimates and preserve provenance.
- **Completed probe evidence**: The identity, policy, response-state and timeout facts from one managed-service probe, interpreted against the registration current across that probe.
- **Evidence disposition**: The recorded outcome of an opportunity or validation obligation, including implemented, retained with evidence, or unresolved with a bounded limitation.
- **Reusable migration skill**: The reviewed guidance derived from the study and implementation, distinguishing demonstrated engineering lessons from hypotheses.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001 (Disposition completeness)**: All four opportunities have an explicit, evidence-backed disposition. Opportunities 1, 2 and 4 are in implementation scope; opportunity 3 is conditionally in scope with a recorded planning decision and rationale.
- **SC-002 (Fallback authority)**: Source review finds zero independent reconstruction of Config provenance, staged or committed revision rules, or freshness in the recovery consumer. The specified stale-observation, newer-fallback, no-eligible-fallback, accepted-attribution, newer-variant, newer-identical-revision and unchanged-failed-observation scenarios all produce the required outcomes.
- **SC-003 (Durable result authority)**: Source review finds zero reconstruction of durable-result classification from publisher settlement counts. Uncalled partial input, called unresolved tools, provider-returned error results, rejected publication, synthetic repair, joined-fiber defects and publication-failure recovery all produce the required outcomes.
- **SC-004 (Decode authority)**: The attempt has one authoritative representation of accepted provider-native decode. All specified prefill, invalid-timing, delayed-publication, discarded-attempt, stream-end, blocked-tool, settlement, abort and finalization scenarios pass without changing observable arbitration or publication behavior.
- **SC-005 (Managed-service consistency)**: If sharing is implemented, both Promise and Effect runtimes pass all specified adoption, no-response, rotation, timeout, registration-change, absent/present, unusable-response and actual spawn/signal/PTY scenarios. If sharing is not implemented, the retained implementations pass the same scenarios and the evidence-backed disposition explains why sharing would add modes, authority or coupling.
- **SC-006 (Decisive evidence executed)**: Every specified decisive acceptance scenario has applicable, executed deterministic behavioral evidence. Zero scenarios depend only on source inspection or a helper-level assertion where an actual owner or consequential effect is required. FR-054 has an executed decisive witness and its positive controls, whether retained or added.
- **SC-007 (Evidence gaps resolved)**: The historical newer-identical-selection failed-preparation scenario and the result-publication-failure veto of ordinary retry and distinct fallback are each established by an equivalent existing assertion or an additional decisive test.
- **SC-008 (Assertion preservation)**: Preserve all required assertions, with equal or greater assertion count and strength for unaffected behavior under Constitution IX. Each Q1 replacement satisfies FR-037, has an explicit authorizing requirement and recorded old/new mapping, and preserves all applicable behavioral guarantees. No unapproved deletion, weakening, skip, disablement or silent rewrite is permitted.
- **SC-009 (Maintenance and skill)**: Applicable Keeper and Seam entries accurately reflect the resulting implementation; the existing maintenance authority is not regenerated and no second taxonomy is introduced. The study and original skill draft are preserved. A reviewed reusable skill distinguishes demonstrated lessons from untested hypotheses.
- **SC-010 (Independent review)**: Independent final review establishes the justified disposition of the entire feature, including the conditional managed-service outcome, and does not claim closure of F04 or any unrelated release gate.
- **SC-011 (No new surface)**: The feature adds zero public schema, event format, persisted fact, settings key, wire contract or other user-visible surface. Retained transport, compaction, accepted-prompt, configuration-writer and composer behavior is unchanged.
- **SC-012 (Safety outcomes)**: Across the specified controls there are zero stale physical sends, zero stale physical-attempt credits, zero late observations published into a replacement attempt, zero duplicate external tool executions, zero false durable successes and zero assertion-regression skips.
- **SC-013 (Migration hypothesis)**: Improved reliability of future upstream migrations is recorded as a hypothesis, not as a proven outcome. No arbitrary percentage of future migration success is used as an implementation acceptance criterion.

## Assumptions

- **A1 — Repository and governance baseline.** The repository is `~/git/opencode` on existing branch `dev-v2.4.2` at starting HEAD `33681ab40c65a3d62a33ad35f25e6a5f0fff772c`. The Constitution is version 3.0.0, Principle X permits evidence-backed preventive refactoring, and the associated Evidence gate is binding. No branch-changing Git action is part of this feature.
- **A2 — Accepted investigation.** The completed architectural investigation and the operator's independent source review are accepted evidence. This feature does not repeat architectural discovery, reopen unrelated architecture or select a different product direction.
- **A3 — Active authority.** The three feature-016 maintenance records remain authoritative within their respective responsibilities. The minimum-surface follow-up is supporting evidence, not authority. Approved behavior, scope decisions, runtime applicability and limitations in the active maintenance records are preserved. F04 remains an open release gate.
- **A4 — No product change.** The feature is internal and preventive. It adds no user-visible functionality and makes no intentional behavioral change. Existing observable behavior is the default regression contract.
- **A5 — Conditional opportunity 3.** The managed-service opportunity may be declined during planning if sharing would require additional modes, competing authority or more semantic coupling than it removes. A documented evidence-backed disposition is sufficient; implementation is not forced.
- **A6 — Research inputs.** The completed architectural study and the original migration-friendly-fork skill draft are operator-supplied research evidence. Their immutable copies are stored at the paths in D-017; they must not be regenerated or rewritten to fit the result.
- **A7 — Deterministic validation.** Deterministic tests may use injected clocks, controlled streams, protocol-faithful fakes and controlled peers. Real service or artifact checks supplement and never replace deterministic coverage. Live provider, GPU or network access is not required for the primary acceptance evidence.
- **A8 — Compatibility surfaces.** Existing compatibility surfaces remain unless their removal is separately justified. The feature does not authorize a public schema, generated client, event or wire-format change.
- **A9 — Evidence limits.** Source-visible behavior is not executed behavior. An unexecuted lane, unavailable platform or artifact boundary must be recorded as a limitation, not represented as passed.
- **A10 — Delivery guidance and experimental identity.** The operator's two implementation slices — Core (opportunities 1, 2 and 4) and Managed service (opportunity 3) — are delivery guidance. They do not require four separate implementation stages or reviews. Preserve the exact starting baseline in A1 and separately attributable source/test changes and evidence for each opportunity, including a reconstructible opportunity-1-only variant. The operator can record separate patches or checkpoint identities without extra agent runs or Git mutations by the agent. Keep Q1/Q2 test-only changes separately attributable from the four production opportunities. The combined comparison under FR-055 estimates aggregate effect, not the individual causal contribution of each change.
- **A11 — No open clarification.** The supplied technical evidence, maintenance authority and operator decisions are sufficient to define scope and acceptance. No unresolved clarification marker remains.

### Dependencies

- Constitution 3.0.0, including Principle X and the Evidence gate.
- The three active feature-016 maintenance records (authority) and the minimum-surface follow-up (supporting evidence).
- The existing Config fallback owner, session recovery owner, durable tool publisher, generation-attempt telemetry owner and both managed-service runtime implementations.
- The existing deterministic behavioral test infrastructure for the affected packages, including controlled streams, clocks, fakes and service fixtures.
- The operator-supplied completed architectural study and original migration-friendly-fork skill draft.
- The fixed repository, branch and starting HEAD recorded in A1.

## Evidence and Validation Boundaries

### Evidence Classes

| Class | What it establishes | Limit |
| --- | --- | --- |
| Accepted source investigation | The concrete code path, owner boundary and reasoning burden identified by the operator-approved study. | Not proof that behavior was preserved after editing. |
| Deterministic behavioral test | Required behavior at the actual owner using controlled inputs, streams, clocks and fakes. | Must reach the consequential effect; a helper-only pass is insufficient where send, persistence or lifecycle is involved. |
| Negative or mutation control | That the decisive assertion fails under a plausible incorrect implementation when no historical failing baseline exists. | Not a fabricated defect; it is a witness-strength control. |
| Actual runtime or artifact check | Spawn, signal, PTY, physical send, persistence or other packaged/runtime behavior. | Applies only to the exercised platform and artifact. |
| Independent review | Justified disposition, consistency and absence of unrelated gate claims. | Not a substitute for executed behavioral evidence. |

### Required Witnesses

| Area | Decisive witness | Actual owner or effect |
| --- | --- | --- |
| Fallback observation | Stale preparation discarded; newer valid fallback accepted; attempted attribution immutable; newer variant or identical revision reconsidered; unchanged failure terminates; no extra protected read. | Config fallback owner and recovery preparation/send boundaries. |
| Durable tool-result evidence | Uncalled, unresolved, provider-returned error, rejected publication, synthetic repair, joined-fiber defect and publication-failure recovery outcomes. | Durable publisher and runner retry/fallback/continuation decisions. |
| Decode authority | Prefill-only, invalid timing, accepted native then delayed estimate, discarded attempt, stream end, abort and finalization. | Generation attempt telemetry state and publication path. |
| Managed-service observation | Matching adoption, no-response recovery, rotation, timeout ownership, registration change, absent/present and unusable response. | Promise and Effect clients, registration owner, spawn/signal/PTY boundaries. |
| Knowledge preservation | Study and draft preserved; Keeper/Seam consistency; reviewed skill; demonstrated versus hypothesis distinction. | Maintenance records and final review. |

### Identified Evidence Gaps

| Gap | Required resolution |
| --- | --- |
| The supplied current runner tests did not establish an explicit equivalent of the historical K-REC-02 newer-identical-selection failed-preparation scenario. | Establish both newer-variant and newer-identical-selection cases with the exact counts and second failure in US1 scenario 4; retain the unchanged-observation termination control. |
| Existing result-publication-failure evidence did not by itself establish veto of an otherwise eligible ordinary retry and distinct fallback. | Establish the distinct actual publication-failure controls, positive eligibility counterparts, counts and ordering in US2 scenario 6; retain provider-failure identity in scenario 8. |

These are evidence gaps, not established product defects. Resolution is mandatory acceptance evidence, not a reason to claim a fabricated baseline failure.

### Validation Record

The implementation record must state, for each applicable check:

- the evidence class and actual command or artifact;
- the platform, runtime and environment where it ran;
- the actual outcome, including failures and retries;
- any limitation or boundary that prevents a stronger claim;
- every control that was not executed and why.

No source-only result may be represented as packaged artifact behavior. No unexecuted mandatory lane may be represented as passed.

## Scope Boundaries and Non-Goals

### In Scope

- Opportunity 1: authoritative fallback observation owned by the effective fallback resolver and consumed by recovery.
- Opportunity 2: publisher-owned durable tool-result evidence consumed by the runner.
- Opportunity 4: one authoritative representation of accepted provider-native decode authority.
- Opportunity 3: conditional shared interpretation of equivalent completed-probe evidence for both managed-service runtimes, or a retained-and-documented disposition.
- Deterministic behavioral evidence, assertion preservation, resolution of the two evidence gaps and independent final review.
- Consistent Keeper and Seam updates, preservation of the completed study and skill draft, and production of the reviewed reusable skill after implementation.
- Q1-authorized targeted replacement of implementation-dependent PTY handshake URL and composer reducer assertions with demonstrably equivalent-or-stronger behavioral assertions (FR-037).
- Q2 conditional stalled-unsuccessful-HTTP-body witness: included in feature 017 unless the FR-054 check establishes an equally decisive existing witness.

### Out of Scope

- New user-visible functionality, settings, dashboards, provider-specific UI pipelines or product redesign.
- New infrastructure, competing authorities, unnecessary wrappers, persisted facts, event formats or speculative extension mechanisms.
- The retained transport, compaction, accepted-prompt, configuration-writer and composer architectures.
- Reopening previously accepted simplifications, rejected product reductions or unrelated architecture.
- Closing or weakening residual release gate F04.
- Regenerating the existing maintenance authority or introducing another documentation taxonomy.
- Installing or rewriting the reusable skill during specification.
- Creating `plan.md`, `tasks.md`, implementation code, new tests or replacement maintenance records in this invocation.
- Defining an arbitrary percentage of future migration success as an acceptance criterion.

## Constitutional Compliance

| Constitution principle or domain | How this specification complies | Evidence or gate |
| --- | --- | --- |
| I. Preserve Existing User-Visible Behavior | FR-035; no product change; current behavior is the default regression contract. | Assertion preservation and behavioral equivalence, SC-008/SC-011. |
| II. Upstream- and Architecture-First Reuse | FR-050; reuse existing owners; no new infrastructure; the smallest sufficient generalization is required. | Owner review, SC-011/SC-012. |
| III. One Authoritative Owner | FR-001, FR-012, FR-021, FR-031; one fallback observation owner, one durable-result fact, one decode authority, retained runtime authority. | Source review and owner-level tests, SC-002–SC-005. |
| IV. Ordered Asynchronous Updates and Stale-Result Suppression | FR-003, FR-005, FR-006, FR-024; stale preparation discarded, late observations rejected, attribution immutable. | Stale and discard scenarios, SC-002/SC-004/SC-012. |
| V. Domain Invariants Across Subsystem Boundaries | FR-002, FR-013, FR-022, FR-032; observations and facts remain representable at later boundaries without competing forms. | Boundary tests, SC-002–SC-005. |
| VI. Data Honesty and Provenance | FR-014, FR-023, FR-026; provider-native source retained, estimates remain distinguishable, repairs are not success. | Telemetry and publication assertions, SC-004/SC-012. |
| VII. Bounded Change Scope | FR-050, FR-051; only the four opportunities and directly necessary evidence. | Scope review, SC-001/SC-011. |
| VIII. Deterministic Tests for Changed Behavior | FR-036, FR-040; deterministic behavioral evidence at the actual owner. | Executed scenario record, SC-006. |
| IX. Preservation of Existing Test Assertions | FR-037; no deletion, weakening, skip or silent rewrite. | Assertion inventory and diff, SC-008. |
| X. Evidence-Driven Change | D-017, FR-038, FR-039, FR-042; preventive refactoring identifies the concrete reasoning burden and demonstrates preservation. | Evidence disposition and negative controls, SC-001/SC-006/SC-007. |
| XI. Accessibility, Responsiveness and UI Stability | No presentation change is authorized; any incidental presentation behavior remains preserved. | Existing presentation assertions, SC-011. |
| XII. Constitution Governance | D-017, FR-049, FR-052; no silent narrowing, no unrelated gate claim. | Independent review, SC-010. |
| XIII. Attempt-Scoped Telemetry Lifecycle | FR-021–FR-025; one attempt, stale suppression, deterministic lifecycle. | Telemetry lifecycle scenarios, SC-004. |
| XIV. Correct Attribution Over Metric Availability | FR-023–FR-025; native and estimate remain distinguishable; no fabricated values. | Arbitration scenarios, SC-004. |
| XV. Provider-Native Provenance and Metric Arbitration | FR-021–FR-026; native precedence only when accepted; generic estimation remains the fallback. | MLX, Splash and generic tests, SC-004. |
| XVI. Telemetry Is Observational and Must Never Break Generation | FR-025, FR-026; telemetry publication and teardown remain observational. | Failure-injection and lifecycle tests, SC-004/SC-012. |
| XVII. Provider Compatibility and Additive Telemetry Support | FR-026; MLX and Splash behavior preserved; no provider rewrite. | Provider adapter regressions, SC-004. |
| XVIII. Streaming Before Polling | No new polling or request is authorized; existing stream observation remains. | Request-accounting check, SC-011. |
| XIX. Telemetry Presentation Stability and Bounded Overhead | No presentation change; existing bounded publication behavior remains. | Presentation regressions, SC-011. |
| XX. Telemetry-Specific Regression Coverage | FR-036, FR-041; parser, lifecycle, arbitration, cleanup and publication coverage retained or strengthened. | Executed scenario record, SC-006/SC-008. |

No constitutional amendment or exception is requested. If a proposed implementation action would require one, it remains on hold until separately approved.

## Specification Phase Boundary and Readiness

This invocation creates only this specification and its specification-quality checklist. It does not create `plan.md`, `tasks.md`, implementation code, tests or replacement maintenance records; it does not modify the Constitution, branches, staged content, commits or Git history; and it does not install or rewrite the reusable skill.

No material requirement is unresolved for planning:

- The four opportunity dispositions are explicit; opportunity 3's implementation remains a planning decision with a required evidence-backed disposition.
- The two evidence gaps are acceptance obligations, not product defects or open scope questions.
- F04 is a separate open release gate and is neither a feature requirement nor a claimed closure.
- The exact APIs, code changes, source-level implementation details and task decomposition belong to the technical plan.
