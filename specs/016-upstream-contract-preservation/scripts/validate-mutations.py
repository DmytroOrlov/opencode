#!/usr/bin/env python3
"""Negative-control checks for the feature 016 structural validator.

Each mutation is applied to a temporary copy of the planning artifacts, never to
the repository. The validator is expected to reject every mutation.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FEATURE = ROOT / "specs" / "016-upstream-contract-preservation"
VALIDATOR = FEATURE / "scripts" / "validate-traceability.py"

COPIES = [
    "spec.md",
    "audit/source-index.json",
    "contracts/traceability-ledger.json",
    "contracts/source-coverage.json",
    "contracts/baseline-discrepancies.json",
    "contracts/assertion-preservation.json",
    "contracts/changed-path-disposition.json",
]


def copy_fixture(target: Path) -> None:
    for relative in COPIES:
        source = FEATURE / relative
        destination = target / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)


def load(target: Path, relative: str):
    return json.loads((target / relative).read_text())


def save(target: Path, relative: str, value) -> None:
    (target / relative).write_text(json.dumps(value, indent=2) + "\n")


def run_validator(target: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(VALIDATOR), "--feature-dir", str(target)],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )


def expect_rejected(name: str, target: Path, expected_code: str) -> None:
    result = run_validator(target)
    if result.returncode == 0:
        raise AssertionError(f"{name}: validator accepted the mutation")
    if expected_code not in result.stderr:
        raise AssertionError(f"{name}: expected {expected_code}, got:\n{result.stderr[:2000]}")
    print(f"PASS {name}: rejected with {expected_code}")


def main() -> int:
    tests = 0

    # 1. Remove one source identity.
    with tempfile.TemporaryDirectory(prefix="016-mut-source-") as directory:
        target = Path(directory)
        copy_fixture(target)
        coverage = load(target, "contracts/source-coverage.json")
        coverage["requirements"] = coverage["requirements"][1:]
        save(target, "contracts/source-coverage.json", coverage)
        expect_rejected("remove-source-identity", target, "SRC-REQ")
        tests += 1

    # 2. Corrupt one forward mapping.
    with tempfile.TemporaryDirectory(prefix="016-mut-forward-") as directory:
        target = Path(directory)
        copy_fixture(target)
        coverage = load(target, "contracts/source-coverage.json")
        coverage["requirements"][0]["canonicalContracts"] = ["CC-GOV-99"]
        save(target, "contracts/source-coverage.json", coverage)
        expect_rejected("corrupt-forward-mapping", target, "REQ-MAP")
        tests += 1

    # 3. Corrupt one reverse mapping.
    with tempfile.TemporaryDirectory(prefix="016-mut-reverse-") as directory:
        target = Path(directory)
        copy_fixture(target)
        ledger = load(target, "contracts/traceability-ledger.json")
        for row in ledger["contracts"]:
            if row["source"].get("mappingGroups"):
                row["source"]["mappingGroups"] = row["source"]["mappingGroups"][1:]
                break
        save(target, "contracts/traceability-ledger.json", ledger)
        expect_rejected("corrupt-reverse-mapping", target, "REQ-REVERSE")
        tests += 1

    # 4. Supply an out-of-range locator.
    with tempfile.TemporaryDirectory(prefix="016-mut-locator-") as directory:
        target = Path(directory)
        copy_fixture(target)
        ledger = load(target, "contracts/traceability-ledger.json")
        for row in ledger["contracts"]:
            if row["baseline"].get("evidence"):
                row["baseline"]["evidence"][0]["locator"] = "L999999"
                break
        save(target, "contracts/traceability-ledger.json", ledger)
        expect_rejected("out-of-range-locator", target, "EVIDENCE")
        tests += 1

    # 5. Replace an approved decision with a pending decision.
    with tempfile.TemporaryDirectory(prefix="016-mut-decision-") as directory:
        target = Path(directory)
        copy_fixture(target)
        ledger = load(target, "contracts/traceability-ledger.json")
        ledger["decisions"]["OD-1"]["status"] = "pending"
        save(target, "contracts/traceability-ledger.json", ledger)
        expect_rejected("pending-approved-decision", target, "BASELINE-DECISION")
        tests += 1

    # 6. Leave a binding clause at candidate-only status.
    with tempfile.TemporaryDirectory(prefix="016-mut-candidate-") as directory:
        target = Path(directory)
        copy_fixture(target)
        coverage = load(target, "contracts/source-coverage.json")
        for item in coverage["requirements"]:
            if item.get("semanticStatus") == "reviewed":
                item["semanticStatus"] = "candidate"
                break
        save(target, "contracts/source-coverage.json", coverage)
        expect_rejected("candidate-only-binding-clause", target, "REQ-CANDIDATE")
        tests += 1

    print(f"\nAll {tests} mutation controls rejected as required. No repository artifact was modified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
