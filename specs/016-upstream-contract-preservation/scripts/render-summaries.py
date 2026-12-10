#!/usr/bin/env python3
"""Render human-readable summaries from the canonical feature 016 JSON."""
from __future__ import annotations

import collections
import json
from pathlib import Path

FEATURE = Path(__file__).resolve().parents[1]
CONTRACTS = FEATURE / "contracts"


def load(name):
    return json.loads((CONTRACTS / name).read_text())


ledger = load("traceability-ledger.json")
coverage = load("source-coverage.json")
discrepancies = load("baseline-discrepancies.json")
assertions = load("assertion-preservation.json")
changed = load("changed-path-disposition.json")
rows = ledger["contracts"]
by_id = {row["id"]: row for row in rows}

status_counts = collections.Counter(row["baseline"]["status"] for row in rows)
kind_counts = collections.Counter(row["baseline"]["evidenceKind"] for row in rows)
norm_counts = collections.Counter(row["normative"]["classification"] for row in rows)
app_counts = collections.Counter(row["normative"]["applicability"] for row in rows)
mig_disp = collections.Counter(row["migration"]["disposition"] for row in rows)
mig_status = collections.Counter(row["migration"]["status"] for row in rows)
path_counts = collections.Counter(item["disposition"] for item in changed["entries"])
req_classes = collections.Counter(item["classification"] for item in coverage["requirements"])
block_classes = collections.Counter(item["classification"] for item in coverage["documentBlocks"])
task_classes = collections.Counter(item["classification"] for item in coverage["taskRecords"])
commit_classes = collections.Counter(item["classification"] for item in coverage["commitBlocks"])

lines = [
    "# Baseline Assessment — Pinned Local Implementation",
    "",
    "**Feature**: 016-upstream-contract-preservation  ",
    "**Pinned local**: `75eac78b27f20096e95b832034208aab0882693f`  ",
    "**Base**: `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`  ",
    "**Target**: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`",
    "",
    "This is the human-readable assessment behind `traceability-ledger.json`. It is source-visible evidence, not an execution record, Analyze verdict, or implementation authorization. Existing assertions are expected-behavior evidence, not proof of a run.",
    "",
    "## Structural inventory",
    "",
    "| Set | Count |",
    "| --- | ---: |",
]
for key in [
    "documents", "requirements", "taskRecords", "commitBlocks", "documentBlocks",
    "changedPaths", "forkTestPaths", "focusedTestAnchors", "constitutionPrinciples",
    "feature016Requirements", "feature016AcceptanceScenarios", "feature016Clarifications",
    "cpClauses", "amendments", "requirementMappingGroups", "taskMappingGroups", "unresolvedMaterial",
    "blockMappingGroups", "commitMappingGroups",
]:
    lines.append(f"| {key} | {coverage['counts'][key]} |")
lines += [
    f"| canonical contracts | {len(rows)} |",
    f"| baseline discrepancies | {len(discrepancies['discrepancies'])} |",
    f"| assertion families | {len(assertions['families'])} |",
    "",
    "Exact-set equality, digest equality and many-to-many link closure are checked by `scripts/validate-traceability.py`. `scripts/validate-mutations.py` verifies six negative controls. Structural validity is not semantic correctness.",
    "",
    "## Canonical contracts by dimension",
    "",
    "### Normative classification",
    "",
    "| Classification | Count |",
    "| --- | ---: |",
]
for key, value in sorted(norm_counts.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "### Normative applicability", "", "| Applicability | Count |", "| --- | ---: |"]
for key, value in sorted(app_counts.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "### Baseline status", "", "| Status | Count | Meaning |", "| --- | ---: | --- |"]
meaning = {
    "satisfied": "Source-visible implementation and/or located assertions support the clause; no runtime claim.",
    "unverified": "Missing execution evidence for actual transport, trust, concurrency, UI or artifact behavior; not a violation.",
    "partially-satisfied": "Some clauses are source-visible; explicit unmet clauses remain.",
    "violated": "Source-visible current behavior contradicts an applicable historical clause.",
    "accepted-deviation": "Explicit operator-approved amendment governs the deviation.",
    "not-applicable": "Governance/process or future-integration obligation, not current runtime behavior.",
    "superseded": "Explicitly superseded with decision reference.",
}
for key, value in sorted(status_counts.items()):
    lines.append(f"| {key} | {value} | {meaning.get(key, '')} |")
lines += ["", "### Baseline evidence type", "", "| Evidence kind | Count |", "| --- | ---: |"]
for key, value in sorted(kind_counts.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "### Migration disposition and status", "", "| Disposition | Count |", "| --- | ---: |"]
for key, value in sorted(mig_disp.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "| Status | Count |", "| --- | ---: |"]
for key, value in sorted(mig_status.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "All rows remain `migratedEvidence.status: not-claimed`; static baseline compliance is never represented as migrated execution.", ""]

