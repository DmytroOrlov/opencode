# Independent Specification Review Record — Feature 016

**Feature**: `specs/016-upstream-contract-preservation`
**Recorded**: 2026-12-01
**Scope**: Targeted remediation of independently verified specification review findings SR-01 through SR-09, followed by the mandatory Clarify gate.
**Status**: Specification review findings remediated in the specification. Clarify is complete: OD-1 option A and the verified 30,000–300,000 ms adaptive clamp were selected by the operator. Plan and Tasks artifacts are complete as documentation, and the targeted post-Tasks HOLD closure (AN-01–AN-08) is recorded below. Independent Analyze subsequently returned HOLD with IA-01–IA-08; the coordinator's documentation remediation is recorded below. Targeted independent closure of those changed decisions, implementation authorization and final Convergence are not claimed by this record.

## Finding disposition

| ID    | Severity | Finding                                                                                                                                  | Changed sections                                                                                                                                                | Resolution evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Remaining status                                                                                                                                                                                             |
| ----- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SR-01 | HIGH     | Explicit whole-request timeout was conflated with default SSE read-idle liveness.                                                        | FR-031 replaced; FR-028, NR-013, US3.5, Edge Cases, FM-RES-04, EQ-1, SC-006 synchronized.                                                                       | FR-031 now preserves header timeout, explicit whole-request timeout, disabled-timeout semantics, applicable provider defaults, and explicit precedence without conflating layers. SC-006 names distinct negative controls for healthy idle-exceeding stream without total deadline, silent pending read, explicit total deadline expiring during body activity, cancellation without recovery, and disabled timeout. Verified source evidence: `RequestTimeout`/`timeoutConfig` in `packages/ai/src/schema/options.ts`; optional total budget in `packages/ai/src/route/transport/http.ts`.                                                                                                                                                    | Closed in specification. No runtime claim.                                                                                                                                                                   |
| SR-02 | HIGH     | Adaptive Splash clamp could be replaced by the generic 900,000 ms chunk default.                                                         | FR-029, FR-030, US3.7, SC-006, FM-RES-05, C-5, EQ-11.                                                                                                           | FR-029 preserves the verified initial 300,000 ms deadline, 30,000–300,000 ms calibrated clamp, five qualifying samples, 100 ms minimum, nonempty reads, longest-sample exclusion, ten-times multiplier, per-response ownership, and fixed per-read deadline. The generic 900,000 ms chunk default is recorded as a different timing layer. C-5/EQ-11 record the verified baseline and the historical wording difference.                                                                                                                                                                                                                                                                                                                       | Closed by Clarify — operator confirmed the verified 30,000–300,000 ms clamp. Default-promotion gates remain outstanding.                                                                                     |
| SR-03 | HIGH     | Configuration initiation order, early intent, sparse patch semantics, and declared public failure contracts were incomplete.             | FR-016, FR-017, FR-018, FR-019, US2.8–US2.13, SC-021, FM-RES-09, FM-RES-10.                                                                                     | FR-016 now reserves commit order before validation, stages intent only after validation, persists in initiation order, releases invalid/cancelled positions, prevents late-validation and older-writer overwrite, and keeps newer intent visible. FR-017 applies sparse patches against the latest committed document. FR-019 preserves independent outcomes, client-disconnect vs server-cancellation distinction, `CONFIG_COMMITTED_BUT_UNPUBLISHED`, `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE`, generated-client observability, and caller compensation/reconciliation. US2 adds out-of-order validation, earlier-failure/later-success, later-precommit-failure, sparse-patch, and disconnect scenarios.                             | Closed in specification. Assertion inventory and runtime evidence remain later gates.                                                                                                                        |
| SR-04 | HIGH     | Model-pair selection correctness was reduced to presentation/layout.                                                                     | US9; FR-066–FR-075; NR-041–NR-058; FM-MP-01–FM-MP-07; SC-022.                                                                                                   | Restored provider-plus-model identity, symmetric exchange, variant preservation/clearing, named-variant precedence, explicit None vs inactive Same model, existing primary/global fallback ownership, immediate user-action-order display, per-owner persistence ordering and stale suppression, fallback-owner serialization without late overwrite, newer-selection supersession of pending exchange compensation, acknowledgment-window non-failure, cross-slot failure isolation, bounded exchange compensation, one failure report, hidden/default opposite-slot selection, and composer/recovery equivalence. The 001 FR-008 controller-local FIFO is recorded as amended by 010 FR-015/FR-018/FR-026/FR-032, not mechanically combined. | Closed in specification. Plan must demonstrate observable ordering/isolation/rollback under the later owner constraints; an explicit contract decision is required if that cannot be done without narrowing. |
| SR-05 | HIGH     | OD-1 was implicitly treated as accepted in US1.7 and had circular/contradictory gate text.                                               | US1.7, FR-009, NR-010, SC-002, SC-003, SC-014, SC-019, EQ-7, OD-1, C-1.                                                                                         | US1.7 and FR-009 now record the accepted OD-1 option A amendment and its retained protections. NR-010 forbids expanding the accepted interval or using it to replay input or renew authority. SC-002/SC-003 assess the option A boundary. SC-014 records the accepted guarantee and residual interval. SC-019 no longer requires OD-1 to remain undecided at final convergence. EQ-7 is closed as not applicable under option A. OD-1 records the operator decision and required Electron/Desktop evidence.                                                                                                                                                                                                                                    | Closed by Clarify — option A accepted. Evidence remains a post-authorization gate.                                                                                                                           |
| SR-06 | HIGH     | Gate sequence was circular between pre-implementation HOLD and post-implementation acceptance.                                           | M1 item 6; FR-062; SC-016; Assumption A9; HOLD/Gate Status.                                                                                                     | Sequence now distinguishes specification review/remediation, Clarify, Plan, Tasks, Analyze, explicit implementation authorization, slice implementation, slice review, targeted slice-close-hold, and final Convergence. Pre-implementation HOLD no longer requires post-implementation tests, slice reviews, or final Convergence. Plan-level source ownership evidence remains a Plan/Analyze input, not a Clarify product question.                                                                                                                                                                                                                                                                                                         | Closed in specification. Gate status is recorded in HOLD/Gate Status.                                                                                                                                        |
| SR-07 | MEDIUM   | Source scope and validation proportionality were under-specified.                                                                        | Source Traceability Ledger intro; FR-057, FR-058, FR-059, FR-060; SC-010, SC-013, SC-014; Evidence Taxonomy and Proportionate Evidence Reuse; validation lanes. | The ledger now records 511 distinct historical FR/NR/SC identifiers, requires all source-defined success criteria and approved amendments, forbids ranges from defining a smaller inventory, retains superseded requirements only with source/amendment mapping, and permits shared evidence sets. Evidence classification now separates unaffected proven contracts, changed seams, rehomed assertions, baseline gaps, baseline defects, new artifacts/runtimes, and unproven claims. Existing evidence is reusable only with demonstrated applicability; changed seams/new artifacts require fresh validation; historical controls are not blindly rerun.                                                                                    | Closed in specification. Full ledger expansion belongs to Plan/Tasks/Analyze.                                                                                                                                |
| SR-08 | MEDIUM   | Remaining commit-message contracts were not fully represented.                                                                           | FR-013, FR-018, US2.13, FR-022, FR-025, FR-027, FR-048, FR-055, FR-056, US5.10, FM-TEL-06, EQ-15.                                                               | Added verified filesystem namespace and canonical configuration-directory identity, path-alias coordination and distinct-resource isolation; compaction precedence, blocked-work, and unsafe-interruption guards; HTTP client abort vs server cancellation; physical dispatch attribution; fallback-status localization parity; MLX configured RequestExecutor, executor-wide/scoped/prepared-request hooks, injected transports, redirect rejection, actual streamed cancellation, identical transport/credential feed reuse, RequestInit preservation with Bun request timeout disabled, and independent transport/credential/redirect coverage. Added the TLS future-maintenance architecture-selection principle.                          | Closed in specification. MLX transport and ownership evidence remains a Plan/Analyze gate.                                                                                                                   |
| SR-09 | MEDIUM   | Checklist overclaimed document quality and did not distinguish execution, assertion inventory, review, Analyze, or Convergence outcomes. | `checklists/requirements.md`; this record.                                                                                                                      | Checklist now distinguishes document completeness from requirement consistency, execution, assertion inventory, review, Analyze, and Convergence. The requirements-unambiguity and all-FR-acceptance items were unchecked pending Clarify and checked after the two recorded decisions. The feature-meets-outcomes item remains unchecked because no execution occurred. The review/execution accounting table records the separate statuses.                                                                                                                                                                                                                                                                                                  | Closed in specification for accounting. No independent clean verdict, Analyze pass, test pass, or Convergence pass is claimed.                                                                               |

