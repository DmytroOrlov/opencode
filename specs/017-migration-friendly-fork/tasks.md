# Tasks: Migration-Friendly Fork — Contract-Preserving Architectural Simplification

**Input**: Design documents from `/specs/017-migration-friendly-fork/`

**Prerequisites**: plan.md (required), spec.md (required, incl. Clarifications Q1–Q4), research.md, data-model.md, quickstart.md, research/implementation-evidence.md; maintenance authority `specs/016-upstream-contract-preservation/maintenance/`

**Tests**: Included — deterministic behavioral tests are mandatory (spec FR-036–FR-041). Existing-behavior reference witnesses run on the current qualified prefix before the matching production edit; new owner-API tests are written before that API exists and are not expected to compile/pass on baseline. No fabricated baseline failures.

**Organization**: Tasks are grouped by user story, explicitly mapped to delivery slices **S1** (Opportunities 1/2/4 + FR-054), **S2** (Opportunity 3 + FR-037 + remaining US5/US6), **G9** (one independent final acceptance), and **post-acceptance** actions. Story phases are organization only — not separate acceptance cycles.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Parallelizable (different files, no dependencies). **No task in this list is marked [P]**: cumulative patch attribution and shared files (`packages/core/src/session/runner/step.ts`, `packages/core/test/session-runner.test.ts` shared by Opportunities 1/2/4) forbid parallel edits. Execution is sequential in T-ID order.
- **[Story]**: US1–US6 per spec.md. Setup, Foundational, and the final G9/post-acceptance phase carry no story label.
- Citations like `data-model.md` `RecoveryObservation.isCurrent` resolve to the canonical field definitions in data-model.md; grouped in the implementing task, not duplicated per requirement.

## Execution slices

| Slice | Tasks | Contents |
| --- | --- | --- |
| Setup + G0 baseline | T001–T002 | Pinned baseline identity; focused baseline evidence record (included in S1 invocation) |
| **S1** | **T003–T015** | US1 Opp 1 (T003–T007), US2 Opp 2 (T008–T010), US3 Opp 4 (T011–T013), FR-054 witness labeled [US5] (T014–T015); patches `01`–`04` |
| **S2** | **T016–T025** | US4 Opp 3 (T016–T018), FR-037/Q1 labeled [US5] (T019–T021), remaining US5 (T022–T023), US6 maintenance/skill candidates (T024–T025); patches `05`–`06` |
| **G9** | **T026** | One independent acceptance of the complete S1+S2 candidate |
| Post-acceptance only | T027–T028 | Record accepted identities + activate reviewed skill (T027); separate non-gating experiment definition (T028) |

**First S1 production edit**: T005 (Opp 1 Config owner). Execute T001–T015 in the first IMPLEMENT invocation; T003–T004 precede T005 with baseline reference witnesses and new-API tests. Stop after T015 with evidence and a slice completion report. Only a subsequent operator-authorized IMPLEMENT executes T016–T025. The implementer never performs T026–T028.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the pinned starting point without changing it. No scaffolding, dependencies or new services.

- [X] T001 Verify pinned baseline in `specs/017-migration-friendly-fork/research/baseline-manifest.json` against checkout (branch `dev-v2.4.2`, HEAD `33681ab40c65a3d62a33ad35f25e6a5f0fff772c`, Bun 1.4.4); preserve operator-staged Constitution/feature documents untouched and confirm existing package test infrastructure suffices — no setup installs

## Phase 2: Foundational (G0 Baseline)

**Purpose**: Establish the initial existing-behavior baseline on the unmodified prefix. Reuse applicable successful pre-edit evidence in later tasks when the relevant source, test and environment are unchanged.

**⚠️ CRITICAL**: No production edit (T005 onward) begins until this phase records baseline outcomes.

- [X] T002 Run G0 baseline from package directories per `specs/017-migration-friendly-fork/quickstart.md` (Core focused files or relevant named cases; reuse these results for matching unchanged references in T003/T008/T011, rather than rerunning the same baseline unnecessarily; record commands, exit codes, selected-case counts, failures/skips verbatim in `specs/017-migration-friendly-fork/evidence/validation-record.md`); distinguish fixture errors and missing evidence from demonstrated contract violations and report any actual baseline violation for operator disposition — never weaken an assertion to proceed