lines += ["## Approved decisions", "", "| Decision | Status | Effect |", "| --- | --- | --- |"]
for key in ["BL-01-DECISION", "BL-02-DECISION", "BL-03-DECISION", "BL-06-DECISION", "OD-1", "CLARIFY-ADAPTIVE-CLAMP", "COMPACTION-OPTION-B", "MODEL-PAIR-NARROW-SCOPE", "TELEMETRY-PRESENTATION-REDUCTION", "RETAINED-CAPABILITIES", "HISTORICAL-RECOVERY-POLICY", "GIT-TRANSPLANT-PLAN"]:
    decision = ledger["decisions"].get(key, {})
    lines.append(f"| {key} | {decision.get('status', 'missing')} | {decision.get('decision', '')[:220]} |")
lines += [
    "",
    "The original historical discrepancy records remain in `baseline-discrepancies.json`. BL-01 and BL-06 are approved effective-contract amendments; BL-02 is an approved S1 restoration; BL-03 is an approved native-only scope limitation; BL-04/BL-05 are unchanged. CMP-BL-01/02/03 and TEL-BL-01 are pre-existing baseline defects, not migration regressions.",
    "",
    "## Baseline discrepancies",
    "",
    "| ID | Severity | Historical baseline | Effective baseline | Cause | Proposed disposition | Recommended treatment |",
    "| --- | --- | --- | --- | --- | --- | --- |",
]
for item in discrepancies["discrepancies"]:
    lines.append(
        f"| {item['id']} | {item['severity']} | {item.get('historicalBaselineStatus', item['baselineStatus'])} | "
        f"{item['baselineStatus']} | {item['cause']} | {item['proposedDisposition']} | {item['recommendedTreatment']} |"
    )
lines += [
    "",
    "### BL-01–BL-06 and IA baseline defects",
    "",
    "- **BL-01**: historical 006 300,000/150,000 chunk defaults are explicitly replaced by approved 900,000 ms generic/opencode-go defaults; local 300,000 ms header and target Gemini/DeepSeek 600,000 ms family headers remain separate. Explicit overrides win; no implicit total.",
    "- **BL-02**: current primary-only adaptive propagation is a pre-existing gap. Approved S1 restoration covers eligible native local-Splash SSE compaction only; non-SSE, remote, explicit-override and hook-supplied summaries do not become adaptive.",
    "- **BL-03**: approved native-only adaptive scope; arbitrary AI SDK compatibility retains fixed timing and explicit overrides. No second watchdog/algorithm. Any contrary historical custom-adaptive evidence must be reported.",
    "- **BL-04**: OD-1 option A remains accepted; established-socket pre-observation interval retained with all other protections. No reopen.",
    "- **BL-05**: adaptive Splash remains opt-in; near-context-ceiling and post-compaction promotion gates remain unexecuted and are not algorithm failures.",
    "- **BL-06**: V2 `session.prompt` data response/lifetime is retained by approved amendment; the obsolete V1 `prompt_async`/literal 204 contract is not restored. The original discrepancy remains visible; no loss is attributed to the three local commits.",
    "- **CMP-BL-01**: deletion identity depends on the optional event log; the located fixture enables persistence. A narrow log-independent removal record is required. Not a future-transplant regression.",
    "- **CMP-BL-02**: event metadata used by the live compaction projection is not stored in the Bus event row; raw replay can lose retained-range evidence, and the local terminal pair spans two transactions. Option B keeps the exact pair and adds durable payload evidence.",
    "- **CMP-BL-03**: history accepts malformed marker combinations as legacy/published, and the Solid reducer completes on Ended without Published authority. One eligibility meaning is required.",
    "- **TEL-BL-01**: Step awaits MLX observer auth/readiness before dispatch. Retain the adapter but move readiness off the inference critical path.",
    "",
    "## CP-01–CP-13 mapping",
    "",
    "| CP | Canonical owner(s) |",
    "| --- | --- |",
]
cp_map = {
    "CP-01": "CC-GOV-01",
    "CP-02": "CC-TLS-01, CC-TLS-02",
    "CP-03": "CC-TLS-03, CC-TLS-05",
    "CP-04": "CC-TLS-03, CC-TLS-04, CC-TLS-05, CC-TLS-06, CC-TLS-07",
    "CP-05": "CC-REC-02",
    "CP-06": "CC-REC-03",
    "CP-07": "CC-CFG-04, CC-REC-01–CC-REC-03, CC-CMP-01–CC-CMP-07",
    "CP-08": "CC-TEL-01, CC-TEL-06",
    "CP-09": "CC-TEL-02, CC-TEL-04, CC-TEL-05, CC-TEL-06",
    "CP-10": "CC-TEL-07, CC-TEL-08, CC-TEL-09",
    "CP-11": "CC-TRN-01, CC-TRN-02, CC-TRN-03, CC-TRN-05",
    "CP-12": "CC-CFG-04, CC-MP-01–CC-MP-07",
    "CP-13": "CC-GOV-01, CC-GOV-02, CC-GOV-03, CC-GOV-05",
}
for key, value in cp_map.items():
    lines.append(f"| {key} | {value} |")