## Clarify decisions

| Decision                                    | Status              | Recorded outcome                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OD-1 — established WebSocket frame dispatch | Resolved 2026-12-01 | Operator selected option A: accept the documented existing established-WebSocket limitation for this migration, retaining all protections for new requests, handshakes, tickets, post-ticket validation, retired SDKs, credential revocation, main-process hooks, renderer observation, and post-observation frame denial. Only the pre-observation interval for already-established sockets is permitted; no upper bound, input replay, renewed authority, new tickets, or new upgrades are permitted. Feature 016 records the explicit amendment to feature 015 FR-020. |
| Adaptive clamp wording                      | Resolved 2026-12-01 | Operator selected preserving the verified 300,000 ms initial deadline and 30,000–300,000 ms calibrated clamp. The historical feature 009 wording is treated as historical and belonging to a different timing layer. Exact provider/request/executor default precedence remains a bounded Plan evidence question.                                                                                                                                                                                                                                                         |

## Plan-phase residual corrections (2026-12-01)

| ID  | Correction                                                                                       | Disposition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Model-pair actions were incorrectly globally serialized.                                         | FR-070 replaced with immediate user-action-order display, per-owner persistence ordering, fallback-owner serialization without late overwrite, newer-selection supersession of pending exchange compensation, and no global action queue or cross-owner settlement barrier. US9.4, FR-075, the historical relationship paragraph, FM-MP-04, and SC-022 synchronized. The 001 FR-008 FIFO is recorded as amended by 010 FR-015/FR-018/FR-026/FR-032. Invalid 014 FR-055 references replaced with 016 FR-055. |
| C2  | Declared configuration HTTP contract was incomplete.                                             | FR-019 appended with the `PATCH /api/experimental/config` contract: declared `CONFIG_COMMITTED_BUT_UNPUBLISHED` and `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE` HTTP 500 codes, no fabricated generic code, 204 for diagnostic-only success, and generated Promise/Effect observability. US2.14, SC-021, and FM-RES-10 synchronized.                                                                                                                                                                    |
| C3  | OD-1 success criteria did not distinguish unadmitted incumbents from denied established sockets. | SC-002 now separates zero new protected work on unadmitted authority from zero post-observation input/control frames on an already-established socket, with the accepted pre-observation interval as the only exception.                                                                                                                                                                                                                                                                                    |
| C4  | Residual circular gate wording remained.                                                         | Established Product Decisions item 17 replaced. Pre-implementation reviews, decisions, Plan, Tasks, Analyze, and explicit authorization govern permission to start implementation; post-implementation validation, slice review, and final Convergence govern closure and acceptance.                                                                                                                                                                                                                       |

## Plan artifacts (2026-12-01)

| Artifact                                                            | Purpose                                                                                                                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `plan.md`                                                           | Architecture plan, technical context, constitution check, Git strategy, S1–S6 slices, validation/traceability strategy, HOLD status. |
| `research.md`                                                       | Consolidated verified architecture decisions, rejected alternatives, and narrow evidence gaps.                                       |
| `data-model.md`                                                     | Logical entities, invariants, and state transitions.                                                                                 |
| `contracts/s1-transport-telemetry.md` … `s6-composer-model-pair.md` | Changed integration boundaries per slice.                                                                                            |
| `contracts/source-ownership-map.md`                                 | Current owner, disposition, and contract carried.                                                                                    |
| `contracts/slice-dependency-map.md`                                 | Dependency graph, checkpoints, validation tiers, adjustment rule.                                                                    |
| `contracts/traceability-schema.md` and `.json`                      | Machine-readable ledger schema for Tasks expansion.                                                                                  |
| `quickstart.md`                                                     | Current validation commands and staged execution gates.                                                                              |

No Plan artifact claims compiled behavior, assertion survival, runtime validation, Analyze success, or Convergence.