**Checkpoint**: Baseline outcomes recorded; story work begins sequentially (never in parallel on shared files).

---

## Phase 3: User Story 1 — Config-owned fallback observation (Priority: P1) · S1 🎯 MVP

**Goal**: Recovery consumes a Config-owned observation (`selection`, currency, preparation identity) instead of reconstructing provenance/freshness (FR-001–FR-011; gates G1/G2).

**Independent Test**: Stale preparation discarded with zero send/credit; newer valid fallback (model+variant) supersedes a no-eligible decision; both exact K-REC-02 witnesses and unchanged-termination pass; SDK sibling/queued-writer and real handoff cases pass on baseline and candidate.

### Tests for User Story 1

- [X] T003 [US1] Establish Opp 1 existing-behavior reference witnesses in `packages/core/test/session-runner.test.ts` (stale discard zero send/`Step.Started`/attempt/telemetry/credit; no-eligible superseded by newer model+variant; immutable accepted attribution; both K-REC-02 cases — newer variant and newer identical selection, each exactly two preparations, exact second failure, one primary physical request, zero fallback executions, one physical attempt+telemetry; unchanged termination) using plan/evidence anchors; reuse equally decisive existing coverage and add any missing reference witness before production edits, execute on baseline prefix (reuse T002 results only where applicable), and run and record mandatory SDK cases `packages/sdk/test/embedded.test.ts:2333` (sibling staged-variant) + `:2468` (queued-writer cancellation) plus Core real-handoff outcomes in the validation record
- [X] T004 [US1] Write new-owner-API tests first in `packages/core/test/config/fallback-runtime-intent.test.ts` against the real intent service for `data-model.md` `RecoveryObservation.selection`, `RecoveryObservation.isCurrent`, `RecoveryObservation.preparationKey` (unchanged/newer-identical/variant/clear/committed transitions; key distinctness/stability; zero protected reads on recheck) — expected not to compile/run until T005, not a baseline failure

### Implementation for User Story 1

- [X] T005 [US1] **First S1 production edit**: append the exact `observeRuntime`/`RecoveryObservation` implementation from `specs/017-migration-friendly-fork/research/implementation-evidence.md` §Proposal 1 to `packages/core/src/config/fallback.ts` beside `resolveRuntime`, preserving resolver export, identity equivalence classes, and per-execution `isCurrent` reads (`data-model.md` `RecoveryObservation.selection`, `RecoveryObservation.isCurrent`, `RecoveryObservation.preparationKey`); immediately execute T004 owner-API tests with the native Core runner before proceeding to T006
- [X] T006 [US1] Consume the observation in `packages/core/src/session/runner/llm.ts`: `Candidate { ref, observation }`, composite preparation identity, `freshIntent` as re-executed `isCurrent`, retained no-eligible observation — preserving every preparation checkpoint, final selected-sender acceptance, dispatch credit, failed-preparation exclusion, attempted identity, cancellation/backoff/handoff (`data-model.md` `Candidate.ref`, `Candidate.observation`, `RecoveryObservation.isCurrent`, `RecoveryObservation.preparationKey`)
- [X] T007 [US1] Execute G1/G2 targeted gates per `specs/017-migration-friendly-fork/quickstart.md` (Core focused command + SDK embedded mandatory cases + core/sdk typechecks; confirm named cases execute, non-zero selection), run temporary cached-freshness and dropped-observation sensitivity controls then restore candidate bytes and re-run affected cases, record evidence, and save cumulative `01-config.patch` + SHA-256 per quickstart recipe verifying it reconstructs the Opp-1-only variant from pinned HEAD

**Checkpoint**: US1 independently testable; patch `01-config` recorded. Continue to US2 without separate acceptance.

---

## Phase 4: User Story 2 — Publisher-owned durable-result evidence (Priority: P1) · S1

**Goal**: Publisher directly establishes durable-result existence; runner consumes it with the independent joined-fiber veto (FR-012–FR-020; gate G3).

