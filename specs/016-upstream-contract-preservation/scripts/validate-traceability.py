#!/usr/bin/env python3
"""Structural validator for feature 016 traceability, coverage and baseline artifacts.

Detects:
- missing/extra source keys and duplicate identities;
- invalid canonical/016/CP/discrepancy/decision references;
- unexplained coverage omissions;
- missing or incomplete baseline fields;
- unsupported supersession and missing decision references;
- missing discrepancy dispositions or recommended treatment;
- migrated "proven" evidence without references, and static-only claims of migrated execution.

Structural validity does not establish semantic correctness. Exit code 0 means the
deliverables are structurally complete, not that Analyze or implementation may pass.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[3]
FEATURE = ROOT / "specs" / "016-upstream-contract-preservation"
CONTRACTS = FEATURE / "contracts"
LOCAL = "75eac78b27f20096e95b832034208aab0882693f"

ERRORS: list[str] = []
NOTES: list[str] = []


def fail(code: str, message: str) -> None:
    ERRORS.append(f"[{code}] {message}")


def load(path: Path):
    try:
        return json.loads(path.read_text())
    except Exception as exc:  # noqa: BLE001
        fail("LOAD", f"{path}: {exc}")
        return None


def require(condition: bool, code: str, message: str) -> None:
    if not condition:
        fail(code, message)


def blob_of(path: str) -> str:
    out = subprocess.run(["git", "rev-parse", f"{LOCAL}:{path}"], cwd=ROOT, capture_output=True, text=True)
    return out.stdout.strip() if out.returncode == 0 else "UNAVAILABLE"


def check_blob(path: str, expected: str, code: str, context: str) -> None:
    if expected.startswith("working:"):
        # Feature 016 Tasks artifacts are staged in the working tree, not in the pinned commit.
        candidate = ROOT / path
        if not candidate.exists():
            fail(code, f"{context}: working-tree artifact missing: {path}")
        elif "working:" + hashlib.sha256(candidate.read_bytes()).hexdigest() != expected:
            fail(code, f"{context}: working-tree digest mismatch for {path}")
        return
    actual = blob_of(path)
    if actual == "UNAVAILABLE":
        fail(code, f"{context}: path not present at {LOCAL}: {path}")
    elif expected != actual:
        fail(code, f"{context}: blob mismatch for {path}: expected {expected}, pinned {actual}")


@lru_cache(maxsize=None)
def pinned_lines(path: str) -> tuple[str, ...]:
    raw = subprocess.check_output(["git", "--no-pager", "show", f"{LOCAL}:{path}"], cwd=ROOT)
    return tuple(raw.decode("utf-8").splitlines())


@lru_cache(maxsize=None)
def evidence_line_count(path: str, working: bool) -> int:
    if working:
        return len((ROOT / path).read_bytes().splitlines())
    return len(subprocess.check_output(["git", "--no-pager", "show", f"{LOCAL}:{path}"], cwd=ROOT).splitlines())


def check_locator(locator: str, code: str, context: str, path: str, oid: str) -> None:
    match = re.fullmatch(r"L(\d+)(?:-L(\d+))?", locator)
    if not match:
        fail(code, f"{context}: locator must be L<n> or L<n>-L<m>, got {locator!r}")
        return
    start, end = int(match[1]), int(match[2] or match[1])
    try:
        count = evidence_line_count(path, oid.startswith("working:"))
    except (OSError, subprocess.CalledProcessError) as exc:
        fail(code, f"{context}: cannot read locator source: {exc}")
        return
    require(1 <= start <= end <= count, code, f"{context}: {locator} outside 1-{count}")


def ids(items, key):
    return [item.get(key) for item in items]


def duplicate_ids(items, key, code: str, label: str) -> None:
    seen = set()
    for item in items:
        value = item.get(key)
        if value in seen:
            fail(code, f"duplicate {label} identity: {value!r}")
        seen.add(value)


def main(argv=None) -> int:
    global FEATURE, CONTRACTS
    parser = argparse.ArgumentParser()
    parser.add_argument("--feature-dir", default=str(FEATURE))
    args = parser.parse_args(argv)
    FEATURE = Path(args.feature_dir).resolve()
    CONTRACTS = FEATURE / "contracts"
    source = load(FEATURE / "audit" / "source-index.json")
    coverage = load(CONTRACTS / "source-coverage.json")
    ledger = load(CONTRACTS / "traceability-ledger.json")
    discrepancies = load(CONTRACTS / "baseline-discrepancies.json")
    assertions = load(CONTRACTS / "assertion-preservation.json")
    changed = load(CONTRACTS / "changed-path-disposition.json")
    if not all([source, coverage, ledger, discrepancies, assertions, changed]):
        print("\n".join(ERRORS), file=sys.stderr)
        return 1

    # ---------------------------------------------------------------- pinned
    for doc, key in ((ledger, "pinned"), (coverage, "pinned")):
        require(doc.get(key, {}).get("local") == LOCAL, "PIN", f"{key}.local must be {LOCAL}")
    require(ledger.get("schemaVersion") == "016.2", "SCHEMA", "ledger schemaVersion must be 016.2")
    require(ledger.get("dimensions") == ["normative", "baseline", "migration"], "SCHEMA", "three independent dimensions required")

    # ------------------------------------------------------------ source sets
    expected_docs = {d["path"] for d in source["historicalDocuments"]}
    expected_requirements = {r["key"] for r in source["historicalRequirements"]}
    expected_requirements_detail = source["historicalRequirements"]
    expected_tasks = {f"{t['source']}#L{t['line']}:{t['task']}" for t in source["historicalTaskRecords"]}
    expected_commits = {f"{b['source']}#L{b['start']}-L{b['end']}" for b in source["commitMessageBlocks"]}
    expected_blocks = {f"{b['source']}#L{b['start']}-L{b['end']}" for b in source["historicalDocumentBlocks"]}
    expected_paths = {p["path"] for p in source["changedPathInventory"]}
    expected_fork_tests = {p["path"] for p in source["forkChangedTestPaths"]}
    expected_anchors = {(a["path"], a["line"], a["test"]) for a in source["focusedTestAnchors"]}

    actual_docs = set(ids(coverage["documents"], "path"))
    actual_requirements = set(ids(coverage["requirements"], "key"))
    actual_tasks = set(ids(coverage["taskRecords"], "identity"))
    actual_commits = set(ids(coverage["commitBlocks"], "identity"))
    actual_blocks = set(ids(coverage["documentBlocks"], "identity"))
    actual_paths = set(ids(coverage["changedPaths"], "path"))
    actual_fork_tests = set(ids(coverage["forkTestPaths"], "path"))
    actual_anchors = {(a["path"], a["line"], a["test"]) for a in coverage["focusedTestAnchors"]}

    for expected, actual, code, label in (
        (expected_docs, actual_docs, "SRC-DOC", "historical documents"),
        (expected_requirements, actual_requirements, "SRC-REQ", "historical requirements"),
        (expected_tasks, actual_tasks, "SRC-TASK", "historical task records"),
        (expected_commits, actual_commits, "SRC-COMMIT", "commit-message blocks"),
        (expected_blocks, actual_blocks, "SRC-BLOCK", "historical document blocks"),
        (expected_paths, actual_paths, "SRC-PATH", "changed paths"),
        (expected_fork_tests, actual_fork_tests, "SRC-FORK-TEST", "fork test paths"),
        (expected_anchors, actual_anchors, "SRC-ANCHOR", "focused test anchors"),
    ):
        missing = expected - actual
        extra = actual - expected
        if missing:
            fail(code, f"{label}: {len(missing)} missing, e.g. {sorted(missing)[:5]}")
        if extra:
            fail(code, f"{label}: {len(extra)} extra, e.g. {sorted(extra)[:5]}")

    duplicate_ids(coverage["documents"], "path", "DUP-DOC", "document")
    duplicate_ids(coverage["requirements"], "key", "DUP-REQ", "requirement")
    duplicate_ids(coverage["taskRecords"], "identity", "DUP-TASK", "task")
    duplicate_ids(coverage["commitBlocks"], "identity", "DUP-COMMIT", "commit block")
    duplicate_ids(coverage["documentBlocks"], "identity", "DUP-BLOCK", "document block")
    duplicate_ids(coverage["changedPaths"], "path", "DUP-PATH", "changed path")
    duplicate_ids(coverage["forkTestPaths"], "path", "DUP-FORK-TEST", "fork test path")

    # --------------------------------------------------------- target sets/CP
    spec_text = (FEATURE / "spec.md").read_text()
    fr = set(re.findall(r"^- \*\*(FR-\d{3})\*\*: ", spec_text, re.M))
    nr = set(re.findall(r"^- \*\*(NR-\d{3})\*\*: ", spec_text, re.M))
    sc = set(re.findall(r"^- \*\*(SC-\d{3})\b", spec_text, re.M))
    expected_targets = {f"016-{x}" for x in fr | nr | sc}
    actual_targets = {x["id"] for x in coverage["feature016"]}
    if expected_targets != actual_targets:
        fail("TARGET-SET", f"016 coverage mismatch: missing {sorted(expected_targets - actual_targets)[:8]}, extra {sorted(actual_targets - expected_targets)[:8]}")
    cp_expected = {f"CP-{i:02d}" for i in range(1, 14)}
    cp_actual = {x["id"] for x in coverage["cp"]}
    if cp_expected != cp_actual:
        fail("CP-SET", f"CP coverage mismatch: missing {sorted(cp_expected - cp_actual)}, extra {sorted(cp_actual - cp_expected)}")

    # ---------------------------------------------------------- ledger shape
    rows = ledger["contracts"]
    row_ids = [r["id"] for r in rows]
    if len(row_ids) != len(set(row_ids)):
        fail("DUP-CANON", "duplicate canonical contract id")
    for rid in row_ids:
        if not re.fullmatch(r"CC-[A-Z]+-\d{2}", rid):
            fail("CANON-ID", f"invalid canonical id {rid!r}")
    row_by_id = {r["id"]: r for r in rows}

    all_requirement_keys: list[str] = []
    all_targets: set[str] = set()
    for row in rows:
        rid = row["id"]
        for field in ("normative", "invariant", "ownership", "source", "baseline", "migration", "assertions", "discrepancies"):
            if field not in row:
                fail("ROW-FIELD", f"{rid}: missing {field}")
        n = row["normative"]
        require(n.get("classification") in {"binding", "superseded", "historical-evidence", "historical-implementation", "rejected-alternative", "limitation", "unresolved", "not-applicable"}, "NORM", f"{rid}: invalid normative classification")
        require(n.get("applicability") in {"applicable", "applicable-with-amendment", "not-applicable", "unresolved"}, "NORM", f"{rid}: invalid applicability")
        require(bool(n.get("rationale")), "NORM", f"{rid}: normative rationale empty")
        if n.get("classification") == "superseded" or n.get("applicability") == "applicable-with-amendment":
            amendment = n.get("amendment")
            if not amendment:
                fail("SUPERSEDE", f"{rid}: supersession/amendment requires amendment object")
            else:
                require(bool(amendment.get("replacement")), "SUPERSEDE", f"{rid}: missing replacement")
                require(isinstance(amendment.get("supersededBy"), list) and amendment["supersededBy"], "SUPERSEDE", f"{rid}: missing supersededBy source keys")
                for key in amendment.get("supersededBy", []):
                    base = key[4:] if key.startswith("016-") else key
                    if not (key in expected_requirements or base in (fr | nr | sc) or re.fullmatch(r"CP-\d{2}", base)):
                        fail("SUPERSEDE-SOURCE", f"{rid}: unknown supersededBy source key {key}")
                ref = amendment.get("decisionRef")
                require(bool(ref), "SUPERSEDE", f"{rid}: missing decisionRef")
                if ref:
                    require(ledger["decisions"].get(ref, {}).get("status") == "approved", "DECISION", f"{rid}: decisionRef {ref} must be approved")

        source_keys = row["source"].get("requirementKeys", [])
        all_requirement_keys.extend(source_keys)
        for key in source_keys:
            if key not in expected_requirements:
                fail("REQ-REF", f"{rid}: unknown requirement key {key}")
        for anchor in row["source"].get("anchors", []):
            for field in ("kind", "source", "locator", "digest"):
                require(bool(anchor.get(field)), "ANCHOR", f"{rid}: anchor missing {field}")
            if re.fullmatch(r"L\d+(?:-L\d+)?", str(anchor.get("locator", ""))):
                pass
        if not row["source"].get("anchors"):
            fail("ANCHOR", f"{rid}: at least one source anchor required")

        inv = row["invariant"]
        require(bool(inv.get("observable")), "INV", f"{rid}: observable invariant empty")
        require(bool(inv.get("forbidden")), "INV", f"{rid}: forbidden behavior empty")
        if not inv.get("targetContracts"):
            fail("INV", f"{rid}: no target contracts")
        for target in inv.get("targetContracts", []):
            all_targets.add(target)
            base = target[4:] if target.startswith("016-") else target
            if not (base in fr or base in nr or base in sc or re.fullmatch(r"CP-\d{2}", base)):
                fail("TARGET-REF", f"{rid}: invalid target contract {target}")
        if not row["ownership"].get("owner"):
            fail("OWNER", f"{rid}: no owner")
        if not row["ownership"].get("slice"):
            fail("SLICE", f"{rid}: no slice")
        up = row["ownership"].get("upstreamChange", {})
        require(up.get("disposition") in {"changed", "unaffected", "unknown", "not-applicable"}, "UPSTREAM", f"{rid}: invalid upstream disposition")
        require(bool(up.get("rationale")), "UPSTREAM", f"{rid}: upstream rationale empty")
        if up.get("disposition") == "changed" and not up.get("references"):
            fail("UPSTREAM", f"{rid}: changed upstream requires references")

        # baseline
        b = row["baseline"]
        require(b.get("revision") == LOCAL, "BASELINE", f"{rid}: baseline revision must be pinned local")
        require(b.get("status") in {"satisfied", "partially-satisfied", "violated", "accepted-deviation", "superseded", "not-applicable", "unverified"}, "BASELINE", f"{rid}: invalid baseline status")
        require(b.get("evidenceKind") in {"static-source", "located-assertion", "historical-execution", "fresh-execution", "artifact-evidence", "unavailable"}, "BASELINE", f"{rid}: invalid evidenceKind")
        require(b.get("cause") in {"approved-amendment", "inherited-upstream-behavior", "previous-migration-loss", "existing-fork-defect", "deliberate-limitation", "missing-evidence", "not-applicable", "unresolved-cause"}, "BASELINE", f"{rid}: invalid cause")
        require(b.get("nextAction") in {"preserve", "restore", "adapt", "obtain-evidence", "explicit-operator-decision", "approved-retirement"}, "BASELINE", f"{rid}: invalid nextAction")
        require(bool(b.get("observedBehavior")), "BASELINE", f"{rid}: observedBehavior empty")
        require(bool(b.get("rationale")), "BASELINE", f"{rid}: baseline rationale empty")
        if b.get("status") in {"satisfied", "partially-satisfied", "violated"}:
            if not b.get("evidence"):
                fail("BASELINE-EVIDENCE", f"{rid}: {b.get('status')} requires source evidence")
            if b.get("evidenceKind") == "unavailable":
                fail("BASELINE-EVIDENCE", f"{rid}: {b.get('status')} cannot use unavailable evidence")
        if b.get("status") == "satisfied" and b.get("unmetClauses"):
            fail("BASELINE-UNMET", f"{rid}: satisfied row must have empty unmetClauses")
        if b.get("status") in {"partially-satisfied", "violated"} and not b.get("unmetClauses"):
            fail("BASELINE-UNMET", f"{rid}: {b.get('status')} requires explicit unmetClauses")
        if b.get("status") in {"accepted-deviation", "superseded"}:
            ref = b.get("decisionRef")
            if not ref:
                fail("BASELINE-DECISION", f"{rid}: {b.get('status')} requires decisionRef")
            elif ledger["decisions"].get(ref, {}).get("status") != "approved":
                fail("BASELINE-DECISION", f"{rid}: decisionRef {ref} must be approved")
        if b.get("status") == "not-applicable" and b.get("cause") != "not-applicable":
            fail("BASELINE-CAUSE", f"{rid}: not-applicable requires cause not-applicable")
        if b.get("status") in {"violated", "partially-satisfied", "accepted-deviation"} and not row.get("discrepancies"):
            fail("BASELINE-DISCREPANCY", f"{rid}: {b.get('status')} must reference a discrepancy")
        for e in b.get("evidence", []):
            for field in ("kind", "path", "blob", "symbol", "locator", "detail"):
                require(bool(e.get(field)), "EVIDENCE", f"{rid}: evidence missing {field}")
            require(e.get("kind") in {"source", "assertion", "historical-execution", "fresh-execution", "artifact"}, "EVIDENCE", f"{rid}: invalid evidence kind")
            check_locator(str(e.get("locator")), "EVIDENCE", f"{rid} {e.get('path')}", str(e.get("path")), str(e.get("blob")))
            check_blob(str(e.get("path")), str(e.get("blob")), "EVIDENCE-BLOB", rid)

        # migration
        m = row["migration"]
        require(m.get("disposition") in {"preserve", "restore", "adapt", "preserve-accepted-limitation", "revalidate", "awaiting-bounded-evidence", "awaiting-operator-decision", "retire"}, "MIGRATION", f"{rid}: invalid disposition")
        require(m.get("status") in {"planned", "blocked", "awaiting-analyze", "awaiting-evidence", "awaiting-operator-decision", "not-started"}, "MIGRATION", f"{rid}: invalid status")
        require(bool(m.get("requiredEvidence")), "MIGRATION", f"{rid}: requiredEvidence empty")
        require(bool(m.get("rationale")), "MIGRATION", f"{rid}: rationale empty")
        me = m.get("migratedEvidence", {})
        require(me.get("status") in {"not-claimed", "pending", "proven", "failed"}, "MIGRATION", f"{rid}: invalid migrated evidence status")
        require(bool(me.get("rationale")), "MIGRATION", f"{rid}: migrated evidence rationale empty")
        if me.get("status") == "proven":
            if not me.get("references"):
                fail("MIGRATION-PROVEN", f"{rid}: proven migrated evidence requires references")
            if not any("fresh" in x.lower() or "artifact" in x.lower() or "runtime" in x.lower() for x in me.get("references", [])):
                fail("MIGRATION-STATIC", f"{rid}: proven migrated evidence must include fresh execution/artifact evidence, not static source")

        # assertions
        a = row["assertions"]
        require(a.get("disposition") in {"located", "relocated", "new-required", "baseline-gap", "not-applicable", "unresolved"}, "ASSERT", f"{rid}: invalid assertion disposition")
        require(bool(a.get("rationale")), "ASSERT", f"{rid}: assertion rationale empty")
        if a.get("disposition") == "located" and not a.get("existing"):
            fail("ASSERT", f"{rid}: located requires existing assertion")
        if a.get("disposition") == "relocated" and (not a.get("existing") or not a.get("relocatedFrom")):
            fail("ASSERT", f"{rid}: relocated requires old and new identity")
        if a.get("disposition") == "new-required" and not a.get("requiredNew"):
            fail("ASSERT", f"{rid}: new-required requires requiredNew")

        for did in row.get("discrepancies", []):
            if not re.fullmatch(r"(?:BL|CMP-BL|TEL-BL)-\d{2}", did):
                fail("DISC-REF", f"{rid}: invalid discrepancy id {did}")

    if set(all_requirement_keys) != expected_requirements:
        missing = expected_requirements - set(all_requirement_keys)
        extra = set(all_requirement_keys) - expected_requirements
        fail("REQ-COVERAGE", f"ledger requirement keys are not set-equal: missing {sorted(missing)[:5]}, extra {sorted(extra)[:5]}")

    # Reviewed many-to-many mappings. Unique source-key set equality is separate
    # from the number of edges; a key may legitimately belong to several contracts.
    mappings = ledger.get("mappings", [])
    if not mappings:
        fail("MAP-MISSING", "ledger has no reviewed mapping groups")
    duplicate_ids(mappings, "id", "DUP-MAP", "mapping group")
    mapping_by_id = {m["id"]: m for m in mappings}
    for mapping in mappings:
        mid = mapping.get("id")
        for field in ("sourceType", "clauseScope", "semanticRationale", "status"):
            require(bool(mapping.get(field)), "MAP-FIELD", f"{mid}: missing {field}")
        require(isinstance(mapping.get("canonicalContracts"), list), "MAP-FIELD", f"{mid}: canonicalContracts must be a list")
        require(mapping.get("status") in {"reviewed", "historical", "nonbinding", "unresolved"}, "MAP-STATUS", f"{mid}: invalid mapping status {mapping.get('status')!r}")
        if mapping.get("status") == "unresolved" and mapping.get("canonicalContracts"):
            fail("MAP-CANDIDATE", f"{mid}: unresolved mapping must not claim canonical contracts")
        if mapping.get("status") == "unresolved" and not mapping.get("unresolvedReason"):
            fail("MAP-UNRESOLVED", f"{mid}: unresolved mapping requires unresolvedReason")
        if mapping.get("status") == "reviewed":
            if not mapping.get("canonicalContracts"):
                fail("MAP-REVIEWED", f"{mid}: reviewed mapping has no canonical contract")
            if re.search(r"candidate|keyword|needs review|unresolved", mapping.get("semanticRationale", ""), re.I):
                fail("MAP-CANDIDATE", f"{mid}: reviewed mapping rationale contains candidate/keyword/unresolved language")
        for contract in mapping.get("canonicalContracts", []):
            require(contract in row_by_id, "MAP-REF", f"{mid}: unknown canonical contract {contract}")
        if mapping.get("sourceType") == "historical-requirement":
            require(bool(mapping.get("sourceKeys")), "MAP-KEYS", f"{mid}: requirement mapping has no sourceKeys")
            for key in mapping.get("sourceKeys", []):
                require(key in expected_requirements, "MAP-KEYS", f"{mid}: unknown source key {key}")
        else:
            require(bool(mapping.get("sourceIdentities")), "MAP-IDS", f"{mid}: mapping has no source identities")

    req_groups = [m for m in mappings if m.get("sourceType") == "historical-requirement"]
    grouped_req_keys = [key for m in req_groups for key in m.get("sourceKeys", [])]
    if sorted(grouped_req_keys) != sorted(expected_requirements):
        fail("MAP-REQ-SET", "requirement mapping groups do not cover the exact 511-key set")
    if len(grouped_req_keys) != len(set(grouped_req_keys)):
        fail("MAP-REQ-DUP", "a requirement key appears in more than one reviewed mapping group")

    # Forward and reverse requirement mapping.
    req_by_key = {item["key"]: item for item in coverage["requirements"]}
    for item in coverage["requirements"]:
        key = item["key"]
        contracts = item.get("canonicalContracts")
        if not isinstance(contracts, list) or not contracts:
            fail("REQ-MAP", f"{key}: canonicalContracts must be a nonempty list")
            continue
        if item.get("semanticStatus") != "reviewed":
            fail("REQ-CANDIDATE", f"{key}: requirement mapping is not reviewed")
        if not item.get("mappingGroupId"):
            fail("REQ-MAP", f"{key}: missing mappingGroupId")
        else:
            group = mapping_by_id.get(item["mappingGroupId"])
            if not group:
                fail("REQ-MAP", f"{key}: unknown mappingGroupId {item['mappingGroupId']}")
            else:
                if key not in group.get("sourceKeys", []):
                    fail("REQ-MAP", f"{key}: mapping group does not contain the key")
                if sorted(group.get("canonicalContracts", [])) != sorted(contracts):
                    fail("REQ-MAP", f"{key}: coverage contracts disagree with mapping group")
        for contract in contracts:
            require(contract in row_by_id, "REQ-REF", f"{key}: unknown canonical contract {contract}")
        # Exact requirement text/digest and source bounds.
        source_req = next((r for r in expected_requirements_detail if r["key"] == key), None)
        if source_req is None:
            fail("REQ-DIGEST", f"{key}: missing from source index")
        else:
            require(item.get("blob") == source_req["blob"], "REQ-DIGEST", f"{key}: blob mismatch")
            require(item.get("textDigest") == hashlib.sha256(source_req["text"].encode()).hexdigest(), "REQ-DIGEST", f"{key}: text digest mismatch")
            require(1 <= source_req["start"] <= source_req["end"], "REQ-SPAN", f"{key}: invalid source span")

    # Reverse row mapping: each row's requirement keys equal the union of groups
    # that name that row. This permits many-to-many edges without a one-key rule.
    for row in rows:
        expected_keys = sorted({key for group in req_groups if row["id"] in group.get("canonicalContracts", []) for key in group.get("sourceKeys", [])})
        actual_keys = sorted(set(row["source"].get("requirementKeys", [])))
        if expected_keys != actual_keys:
            fail("REQ-REVERSE", f"{row['id']}: requirementKeys do not match reviewed mapping groups")
        groups = row["source"].get("mappingGroups")
        expected_groups = sorted({group["id"] for group in req_groups if row["id"] in group.get("canonicalContracts", [])})
        if not isinstance(groups, list) or not groups:
            fail("REQ-REVERSE", f"{row['id']}: missing source.mappingGroups")
        else:
            if sorted(groups) != expected_groups:
                fail("REQ-REVERSE", f"{row['id']}: mappingGroups do not match reviewed mapping groups")
            for gid in groups:
                group = mapping_by_id.get(gid)
                if not group:
                    fail("REQ-REVERSE", f"{row['id']}: unknown mapping group {gid}")
                elif row["id"] not in group.get("canonicalContracts", []):
                    fail("REQ-REVERSE", f"{row['id']}: group {gid} does not name the row")
        for key in actual_keys:
            if key not in req_by_key:
                fail("REQ-REVERSE", f"{row['id']}: unknown requirement key {key}")
            elif row["id"] not in req_by_key[key].get("canonicalContracts", []):
                fail("REQ-REVERSE", f"{row['id']}: coverage does not name this row for {key}")

    # Every coverage class must reference a reviewed group with exact membership.
    for collection, label, group_type in (
        (coverage["taskRecords"], "task record", "historical-task"),
        (coverage["commitBlocks"], "commit block", "commit-message-block"),
        (coverage["documentBlocks"], "document block", "historical-document-block"),
    ):
        for item in collection:
            gid = item.get("mappingGroupId")
            if not gid:
                fail("MAP-OMISSION", f"{label}: missing mappingGroupId for {item.get('identity')}")
                continue
            group = mapping_by_id.get(gid)
            if not group:
                fail("MAP-OMISSION", f"{label}: unknown mapping group {gid}")
                continue
            identity = item.get("identity")
            if identity not in group.get("sourceIdentities", []):
                fail("MAP-OMISSION", f"{label}: group does not contain identity {identity}")
            if group.get("classification") != item.get("classification"):
                fail("MAP-CLASS", f"{label}: classification disagrees with group for {identity}")
            if sorted(group.get("canonicalContracts", [])) != sorted(item.get("canonicalContracts", [])):
                fail("MAP-REF", f"{label}: contracts disagree with group for {identity}")
        grouped = [identity for m in mappings if m.get("sourceType") == group_type for identity in m.get("sourceIdentities", [])]
        expected = {item.get("identity") for item in collection}
        if set(grouped) != expected or len(grouped) != len(expected):
            fail("MAP-SET", f"{label}: mapping groups do not cover exact identities")

    for target in expected_targets | cp_expected:
        if target not in all_targets and target[4:] not in all_targets:
            fail("TARGET-MISSING", f"{target}: not referenced by any canonical row")
    for target in all_targets:
        base = target[4:] if target.startswith("016-") else target
        if not (base in fr or base in nr or base in sc or re.fullmatch(r"CP-\d{2}", base)):
            fail("TARGET-UNKNOWN", f"unknown target contract {target}")

    # ------------------------------------------------------------- coverage
    allowed_block = {
        "historical-task-record", "historical-implementation-plan", "historical-context", "historical-research",
        "historical-implementation-invariant", "validation-obligation", "historical-contract-record",
        "historical-evidence", "historical-decision", "nonnormative", "binding-requirement", "limitation",
        "success-criterion", "rejected-alternative", "amendment", "binding-negative", "acceptance-scenario",
        "binding-normative-clause", "binding-invariant", "binding-contract-record", "reviewed-decision",
        "acceptance-edge-case", "binding-correction", "validation-obligation", "historical-implementation-record",
        "historical-task-record", "historical-research", "historical-implementation-plan",
        "historical-implementation-invariant", "historical-contract-record", "historical-context",
    }
    for collection, label in (
        (coverage["documents"], "document"),
        (coverage["requirements"], "requirement"),
        (coverage["taskRecords"], "task record"),
        (coverage["commitBlocks"], "commit block"),
        (coverage["documentBlocks"], "document block"),
        (coverage["changedPaths"], "changed path"),
        (coverage["forkTestPaths"], "fork test path"),
    ):
        for item in collection:
            contracts = item.get("canonicalContracts")
            if contracts is None:
                contracts = [item.get("canonicalContract")] if item.get("canonicalContract") else []
            if not contracts and item.get("semanticStatus") in ("reviewed",):
                fail("COVERAGE-REF", f"{label}: reviewed entry has no canonical contract for {item.get('path') or item.get('key') or item.get('identity')}")
            for cc in contracts:
                if cc not in row_by_id:
                    fail("COVERAGE-REF", f"{label}: invalid canonical contract {cc!r} for {item.get('path') or item.get('key') or item.get('identity')}")
            if not item.get("classification"):
                fail("COVERAGE-CLASS", f"{label}: missing classification for {item.get('path') or item.get('key') or item.get('identity')}")
            if not item.get("mappingRationale") and not item.get("rationale") and not item.get("omissionReason"):
                fail("COVERAGE-OMISSION", f"{label}: unexplained omission for {item.get('path') or item.get('key') or item.get('identity')}")
            if label == "document block" and item.get("classification") not in allowed_block:
                fail("COVERAGE-CLASS", f"document block: unexpected classification {item.get('classification')}")
            if item.get("semanticStatus") == "unresolved" and not item.get("unresolvedReason"):
                fail("COVERAGE-UNRESOLVED", f"{label}: unresolved entry lacks unresolvedReason")

    # Exact source-block, commit-block and task identities. Reading pinned text
    # here is a structural check; it does not claim semantic review.
    block_index = {f"{b['source']}#L{b['start']}-L{b['end']}": b for b in source["historicalDocumentBlocks"]}
    commit_index = {f"{b['source']}#L{b['start']}-L{b['end']}": b for b in source["commitMessageBlocks"]}
    task_index = {f"{t['source']}#L{t['line']}:{t['task']}": t for t in source["historicalTaskRecords"]}
    for item in coverage["documentBlocks"]:
        identity = item["identity"]
        expected = block_index.get(identity)
        if not expected:
            fail("BLOCK-IDENTITY", f"unknown block identity {identity}")
            continue
        if item.get("sha256") != expected.get("sha256"):
            fail("BLOCK-DIGEST", f"{identity}: sha256 disagrees with source index")
        try:
            lines = pinned_lines(item["source"])
        except (OSError, subprocess.CalledProcessError) as exc:
            fail("BLOCK-SOURCE", f"{identity}: cannot read pinned source: {exc}")
            continue
        start, end = item["start"], item["end"]
        if not (1 <= start <= end <= len(lines)):
            fail("BLOCK-SPAN", f"{identity}: out of range 1-{len(lines)}")
            continue
        text = "\n".join(lines[start - 1:end])
        if hashlib.sha256(text.encode("utf-8")).hexdigest() != item["sha256"]:
            fail("BLOCK-DIGEST", f"{identity}: actual block digest mismatch")
    for item in coverage["commitBlocks"]:
        identity = item["identity"]
        expected = commit_index.get(identity)
        if not expected:
            fail("COMMIT-IDENTITY", f"unknown commit block {identity}")
        elif item.get("sha256") != expected.get("sha256"):
            fail("COMMIT-DIGEST", f"{identity}: sha256 disagrees with source index")
    for item in coverage["taskRecords"]:
        identity = item["identity"]
        expected = task_index.get(identity)
        if not expected:
            fail("TASK-IDENTITY", f"unknown task record {identity}")
            continue
        if item.get("blob") != expected.get("blob") or item.get("task") != expected.get("task"):
            fail("TASK-IDENTITY", f"{identity}: task/blob disagrees with source index")
        try:
            lines = pinned_lines(item["source"])
        except (OSError, subprocess.CalledProcessError) as exc:
            fail("TASK-SOURCE", f"{identity}: cannot read pinned source: {exc}")
            continue
        if not (1 <= item["line"] <= len(lines)):
            fail("TASK-SPAN", f"{identity}: line outside source")

    for item in coverage["changedPaths"]:
        if item.get("disposition") == "review":
            fail("PATH-REVIEW", f"{item.get('path')}: changed path left in review; disposition must be explicit")
        if item.get("disposition") not in {
            "preserve-historical-record", "adapt", "preserve-assertion", "preserve-fixture-semantics",
            "regenerate", "preserve", "retire", "supersede", "approved-retire",
        }:
            fail("PATH-DISPOSITION", f"{item.get('path')}: invalid disposition {item.get('disposition')}")

    # Explicit unresolved material obligations. Unverified and
    # partially-satisfied canonical rows must be visible outside the row.
    unresolved_material = coverage.get("unresolvedMaterial", [])
    duplicate_ids(unresolved_material, "id", "DUP-UM", "unresolved material")
    um_contracts = {item.get("canonicalContract") for item in unresolved_material}
    for item in unresolved_material:
        for field in ("id", "canonicalContract", "reason", "nextAction", "requiredEvidence", "status"):
            require(bool(item.get(field)), "UM-FIELD", f"{item.get('id')}: missing {field}")
        require(item.get("canonicalContract") in row_by_id, "UM-REF", f"{item.get('id')}: invalid canonicalContract")
        require(item.get("status") == "open", "UM-STATUS", f"{item.get('id')}: unresolved material must remain open")
        require(bool(item.get("requiredEvidence")), "UM-EVIDENCE", f"{item.get('id')}: requiredEvidence empty")
    for row in rows:
        if row["baseline"]["status"] in ("unverified", "partially-satisfied"):
            if row["id"] not in um_contracts:
                fail("UM-MISSING", f"{row['id']}: unresolved/partial baseline is not in unresolvedMaterial")

    # ---------------------------------------------------------- amendments
    amendments = coverage.get("amendments", [])
    duplicate_ids(amendments, "id", "DUP-AMD", "amendment")
    amendment_by_id = {a["id"]: a for a in amendments}
    amendment_refs = set()
    for a in amendments:
        aid = a.get("id")
        for field in ("sourceKeys", "replacementKeys", "decisionRef", "type", "rationale"):
            require(field in a, "AMD-FIELD", f"{aid}: missing {field}")
        require(bool(a.get("rationale")), "AMD", f"{aid}: empty rationale")
        require(ledger["decisions"].get(a.get("decisionRef"), {}).get("status") == "approved", "AMD-DECISION", f"{aid}: decisionRef {a.get('decisionRef')} must be approved")
        for key in a.get("sourceKeys", []):
            require(key in expected_requirements, "AMD-SOURCE", f"{aid}: unknown source key {key}")
        for key in a.get("replacementKeys", []):
            base = key[4:] if key.startswith("016-") else key
            require(key in expected_requirements or base in (fr | nr | sc) or re.fullmatch(r"CP-\d{2}", base), "AMD-REPLACEMENT", f"{aid}: unknown replacement key {key}")
    for item in coverage["requirements"]:
        ref = item.get("amendmentRef")
        if ref:
            amendment_refs.add(ref)
            require(ref in amendment_by_id, "AMD-REF", f"{item['key']}: unknown amendmentRef {ref}")
            require(item.get("classification") in {"amended", "superseded"}, "AMD-CLASS", f"{item['key']}: amendmentRef requires amended/superseded classification")
            if item.get("classification") == "superseded":
                require(bool(amendment_by_id.get(ref, {}).get("decisionRef")), "AMD-SUPERSEDE", f"{item['key']}: supersession requires decision reference")
    for aid in amendment_by_id:
        require(aid in amendment_refs or amendment_by_id[aid].get("type") == "reaffirmation-locator", "AMD-UNREF", f"{aid}: amendment is not referenced by any requirement")
    if coverage.get("counts", {}).get("amendments") is not None and coverage["counts"]["amendments"] != len(amendments):
        fail("AMD-COUNT", "coverage amendment count mismatch")

    # --------------------------------------------------------- discrepancies
    disc_items = discrepancies.get("discrepancies", [])
    duplicate_ids(disc_items, "id", "DUP-DISC", "discrepancy")
    disc_by_id = {d["id"]: d for d in disc_items}
    required_disc = {f"BL-{i:02d}" for i in range(1, 7)}
    if required_disc - set(disc_by_id):
        fail("DISC-MISSING", f"missing discrepancy records: {sorted(required_disc - set(disc_by_id))}")
    for d in disc_items:
        did = d["id"]
        for field in ("title", "severity", "clause", "observedBehavior", "evidenceKind", "cause", "baselineStatus", "proposedDisposition", "recommendedTreatment", "ownerSlice", "nextAction", "status"):
            require(bool(d.get(field)), "DISC-FIELD", f"{did}: missing {field}")
        require(d.get("canonicalContract") in row_by_id, "DISC-REF", f"{did}: invalid canonicalContract")
        require(d.get("cause") in {"approved-amendment", "inherited-upstream-behavior", "previous-migration-loss", "existing-fork-defect", "deliberate-limitation", "missing-evidence", "not-applicable", "unresolved-cause"}, "DISC-CAUSE", f"{did}: invalid cause")
        require(d.get("baselineStatus") in {"satisfied", "partially-satisfied", "violated", "accepted-deviation", "superseded", "not-applicable", "unverified"}, "DISC-STATUS", f"{did}: invalid baseline status")
        require(d.get("recommendedTreatment") in {"resolve before integration", "resolve within owning migration slice", "defer with explicit operator approval", "preserve accepted limitation", "preserve accepted amendment", "retain gate"}, "DISC-TREATMENT", f"{did}: invalid recommendedTreatment {d.get('recommendedTreatment')!r}")
        require(d.get("proposedDisposition") in {"preserve-current-pending-operator-approval", "preserve-current-approved-defaults", "resolve-before-integration", "restore-in-s1", "preserve-accepted-limitation", "preserve-v2-contract", "retain-gate"}, "DISC-DISPOSITION", f"{did}: invalid proposedDisposition {d.get('proposedDisposition')!r}")
        require(d.get("status") in {"open", "accepted", "gate-open"}, "DISC-STATUS", f"{did}: invalid status {d.get('status')!r}")
        if d.get("decisionRef"):
            require(d["decisionRef"] in ledger["decisions"], "DISC-DECISION", f"{did}: unknown decisionRef {d['decisionRef']}")
        if d.get("baselineStatus") in {"accepted-deviation"}:
            require(ledger["decisions"].get(d.get("decisionRef"), {}).get("status") == "approved", "DISC-DECISION", f"{did}: accepted deviation requires approved decisionRef")
        if not d.get("evidence"):
            fail("DISC-EVIDENCE", f"{did}: evidence required")
        for e in d.get("evidence", []):
            for field in ("kind", "path", "blob", "symbol", "locator", "detail"):
                require(bool(e.get(field)), "DISC-EVIDENCE", f"{did}: evidence missing {field}")
            check_locator(str(e.get("locator")), "DISC-EVIDENCE", f"{did} {e.get('path')}", str(e.get("path")), str(e.get("blob")))
            check_blob(str(e.get("path")), str(e.get("blob")), "DISC-EVIDENCE-BLOB", did)

    for row in rows:
        for did in row["discrepancies"]:
            if did not in disc_by_id:
                fail("DISC-REF", f"{row['id']}: unknown discrepancy {did}")
            else:
                discrepancy = disc_by_id[did]
                if row["baseline"]["status"] != discrepancy["baselineStatus"]:
                    fail("DISC-STATUS", f"{row['id']}: baseline status {row['baseline']['status']} disagrees with {did} {discrepancy['baselineStatus']}")
                if discrepancy.get("decisionRef"):
                    decision = ledger["decisions"].get(discrepancy["decisionRef"], {})
                    if decision.get("status") != "approved":
                        fail("DISC-DECISION", f"{did}: decisionRef {discrepancy['decisionRef']} must be approved")
                    else:
                        scope_text = " ".join(decision.get("scope", []))
                        if row["id"] not in scope_text and not any(key in scope_text for key in discrepancy.get("sourceKeys", [])):
                            fail("DISC-SCOPE", f"{did}: approved decision scope does not name {row['id']} or its source keys")
                if discrepancy.get("status") == "accepted":
                    if row["baseline"]["status"] != "accepted-deviation":
                        fail("DISC-STATUS", f"{did}: accepted discrepancy requires accepted-deviation row")
                    if not discrepancy.get("decisionRef"):
                        fail("DISC-DECISION", f"{did}: accepted discrepancy requires decisionRef")
                elif discrepancy.get("status") == "open":
                    if discrepancy.get("decisionRef") and row["baseline"]["status"] not in {"partially-satisfied", "unverified", "violated"}:
                        fail("DISC-STATUS", f"{did}: approved open treatment requires partial/unverified/violated row")
    for did in disc_by_id:
        if not any(did in row["discrepancies"] for row in rows):
            fail("DISC-UNREF", f"{did}: discrepancy is not referenced by any canonical row")

    # Decision-conditioned checks replace hardcoded historical statuses.
    by_id = row_by_id
    for did, expected_decision in (("BL-01", "BL-01-DECISION"), ("BL-02", "BL-02-DECISION"), ("BL-03", "BL-03-DECISION"), ("BL-06", "BL-06-DECISION")):
        discrepancy = disc_by_id.get(did)
        if not discrepancy:
            fail("DISC-MISSING", f"missing {did}")
            continue
        if discrepancy.get("decisionRef") != expected_decision:
            fail("DISC-DECISION", f"{did}: expected approved decision {expected_decision}")
        if ledger["decisions"].get(expected_decision, {}).get("status") != "approved":
            fail("DISC-DECISION", f"{did}: decision {expected_decision} must be approved")
        if did == "BL-04":
            require(ledger["decisions"].get("OD-1", {}).get("status") == "approved", "BL-04", "OD-1 must remain approved")
    if by_id.get("CC-TLS-06", {}).get("baseline", {}).get("decisionRef") != "OD-1":
        fail("BL-04", "CC-TLS-06 must retain OD-1")

    # ---------------------------------------------------------- assertions
    families = assertions.get("families", [])
    duplicate_ids(families, "id", "DUP-AF", "assertion family")
    for af in families:
        for field in ("canonicalContract", "path", "blob", "oldIdentity", "newIdentity", "meaning", "effectOrdering", "failureIdentity", "negativeControls", "fixtureSemantics", "strength", "status", "span", "assertionCountMethod"):
            require(bool(af.get(field)), "AF-FIELD", f"{af.get('id')}: missing {field}")
        require(af.get("canonicalContract") in row_by_id, "AF-REF", f"{af.get('id')}: invalid canonicalContract")
        require(isinstance(af.get("assertionCount"), int) and af["assertionCount"] >= 0, "AF-COUNT", f"{af.get('id')}: invalid assertionCount")
        if af.get("id") != "AF-11":
            require("supplementary" in str(af.get("assertionCountMethod")), "AF-COUNT", f"{af.get('id')}: assertionCount must be supplementary only")
        check_blob(str(af.get("path")), str(af.get("blob")), "AF-BLOB", str(af.get("id")))
        span = str(af.get("span", ""))
        match = re.fullmatch(r"L(\d+)-L(\d+)", span)
        if not match:
            fail("AF-SPAN", f"{af.get('id')}: invalid span {span!r}")
        else:
            try:
                count = evidence_line_count(str(af["path"]), str(af["blob"]).startswith("working:"))
            except (OSError, subprocess.CalledProcessError) as exc:
                fail("AF-SPAN", f"{af.get('id')}: cannot read source: {exc}")
            else:
                if not (1 <= int(match[1]) <= int(match[2]) <= count):
                    fail("AF-SPAN", f"{af.get('id')}: span outside 1-{count}")
        if af.get("id") == "AF-11":
            if af.get("status") != "source-evidence" or af.get("evidenceClass") != "S":
                fail("AF-SOURCE", "AF-11 must be source evidence, not a located test")
        elif af.get("status") not in {"located-not-executed"}:
            fail("AF-STATUS", f"{af.get('id')}: unexpected status {af.get('status')}")
    required_keepers = {"AF-03", "AF-05", "AF-05b", "AF-05c", "AF-17", "AF-19", "AF-24", "AF-24b"}
    if not required_keepers.issubset({af.get("id") for af in families}):
        fail("AF-MISSING", f"missing keeper families: {sorted(required_keepers - {af.get('id') for af in families})}")
    targeted = assertions.get("targetedBaselineEvidence", [])
    for t in targeted:
        for field in ("id", "question", "command", "status", "authorized", "blocks", "notes"):
            require(field in t, "TBV-FIELD", f"{t.get('id')}: missing {field}")
        require(t.get("authorized") is False, "TBV-AUTH", f"{t.get('id')}: Tasks must not authorize execution")
        if t.get("status") not in {"not-executed", "static-only", "prerequisite-missing"}:
            fail("TBV-STATUS", f"{t.get('id')}: invalid status {t.get('status')}")
        if t.get("id") == "TBV-08" and "--conditions=solid" not in t.get("command", ""):
            fail("TBV-HARNESS", "TBV-08 must use the pinned-local --conditions=solid")

    # ------------------------------------------------------- changed-path file
    if changed.get("count") != len(changed.get("entries", [])):
        fail("PATH-COUNT", "changed-path count does not match entries")
    if {e["path"] for e in changed.get("entries", [])} != expected_paths:
        fail("PATH-FILE", "changed-path-disposition.json is not set-equal to the source inventory")

    # ---------------------------------------------------------------- summary
    print("structural validation summary")
    print(f"  canonical contracts: {len(rows)}")
    print(f"  historical documents: {len(actual_docs)}")
    print(f"  historical requirement definitions: {len(actual_requirements)}")
    print(f"  historical task records: {len(actual_tasks)}")
    print(f"  commit-message blocks: {len(actual_commits)}")
    print(f"  historical document blocks: {len(actual_blocks)}")
    print(f"  fork-changed paths: {len(actual_paths)}")
    print(f"  fork-changed test/fixture paths: {len(actual_fork_tests)}")
    print(f"  016 FR/NR/SC: {len(actual_targets)}")
    print(f"  016 acceptance scenarios: {len(coverage['feature016AcceptanceScenarios'])}")
    print(f"  CP clauses: {len(cp_actual)}")
    print(f"  discrepancies: {len(disc_items)}")
    print(f"  assertion families: {len(families)}")
    if ERRORS:
        print(f"\nFAILED with {len(ERRORS)} structural error(s):", file=sys.stderr)
        for error in ERRORS:
            print(f"  {error}", file=sys.stderr)
        return 1
    print("\nSTRUCTURALLY VALID. This is not semantic correctness, Analyze closure, migrated execution or implementation authorization.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