## Targeted consistency check (2026-12-01)

- **Idle vs explicit total timeout**: consistent across FR-028, FR-031, NR-013, US3.5, Edge Cases, FM-RES-04, EQ-1, and SC-006. The idle layer, explicit total layer, disabled semantics, and cancellation are distinct.
- **Adaptive 300s vs generic 900s**: FR-029, FR-030, SC-006, FM-RES-05, C-5, and EQ-11 preserve the 30,000–300,000 ms adaptive clamp and identify the 900,000 ms generic chunk default as a different layer.
- **Configuration ordering**: FR-016–FR-019, US2.8–US2.13, SC-021, and FM-RES-09/FM-RES-10 make initiation-order reservation, validation-before-staging, early intent, late-validation suppression, sparse latest-document patches, independent outcomes, and public failure identities explicit.
- **Model-pair correctness**: US9, FR-066–FR-075, NR-041–NR-058, FM-MP-01–FM-MP-07, and SC-022 represent asynchronous selection, exchange, variant, fallback-effectiveness, rollback, ownership and the five failure classes beyond layout.
- **OD-1**: resolved by operator option A; US1.7, FR-009, NR-010, SC-002, SC-003, SC-014, SC-019, and the decision register are consistent. EQ-7 is closed as not applicable. No required final “undecided” state remains.
- **Gate sequence**: M1 item 6, FR-062, SC-016, Assumption A9, and HOLD/Gate Status distinguish pre-implementation authorization from post-implementation acceptance. No pre-implementation requirement depends on slice review, final tests, or Convergence.
- **Source scope**: the source ledger records 511 historical identifiers and requires all source-defined success criteria and approved amendments to be expanded. FR-057 and the checklist do not treat ranges as the complete inventory.
- **Evidence reuse**: FR-059, FR-060, SC-010, SC-013, SC-014, and the proportionate-evidence table make reuse conditional on demonstrated applicability and require fresh evidence for changed seams and new artifacts.
- **Commit-message invariants**: resource namespace/canonical identity, compaction precedence and safety guards, fallback localization, physical dispatch attribution, client-abort vs server-cancellation, MLX executor/hook/credential/redirect/RequestInit behavior, and the future-maintenance owner criterion are represented.
- **Checklist accounting**: 15/16 checked; only “Feature meets measurable outcomes” remains unchecked because no acceptance execution or Convergence run occurred.

## Scope and invariants

- Only `spec.md`, `checklists/requirements.md`, and this review record are modified by this remediation.
- No source code, tests, historical specifications, constitution, branches, commits, refs, or implementation were modified.
- No rebase, merge, cherry-pick, checkout, reset, fetch, dependency installation, runtime validation, Plan, or implementation was performed.
- No behavioral outcome, acceptance-test execution, Analyze pass, or final Convergence verdict is claimed.

## Contract preservation audit

The historical extraction omitted eight suffixed feature 007 IDs. The corrected source census identifies 511 actual definitions, and a separate 010 FR-017 reaffirmation (512 indexed occurrences). All 120 historical documents were verified against the pinned local Git tree. The CP annex records specific additional contractual refinements and a strict completeness gate. This is not a verdict that all historical blocks have been semantically classified, mapped or validated. Implementation remains HOLD.

## Independent post-Tasks review — HOLD

AN-01–AN-08 were open. The targeted closure below addresses the mechanical and semantic corrections. See `audit/independent-analyze-findings.md` for the original findings. The source census remains valid; independent Analyze is still required and no semantic PASS is claimed. Derived registers were regenerated once after the reviewed mapping changes. No Git strategy approval, implementation, or runtime execution is recorded.

## Targeted post-Tasks HOLD closure (2026-12-01)

This remediation addresses independent post-Tasks findings AN-01–AN-08. It is documentation/planning closure only. It does not claim independent Analyze PASS, implementation readiness, runtime validation, or Convergence.

### Approved contract decisions

| Decision                               | Status    | Effect                                                                                                                                                                                                                        |
| -------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BL-01 timeouts                         | Approved  | Preserve 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family header; explicit numeric/false precedence; no implicit total. Historical 006 300k/150k discrepancy retained. |
| BL-02 adaptive compaction              | Approved  | Restore request-local adaptive policy for eligible native local-Splash SSE compaction in S1; non-SSE, remote, explicit-override and hook-supplied summaries remain non-adaptive.                                              |
| BL-03 native-only scope                | Approved  | Adaptive support limited to the established native eligible SSE route; arbitrary AI SDK compatibility fixed; no second watchdog/algorithm.                                                                                    |
| BL-06 V2 prompt                        | Approved  | Retain V2 `POST /api/session/:sessionID/prompt` and `data: SessionInbox.User`; preserve lifetime/`resume:false`; do not restore V1 `prompt_async`/204. Original discrepancy retained.                                         |
| OD-1 / adaptive clamp / promotion gate | Unchanged | OD-1 option A, 300,000 ms initial / 30,000–300,000 ms clamp, and default-off promotion gate remain in force.                                                                                                                  |

### Finding disposition