lines += [
    "",
    "## Mapping coverage",
    "",
    "The reviewed requirement mapping covers exactly 511 unique historical keys with many-to-many edges. Mandatory corrections include 012-FR-004/FR-005 → CC-TRN-05; 009-FR-022 → CC-CMP-04; 009-FR-025 → CC-CMP-06; 009-FR-031 → CC-TRN-02; 014-FR-053 → CC-TEL-01/TEL-08/GOV-03; 008-FR-017 → CC-CMP-01 (legacy compatibility); 008-FR-019 → CC-CMP-07 (context:0).",
    "",
    f"- Historical requirement classification: {dict(req_classes)}",
    f"- Historical task classification: {dict(task_classes)}",
    f"- Commit-block classification: {dict(commit_classes)}",
    f"- Document-block classification counts: {dict(block_classes)}",
    "",
    "Every historical block was read from the pinned Git object and digest-verified. Nonbinding context is labelled; reviewed binding/validation blocks carry canonical contracts. Task records are no longer all evidence-only.",
    "",
    "## Assertion preservation and targeted baseline evidence",
    "",
    f"The register contains {len(assertions['families'])} assertion families, {len(assertions['focusedAnchors'])} audit-located focused anchors and {len(assertions['targetedBaselineEvidence'])} targeted baseline evidence items. All are `located-not-executed`, `source-evidence` or `not-executed`; none is a claimed run.",
    "",
    "Key corrections: AF-03 exact two-preparation/two-failure/count/span semantics; AF-05, AF-05b and AF-05c separated for listener defect, stalled completion publisher and blocked-tool lifecycle; AF-17 maps 009-FR-022 and adds the batch/second-projector control; AF-18 notes the persist:true deletion fixture; AF-19 maps 009-FR-025 with the child-copy caveat; AF-22 applies D-M; AF-24/AF-24b split compaction publication and telemetry schema suites; AF-25–AF-28 add log-off deletion, durable replay, sender-level acceptance and MLX-readiness extensions; AF-11 is production source evidence, not a test.",
    "",
    "### Targeted fresh baseline validation (not executed)",
    "",
    "| ID | Question | Command / prerequisite | Expected assertion | Status |",
    "| --- | --- | --- | --- | --- |",
]
for item in assertions["targetedBaselineEvidence"]:
    expected = "; ".join(item.get("expectedAssertions", []))
    command = item.get("command", "").replace("|", "\\|")
    lines.append(f"| {item['id']} | {item['question']} | `{command}` | {expected} | {item['status']} |")

lines += [
    "",
    "## Remaining bounded architecture evidence prerequisites",
    "",
    "| Slice | Unresolved seam | Required evidence before implementation |",
    "| --- | --- | --- |",
    "| S1 | First body-read policy edit; compaction-to-transport propagation; Splash raw equivalence | Exact current API/first edit; AI transport/compaction-adaptive and raw-frame evidence |",
    "| S2 | Actual Electron WS/WSS hook coverage; packaged Desktop/PTY; OD-1 interval; checked probe wiring | Electron/Desktop evidence; measured interval; zero post-observation frames; both-client probe tests |",
    "| S3 | Effective host borrow/bind; Config.update publication; profile capability | Dual-host/alias/private-instance, real abort and V2 prompt lifetime evidence |",
    "| S4 | Compaction removal-guard source; old retained-range evidence; client reducer ownership | Pair/batch/replay, log-on/off deletion and child-copy evidence |",
    "| S5 | Actual selected-sender interception for each supported package; WS reachability | Sender-level negative controls and durable tool keeper |",
    "| S6 | Lab fixture semantic mapping; app unit condition | Component/browser/RTL/touch evidence; target browser condition |",
    "",
    "## Unresolved operator/evidence questions",
    "",
    "- **BL-02 / S1**: implementation must restore eligible native SSE compaction adaptive propagation; no default promotion.",
    "- **BL-03 / S1**: preserve native-only scope and report any contrary historical custom-adaptive evidence.",
    "- **BL-05**: adaptive default promotion remains gated on near-context-ceiling and post-compaction validation.",
    "- **OD-1 / BL-04**: accepted; no reopen. Fresh Electron/Desktop evidence is still required for the retained boundaries and residual interval.",
    "- **CMP-BL-01/02/03**: pre-existing compaction defects; fix in S4 without a new event format, global event log or speculative historical reconstruction.",
    "- **TEL-BL-01**: retain MLX observation but decouple readiness; no inference delay or misleading native metric.",
    "- **D-M**: approved narrow model-pair scope; no cross-owner restore from a coalesced primary save failure.",
    "",
    "## Analyze readiness",
    "",
    "Independent Analyze ran and returned HOLD; the IA-01–IA-08 documentation remediation is recorded. Targeted independent closure of the changed decisions is the next gate. Implementation remains HOLD until that closure and explicit implementation authorization.",
]

