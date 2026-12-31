# Baseline Assessment — Pinned Local Implementation

**Feature**: 016-upstream-contract-preservation  
**Pinned local**: `75eac78b27f20096e95b832034208aab0882693f`  
**Base**: `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`  
**Target**: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`

This is the human-readable assessment behind `traceability-ledger.json`. It is source-visible evidence, not an execution record, Analyze verdict, or implementation authorization. Existing assertions are expected-behavior evidence, not proof of a run.

## Structural inventory

| Set | Count |
| --- | ---: |
| documents | 120 |
| requirements | 511 |
| taskRecords | 348 |
| commitBlocks | 271 |
| documentBlocks | 4385 |
| changedPaths | 557 |
| forkTestPaths | 167 |
| focusedTestAnchors | 19 |
| constitutionPrinciples | 20 |
| feature016Requirements | 155 |
| feature016AcceptanceScenarios | 79 |
| feature016Clarifications | 2 |
| cpClauses | 13 |
| amendments | 8 |
| requirementMappingGroups | 170 |
| taskMappingGroups | 44 |
| unresolvedMaterial | 12 |
| blockMappingGroups | 2108 |
| commitMappingGroups | 141 |
| canonical contracts | 51 |
| baseline discrepancies | 10 |
| assertion families | 31 |

Exact-set equality, digest equality and many-to-many link closure are checked by `scripts/validate-traceability.py`. `scripts/validate-mutations.py` verifies six negative controls. Structural validity is not semantic correctness.

## Canonical contracts by dimension

### Normative classification

| Classification | Count |
| --- | ---: |
| binding | 51 |

### Normative applicability

| Applicability | Count |
| --- | ---: |
| applicable | 42 |
| applicable-with-amendment | 9 |

### Baseline status

| Status | Count | Meaning |
| --- | ---: | --- |
| accepted-deviation | 4 | Explicit operator-approved amendment governs the deviation. |
| not-applicable | 3 | Governance/process or future-integration obligation, not current runtime behavior. |
| partially-satisfied | 6 | Some clauses are source-visible; explicit unmet clauses remain. |
| satisfied | 32 | Source-visible implementation and/or located assertions support the clause; no runtime claim. |
| unverified | 6 | Missing execution evidence for actual transport, trust, concurrency, UI or artifact behavior; not a violation. |

### Baseline evidence type

| Evidence kind | Count |
| --- | ---: |
| located-assertion | 39 |
| static-source | 12 |

### Migration disposition and status

| Disposition | Count |
| --- | ---: |
| adapt | 3 |
| preserve | 34 |
| preserve-accepted-limitation | 2 |
| restore | 4 |
| revalidate | 8 |

| Status | Count |
| --- | ---: |
| awaiting-analyze | 36 |
| awaiting-evidence | 15 |

All rows remain `migratedEvidence.status: not-claimed`; static baseline compliance is never represented as migrated execution.

## Approved decisions

| Decision | Status | Effect |
| --- | --- | --- |
| BL-01-DECISION | approved | Preserve 900,000 ms generic and opencode-go chunk defaults, 300,000 ms local header default, and target family-specific 600,000 ms Gemini/DeepSeek header defaults. Explicit numeric and false overrides retain precedence.  |
| BL-02-DECISION | approved | Restore adaptive timing for eligible opted-in native local-Splash SSE compaction requests, using the same request-local transport policy as eligible primary requests. Every response starts with zero samples; primary timi |
| BL-03-DECISION | approved | Limit the migration's adaptive support to the established native eligible SSE route. Arbitrary AI SDK compatibility routes retain fixed timing and explicit overrides. No second watchdog or custom SDK adaptive implementat |
| BL-06-DECISION | approved | Retain the existing V2 `POST /api/session/:sessionID/prompt` endpoint and declared `data: SessionInbox.User` response instead of restoring the obsolete V1 `prompt_async` route or literal HTTP 204. Preserve lifetime, admi |
| OD-1 | approved | Option A: accept only the documented pre-observation interval for already-established sockets, retaining every other protection; no upper bound or synchronous cutoff may be claimed. |
| CLARIFY-ADAPTIVE-CLAMP | approved | Preserve the verified 300,000 ms initial deadline and 30,000–300,000 ms calibrated clamp; feature 009's 'at most the existing provider timeout' wording belongs to a different timing layer. |
| COMPACTION-OPTION-B | approved | Retain the exact existing `Compaction.Ended`/`Compaction.Published` pair. New successful terminal writes use the target `Bus.publishAll` durable tuple transaction. `Published` remains the sole new-format authority; indiv |
| MODEL-PAIR-NARROW-SCOPE | approved | Retire only the exchange-specific two-owner restoration triggered by an asynchronous coalesced primary workspace save failure. Retain direct owner-local rollback, current-exchange compensation on positively established f |
| TELEMETRY-PRESENTATION-REDUCTION | approved | Omit the optional duplicated live rate beside Working and the optional redundant completed-header presentation. Keep Working itself, the primary compact composer slot, truthful live prefill/decode, both timelines, comple |
| RETAINED-CAPABILITIES | approved | Keep adaptive Splash timing, native MLX and Splash observations, generic active-decode approximation, available prefill and full bounded terminal diagnostics. Their removal does not provide sufficient marginal maintenanc |
| HISTORICAL-RECOVERY-POLICY | approved | Preserve valid persisted projections and genuinely complete legacy checkpoints. Use trusted snapshots or exports where available. Do not reconstruct missing keepID or deletion history from speculation. Do not make an unc |
| GIT-TRANSPLANT-PLAN | approved | Select a controlled upstream-first transplant for this one-time integration, preserving original commit provenance and history. Keep the four original SHA references and full commit messages. Do not execute in this phase |

The original historical discrepancy records remain in `baseline-discrepancies.json`. BL-01 and BL-06 are approved effective-contract amendments; BL-02 is an approved S1 restoration; BL-03 is an approved native-only scope limitation; BL-04/BL-05 are unchanged. CMP-BL-01/02/03 and TEL-BL-01 are pre-existing baseline defects, not migration regressions.

## Baseline discrepancies

| ID | Severity | Historical baseline | Effective baseline | Cause | Proposed disposition | Recommended treatment |
| --- | --- | --- | --- | --- | --- | --- |
| BL-01 | high | violated | accepted-deviation | approved-amendment | preserve-current-approved-defaults | preserve accepted amendment |
| BL-02 | medium | partially-satisfied | partially-satisfied | existing-fork-defect | restore-in-s1 | resolve within owning migration slice |
| BL-03 | medium | unverified | accepted-deviation | approved-amendment | preserve-accepted-limitation | preserve accepted limitation |
| BL-04 | accepted | accepted-deviation | accepted-deviation | approved-amendment | preserve-accepted-limitation | preserve accepted limitation |
| BL-05 | gate | satisfied | satisfied | deliberate-limitation | retain-gate | retain gate |
| BL-06 | high | partially-satisfied | accepted-deviation | approved-amendment | preserve-v2-contract | preserve accepted limitation |
| CMP-BL-01 | high | partially-satisfied | partially-satisfied | existing-fork-defect | resolve-before-integration | resolve within owning migration slice |
| CMP-BL-02 | high | partially-satisfied | partially-satisfied | existing-fork-defect | resolve-before-integration | resolve within owning migration slice |
| CMP-BL-03 | high | partially-satisfied | partially-satisfied | existing-fork-defect | resolve-before-integration | resolve within owning migration slice |
| TEL-BL-01 | high | partially-satisfied | partially-satisfied | existing-fork-defect | resolve-before-integration | resolve within owning migration slice |

### BL-01–BL-06 and IA baseline defects

- **BL-01**: historical 006 300,000/150,000 chunk defaults are explicitly replaced by approved 900,000 ms generic/opencode-go defaults; local 300,000 ms header and target Gemini/DeepSeek 600,000 ms family headers remain separate. Explicit overrides win; no implicit total.
- **BL-02**: current primary-only adaptive propagation is a pre-existing gap. Approved S1 restoration covers eligible native local-Splash SSE compaction only; non-SSE, remote, explicit-override and hook-supplied summaries do not become adaptive.
- **BL-03**: approved native-only adaptive scope; arbitrary AI SDK compatibility retains fixed timing and explicit overrides. No second watchdog/algorithm. Any contrary historical custom-adaptive evidence must be reported.
- **BL-04**: OD-1 option A remains accepted; established-socket pre-observation interval retained with all other protections. No reopen.
- **BL-05**: adaptive Splash remains opt-in; near-context-ceiling and post-compaction promotion gates remain unexecuted and are not algorithm failures.
- **BL-06**: V2 `session.prompt` data response/lifetime is retained by approved amendment; the obsolete V1 `prompt_async`/literal 204 contract is not restored. The original discrepancy remains visible; no loss is attributed to the three local commits.
- **CMP-BL-01**: deletion identity depends on the optional event log; the located fixture enables persistence. A narrow log-independent removal record is required. Not a future-transplant regression.
- **CMP-BL-02**: event metadata used by the live compaction projection is not stored in the Bus event row; raw replay can lose retained-range evidence, and the local terminal pair spans two transactions. Option B keeps the exact pair and adds durable payload evidence.
- **CMP-BL-03**: history accepts malformed marker combinations as legacy/published, and the Solid reducer completes on Ended without Published authority. One eligibility meaning is required.
- **TEL-BL-01**: Step awaits MLX observer auth/readiness before dispatch. Retain the adapter but move readiness off the inference critical path.

## CP-01–CP-13 mapping

| CP | Canonical owner(s) |
| --- | --- |
| CP-01 | CC-GOV-01 |
| CP-02 | CC-TLS-01, CC-TLS-02 |
| CP-03 | CC-TLS-03, CC-TLS-05 |
| CP-04 | CC-TLS-03, CC-TLS-04, CC-TLS-05, CC-TLS-06, CC-TLS-07 |
| CP-05 | CC-REC-02 |
| CP-06 | CC-REC-03 |
| CP-07 | CC-CFG-04, CC-REC-01–CC-REC-03, CC-CMP-01–CC-CMP-07 |
| CP-08 | CC-TEL-01, CC-TEL-06 |
| CP-09 | CC-TEL-02, CC-TEL-04, CC-TEL-05, CC-TEL-06 |
| CP-10 | CC-TEL-07, CC-TEL-08, CC-TEL-09 |
| CP-11 | CC-TRN-01, CC-TRN-02, CC-TRN-03, CC-TRN-05 |
| CP-12 | CC-CFG-04, CC-MP-01–CC-MP-07 |
| CP-13 | CC-GOV-01, CC-GOV-02, CC-GOV-03, CC-GOV-05 |

## Mapping coverage

The reviewed requirement mapping covers exactly 511 unique historical keys with many-to-many edges. Mandatory corrections include 012-FR-004/FR-005 → CC-TRN-05; 009-FR-022 → CC-CMP-04; 009-FR-025 → CC-CMP-06; 009-FR-031 → CC-TRN-02; 014-FR-053 → CC-TEL-01/TEL-08/GOV-03; 008-FR-017 → CC-CMP-01 (legacy compatibility); 008-FR-019 → CC-CMP-07 (context:0).

- Historical requirement classification: {'binding-requirement': 494, 'superseded': 2, 'amended': 15}
- Historical task classification: {'validation-obligation': 108, 'binding-correction': 206, 'historical-implementation-record': 34}
- Commit-block classification: {'validation-obligation': 39, 'binding-normative-clause': 141, 'prohibited-simplification': 86, 'limitation': 5}
- Document-block classification counts: {'historical-evidence': 153, 'historical-implementation-invariant': 333, 'historical-implementation-plan': 755, 'validation-obligation': 596, 'historical-research': 417, 'historical-context': 719, 'amendment': 8, 'acceptance-edge-case': 27, 'binding-requirement': 45, 'success-criterion': 17, 'nonnormative': 31, 'historical-implementation-record': 555, 'binding-correction': 446, 'historical-contract-record': 184, 'reviewed-decision': 67, 'binding-invariant': 15, 'binding-normative-clause': 4, 'rejected-alternative': 10, 'binding-contract-record': 2, 'binding-negative': 1}

Every historical block was read from the pinned Git object and digest-verified. Nonbinding context is labelled; reviewed binding/validation blocks carry canonical contracts. Task records are no longer all evidence-only.

## Assertion preservation and targeted baseline evidence

The register contains 31 assertion families, 19 audit-located focused anchors and 13 targeted baseline evidence items. All are `located-not-executed`, `source-evidence` or `not-executed`; none is a claimed run.

Key corrections: AF-03 exact two-preparation/two-failure/count/span semantics; AF-05, AF-05b and AF-05c separated for listener defect, stalled completion publisher and blocked-tool lifecycle; AF-17 maps 009-FR-022 and adds the batch/second-projector control; AF-18 notes the persist:true deletion fixture; AF-19 maps 009-FR-025 with the child-copy caveat; AF-22 applies D-M; AF-24/AF-24b split compaction publication and telemetry schema suites; AF-25–AF-28 add log-off deletion, durable replay, sender-level acceptance and MLX-readiness extensions; AF-11 is production source evidence, not a test.

### Targeted fresh baseline validation (not executed)

| ID | Question | Command / prerequisite | Expected assertion | Status |
| --- | --- | --- | --- | --- |
| TBV-01 | BL-01: confirm the approved 900,000 ms defaults and explicit precedence at the pinned local revision. | `(cd packages/core && bun run script/test.ts test/provider.test.ts test/model-resolver.test.ts)` | chunk(opencodeGo) === 900_000; chunk(generic) === 900_000; chunk(explicit) === 12_345; chunk(disabled) === false; chunk(adaptive) === undefined; chunk(calibrated) === 12_345 | not-executed |
| TBV-02 | BL-02: verify eligible native local-Splash SSE compaction adaptive propagation after S1 restoration. | `(cd packages/core && bun run script/test.ts test/session-model-transport.test.ts test/session-compaction.test.ts test/provider.test.ts)` | Eligible native SSE compaction carries adaptive policy and a same-loopback endpoint; Fresh per-response samples; no primary-history leak; Non-SSE/remote/override/hook summary remains non-adaptive; Compaction publication/cancellation unchanged | not-executed |
| TBV-03 | BL-03: verify native-only adaptive scope and fixed timing on arbitrary AI SDK compatibility routes. | `(cd packages/core && bun run script/test.ts test/aisdk.test.ts test/model-resolver.test.ts test/config/provider.test.ts)` | Known OpenAI-compatible SDK packages map to native provider; Arbitrary custom SDK identity remains possible; Compatibility route uses fixed timing/no adaptive watchdog; No second adaptive algorithm | not-executed |
| TBV-04 | BL-06: verify the approved V2 session.prompt data response, lifetime and resume=false behavior. | `Static source is decisive for the route shape; a future HTTP baseline should exercise POST /api/session/:sessionID/prompt with request-scope closure, resume=false and cancellation.` | Route returns data: SessionInbox.User; Accepted input continues after request-scope closure; resume=false remains parked; Request closure does not cancel active generation; Cancellation releases exactly once | static-only |
| TBV-05 | Fresh transport liveness controls at the pinned local executor. | `(cd packages/ai && bun test --timeout 30000 test/http-timeout.test.ts)` | healthy stream beyond idle threshold; silent pending read is retryable; explicit total expires during body activity; abort is not retryable; false disables; adaptive samples/outlier/clamp/fixed read | not-executed |
| TBV-06 | Fresh compaction transaction/fork/deletion keepers at the pinned local projector. | `(cd packages/core && bun run script/test.ts test/session-projector.test.ts test/session-compaction.test.ts)` | deleted/late terminal rejection; invalid publication rollback; fork-owned published pair; strict finish/usable summary | not-executed |
| TBV-07 | Fresh config admission/commit ordering keepers at the pinned local core. | `(cd packages/core && bun run script/test.ts test/config/config.test.ts test/config/fallback-runtime-intent.test.ts test/session-generation-admission.test.ts test/effect/resource-coordination.test.ts)` | one temp + one rename; equal candidate no-op; out-of-order validation; alias coordination; lease exactly once | not-executed |
| TBV-08 | Fresh attempt telemetry/presentation keepers at the pinned local app. | `(cd packages/app && bun test --conditions=solid --only-failures --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts src/session/telemetry.test.ts src/session/timeline/telemetry.test.ts src/session/telemetry-owner.test.ts)` | attempt sequence/stale suppression; output-start gap; stream-end cleanup; one owner/epoch reset; final rate latest represented attempt | not-executed |
| TBV-09 | Option-B compaction: exact pair batch, Ended-only nonauthority, durable payload and log-independent deletion. | `(cd packages/core && bun run script/test.ts test/session-projector.test.ts test/session-compaction.test.ts test/session-history.test.ts test/session-fork.test.ts) && (cd packages/schema && bun test --only-failures test/session-event.test.ts) && (cd packages/client && bun test --timeout 5000 test/solid-compaction.test.ts test/solid-data.test.ts)` | second-projector rejection rolls back projection/event log/sequence; Ended-only replay does not advance authority or epoch; separate pair delivery reaches publication; delete/recreate rejects with log on and off and after reopen; durable payload replay reconstructs retained range; malformed markers are not legacy; child-copy keepID cutoff | not-executed |
| TBV-10 | Physical acceptance at the actual HTTP/SDK/native-WS sender. | `Targeted core runner/step plus AI transport and model-transport suites after implementation.` | preparation/doStream not credited; paused auth/hook; injected fetch; queue/handshake suspension; definitive WS rejection then HTTP; ambiguous delivery no replay; recursive middleware no ownership; H4 two preparations/one primary request | not-executed |
| TBV-11 | MLX readiness independence and Splash raw equivalence. | `(cd packages/ai && bun test --timeout 30000 test/mlx-telemetry.test.ts test/splash-telemetry.test.ts)` | held auth/readiness does not delay first send; warm-feed attribution; bounded cleanup; missed-start omission; raw-frame progress/terminal equivalence or documented fallback | not-executed |
| TBV-12 | Checked shared managed-service evidence and owner-qualified replacement. | `Client promise/effect service, Desktop probe/machine and CLI server-connection focused suites after implementation.` | early probe publishes no credentials/ready; refusal vs absence; redirect rejection; registration change during acquisition; ordinary stop reselection not owner proof; both clients | not-executed |
| TBV-13 | Shared host coordination pair, Config publication and profile capability. | `Dual-host public SDK, core config/admission, server workerd/profile focused suites after implementation.` | one borrowed pair bound to Config and Execution; alias/private/distinct namespace; real PATCH abort before rename; one post-rename commit; attributable publication; unsupported profile has no mutable writer | not-executed |

## Remaining bounded architecture evidence prerequisites

| Slice | Unresolved seam | Required evidence (static before owning slice; runtime/artifact after edits) |
| --- | --- | --- |
| S1 | First body-read policy edit; compaction-to-transport propagation; Splash raw equivalence | Exact current API/first edit; AI transport/compaction-adaptive and raw-frame evidence |
| S2 | Actual Electron WS/WSS hook coverage; packaged Desktop/PTY; OD-1 interval; checked probe wiring | Electron/Desktop evidence; measured interval; zero post-observation frames; both-client probe tests |
| S3 | Effective host borrow/bind; Config.update publication; profile capability | Dual-host/alias/private-instance, real abort and V2 prompt lifetime evidence |
| S4 | Compaction removal-guard source; old retained-range evidence; client reducer ownership | Pair/batch/replay, log-on/off deletion and child-copy evidence |
| S5 | Actual selected-sender interception for each supported package; WS reachability | Sender-level negative controls and durable tool keeper |
| S6 | Lab fixture semantic mapping; app unit condition | Component/browser/RTL/touch evidence; target browser condition |

## Unresolved operator/evidence questions

- **BL-02 / S1**: implementation must restore eligible native SSE compaction adaptive propagation; no default promotion.
- **BL-03 / S1**: preserve native-only scope and report any contrary historical custom-adaptive evidence.
- **BL-05**: adaptive default promotion remains gated on near-context-ceiling and post-compaction validation.
- **OD-1 / BL-04**: accepted; no reopen. Fresh Electron/Desktop evidence is still required for the retained boundaries and residual interval.
- **CMP-BL-01/02/03**: pre-existing compaction defects; fix in S4 without a new event format, global event log or speculative historical reconstruction.
- **TEL-BL-01**: retain MLX observation but decouple readiness; no inference delay or misleading native metric.
- **D-M**: approved narrow model-pair scope; no cross-owner restore from a coalesced primary save failure.

## Analyze readiness

Independent Analyze ran and returned HOLD; the IA-01–IA-08 documentation remediation is recorded. Targeted independent closure of the changed decisions is the next gate. Implementation remains HOLD until that closure and explicit implementation authorization.