**Independent Test**: Publisher cases (uncalled/unresolved/provider-error/repair/failed-publication) plus separate otherwise-eligible ordinary-retry and distinct-fallback veto controls with positive counterparts, exact counts and repair-before-step-failure ordering.

- [X] T008 [US2] Establish Opp 2 baseline references in `packages/core/test/session-runner-tool-events.test.ts` and `packages/core/test/session-runner.test.ts` (existing settled/ambiguity/defect/simultaneous-failure anchors per plan), add otherwise-eligible ordinary-retry and distinct-fallback publication-rejection controls with matching positive eligibility counterparts, and run on the qualified prefix — a successful-stream publication failure alone does not establish either veto; before T009 write tests for the new publisher API covering uncalled partial input (ignored), called-unresolved (false), durably recorded provider-returned error (true), synthetic terminal repair without a result (false), and rejected result publication (false). Reuse existing equally decisive behavioral reference assertions on the pre-edit prefix; new API tests execute once that API exists, not as fabricated baseline failures
- [X] T009 [US2] Add `allCalledToolsHaveResults()` from the existing tool map in `packages/core/src/session/runner/publish-llm-event.ts`; run the new publisher API tests from T008 before consuming it in `packages/core/src/session/runner/step.ts` as `tools.failure === undefined && publisher.allCalledToolsHaveResults()`, preserving `ToolFacts`, post-join evaluation, repair ordering and provider failure identity (`data-model.md` Publisher tool state `called`, `settled`, `resulted`, `terminal`)
- [X] T010 [US2] Execute G3 gates per quickstart (publisher/runner/step focused cases + core typecheck), run a temporary settled-as-resulted wrong-predicate sensitivity control that must fail publisher/veto witnesses then restore and re-run, record evidence, and save cumulative `02-publisher.patch` + SHA-256 per quickstart recipe

**Checkpoint**: US2 independently testable on the cumulative candidate; patch `02-publisher` recorded.

---

## Phase 5: User Story 3 — Single decode authority (Priority: P1) · S1

**Goal**: One authoritative representation of accepted provider-native decode (FR-021–FR-027; gate G4).

**Independent Test**: Attempt-level delayed-publication arbitration (native accepted blocks later estimates), invalid/prefill-only estimate allowance, and same-assistant discard isolation — standalone estimator tests insufficient.

- [X] T011 [US3] Establish Opp 4 baseline attempt arbitration references in `packages/core/test/session-step.test.ts` (delayed-publication, invalid/prefill allowance, discard isolation witnesses against existing behavior; retained anchors in `packages/core/test/session-telemetry.test.ts` and held-MLX control in `packages/core/test/session-runner.test.ts`), reuse equivalent existing cases, add missing decisive attempt-level references before T012 and execute them on the qualified prefix (`data-model.md` Attempt telemetry state `decode`, `prefill`, `telemetryOpen`)
- [X] T012 [US3] In `packages/core/src/session/runner/step.ts` remove `providerDecodeAccepted` and derive estimate/fallback suppression from `decode?.source === "provider-native"`, preserving validity checks, synchronous acceptance before queued publication, prefill, MLX/Splash precedence and finalize/discard ordering (`data-model.md` Attempt telemetry state `decode`, `prefill`, `telemetryOpen`)
- [X] T013 [US3] Execute G4 gates per quickstart (telemetry/step/runner focused cases + core typecheck), run a temporary guard-removal sensitivity control (estimate may override accepted native) that must fail the delayed-publication witness then restore and re-run, record evidence, and save cumulative `03-decode.patch` + SHA-256 per quickstart recipe

**Checkpoint**: US3 independently testable; patch `03-decode` recorded. S1 production opportunities complete.

---

## Phase 6: FR-054 — Stalled unsuccessful HTTP body witness (S1, US5 evidence part 1)

**Goal**: Conditional test-only witness that unsuccessful body consumption stays inside the timed executor (FR-054; gate G5). Production transport is not modified.

**Independent Test**: Strict-bar check recorded; if no equally decisive witness exists, new test shows prompt 500 headers, pending consumption begun, finite chunk-only deadline completing boundedly while held, wrapped status semantics preserved, clean cleanup.