| ID    | Disposition                                                                                                                                                          | Evidence                                                                                                                                                                                                                                                                                                                        |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AN-01 | Closed as reviewed many-to-many requirement mapping.                                                                                                                 | `traceability-ledger.json.mappings` and `source-coverage.json.mappings`; 511 unique keys, 250 multi-contract requirement edges; mandatory corrections 012-FR-004/005→TRN-05, 009-FR-022→CMP-04, 009-FR-025→CMP-06, 009-FR-031→TRN-02, 014-FR-053→TEL-01/TEL-08/GOV-03, 008-FR-017→CMP-01, 008-FR-019→CMP-07.                    |
| AN-02 | Closed for structural/source classification; the independent semantic Analyze subsequently returned IA-01–IA-08, and only the changed decisions are to be re-closed. | Pinned block text is read from Git objects and digest-verified; 348 task records classified as binding-correction/validation-obligation/historical-implementation-record; 4,385 blocks classified from actual text/section semantics; commit blocks have specific clause dispositions; unresolved/nonbinding material explicit. |
| AN-03 | Closed.                                                                                                                                                              | AMD-001 covers 001-FR-008 and 001-SC-003; 010 user-action-order/owner-local/C-B semantics retained; no global FIFO or cross-owner barrier.                                                                                                                                                                                      |
| AN-04 | Closed.                                                                                                                                                              | FR-032, SC-006, CP-11 and S1 contract now require exactly one bounded terminal summary per applicable SSE stream; unwrapped exceptions retained.                                                                                                                                                                                |
| AN-05 | Closed for validator structure and mutation controls.                                                                                                                | Validator checks unique source sets, many-to-many forward/reverse links, exact requirement/block digests, locator bounds, assertion spans, approved decisions/scope, candidate-only rejection, and baseline-vs-migrated harness separation. `validate-mutations.py` rejects all six required mutations.                         |
| AN-06 | Closed for the cited assertion corrections; broader assertion inventory remains Analyze work.                                                                        | AF-03 exact two-preparation/failure/count/span semantics; AF-05/05b/05c separated; AF-17 maps 009-FR-022; AF-19 maps 009-FR-025 with partial-pair caveat; AF-24/24b split schema suites; AF-11 reclassified as source evidence.                                                                                                 |
| AN-07 | Closed.                                                                                                                                                              | TBV-08 uses pinned-local `--conditions=solid`; target/migrated validation uses `--conditions=browser`; local harness not modified.                                                                                                                                                                                              |
| AN-08 | Closed as gate sequencing documentation.                                                                                                                             | Pre-implementation static readiness/authorization, decisive baseline evidence, post-edit targeted validation, slice review/HOLD closure and final Convergence are separated. Rebuilt artifacts are acceptance evidence, not permission to implement.                                                                            |

### Closure boundaries

- The earlier “only spec.md, checklists and review record” scope statement applies to the SR remediation. This targeted post-Tasks closure also updates Plan, research, quickstart, slice contracts, traceability artifacts, tasks and planning scripts; it still changes no production code or tests.

- Derived registers were regenerated once from the corrected builder after semantic mapping changes; no manual derived-JSON edit is authoritative.
- The source census and 120/4,385 identities were not re-extracted.
- No production source, tests, historical specifications, constitution, index, refs or commits were changed.
- No production tests, builds, runtime validation, dependency installation or Git integration actions were executed.
- Independent Analyze can now proceed on the complete inventory. Implementation remains HOLD until Analyze and explicit authorization.

## Independent Analyze HOLD (2026-12-01)

The independent reviewer returned **HOLD** with IA-01–IA-08 and a minimum-surface supplement. The review inputs are archived with hashes and reviewed source identities in `audit/review-inputs.md` and `audit/reviews/`:

| Input                                                  | SHA256                                                             | Verdict                    |
| ------------------------------------------------------ | ------------------------------------------------------------------ | -------------------------- |
| `audit/reviews/independent-analyze-2026-12-01.md`      | `60e01b9c7d388b4e654dd8ced8e5a86ba57222766ded34007101f31a1d806571` | HOLD; IA-01–IA-08          |
| `audit/reviews/minimum-surface-followup-2026-12-01.md` | `3cbc01809d1051d9a32a1763eeda42fc138ec082c953e70158b63c0985fe8b95` | Minimum-surface supplement |

Reviewed source identities remain common base `7828491cc9`, L `75eac78b27`, U `9e65f320a0`, reviewed HEAD `679013234e`, reviewed spec SHA `715753009ec8...`, reviewed ledger SHA `33063d589871...`.

Post-remediation planning hashes (after this documentation revision; no implementation or Git action):

| Artifact                                | SHA256                                                             |
| --------------------------------------- | ------------------------------------------------------------------ |
| `spec.md`                               | `0184c566a4f47f346c6bc3f41da677f94a5a96147ea1bf3dcc5a064482d09ad2` |
| `contracts/traceability-ledger.json`    | `751081845a5604d3a7e5e809c8481a8969727f018b607658456f0c23e1a1c1f3` |
| `contracts/source-coverage.json`        | `9752c67cf3b04987662fd17357b28caa413b1aa0e8b59ebd416555cc652f371c` |
| `contracts/assertion-preservation.json` | `54070c519fafcbebccce28d606acb10685143323006a4345406131719ba13499` |
| `contracts/baseline-discrepancies.json` | `fbfec90486cf54a7eead2c466949bdaeea90017dece8fbbd1147f35121e4afa7` |

## IA-01–IA-08 documentation remediation (2026-12-01)

This remediation is documentation and planning tooling only. It applies the operator's authoritative decisions and does not claim independent Analyze PASS.

### Operator decisions applied

| Decision                    | Effect                                                                                                                                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-B compaction option B     | Exact `Ended`/`Published` pair retained; one `Bus.publishAll` batch for new writes; `Published` sole authority; individual replay; additive durable payload evidence; one physical row.                                    |
| D-M narrow model-pair scope | Only the coalesced-primary-workspace-save-triggered two-owner restore is retired; direct rollback, proven fallback-precommit compensation, reconciliation, newer-intent protection, collision rules and one report remain. |
| D-T presentation reduction  | Duplicate live rate beside Working and optional redundant completed-header rate omitted; Working, primary slot, hover, Copy, duration, touch and both timelines remain.                                                    |
| D-R retained capabilities   | Adaptive Splash, MLX/Splash observation, generic approximation, available prefill and full bounded diagnostics retained.                                                                                                   |
| D-H historical recovery     | Trusted projections/full legacy checkpoints preserved; trusted snapshots/exports allowed; no speculative `keepID`/deletion reconstruction; no uncertain cutoff authority; limitations explicit.                            |
| D-G Git planning            | Controlled upstream-first transplant selected; original SHAs/messages preserved; not executed; `dev`, remotes, existing rebase branch, index and Spec Kit integration commit unchanged.                                    |

### Finding disposition