(FEATURE / "contracts" / "baseline-assessment.md").write_text("\n".join(lines) + "\n")

lines = [
    "# Source Coverage and Classification Register — Summary",
    "",
    "**Exact register**: `source-coverage.json`  ",
    "**Pinned local**: `75eac78b27f20096e95b832034208aab0882693f`  ",
    "**Meaning**: exact source-set closure and reviewed classification, not semantic proof or execution evidence.",
    "",
    "## Exact set counts",
    "",
    "| Set | Count |",
    "| --- | ---: |",
]
for key in [
    "documents", "requirements", "taskRecords", "commitBlocks", "documentBlocks",
    "changedPaths", "forkTestPaths", "focusedTestAnchors", "constitutionPrinciples",
    "feature016Requirements", "feature016AcceptanceScenarios", "feature016Clarifications",
    "cpClauses", "amendments", "requirementMappingGroups", "taskMappingGroups", "unresolvedMaterial",
    "blockMappingGroups", "commitMappingGroups",
]:
    lines.append(f"| {key} | {coverage['counts'][key]} |")
lines += [
    "",
    "The validator recomputes each set from `audit/source-index.json`, checks exact requirement/block digests, and fails on missing or extra keys, duplicate identities, invalid forward/reverse links and unexplained omissions.",
    "",
    "## Historical classification",
    "",
    "| Requirement class | Count |",
    "| --- | ---: |",
]
for key, value in sorted(req_classes.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "| Task class | Count |", "| --- | ---: |"]
for key, value in sorted(task_classes.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "| Commit-block class | Count |", "| --- | ---: |"]
for key, value in sorted(commit_classes.items()):
    lines.append(f"| {key} | {value} |")
lines += ["", "| Document-block class | Count |", "| --- | ---: |"]
for key, value in sorted(block_classes.items()):
    lines.append(f"| {key} | {value} |")
lines += [
    "",
    "## Amendment register",
    "",
    "| ID | Type | Source | Replacement | Decision |",
    "| --- | --- | --- | --- | --- |",
]
for item in coverage["amendments"]:
    lines.append(
        f"| {item['id']} | {item['type']} | {', '.join(item['sourceKeys'])} | "
        f"{', '.join(item['replacementKeys']) or 'locator only'} | {item['decisionRef']} |"
    )
lines += [
    "",
    "AMD-001 covers both 001-FR-008 and 001-SC-003. AMD-007 narrows only the 010 primary-workspace-save-triggered exchange restore; AMD-008 clarifies the compaction pair representation. BL-01/BL-02/BL-03/BL-06 remain recorded historical discrepancies with approved effective decisions; a source-visible contradiction was not silently labelled superseded. CMP-BL-01/02/03 and TEL-BL-01 are pre-existing baseline defects, not amendments or future-transplant regressions.",
    "",
    "## Changed-path dispositions",
    "",
    "| Disposition | Count |",
    "| --- | ---: |",
]
for key, value in sorted(path_counts.items()):
    lines.append(f"| {key} | {value} |")
lines += [
    "",
    f"All {changed['count']} paths have explicit dispositions and rationales. Generated outputs are regenerated from authoritative schemas; `packages/client/src/solid/pty.ts` is mapped to the S2 PTY authority owner, not generic generated-client governance.",
    "",
    "## Focused baseline anchors",
    "",
    "| Path | Line | Test | State |",
    "| --- | ---: | --- | --- |",
]
for item in coverage["focusedTestAnchors"]:
    lines.append(f"| {item['path']} | {item['line']} | {item['test']} | {item['state']} |")
lines += ["", "These are located baseline tests, not executed evidence. The full assertion register is `assertion-preservation.json`.", ""]
(FEATURE / "contracts" / "source-coverage.md").write_text("\n".join(lines) + "\n")
print("rendered baseline-assessment.md and source-coverage.md")