- [X] T014 [US5] Perform the one targeted FR-054 strict-bar coverage check across `packages/ai/test/` (required elements: promptly rejected status, pending body read observed, executor consumption begun, chunk deadline fired, bounded completion with correct status/error semantics; fixtures `dynamicResponse`/`heldSseBody`), recording per-element results in the validation record (`data-model.md` HTTP response-body path)
- [X] T015 [US5] If T014 does not establish an equally decisive existing witness, add the narrow deterministic witness in `packages/ai/test/http-timeout.test.ts` using the actual executor fixtures. Whether retained or added, execute the witness and promptly completed rejection / healthy long-stream positive controls: prompt status 500, executor consumption reaches a controlled pending body read, request still pending before the finite chunk deadline (`chunk: 1_000`, headers/total disabled), deadline-fired bounded completion before held-read release, baseline-accurate wrapped HTTP failure semantics, clean reader/fiber cleanup. Completion must not be caused by a competing timeout, watchdog, fixture release or unrelated failure. Establish sensitivity with the bounded deliberately-unprotected-body diagnostic control (watchdog detection only, restore candidate and rerun affected cases); reuse equally decisive executed sensitivity evidence if available for these exact bytes. Run applicable AI gates + typecheck per quickstart, stop for operator disposition on any actual baseline contract violation, and save cumulative `04-http-witness.patch` (repeat prior bytes if unchanged) + SHA-256

**Checkpoint**: First IMPLEMENT stops after T015 (T001–T015 complete with passing applicable gates and patches `01`–`04` recorded, or explicit HOLD on an unresolved required gate). Report completed tasks, decisive evidence, actual changed paths, patch identities and remaining scope. No S1 independent acceptance cycle. Do not start S2 in this invocation.

---

## Phase 7: User Story 4 — Consistent managed-service observation (Priority: P2, Conditional) · S2

**Goal**: One synchronous completed-probe interpretation shared by Promise and Effect clients, or evidence-backed retention (FR-028–FR-034; gate G6).

**Independent Test**: Both runtime families pass the full matrix (adoption, no-response recovery, rotation, timeout scoping, registration change, absent/present, unusable refusal) with actual spawn/signal/PTY consequences — implemented or retained.

- [X] T016 [US4] Establish and run the both-client baseline matrix per quickstart (`packages/client/test/service-decision.test.ts`, `service-reconnect.test.ts`, `service-fallback.test.ts`, `fixture/service-policy.ts` scenarios for both Promise and Effect); reuse equally decisive existing coverage and add only missing reference scenarios at the actual public-client/effect boundary; execute the complete required matrix on the qualified prefix and record per-client outcomes before any Opp 3 edit (`data-model.md` Completed probe evidence `info`, `timedOut`, `observed`, `tlsCaMode`)
- [X] T017 [US4] Implement the narrow tagged shared interpretation (stale/refused/current) in `packages/client/src/service-probe.ts` and consume it in `packages/client/src/promise/service.ts` and `packages/client/src/effect/service.ts` (`discover` after absence shortcuts; `ensure` freshness/refusal/timeout ordering), preserving runtime loops, full credential identity, later lifecycle rereads, `incumbent` address semantics and `stopChecked` — retain current implementations only on a concrete FR-030 contradiction recorded with source evidence (`data-model.md` Completed probe evidence `info`, `timedOut`, `observed`, `tlsCaMode`, timeout accumulator `info`/`count`)
- [X] T018 [US4] Execute G6 gates per quickstart (client focused command + typecheck; both-client rotation/timeout-scope/registration-change/absent-present/unusable cases with actual spawn/signal/PTY counts), if sharing is implemented, run a temporary stale-acceptance sensitivity control that must fail rotation/registration witnesses, restore and re-run; if retained under FR-030, execute and record the same complete matrix on retained code and prove sensitivity for any missing witness supplied in T016 without forcing a production refactoring, record evidence, and save cumulative `05-managed-service.patch` + SHA-256

**Checkpoint**: US4 disposition implemented or retained with evidence; patch `05-managed-service` recorded.

---

## Phase 8: FR-037/Q1 — Portable PTY and composer assertions (S2, US5 evidence part 2)