| Finding | Disposition                                               | Principal amendments                                                                                                                                                                                            |
| ------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IA-01   | Remediated in documentation; independent closure pending. | FR-034–FR-042, NR-016–NR-020/NR-052/NR-053, US4.1–US4.10, SC-007, S4 contract, S4 tasks/assertions; CMP-BL-01/02/03 added as pre-existing defects.                                                              |
| IA-02   | Remediated in documentation; independent closure pending. | FR-040, NR-053, fork keeper AF-19; child-copy `keepID`, boundary/unsettled exclusion and parent-only job/subagent stripping specified.                                                                          |
| IA-03   | Remediated in documentation; independent closure pending. | FR-023/FR-024, NR-054, S5 contract and tasks; actual selected-sender acceptance, injected fetch, SDK/WS boundaries, `not-sent` vs ambiguous, durable tool publisher retained.                                   |
| IA-04   | Remediated in documentation; independent closure pending. | FR-028/FR-033/FR-048/FR-050, NR-055/NR-058, S1 contract, TEL-BL-01, AF-28; one body owner, exactly one summary, MLX readiness independence, target raw Splash path.                                             |
| IA-05   | Remediated in documentation; independent closure pending. | FR-005/FR-006/FR-008, NR-056, S2 contract/tasks; checked probe/acquisition, owner-qualified replacement, system-CA flag removal, both-client evidence.                                                          |
| IA-06   | Remediated in documentation; independent closure pending. | FR-013/FR-015/FR-017, NR-057, S3 contract/tasks; SDK host/effective identity, one borrowed coordination pair, Config publication, workerd profile limit.                                                        |
| IA-07   | Remediated in documentation; independent closure pending. | FR-071/FR-072/FR-073/FR-075, NR-044, CP-12, S6 contract, AF-22, AMD-007; five failure classes and the explicit retired trigger.                                                                                 |
| IA-08   | Remediated proportionately; independent closure pending.  | Canonical rows, 10 discrepancy records, 31 assertion families, 13 targeted evidence items and changed-path dispositions updated; branch-level evidence and unverified statuses preserved. No full census rerun. |

### Newly recorded baseline defects

| ID        | Defect                                                                                     | Owner | Treatment                                                                   |
| --------- | ------------------------------------------------------------------------------------------ | ----- | --------------------------------------------------------------------------- |
| CMP-BL-01 | Deletion identity depends on the optional event log                                        | S4    | Narrow durable removal/identity record; no global event-log enablement      |
| CMP-BL-02 | Event-only replay loses projection-required metadata; terminal pair spans two transactions | S4    | Additive durable payload; option-B batch                                    |
| CMP-BL-03 | Malformed stored-row eligibility and premature client completion                           | S4    | One eligibility predicate; exact-row pending display, `Published` authority |
| TEL-BL-01 | MLX readiness can block inference dispatch                                                 | S5    | Retain adapter; independently supervise setup and readiness                 |

These are pre-existing baseline defects, not regressions caused by the future transplant.

### Gate and scope accounting

- **Recorded architecture decisions**: D-B, D-M, D-T, D-R, D-H, D-G; OD-1/BL-01/BL-02/BL-03/BL-06 and the adaptive clamp remain unchanged.
- **Documented baseline restoration tasks**: BL-02, CMP-BL-01/02/03, TEL-BL-01.
- **Remaining bounded static evidence prerequisites**: compaction removal-record source/old retained-range evidence; actual sender for each supported SDK/WS path; Config publication boundary/profile capability; trusted legacy export availability.
- **Post-edit acceptance checks**: exact pair/batch/replay; log-on/off deletion; child-copy cutoff; sender-level dispatch; MLX readiness independence; checked managed probe; dual-host binding; packaged connector/artifact lanes; generated contracts; App/browser/Lab fixtures.
- **Explicitly approved degradations**: coalesced primary workspace save may leave a valid pair requiring manual correction; duplicate live rate/header presentation omitted.
- **Unverified historical recovery limits**: missing old `keepID` and pre-upgrade deletion evidence may be unrecoverable; no retroactive recognition is promised.

### Closure boundaries

- Only feature 016 documentation and its planning tooling were changed. No production source, tests, database, build artifact, historical spec, constitution, index or Git ref was modified.
- No rebase, merge, cherry-pick, checkout, reset, stash, fetch, transplant, worktree creation, dependency installation, runtime validation, database inspection, commit or push was performed.
- Independent Analyze PASS is not claimed. The coordinator may now perform targeted independent closure of only the changed decisions; no new full historical audit is requested.
- Implementation and Git integration remain **HOLD**.

## Independent targeted S1 closure — 2026-12-01

**Verdict: PASS within S1 scope, with explicit R05 environment limitation.**

The coordinator independently inspected the S1 close-hold source and
negative controls, identified the remaining R03 bridge lifetime defect,
and verified its final correction against the actual execution bundles.

- R01: RequestInit custody, mandatory redirect/timeout policy and
  transport identity are preserved.
- R02: actual response provenance and fixed fallback for unproven
  origin or response lineage are preserved.
- R03: the earlier negative control failed specifically with
  R03_BRIDGE_SETUP_NOT_RELEASED. Final implementation cancels the
  bridge, registers its release without an interruption window,
  and defers timed SSE channel acquisition until downstream demand.
- R04: historical production-graph and AI SDK error-classification
  keepers are restored. Earlier unaffected evidence is retained.
- R05: the operator explicitly accepts the two documented supplementary
  failures on macOS GNU Bash 3.2.57 as environment/fixture limitations:
  tool-shell.test.ts, conditional substitutions respect always
  (process-substitution wait exits 127); and
  shell-scan/compound-parity.test.ts, Bash compound substitution
  syntax error. The underlying shell failures were independently
  reproduced outside OpenCode and affected fixture sources match U.
  No test deletion, assertion weakening, scanner modification or
  Full Core PASS is authorized.

### Final R03 keeper evidence

The final scope-lifetime scenarios distinguish:

- no demand: source acquisition never begins;
- actual demand: interrupted acquisition releases its scope;
- acquired but unread body: zero reads, one cancel, unlocked reader,
  one consumer_cancel summary, zero chunks and no invented deadline;
- interruption before first frame without demand: abort summary,
  zero reads/chunks, one cancel and unlocked reader;
- failure before SSE establishment: no summary.

Final validation:

- AI http-timeout/promise/http-hooks: 105 pass, 0 fail,
  390 expect calls, exit 0.
- AI typecheck: both projects clean, 359 and 322 files, exit 0.
- Core session-model-request-hooks: 9 pass, 0 fail,
  33 expect calls, exit 0.
- git diff --check: exit 0.
- Previous full AI run: 2401 pass, 29 skip, 0 fail before
  the final two-file R03 correction; affected tests rerun afterward.
- Previous focused Core run: 169 pass, 0 fail before final R03
  correction; the affected response-hook suite rerun afterward.

Evidence archives:

