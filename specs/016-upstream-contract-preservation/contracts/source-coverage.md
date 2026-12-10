# Source Coverage and Classification Register — Summary

**Exact register**: `source-coverage.json`  
**Pinned local**: `75eac78b27f20096e95b832034208aab0882693f`  
**Meaning**: exact source-set closure and reviewed classification, not semantic proof or execution evidence.

## Exact set counts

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

The validator recomputes each set from `audit/source-index.json`, checks exact requirement/block digests, and fails on missing or extra keys, duplicate identities, invalid forward/reverse links and unexplained omissions.

## Historical classification

| Requirement class | Count |
| --- | ---: |
| amended | 15 |
| binding-requirement | 494 |
| superseded | 2 |

| Task class | Count |
| --- | ---: |
| binding-correction | 206 |
| historical-implementation-record | 34 |
| validation-obligation | 108 |

| Commit-block class | Count |
| --- | ---: |
| binding-normative-clause | 141 |
| limitation | 5 |
| prohibited-simplification | 86 |
| validation-obligation | 39 |

| Document-block class | Count |
| --- | ---: |
| acceptance-edge-case | 27 |
| amendment | 8 |
| binding-contract-record | 2 |
| binding-correction | 446 |
| binding-invariant | 15 |
| binding-negative | 1 |
| binding-normative-clause | 4 |
| binding-requirement | 45 |
| historical-context | 719 |
| historical-contract-record | 184 |
| historical-evidence | 153 |
| historical-implementation-invariant | 333 |
| historical-implementation-plan | 755 |
| historical-implementation-record | 555 |
| historical-research | 417 |
| nonnormative | 31 |
| rejected-alternative | 10 |
| reviewed-decision | 67 |
| success-criterion | 17 |
| validation-obligation | 596 |

## Amendment register

| ID | Type | Source | Replacement | Decision |
| --- | --- | --- | --- | --- |
| AMD-001 | superseded-implementation-shape | 001-FR-008, 001-SC-003 | 010-FR-015, 010-FR-018, 010-FR-026, 010-FR-032 | MODEL-PAIR-FIFO-AMENDMENT |
| AMD-002 | partial-amendment | 015-FR-020 | 016-FR-009, 016-NR-010 | OD-1 |
| AMD-003 | clarified-timing-layer | 007-FR-005, 009-FR-030 | 016-FR-029, 016-FR-030 | CLARIFY-ADAPTIVE-CLAMP |
| AMD-004 | narrow-additive-exception | 014-FR-041 | 014-FR-053 | 014-FR-053-EXCEPTION |
| AMD-005 | later-approved-amendment | 013-FR-018, 013-FR-019, 013-FR-020, 013-FR-021, 013-FR-022, 013-FR-023 | 015-FR-001, 015-FR-005, 015-FR-010 | 015-D4-A1 |
| AMD-006 | reaffirmation-locator | 010-FR-017 | locator only | MODEL-PAIR-FIFO-AMENDMENT |
| AMD-007 | narrow-trigger-amendment | 010-FR-016, 010-FR-018, 010-FR-032 | 016-FR-071, 016-FR-072, 016-FR-075, 016-NR-044 | MODEL-PAIR-NARROW-SCOPE |
| AMD-008 | representation-clarification | 008-FR-017 | 016-FR-034, 016-FR-040, 016-FR-041 | COMPACTION-OPTION-B |

AMD-001 covers both 001-FR-008 and 001-SC-003. AMD-007 narrows only the 010 primary-workspace-save-triggered exchange restore; AMD-008 clarifies the compaction pair representation. BL-01/BL-02/BL-03/BL-06 remain recorded historical discrepancies with approved effective decisions; a source-visible contradiction was not silently labelled superseded. CMP-BL-01/02/03 and TEL-BL-01 are pre-existing baseline defects, not amendments or future-transplant regressions.

## Changed-path dispositions

| Disposition | Count |
| --- | ---: |
| adapt | 320 |
| preserve-assertion | 113 |
| preserve-historical-record | 120 |
| regenerate | 4 |

All 557 paths have explicit dispositions and rationales. Generated outputs are regenerated from authoritative schemas; `packages/client/src/solid/pty.ts` is mapped to the S2 PTY authority owner, not generic generated-client governance.

## Focused baseline anchors

| Path | Line | Test | State |
| --- | ---: | --- | --- |
| packages/core/test/session-runner.test.ts | 7307 | bars retry and distinct recovery when a local tool's result cannot be persisted | baseline-test-located-not-executed |
| packages/core/test/session-runner.test.ts | 7727 | credits attempted identity only after the transport preparation accepts dispatch | baseline-test-located-not-executed |
| packages/core/test/session-runner.test.ts | 7790 | reconsiders a failed undispatched preparation with ${replacement} | baseline-test-located-not-executed |
| packages/core/test/session-runner.test.ts | 9792 | keeps retry telemetry scoped to distinct attempts sharing one assistant message | baseline-test-located-not-executed |
| packages/core/test/session-runner.test.ts | 5871 | keeps telemetry publication failure observational | baseline-test-located-not-executed |
| packages/core/test/session-runner.test.ts | 5887 | does not wait for a stalled telemetry completion publisher | baseline-test-located-not-executed |
| packages/app/src/session/timeline/telemetry.test.ts | 118 | keeps completed measurements and an ordering tombstone for discarded attempts | baseline-test-located-not-executed |
| packages/app/src/session/timeline/telemetry.test.ts | 152 | preserves measurements buffered on a start snapshot | baseline-test-located-not-executed |
| packages/app/src/session/timeline/telemetry.test.ts | 256 | rejects an explicit generation lifecycle regression | baseline-test-located-not-executed |
| packages/app/src/session/telemetry.test.ts | 226 | a newer attempt elsewhere with no measurement blocks older fallback | baseline-test-located-not-executed |
| packages/app/src/session/telemetry.test.ts | 174 | never exposes prefill during the output-start gap | baseline-test-located-not-executed |
| packages/app/src/session/telemetry.test.ts | 325 | missing generation state fails closed | baseline-test-located-not-executed |
| packages/app/src/session/telemetry.test.ts | 352 | never falls back to an older attempt when the newest is terminal | baseline-test-located-not-executed |
| packages/app/src/session/telemetry.test.ts | 264 | a late native decode after stream end does not resurrect live telemetry | baseline-test-located-not-executed |
| packages/app/src/session/telemetry-owner.test.ts | 253 | continues after reconnect and rejects an obsolete identity-scope callback | baseline-test-located-not-executed |
| packages/app/src/session/telemetry-owner.test.ts | 401 | gates cached telemetry without resetting the shared owner | baseline-test-located-not-executed |
| packages/ai/test/mlx-telemetry.test.ts | 165 | replaces a shared feed when its executor, scoped middleware or injected fetch changes | baseline-test-located-not-executed |
| packages/ai/test/mlx-telemetry.test.ts | 389 | routes the injected MLX event feed through executor-wide and scoped middleware | baseline-test-located-not-executed |
| packages/ai/test/mlx-telemetry.test.ts | 464 | does not guess attempt ownership when two requests are pending | baseline-test-located-not-executed |

These are located baseline tests, not executed evidence. The full assertion register is `assertion-preservation.json`.