**Goal**: Targeted, operator-authorized replacement of implementation-dependent assertions only (FR-037; gate G7).

**Independent Test**: PTY replacements accept reordered params and reject wrong/missing/duplicate/extra/path/origin/credential cases; composer replacements equivalence-proven or retained-with-reason; assertion inventory shows no unexplained reduction.

- [X] T019 [US5] Execute the affected original PTY scenarios before editing (reuse applicable unchanged results); replace exactly the two serialized PTY socket-URL assertions in `packages/client/test/solid-pty.test.ts` (authenticated socket and path-prefix cases) with semantic assertions — protocol, exact origin, exact prefixed pathname, empty userinfo/hash, complete sorted parameter entries (names/values/multiplicities, no extras) — preserving ticket/header/`binaryType`/admission/frame assertions, with temporary accept-reordered/reject-wrong controls (removed after) and old/new mapping recorded in the validation record
- [X] T020 [US5] Establish the affected original composer behavior before any assertion replacement in `packages/app/src/session/composer/selection.test.ts`; replace only per-expectation candidates (plan areas: exchange, claims, direct-primary/D-M incl. private idle/effect objects) where an existing fixture proves the preserved guarantees behaviorally (selected values/variants, writes, failure/reconciliation outcomes, report counts/identities); retain every assertion without a demonstrably equivalent-or-stronger counterpart and record the reason; run applicable temporary spurious-restore/duplicate-report/superseded-write sensitivity controls for the actual replacements (removed after); no new harness, no production edits, no count padding
- [X] T021 [US5] Execute G7 gates per quickstart (client focused command incl. `solid-pty.test.ts` + client typecheck; App browser-conditions command for `packages/app/src/session/composer/selection.test.ts` + app typecheck), record old/new mappings and sensitivity outcomes, and save cumulative `06-portable-tests.patch` + SHA-256

**Checkpoint**: FR-037 disposition complete; patch `06-portable-tests` recorded.

---

## Phase 9: User Story 5 — Remaining evidence obligations (Priority: P1) · S2

**Goal**: Complete the review candidate: broader validation once, assertion preservation proof, proportional evidence record (FR-035–FR-042, FR-049–FR-053; gates G8 readiness).

**Independent Test**: Every required decisive scenario has applicable executed deterministic evidence, including positive controls; no required assertion loss beyond authorized equivalent Q1 mappings, and equal-or-greater count and strength for unaffected behavior; patches `01`–`06` verified against pinned HEAD. A recorded limitation does not substitute for required evidence (SC-006); missing or failing mandatory evidence blocks completion and G9 ACCEPT. F04 and other explicitly out-of-scope lanes retain their existing limits.

- [X] T022 [US5] Execute applicable broader package validation and typechecks once at the completion boundary per `specs/017-migration-friendly-fork/quickstart.md` (reuse valid targeted test and typecheck results for unchanged inputs; rerun affected checks after edits, without repeating unchanged suites, no zero-case selections, no masked exit codes), and compile `specs/017-migration-friendly-fork/evidence/validation-record.md` (commands/exit codes/counts/named cases, assertion inventory with only Q1-authorized mappings, per-group patch paths/SHA-256 with content + untracked-bytes verification, limitations and unexecuted controls; F04 recorded OPEN). Missing, failed or unexecuted mandatory scenarios/gates remain HOLD, not completed by documenting a limitation
- [X] T023 [US5] Assemble the G9 review candidate index in `specs/017-migration-friendly-fork/evidence/validation-record.md` mapping applicable pre-acceptance FR-001–FR-054 and gates G0–G8 to task evidence (ranges/references, not reproduced spec text; FR-043–FR-048 deliverables pending T024–T025 until actually complete; FR-052 reserved for G9; FR-055/FR-056 explicitly post-acceptance), listing all dispositions (implemented, FR-030 retention if any, FR-054 outcome, composer retains with reasons) and confirming original research/draft bytes are unchanged; do not claim product/test evidence readiness with any mandatory G0–G8 obligation unresolved

**Checkpoint**: Product/test evidence complete only when required G0–G8 obligations are satisfied; prepare US6 deliverables next, still pre-acceptance.

---