- opencode-016-S1-final-closure-\_0ezvl48.zip
- opencode-016-S1-R03-positive-yhkyirsj.zip
- opencode-016-S1-R03-demand-wl_88is6.zip

Final archive SHA256:
4760cb417962c3bebd72a0b302fc2ed53a41b96efb89888725be5066b1714be0

The final archive passed checksum and archive-integrity verification.
HEAD, index and refs were unchanged across the correction.

S1 T029 is closed. This supersedes the pending T029/R03/R05
dispositions in earlier execution records, which remain historical
evidence.

No global Analyze PASS, full-Core PASS, adaptive default promotion,
S2-S6 acceptance or final Convergence is claimed.
S5 actual-sender freshness, attempt-local observational isolation,
MLX held-readiness independence and runner attachment remain required.
All later slices retain their own static prerequisites and gates.

Active checkout: ~/git/opencode, branch rebase.
No additional worktree or automated Git state change is authorized.

## S2 execution record (2026-12-01)

S2 T030–T042 and T099 production/test work is recorded in
`audit/s2-execution.md`. The final focused gate passed 597 tests with
0 failures and 3665 assertions across CLI, server, Desktop, client,
App, SDK, TUI, GUI terminal and Core WSS lanes. Bun 1.4.4 and Node SEA
26.4.0 macOS arm64 native matrices each passed 13 cases, 17 rejections,
13 incumbent admissions and 1 recovery. Generated protocol/client
outputs matched across two generations.

The packaged Electron/Chromium WS/WSS and packaged Desktop/PTY artifact
lanes remain HOLD with the exact blocker recorded in `audit/s2-execution.md`.
OD-1 option A remains the accepted residual pre-observation interval;
no synchronous cutoff or finite upper bound is claimed.

T043 independent S2 review is not executed and is not claimed. No
S3–S6 implementation, global Analyze PASS, Convergence or full-Core
PASS is claimed.

## S2 corrective pass F01–F05 (2026-12-02)

F01 added HTTPS loopback filters and HTTPS hook controls. F02 restored the
bounded-conflict concrete-owner/XDG assertions with a deterministic fixture and
restored three service-set redaction cases. F03 closed authority freshness in
Promise discover, Effect discover and Effect incumbent with replacement and
credential-rotation controls. F04 downgraded CC-TLS-03/04/05/06 migrated
evidence to pending where packaged Desktop/Electron/PTY lanes remain unexecuted.
F05 removed the unused sidecar-probe module.

Corrective focused evidence: CLI 225 pass, client 144 pass, Desktop 76 pass;
affected typechecks passed. Packaged Electron/Chromium WS/WSS, packaged Desktop
adoption/reconnect and packaged PTY lanes remain HOLD. OD-1 option A is
unchanged. T043 is not executed.

## Independent S2 acceptance — 2026-12-02

Verdict: ACCEPT within the operator-approved scope; F04 is deferred
to Convergence, not passed or waived.

Reviewed S2 commit: 44fa57d37cf030f6135ca0ffad14f311c1707c6c.
Evidence archive: opencode-016-S2-close-S3-input-qf61wl4q.zip.
Archive SHA256:
c84c3439759b6775fe45a16af4112f290538609532281fadedc83582d051a755

The archive CRC and all member digests were independently checked.
All changed package identities match the final tested snapshot,
including the removed sidecar-probe.ts. All nine required focused
gate commands exited 0: 627 pass, 0 fail, 3861 assertions.
Six affected typechecks and the structural validator exited 0.
The validator reports 51 contracts and 55 assertion families.

F01/F02/F03/F05/F06: closed in their demonstrated source/runtime
scopes. The three residual negative controls reproduced stale
timeout recovery (SIGTERM), stale recruitment (spawn), and Mini
retained dispatch without their corresponding corrections.
F02's real integration keeper is unchanged.

F04: the operator explicitly authorized deferral to Convergence
through --defer-f04-to-convergence. Packaged Electron HTTP(S)/WS(S),
Desktop adoption/reconnect and PTY runtime obligations remain
mandatory. Production fuses must not be weakened. CC-TLS-03/04/05/06
remain pending for the unproven artifact lanes.
OD-1 option A is unchanged.

T043 closes the S2 independent review in this approved scope.
No global Analyze PASS, full-Core PASS, packaged runtime PASS,
or final Convergence is claimed.

## Independent S3 acceptance — 2026-12-02

Verdict: ACCEPT. T055 complete. No corrective implementation findings.

Reviewed commit: 090b882a7fcf4c5b8587bd52190cd049fe5ea298.
Evidence: opencode-016-S3-close-S4-input-8e25n9o2.zip.
Archive SHA256:
515fb2c718c233e8dac5ad0210c10a1b5d1a5b816e5e2a16afd0eec1538e4cf9

All 36 reviewed package identities match the final source snapshot.
Snapshot SHA256:
9964bf41daace667172dcb590fcd6b0541dde00d4c95a767f6d917b8ef3f7bee

Six required/retained gate records and their raw logs confirm
367 pass, 0 fail, 2290 assertions. Seven applicable typechecks
passed, including the final SDK and Server reruns. Two generations
match across 45 generated paths. The structural validator passed
with 58 assertion families.

The earlier core and TLS gate snapshots differ only in the two
subsequently updated SDK/Server test files. Their production
inputs are unchanged; both affected suites passed on final sources.
Native watcher validation succeeded outside the event-restricted sandbox.

Resource-qualified coordination, Config transactions, V2 accepted
prompt lifetime, revisioned fallback resolution and stock-writer
profile restrictions are accepted within the S3 contract.

S5 must restore the actual physical recovery-sender assertions
for sibling-host staged fallback before rename and committed fallback
after cancellation of a queued writer. Resolver-only coverage is
sufficient for S3, not for S5 dispatch acceptance.

Custom external writers retain their documented capability
prerequisite. F04 remains deferred to Convergence. No global
Analyze PASS, S5 live dispatch PASS or final Convergence is claimed.

## Independent S4 acceptance — 2026-12-02

Verdict: ACCEPT. T065 complete. F01 and F02 closed.

Reviewed checkpoint: 6c50a76a3cdedda98bee51461b8641d34e28e8ca.
Evidence archive: opencode-016-S4-close-S5-input-5wu54t42.zip.
Archive SHA256:
6c50dc033d92a64c5e78a1a56a7dbce785bd9d97d771183305253e337205bf34