## Phase 10: User Story 6 — Maintenance records and reusable skill (Priority: P2) · S2

**Goal**: Narrow Keeper/Seam updates and the final skill candidate, ready for G9 — neither activated nor claimed accepted before the verdict (FR-043–FR-048).

**Independent Test**: Keeper/Seam diffs reflect actual ownership with historical lessons preserved; skill candidate at the required path is byte-identical to what G9 reviews; originals untouched.

- [X] T024 [US6] Apply narrow ownership updates to `specs/016-upstream-contract-preservation/maintenance/fork-keepers.md` and `specs/016-upstream-contract-preservation/maintenance/fork-seams.md` only (Config observation, publisher predicate, decode authority, shared probe interpretation, FR-054 witness location), preserving historical causal lessons, forgettable-rule notes and F04 limitations; leave `fork-contract.md` behavior unchanged and regenerate nothing
- [X] T025 [US6] Write the final reviewed skill candidate to `specs/017-migration-friendly-fork/skill/migration-friendly-fork/SKILL.md` from `specs/017-migration-friendly-fork/research/migration-friendly-fork/SKILL.md` plus actual implementation lessons (owner-local evidence, semantic coupling, forgettable rules, independent authorities, portable assertions, wrong alternatives/failure mechanisms; demonstrated lessons distinguished from hypotheses), verifying preserved study/draft bytes unchanged; finalize the T023 index for actual T024–T025 deliverables — do not install or activate before G9

**Checkpoint**: Second IMPLEMENT stops after T025 with the complete S1+S2 candidate (code, tests, evidence, maintenance, skill bytes) ready for independent G9 review, or explicit HOLD with the exact unresolved requirement. T026 belongs to the independent reviewer; T027–T028 remain operator-controlled post-acceptance work.

---

## Phase 11: G9 Independent Acceptance & Post-Acceptance

**Purpose**: One independent acceptance over the whole feature; strictly post-acceptance actions afterward. No story label (cross-cutting closure).

- [X] T026 Independent final acceptance (G9): a reviewer other than the implementer establishes the justified disposition of the complete S1+S2 candidate against spec/plan/gates G0–G8, patches `01`–`06`, Keeper/Seam updates and final skill bytes, recording the verdict in `specs/017-migration-friendly-fork/evidence/g9-acceptance.md` without claiming F04 or unrelated-gate closure; any substantive post-review change receives targeted re-review before acceptance
- [X] T027 Post-acceptance only (after G9 ACCEPT): record accepted identities (pinned HEAD, patch SHA-256 set, reviewed skill bytes) in `specs/017-migration-friendly-fork/evidence/g9-acceptance.md` and activate the exact reviewed skill bytes for ordinary fork development per FR-056 — no byte changes during activation, no activation before acceptance
- [X] T028 Post-acceptance only (separate, non-gating): record the FR-055 experiment definition in `specs/017-migration-friendly-fork/evidence/migration-experiment.md` as a follow-up (original vs complete qualified feature, skill withheld from both arms, endpoints pinned before outcomes, aggregate-effect reporting only); execution requires separate authorization and never gates implementation acceptance

---

## Dependencies & Execution Order

### Slice and phase order (strictly sequential)

- **Phase 1 → 2**: T002 baseline record blocks all production edits.
- **S1 (Phases 3–6)**: US1 → US2 → US3 → FR-054, in T-ID order. Cumulative patches `01`→`04` are taken against pinned HEAD after each group; each later patch includes earlier groups (overlapping `step.ts`/`session-runner.test.ts` changes accumulate in one candidate, never in parallel).
- **S2 (Phases 7–10)**: US4 → FR-037 → remaining US5 → US6, patches `05`–`06`, then broader validation (T022) once.
- **G9 (T026)**: Depends on T001–T025 complete candidate. **Post-acceptance (T027–T028)**: Depend on G9 ACCEPT only; T028 execution additionally requires separate authorization.

### User story dependencies