Archive CRC and all member digests independently verified.
All six targeted-closure source identities match the tested snapshot.
The four final focused gate logs confirm 399 pass, 0 fail,
1523 assertions. Six typechecks, migration check, formatting,
lint, diff check and structural validator exited 0.
Both authoritative generator runs produced identical hashes.

Historical native replay restores its usable window and epoch.
Historical textual publication without retained-range evidence
is consumed without checkpoint authority or epoch advancement.
Subsequent replay remains possible. Historical revert, inbox
ownership and interruption keepers are restored.

The ordinary fork insertion path uses the durable reserved-ID
guard. Its collision fixture does not independently isolate that
guard from the ordinary primary-key constraint; the separate
persist:false deletion/reopen controls establish durable identity
retention. This observation is nonblocking.

Historical identities whose row and event evidence were already
lost before migration remain unrecoverable. No evidence is invented.

S4 is accepted. F04 remains deferred to Convergence.
S5 live recovery and physical-attempt telemetry remain separate
implementation obligations. No global Analyze PASS or final
Convergence is claimed.

## Independent S5 corrective-source acceptance and S6 sequencing — 2026-12-02

The independent coordinator accepted the S5 corrective source changes and verified the archive
`opencode-016-S5-close-S6-input-kiljovrk.zip` (SHA256
`b8619d1d3f95d96aaa0ffd799fee474a7ceff5fed96b17039ce33246fd7ec498`): all 34 recorded source
identities, 615 passing tests with 2,764 assertions, and the applicable static gates.

The operator authorized completing the remaining S5 evidence alongside S6:
this is sequencing authorization, not a waiver. The final recorded S5 AI gate omitted
`packages/core/test/aisdk.test.ts`; the actual suite now passes 51 / 0 / 179 with the independent
hook control (one hook invocation, two selected fetches, one generation acceptance, ordinary
response delivered). T105 native HTTP/WSS/schema and MLX reader controls were rerun and are
recorded under `opencode-016-s6-run/s5-evidence/`: 11, 37, 15, 6, 19 and 272 passing tests in the
affected native/client/CLI/SDK/MLX/core lanes. T077 remains open for the independent S5 review;
this record does not fabricate its acceptance.

S6 T078–T088 and T106 executed under `opencode-016-s6-run/audit/s6-execution.md`:
App unit 215 pass, browser fixture 32 pass, composer component 51 pass, Session UI generation
telemetry 11 pass and Session UI components 28 pass. The composer E2E file ran 39 pass / 2 fail;
the two general multiline-paste-after-Home caret cases are recorded residual, not waived. T089
remains the independent S6 review. No final Convergence is claimed.

## Independent S5 corrective-source acceptance — 2026-12-02

The coordinator independently accepts the S5 corrective source and its additional SDK/reader
evidence. Verification against `opencode-016-s5-run/targeted-closure/source-snapshot.json`
reconstructed all 34 reviewed source identities with zero mismatches; the current tree hashes match
that snapshot. The additional `packages/core/test/aisdk.test.ts` gate passed 51 tests / 179
assertions, and the additional native HTTP/WSS/schema, client, CLI, SDK, MLX/Splash and core
reader/telemetry evidence is accepted in combination with the previously reviewed S5 transport
source. Different commit hashes do not reopen S5 because the reviewed sources and their digests are
unchanged. T077 closes on this recorded coordinator verdict. T105's completed reader status is
retained.

This records the coordinator's independent review; it is not executor self-acceptance and does not
claim Convergence.

## T098 documentation direction confirmation — 2026-12-02

The documentation record remains intact and no integration strategy was executed. The selected
upstream-first transplant direction is still D-G; the fallback rebase alternative is still recorded
and unselected. Original four-commit provenance (`89d58e32b3`, `e3bf79ba28`, `f77f69205a`,
`75eac78b27`), the operator-approved root `AGENTS.md` deletion, the index/Spec Kit protection and the
no-Git-execution boundary are unchanged. This is a documentation confirmation, not an integration
action. T108 remains pending independent T097.

## Final integration execution record — 2026-12-02

The executor completed the final S6 picker seam and the Phase 9 execution inventory under
`${TMPDIR}/opencode-016-convergence-run`.

- Final S6 source identities: `selection.ts` `64cf03a9…619072`, `select-dialog.tsx`
  `37add639…e1c3e7`, `composer.lab.tsx` `48026809…6df26`, `composer.spec.ts`
  `9afb7e6b…58d2a2`, browser fixture `878fe808…75b18c`.
- Fresh final gates: App browser fixture 41/0/148; composer components 52/0; complete composer E2E
  41/0; App selection/variant/telemetry 118/0/410; App typecheck 2,573 files, zero errors.
- T0: fifteen package typechecks passed (ten quickstart packages plus Schema, UI, Util, TUI and GUI
  Plugins). T1/T2 focused inventory passed with zero failures. Generated agreement was stable across
  two generations. Cumulative changed-source lint, formatting and diff checks passed.
- T4: final Bun and Node SEA dev artifacts passed their native matrices. The final dev package built,
  packed and launched; bundled matching adoption, system/unknown refusal, reconnect, denied
  replacement and packaged CLI PTY were exercised. Packaged Electron HTTPS/WS(S) denial/injection
  and Desktop renderer PTY attachment/denial/recovery remain unexecuted because packaged dev disables
  remote debugging by design and macOS System Events/AX automation permission is absent.
- T095/T096 accounting and T107 drafts are complete. T098 documentation confirmation is recorded.
- The stale S6 structural-validator manifest record was corrected from the saved exit file and raw
  log; the raw log was not modified.

T089 remains independent S6 acceptance. T097 remains independent final Convergence. T094 remains
open only for the unexecuted F04 packaged controls. T108 remains pending. No new F04 waiver was
created.

## Independent S6 acceptance and final convergence review — 2026-12-02

S6 verdict: ACCEPT. T089 complete.
All previous S6 implementation findings are closed.

Evidence archive:
opencode-016-final-convergence-g83_21u1.zip

Archive SHA256:
930abec139a590fe94d8aeb9b61be9909f5bd64f0225de163354fb610a764595

Archive CRC and every recorded member digest independently verified.
All 87 command records match their raw log digests and exit files.
All 319 existing changed-source identities match the independently
collected package manifest. The additional path is the deleted
Desktop sidecar-probe.ts.

Final source digest:
45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1

The five final S6 picker source/test identities were directly verified.
The unlisted speed sibling is appended to the real picker candidates.
The draft owner exposes catalog lookup, and preview and write use
the resolved pair target. Browser fixture, selection/variant/telemetry,
52 composer component tests and 41 composer E2E tests passed.

The independent coordinator accepts the previously reviewed S1-S5
implementations and the final S6 implementation. No additional
implementation finding is raised.

Final typechecks, focused suites, generated agreement, cumulative
lint, formatting and structural validation evidence are accepted
within their demonstrated scope.

Final native Bun and Node SEA artifact matrices passed.
Packaged macOS arm64 startup, adoption/refusal, reconnect and
packaged CLI PTY evidence substantially reduce the earlier F04 gap.

Final Convergence verdict: HOLD for residual F04 artifact evidence.
The packaged renderer credential observation, hook-level HTTP(S)
and WS(S) cancellation/injection, and renderer PTY attachment,
denial and recovery remain incompletely demonstrated.

No security requirement or artifact acceptance obligation is waived.
No further full test inventory or rebuild is required merely to
resolve this evidence boundary on identical sources and artifacts.

Supplemental E2E typecheck failure remains recorded and is not T0.
BL-05 adaptive default promotion remains outside authorized scope.

Historical planning checklist reconciliation must preserve the actual
sequence of decisions and slice acceptance. It must not fabricate
a retrospective unconditional Analyze PASS.

T094 and T097 remain open. T108 remains inactive pending the final
operator-approved acceptance scope and independent verdict.

## Final operator decision and independent acceptance — 2026-12-02

Decision: F04-DEVELOPMENT-SCOPE.

The operator explicitly accepted option A: accept the integration
within its demonstrated development scope and transfer the residual
packaged Desktop controls to separate Desktop release acceptance.

Independent verdict: ACCEPT within this scope.

Affected acceptance obligations: T094, T097, FR-005–FR-009,
SC-002, SC-003, SC-014, and CC-TLS-03/04/05/06.

This decision changes the timing and scope of artifact acceptance,
not the required security behavior. No production protection,
OD-1 limitation, negative assertion, or runtime trust boundary
is removed or weakened.

Accepted evidence:
- Independent S1–S6 source and slice reviews.
- Final source snapshot: 319 existing changed paths.
- Snapshot SHA256:
  45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1
- Evidence archive: opencode-016-final-convergence-g83_21u1.zip.
- Archive SHA256:
  930abec139a590fe94d8aeb9b61be9909f5bd64f0225de163354fb610a764595
- 87 independently verified command/log records.
- Fifteen package typechecks, focused suites, generated agreement,
  cumulative lint, formatting, and structural validation.
- Final macOS arm64 native Bun and Node SEA artifact matrices.
- Actual packaged dev startup, matching adoption, system/unknown
  refusal, reconnect, and packaged CLI PTY.
- Deterministic Electron hook, admission, renderer retirement,
  and PTY negative controls remain accepted at their actual scope.

Residual F04 release gate — OPEN, not PASS:
1. Actual packaged renderer credential/admission observation.
2. Packaged Electron HTTP(S)/WS(S) hook cancellation and injection,
   including denial between callbacks and independent traffic.
3. Packaged renderer PTY attachment, denial, post-observation
   zero frames, and fresh recovery without replay or renewed
   authority of a retired attachment.
4. Actual OD-1 pre-observation interval evidence without any
   claimed synchronous cutoff or finite upper bound.

Residual risk: packaged renderer integration can differ from
deterministic source/component controls. The unexecuted lanes
must be established on the actual release artifact before full
Desktop release acceptance. No untested artifact is certified.

The final dev artifact could launch and exercise managed service
lanes, but renderer automation was blocked by the production
debugging/fuse boundary and unavailable macOS AX/Automation
permissions. No security setting was weakened.

T094 is closed only within the amended development scope.
T097 is independently accepted within that same scope.
T108 activates maintenance while retaining the open release gate.

Supplemental typecheck:e2e remains exit 2, 204 diagnostics in
142 files; not a T0 gate. BL-05 remains outside authorized scope.

No additional implementation, test rerun, artifact rebuild,
Git integration action, or retrospective global Analyze PASS
is claimed by this documentation closure.

## Final planning-record reconciliation

T001: pinned revision triple is recorded and independently checked.
T002: the protected S0 planning archive is retained:
opencode-016-S0-20261201-155323-x2b73rqw.zip.
SHA256:
2c11ffe8f5e93e7fafb069c5444c52c1f28e50c75fda5659d98c895433574fdc

T003: final structural execution confirms the original source sets:
120 documents, 511 requirements, 348 task records, 271 commit
blocks, 4385 document blocks, 557 paths, 167 test/fixture paths,
155 FR/NR/SC, 79 scenarios and 13 CP clauses.
The final assertion register contains 64 families.

T004: D-G, fallback strategy, protected state and provenance are
recorded in Plan and T098; this closure executes neither strategy.
T005: final source coverage equals the protected S0 inventory;
AMD-001 through AMD-008 are unchanged.
T006: baseline discrepancy semantics are preserved; evidence
locators were refined and execution accounting appended.
T007: OD-1 remains approved without expansion of its exception.
T008: the original pre-implementation HOLD and review sequence
remain recorded, not retrospectively rewritten.

T009: the changed IA decisions are independently dispositioned
through the accepted slices:
IA-01/02 — S4 publication, identity, replay and fork.
IA-03 — S5 selected sender and durable tool settlement.
IA-04 — S1/S5 transport and telemetry.
IA-05 — S2 managed acquisition and trust, with scoped F04.
IA-06 — S3 coordination, publication and operation lifetime.
IA-07 — S6 model-pair compensation and exact owner boundaries.
IA-08 — accepted assertion mappings and final evidence accounting.

T016: first-edit seams and evidence prerequisites were verified
through the individual slice preparation/execution records.

T009/T016 are reconciled now on the actual sequential evidence.
This does not claim that a separate unconditional Analyze PASS
or all initial prerequisite checks occurred before implementation.
The historical gate-order deviation remains visible.

The original planning record is historical evidence. Final
acceptance is the independent scoped verdict above.