- **US1 (P1)**: Independent MVP pattern-setter; no story dependencies. Opp-1-only variant reconstructible from `01-config.patch` alone.
- **US2 (P1)**: Builds on the qualified US1 prefix only cumulatively (shared `step.ts`/`session-runner.test.ts`); independently testable via G3.
- **US3 (P1)**: Same cumulative-prefix relationship; independently testable via G4.
- **FR-054 [US5] (S1)**: Test-only; independent of US1–US3 production edits, sequenced after them for patch attribution.
- **US4 (P2, conditional)**: Independent of S1 production code; sequenced in S2. Both implemented and retained dispositions pass the same G6 matrix.
- **FR-037 [US5] (S2)**: Test-only; depends on no production change.
- **US5 remaining (P1)**: Depends on all prior groups' evidence (T022–T023).
- **US6 (P2)**: Keeper/Seam/skill candidates depend on actual implemented ownership (T024–T025), ready before G9.

### Within each opportunity

Baseline reference witnesses → new-API tests (where applicable) → smallest production edit → targeted gates → bounded sensitivity control with restore/re-run → evidence + cumulative patch. Run the new owner API tests as soon as the owner edit exists. Reuse valid executed evidence for unchanged inputs; do not rerun identical suites/typechecks just to populate another gate. No separate architectural audit or acceptance between opportunities.

### Parallel opportunities

None. No [P] markers: `step.ts` and `session-runner.test.ts` are shared across Opportunities 1/2/4, and cumulative attribution requires sequential patch capture. Parallelizing any two tasks would contradict the two-slice order.

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1–2 (baseline identity + G0 record).
2. Complete Phase 3 (US1): `01-config.patch` reconstructs the Opp-1-only variant — the migration experiment's isolated arm remains available without another agent invocation.
3. Validate US1 gates G1/G2 and save `01-config.patch`; continue directly to US2 in the same S1 invocation when they pass. No separate MVP stop or review.

### Incremental Delivery (approved slices)

1. **S1 completion**: US2 (G3, patch `02`) → US3 (G4, patch `03`) → FR-054 (G5, patch `04`). Core ownership simplification qualified as one slice; no intermediate acceptance.
2. **S2 completion**: US4 (G6, patch `05`) → FR-037 (G7, patch `06`) → remaining US5 broader validation/evidence (T022–T023) → US6 Keeper/Seam + skill candidates (T024–T025).
3. **G9**: One independent acceptance of the complete candidate (T026).
4. **Post-acceptance**: identities + skill activation (T027); FR-055 experiment separately/non-gating (T028).

## Requirement and Gate Coverage

| Requirements / gates | Tasks |
| --- | --- |
| FR-001–FR-011; G1, G2; K-CFG-02, K-REC-01/02 | T003–T007 |
| FR-012–FR-020; G3; K-REC-03 | T008–T010 |
| FR-021–FR-027; G4; K-TEL-01/02 | T011–T013 |
| FR-054; G5 | T014–T015 |
| FR-028–FR-034; G6; K-TLS-01/02 | T016–T018 |
| FR-037 (Q1); G7; FR-035 assertion preservation | T019–T021 (+ T002/T022 inventory) |
| FR-035–FR-042, FR-049–FR-053; FR-050 (no new surface), FR-051 (slice structure); G0, G8 | T002, T022–T023 (structure: slice table + Dependencies) |
| FR-043–FR-048; US6 deliverables | T024–T025 |
| FR-052; G9 independent acceptance | T026 |
| FR-055 (experiment), FR-056 (skill activation) | T027–T028 (post-acceptance only) |
| F04 remains OPEN | T022–T023 records; T026 verdict must not claim closure |

## Notes

- [P] tasks = different files, no dependencies — intentionally none here (see Dependencies).
- Commit after each task: **never** — the agent stages/commits nothing; operator checkpoints/patch records only (quickstart recipe).
- Validate each checkpoint within the assigned slice and continue after its required gates pass; stop on an actual unresolved mandatory gate or at the authorized slice boundary. A baseline contract violation stops the affected work for operator disposition instead of expanding scope. The cumulative attribution and temporary sensitivity controls qualify this feature and its planned comparison; they are not a new mandatory workflow for every future fork change.
- Avoid: vague tasks, same-file parallel edits, weakened assertions, helper-only PASS where send/persistence/lifecycle/ordering decides, experiment outcomes as acceptance gates, skill activation before G9 ACCEPT.
