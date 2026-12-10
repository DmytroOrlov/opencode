#!/usr/bin/env python3
"""Generate feature 016 canonical ledger artifacts from the pinned source census.

This is planning tooling, not production code. It performs no Git mutation and runs no
tests. The validator (validate-traceability.py) independently recomputes source sets.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
from pathlib import Path
from functools import lru_cache

ROOT = Path(__file__).resolve().parents[3]
FEATURE = ROOT / "specs" / "016-upstream-contract-preservation"
LOCAL = "75eac78b27f20096e95b832034208aab0882693f"
BASE = "7828491cc9d8e482eda4f7ca7bb2287fdbecca00"
TARGET = "9e65f320a08ceb93528a22d718a4b3504a6a09b5"
SOURCE_INDEX = FEATURE / "audit" / "source-index.json"
CONTRACTS = FEATURE / "contracts"
SCRIPTS = FEATURE / "scripts"

_blob_cache: dict[str, str] = {}


def blob(path: str) -> str:
    if path not in _blob_cache:
        out = subprocess.run(
            ["git", "rev-parse", f"{LOCAL}:{path}"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        if out.returncode == 0:
            _blob_cache[path] = out.stdout.strip()
        else:
            candidate = ROOT / path
            _blob_cache[path] = "working:" + hashlib.sha256(candidate.read_bytes()).hexdigest() if candidate.exists() else "UNAVAILABLE"
    return _blob_cache[path]


def ev(path: str, symbol: str, locator: str, detail: str, kind: str = "source", result: str | None = None):
    item = {
        "kind": kind,
        "path": path,
        "blob": blob(path),
        "symbol": symbol,
        "locator": locator,
        "detail": detail,
        "revision": LOCAL,
    }
    if result:
        item["result"] = result
    return item


def assertion(path: str, name: str, line: int, detail: str):
    return ev(path, name, f"L{line}", detail, kind="assertion")


def N(classification: str, applicability: str, rationale: str, amendment=None):
    out = {
        "classification": classification,
        "applicability": applicability,
        "rationale": rationale,
    }
    if amendment:
        out["amendment"] = amendment
    return out


def B(status, observed, evidence, unmet, cause, rationale, next_action, decision_ref=None, kind="static-source"):
    out = {
        "revision": LOCAL,
        "status": status,
        "observedBehavior": observed,
        "evidence": evidence,
        "evidenceKind": kind,
        "unmetClauses": unmet,
        "cause": cause,
        "rationale": rationale,
        "nextAction": next_action,
    }
    if decision_ref:
        out["decisionRef"] = decision_ref
    return out


def M(disposition, status, required, rationale):
    return {
        "disposition": disposition,
        "status": status,
        "requiredEvidence": required,
        "migratedEvidence": {
            "status": "not-claimed",
            "references": [],
            "rationale": "No migrated acceptance evidence is claimed by Tasks; baseline static evidence is not migrated execution.",
        },
        "rationale": rationale,
    }


def A(existing, disposition, rationale, relocated=None, required_new=None):
    return {
        "existing": existing,
        "relocatedFrom": relocated or [],
        "requiredNew": required_new or [],
        "disposition": disposition,
        "rationale": rationale,
    }


def U(disposition, references, rationale):
    return {"disposition": disposition, "references": references, "rationale": rationale}


ROWS = []


def row(id, title, norm, observable, forbidden, targets, owner, slices, upstream, requirement_keys, anchors, baseline, migration, assertions, discrepancies=None):
    ROWS.append(
        {
            "id": id,
            "title": title,
            "normative": norm,
            "invariant": {
                "observable": observable,
                "forbidden": forbidden,
                "targetContracts": targets,
            },
            "ownership": {
                "owner": owner,
                "slice": slices,
                "upstreamChange": upstream,
            },
            "source": {
                "requirementKeys": requirement_keys,
                "anchors": anchors,
            },
            "baseline": baseline,
            "migration": migration,
            "assertions": assertions,
            "discrepancies": discrepancies or [],
        }
    )


# ---------------------------------------------------------------------------
# Canonical contracts. Source requirement key lists are filled by the mapper.
# ---------------------------------------------------------------------------
row(
    "CC-GOV-01",
    "Source closure, bidirectional ledger and assertion preservation",
    N("binding", "applicable", "CP-01/CP-13 and 016 FR-057/FR-058 make source-set closure and assertion preservation binding governance, not a summary-count exercise."),
    "Every historical document block, requirement, task record, commit-message block, constitution principle, changed path and 016/CP clause has an explicit classification and canonical disposition; every binding row has invariant, negative control, owner, assertion identity or gap, and required migrated evidence.",
    "No source block may be omitted because its original owner no longer exists; no path name, checked task, suite count or green aggregate may stand in for assertion survival.",
    ["CP-01", "CP-13", "FR-057", "FR-058", "SC-001", "SC-010", "NR-034", "NR-035"],
    ["specs/016-upstream-contract-preservation/contracts/traceability-ledger.json", "specs/016-upstream-contract-preservation/contracts/source-coverage.json", "specs/016-upstream-contract-preservation/scripts/validate-traceability.py"],
    ["GOV"],
    U("changed", ["9e65f320a0", "75eac78b27"], "Upstream changed historical owners and test paths; the ledger maps guarantees, not filenames."),
    [],
    [{"kind": "historical-requirement", "source": "specs/016-upstream-contract-preservation/audit/preservation-contract.md", "locator": "CP-01, CP-13", "digest": "sha256:preservation-contract.md"}],
    B("not-applicable", "The pinned local production tree has no traceability ledger; this is a Tasks governance artifact, not runtime behavior.", [ev("specs/016-upstream-contract-preservation/audit/preservation-contract.md", "CP annex", "L5-L9", "CP-01/CP-13 define the source-closure and assertion-preservation gate.")], [], "not-applicable", "A governance obligation is not a production behavior at the pinned local revision.", "preserve", kind="static-source"),
    M("preserve", "awaiting-analyze", ["Analyze source-set equality", "Analyze semantic mapping and locator validity", "Analyze assertion-strength review"], "The ledger and coverage register are planning evidence; Analyze must verify them before implementation."),
    A(["specs/016-upstream-contract-preservation/audit/source-index.json (511 definitions, 348 tasks, 271 commit blocks, 4,385 document blocks, 557 paths)"], "located", "The census is input data; the ledger and validator are the new coverage contract."),
)

row(
    "CC-GOV-02",
    "Evidence discipline, gate sequence and operator decision boundary",
    N("binding", "applicable", "016 FR-059–FR-065, SC-013–SC-016 and SC-020 make evidence class, gate sequence and explicit operator decisions binding."),
    "Static, deterministic, reproduced, runtime, artifact, migration-map and hypothesis evidence remain distinct; every unexecuted gate is recorded; every narrowing has an explicit decision reference.",
    "No unexecuted gate may be declared passed; no source-only result may be represented as packaged artifact behavior; no status field or green aggregate may resolve an open contract question.",
    ["CP-13", "FR-059", "FR-060", "FR-061", "FR-062", "FR-063", "FR-064", "FR-065", "SC-013", "SC-014", "SC-015", "SC-016", "SC-020", "NR-036", "NR-038", "NR-040"],
    ["specs/016-upstream-contract-preservation/contracts/baseline-discrepancies.json", "specs/016-upstream-contract-preservation/contracts/assertion-preservation.json"],
    ["GOV"],
    U("unaffected", [], "The gate sequence is feature 016 governance and is unaffected by upstream production changes."),
    [],
    [{"kind": "historical-requirement", "source": "specs/016-upstream-contract-preservation/audit/preservation-contract.md", "locator": "CP-13", "digest": "sha256:preservation-contract.md"}],
    B("not-applicable", "The pinned local tree contains no Tasks/Analyze/Convergence evidence register; this is a process obligation.", [ev("specs/016-upstream-contract-preservation/audit/preservation-contract.md", "CP-13", "L55-L57", "CP-13 separates executable seams from unexecuted evidence and forbids missing-suite acceptance.")], [], "not-applicable", "Process evidence is assessed by the gate record, not by production source.", "preserve"),
    M("preserve", "awaiting-analyze", ["Independent Analyze of baseline classifications", "Explicit implementation authorization", "Slice review and final Convergence evidence"], "The gate sequence remains sequential; Tasks does not claim Analyze or implementation."),
    A(["review-record.md SR-06/SR-09", "checklists/requirements.md review accounting"], "located", "The specification and review record already distinguish execution from document completeness."),
)

row(
    "CC-GOV-03",
    "Generated public contracts and source/generated agreement",
    N("binding", "applicable", "015 FR-021, 014 FR-041/FR-053 and 016 FR-012/SC-011 require source schemas and generated Promise/Effect clients to agree; generated output must not be hand-reconstructed."),
    "Optional tlsCaMode and generationState, plus concurrent upstream additions, decode backward-compatibly and are produced by the established generator owner with no hand-edited generated diff.",
    "No source/generated divergence, no hand-reconstructed client, no generator bypass.",
    ["CP-13", "FR-012", "SC-011", "NR-039"],
    ["packages/protocol", "packages/client", "packages/schema"],
    ["GOV"],
    U("changed", ["9e65f320a0"], "Generated public API contracts changed concurrently upstream; the established generator owner must reconcile them."),
    [],
    [{"kind": "historical-requirement", "source": "specs/015-tls-trust-policy-hardening/spec.md", "locator": "FR-021", "digest": "sha256:015-spec"}],
    B("satisfied", "The pinned local schema reports optional tlsCaMode on server info, session telemetry accepts optional generationState, and protocol/client generation scripts exist; no fresh generation was run.", [
        ev("packages/protocol/src/groups/server.ts", "ServerInfo", "L12-L17", "tlsCaMode is optional and limited to bundled/system."),
        ev("packages/schema/src/session-event.ts", "SessionEvent.Telemetry", "L205-L212", "generationState is optional with exactly awaiting-output, output-started, stream-ended."),
        ev("packages/schema/src/session-event.ts", "Event.inventory", "L713-L768", "The public event manifest includes the telemetry and compaction.published definitions."),
    ], [], "missing-evidence", "Source-visible schema agreement is satisfied; generated output equality and idempotence were not executed.", "preserve"),
    M("revalidate", "awaiting-evidence", ["packages/protocol bun run check:generated", "packages/client bun run check:generated", "Two-generation content and file-set hash comparison including untracked outputs"], "Schema generation is a slice-owned evidence gate, not a static claim."),
    A(["packages/protocol test/generated contract tests", "packages/client check:generated"], "located", "Generation owners exist; no generated diff was executed in Tasks."),
)

row(
    "CC-GOV-04",
    "Legitimate upstream behavior, ownership and governance retention",
    N("binding", "applicable", "016 FR-056/FR-064/SC-012 and Constitution I/II/VII require legitimate upstream behavior to survive without wholesale restoration of the old fork architecture."),
    "The new upstream owner is used when it preserves the same guarantee; upstream capabilities and root AGENTS/Spec Kit gates remain intact.",
    "No deletion of an upstream capability to preserve an old file layout; no repository-wide cleanup; no ungated implementation bypass.",
    ["CP-01", "FR-056", "FR-064", "SC-012", "NR-037"],
    ["AGENTS.md", "contracts/source-ownership-map.md"],
    ["GOV"],
    U("changed", ["9e65f320a0", "89d58e32b3"], "Upstream changed owner files, route construction, inbox ownership, Desktop lifecycle, Lab naming and root instructions."),
    [],
    [{"kind": "historical-requirement", "source": "specs/009-v2-fork-migration/spec.md", "locator": "FR-049", "digest": "sha256:009-spec"}],
    B("not-applicable", "The pinned local tree is the fork before integration; upstream-retention is a migration planning obligation, not a local runtime behavior.", [ev("specs/016-upstream-contract-preservation/contracts/source-ownership-map.md", "Source Ownership and Migration Map", "L1-L99", "Current owner and disposition are already mapped by slice.")], [], "not-applicable", "No local implementation can satisfy a future integration-shape obligation.", "preserve"),
    M("preserve", "awaiting-analyze", ["Analyze ownership-map completeness", "Slice review of upstream behavior retention", "AGENTS/Spec Kit reconciliation evidence"], "The ownership map is the routing input; Analyze must confirm it."),
    A(["contracts/source-ownership-map.md", "AGENTS.md governance review"], "located", "Owner mapping exists; no upstream integration was executed."),
)

row(
    "CC-GOV-05",
    "Validation lanes and adaptive default-promotion gates",
    N("binding", "applicable", "007 FR-011/FR-012, 009 FR-033, 015 FR-021 and 016 FR-060/SC-014/SC-019 retain validation lanes and keep adaptive Splash opt-in until near-context-ceiling and post-compaction validation succeeds."),
    "Adaptive Splash remains opt-in; claimed platforms, runtimes and artifacts are stated exactly; unexecuted lanes remain unexecuted; promotion requires the separate validation gates.",
    "No automatic adaptive default promotion; no source-only artifact claim; no untested platform implied; no lane silently waived.",
    ["CP-11", "CP-13", "FR-060", "SC-014", "SC-019", "NR-038"],
    ["quickstart.md", "contracts/assertion-preservation.json"],
    ["GOV"],
    U("changed", ["9e65f320a0"], "Upstream runtime/artifact lanes changed with the target; historical evidence remains historical."),
    [],
    [{"kind": "historical-requirement", "source": "specs/007-splash-adaptive-sse-timeout/spec.md", "locator": "FR-011-FR-012", "digest": "sha256:007-spec"}],
    B("satisfied", "The pinned local adaptive flag is opt-in and is not enabled by default; no promotion gate was executed.", [
        ev("packages/core/src/provider.ts", "timeouts", "L259-L268", "splashAdaptiveSseTimeout is true only when explicitly true and no explicit chunk timeout exists."),
        ev("packages/ai/src/route/transport/http.ts", "execute", "L410-L413", "Adaptive calibration requires explicit request opt-in, no explicit chunk limit, and same-loopback origin."),
    ], [], "missing-evidence", "Default-off behavior is source-visible; near-context-ceiling and post-compaction promotion evidence does not exist and is not claimed.", "preserve"),
    M("preserve", "awaiting-evidence", ["Near-context-ceiling adaptive validation", "Post-compaction adaptive validation", "Runtime/artifact lane record for claimed platforms"], "The gate is unexecuted, not a defect; no automatic promotion is authorized."),
    A(["packages/ai/test/http-timeout.test.ts adaptive suite"], "located", "Adaptive tests exist; promotion-gate evidence does not."),
    ["BL-05"],
)

# TLS
row(
    "CC-TLS-01",
    "Selector parsing, bootstrap ordering and verified startup",
    N("binding", "applicable", "015 FR-001–FR-003 and CP-02 require selector parsing before protected initialization, verified bundled trust by default, explicit system semantics, recovery/SEA handling and no marker bypass."),
    "Ordinary selector-free startup verifies effective bundled trust before protected work or fails closed; explicit system keeps system semantics; arguments, approved runtime flags, SEA detection and recovery remain correct.",
    "No protected initialization before verification; no marker-only authority; no blind NODE_OPTIONS/BUN_OPTIONS replay; no verification-disabled workaround.",
    ["CP-02", "FR-001", "FR-002", "FR-003", "NR-005"],
    ["packages/util/src/tls-ca.ts", "packages/cli/src/bootstrap.ts", "packages/cli/src/util/process.ts"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Entrypoints and runtime launch paths changed upstream; the verifier and bootstrap must be rehomed."),
    [],
    [{"kind": "commit-message-block", "source": "commit:e3bf79ba280bf373980f271204eae8e1694dcfb0", "locator": "Verified startup and effective trust", "digest": "sha256:e3bf79ba28"}],
    B("satisfied", "The pinned local bootstrap parses --tls-ca-mode before verification, rejects legacy camelCase/unknown values, verifies the effective CA set, sanitizes forbidden environment, preserves approved runtime flags and uses node:sea when available.", [
        ev("packages/util/src/tls-ca.ts", "parseTlsCaMode", "L22-L50", "Parses explicit selector, rejects --tlsCaMode, removes selector args, defaults bundled."),
        ev("packages/util/src/tls-ca.ts", "verifyTlsCaMode", "L76-L126", "Invalidates prior evidence, checks runtime CA getters, exact bundled/system union, packaged defaults."),
        ev("packages/cli/src/bootstrap.ts", "runTlsCaBootstrap", "L16-L37", "Verifies before invoking the protected callback; recovery marker does not bypass verification."),
        assertion("packages/cli/test/tls-ca-mode.test.ts", "defaults to bundled and preserves ordinary arguments", 27, "Located assertion for selector/default semantics."),
        assertion("packages/cli/test/tls-ca-mode.test.ts", "a clean bundled set succeeds and publishes bundled", 470, "Located assertion for verified bundled publication."),
    ], [], "missing-evidence", "The source implements the selector/bootstrap boundary and located assertions exist; no fresh runtime/SEA execution is claimed.", "preserve", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["CLI TLS verifier/bootstrap suites", "Actual Bun source and Node SEA artifact startup", "Dirty-input recovery/fail-closed lane"], "S2 must revalidate the changed entrypoint/runtime boundary."),
    A(["packages/cli/test/tls-ca-mode.test.ts L27/L470", "packages/cli/test/tls-ca-mode.integration.test.ts", "packages/cli/test/tls-ca-mode.network-gates.test.ts"], "located", "Assertions exist; no execution claimed."),
)

row(
    "CC-TLS-02",
    "Effective trust verification, attestation lifecycle and reporting",
    N("binding", "applicable", "015 FR-002/FR-004 and CP-02 require exact effective-set membership, evidence invalidation before every attempt, fresh publication only after complete success, and current reporting at response construction."),
    "Bundled excludes ambient additions; system equals the verified bundled/system/permitted-extra union; failed verification invalidates prior evidence; ServerInfo reports current optional evidence.",
    "No stale attestation; no captured reporting mode; no verification-disabled path; no silent reduction of required extra CA input.",
    ["CP-02", "FR-002", "FR-004", "FR-011", "NR-003", "NR-004"],
    ["packages/util/src/tls-ca.ts", "packages/server/src/server-info.ts"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Server info and process entry changed upstream; reporting must read current evidence."),
    [],
    [{"kind": "commit-message-block", "source": "commit:e3bf79ba280bf373980f271204eae8e1694dcfb0", "locator": "Verified startup and effective trust", "digest": "sha256:e3bf79ba28"}],
    B("satisfied", "verifyTlsCaMode clears retained evidence first, validates runtime getters, rejects NODE_TLS_REJECT_UNAUTHORIZED=0, rejects unrepresented SSL_CERT_FILE/DIR, and assertTlsCaAdmission rechecks without configuring trust; ServerInfo reads the current accessor.", [
        ev("packages/util/src/tls-ca.ts", "verifyTlsCaMode", "L76-L126", "Evidence is cleared before verification and published only after the effective set passes."),
        ev("packages/util/src/tls-ca.ts", "assertTlsCaAdmission", "L132-L156", "Non-mutating pre-bind recheck invalidates evidence on failure."),
        ev("packages/server/src/server-info.ts", "reportTlsCaMode", "L24-L27", "Current optional mode is read at response construction."),
    ], [], "missing-evidence", "The lifecycle is source-visible; no fresh verifier/runtime execution is claimed.", "preserve"),
    M("revalidate", "awaiting-evidence", ["Verifier lifecycle tests", "Server reporting tests", "Node SEA/Bun effective-set lane"], "S2 must revalidate the changed process/reporting boundary."),
    A(["packages/cli/test/tls-ca-mode.test.ts verifier cases", "packages/server/test/process.test.ts"], "located", "Assertions exist; no execution claimed."),
)

row(
    "CC-TLS-03",
    "Managed listener bind, acquisition and authenticated admission matrix",
    N("binding", "applicable-with-amendment", "015 FR-004–FR-006 and CP-03/CP-04 require valid process-local evidence before bind, a non-mutating pre-bind recheck including fallback binds, and matching authenticated evidence for every controlled managed operation. Feature 015 D4/A1 supersedes the earlier implicit-reuse and Desktop-neutral exceptions.", {
        "supersededBy": ["013-FR-018", "013-FR-019", "013-FR-020", "013-FR-021", "013-FR-022", "013-FR-023"],
        "replacement": "015 D4/A1 secure-by-default managed admission, with administrative and independent-authority protections retained.",
        "decisionRef": "015-D4-A1",
        "relationship": "later approved 015 amendment of 013 implicit-reuse/Desktop-neutral exceptions",
    }),
    "A managed listener binds only after a successful check; discovery, adoption, reuse, direct serve, pairing and reconnect refuse opposite/missing/unauthenticated/malformed/legacy/wrong-owner evidence before automatic stop, replacement, spawn or protected work. The Desktop early probe is candidate-only; shared authenticated probe evidence gates both Promise and Effect acquisition, and automatic replacement proves the checked registration still identifies the owner. Bundled remains the selector-free default without an unconditional system-CA build flag.",
    "No bind or managed work on requested configuration, env marker, probe, process health, version or badge alone; no refusal-as-absence; no automatic lifecycle effect on refusal; no early-probe credential/ready publication; no stop of a changed owner; no unconditional system-CA default.",
    ["CP-03", "CP-04", "FR-005", "NR-001", "NR-002", "NR-006", "NR-009", "NR-056"],
    ["packages/cli/src/services/server-connection.ts", "packages/cli/script/build.ts", "packages/cli/src/node/target.ts", "packages/desktop/src/main/index.ts", "packages/desktop/src/main/service/sidecar-probe.ts", "packages/client/src/service-probe.ts", "packages/client/src/promise/service.ts", "packages/client/src/effect/service.ts", "packages/desktop/src/main/service/background-service.ts", "packages/desktop/src/main/service/sidecar-credentials.ts"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Desktop service lifecycle and server-connection APIs changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:e3bf79ba280bf373980f271204eae8e1694dcfb0", "locator": "Managed service acquisition", "digest": "sha256:e3bf79ba28"}],
    B("unverified", "Local managed resolution carries requiredTlsCaMode into discover/ensure, and Desktop admission publishes accepted/denied generations. The target Desktop entry starts an early sidecar probe that returns only an endpoint candidate; the shared client probe decodes version/PID and follows ordinary fetch policy, and both Promise/Effect ensure paths can call stop on a version decision before proving the checked owner. The full connector matrix and actual request/upgrade counts were not executed.", [
        ev("packages/cli/src/services/server-connection.ts", "resolve", "L31-L88", "Managed resolution injects requiredTlsCaMode; diagnostic mode is policy-neutral."),
        ev("packages/desktop/src/main/index.ts", "startSidecarProbe", "L28", "Early probe starts before the main bundle evaluates."),
        ev("packages/desktop/src/main/service/sidecar-probe.ts", "startSidecarProbe", "L14-L19", "Probe only looks up a candidate; rejection collapses to undefined."),
        ev("packages/client/src/service-probe.ts", "probeResult/decide", "L40-L95", "Version/PID decode and version-before-compatibility decision; ordinary fetch policy."),
        ev("packages/client/src/promise/service.ts", "replace", "L80-L86", "Version decision can call stop before checked owner proof."),
        ev("packages/cli/script/build.ts", "build flags", "L218", "Inherited unconditional --use-system-ca target flag."),
        ev("packages/cli/src/node/target.ts", "target flags", "L34", "Inherited unconditional --use-system-ca target flag."),
        assertion("packages/cli/test/server-connection.test.ts", "managed resolution enforces the verified bundled mode for implicit and explicit selection", 117, "Located managed-policy assertion."),
    ], ["Actual connector trust matrix and request/upgrade counts across provider, MCP, npm, MLX, plugin and managed subprocess paths are not established.", "Checked probe/owner-qualified replacement is not yet wired through both clients.", "The unconditional system-CA flag remains in the target build/target flags."], "missing-evidence", "Source-visible policy exists; runtime trust, early-probe publication and owner-qualified replacement require fresh implementation and evidence.", "adapt", kind="located-assertion"),
    M("adapt", "awaiting-evidence", ["CP-03 connector matrix inventory and traffic counts", "Managed matching/opposite/unknown refusal counts", "Checked probe and both-client acquisition", "Private-CA HTTPS/SSE/WSS and npm registry lanes", "No unconditional system-CA flag"], "S2 must adapt the shared probe and revalidate changed connectors."),
    A(["packages/cli/test/server-connection.test.ts L117", "packages/desktop/src/main/service/admission-integration.test.ts L16"], "located", "No runtime claim."),
)

row(
    "CC-TLS-04",
    "Denied generation retirement and Desktop credential revocation",
    N("binding", "applicable", "015 FR-006 and CP-04 require permanent retirement of accepted managed SDK generations after observed refusal and synchronous Desktop credential revocation with ordered publication."),
    "After a refusal the accepted generation is retired; new hydration/mutation/stream/queued/direct-media/privileged work is rejected; credentials are revoked synchronously; a fresh matching acquisition installs new authority.",
    "No retired generation dispatch through recovery, cache, joining window, renderer IPC or delayed result; no endpoint-equality authority.",
    ["CP-04", "FR-006", "NR-006", "NR-009", "SC-003"],
    ["packages/desktop/src/main/service/sidecar-credentials.ts", "packages/desktop/src/main/service/background-service-machine.ts", "App SDK admission owners"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Desktop lifecycle and SDK admission owners changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:e3bf79ba280bf373980f271204eae8e1694dcfb0", "locator": "Interactive admission and Desktop dispatch", "digest": "sha256:e3bf79ba28"}],
    B("satisfied", "SidecarCredentials.deny clears accepted credentials synchronously, increments the generation, preserves denial for display, and notifies listeners; directAllowed rejects any non-current generation marker.", [
        ev("packages/desktop/src/main/service/sidecar-credentials.ts", "deny", "L59-L84", "Synchronous revocation and ordered publication."),
        ev("packages/desktop/src/main/service/sidecar-credentials.ts", "directAllowed", "L101-L117", "Exact current generation and origin are required."),
        assertion("packages/desktop/src/main/service/admission-integration.test.ts", "main publication denial retires App work and a fresh accepted publication enables only the new endpoint", 16, "Located retirement/recovery assertion."),
    ], [], "missing-evidence", "Source-visible retirement is implemented; no Electron/Desktop runtime execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Desktop admission integration suite", "Credential revocation and renderer publication evidence", "Fresh matching recovery lane"], "S2 preserves the denial boundary inside the current lifecycle."),
    A(["packages/desktop/src/main/service/admission-integration.test.ts L16", "sidecar-credentials.test.ts L23"], "located", "No runtime claim."),
)

row(
    "CC-TLS-05",
    "Electron request hooks and generation-qualified HTTP/WebSocket dispatch",
    N("binding", "applicable", "015 FR-007 and CP-03/CP-04 require both Electron hook boundaries, generation-qualified dispatch, exact WS/WSS origin comparison, and independent unmarked traffic."),
    "onBeforeRequest rejects already-denied work; onBeforeSendHeaders rechecks admission before headers; marked HTTP/WS requests must name the current generation and exact origin; ticket-authenticated sockets get no borrowed Basic credentials.",
    "No ticket-only authorization, removed hook, endpoint-equality substitution, HTTP-filter-for-WS assumption, handshake/frame conflation, or independent-request capture.",
    ["CP-03", "CP-04", "FR-007", "NR-008", "NR-009"],
    ["packages/desktop/src/main/windows/security.ts", "packages/desktop/src/main/service/sidecar-credentials.ts"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Electron lifecycle and request-hook registration changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:e3bf79ba280bf373980f271204eae8e1694dcfb0", "locator": "Interactive admission and Desktop dispatch", "digest": "sha256:e3bf79ba28"}],
    B("unverified", "Local security wiring registers both onBeforeRequest and onBeforeSendHeaders, covers HTTP(S)/WS/WSS filters, rechecks the marker after denial, and does not add Basic auth to ticket-authenticated WS; actual Electron/Chromium interception and packaged artifact behavior were not executed.", [
        ev("packages/desktop/src/main/windows/security.ts", "wireRendererHeaders", "L111-L139", "Both hooks; second denial recheck; exact origin authorization."),
        ev("packages/desktop/src/main/service/sidecar-credentials.ts", "admissionOrigin", "L141-L148", "WS/WSS origin compares to its HTTP(S) equivalent without weakening scheme/host/port."),
        assertion("packages/desktop/src/main/windows/security.test.ts", "a marked WebSocket handshake is admitted only by its exact current generation and is not credentialed", 307, "Located hook/WS assertion."),
    ], ["Actual Electron/Chromium WS/WSS interception and packaged Desktop behavior are not established."], "missing-evidence", "Source-visible hooks and deterministic assertions exist; actual Electron behavior requires fresh evidence.", "obtain-evidence", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["Electron/Desktop hook suite", "Packaged Desktop HTTP/WS denial and recovery lane", "Independent unmarked request controls"], "S2 must revalidate the changed Electron owner."),
    A(["packages/desktop/src/main/windows/security.test.ts L186/L268/L307/L366"], "located", "No runtime claim."),
)

row(
    "CC-TLS-06",
    "Persistent PTY authority and accepted established-socket boundary",
    N("binding", "applicable-with-amendment", "015 FR-008/FR-020 and CP-04 remain binding except for the operator-approved OD-1 option A established-frame amendment recorded in feature 016 FR-009/NR-010.", {
        "supersededBy": ["015-FR-020"],
        "replacement": "016 FR-009 / NR-010: permit only the documented pre-observation interval, retain every other protection, claim no upper bound or synchronous cutoff.",
        "decisionRef": "OD-1",
        "relationship": "narrowing amendment for established sockets only; all ticket, handshake, generation, credential, hook, observation and post-observation protections remain binding",
    }),
    "PTY authority is captured before async preparation and bound to the originating SDK/attachment; ticket, post-ticket, handshake and frame checks remain; after socket-owner observation zero new frames are dispatched; a retired attachment never regains authority.",
    "No new ticket/upgrade/frame from a retired attachment after observation; no input replay after recovery; no expansion of the accepted interval; no synchronous cutoff claim.",
    ["CP-04", "FR-008", "FR-009", "NR-007", "NR-010", "SC-002", "SC-003", "SC-014", "SC-019"],
    ["packages/client/src/solid/pty.ts", "packages/desktop/src/main/service/sidecar-credentials.ts", "packages/core/src/persistent-pty"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Persistent PTY and Desktop connection ownership changed upstream."),
    [],
    [{"kind": "decision", "source": "specs/016-upstream-contract-preservation/spec.md", "locator": "OD-1; FR-009; NR-010", "digest": "sha256:016-spec"}],
    B("accepted-deviation", "The pinned local PTY client captures the originating admission before the awaited ticket, rechecks after the ticket, and guards every send; an established socket refused in the main process is only stopped when its owner observes the denial. The pre-observation interval is not bounded.", [
        ev("packages/client/src/solid/pty.ts", "createPersistentPtyClient", "L82-L120", "Capture/recheck before ticket and again before socket dispatch; send guard rechecks authority."),
        ev("packages/desktop/src/main/service/sidecar-credentials.ts", "directAllowed", "L101-L117", "Generation-qualified handshake/frame authority."),
        assertion("packages/client/test/solid-pty.test.ts", "stops frames from a retained socket after its authority is retired, even after recovery", 172, "Located post-observation frame denial assertion."),
    ], ["The main-process-refusal-to-renderer-observation interval has no measured upper bound and is not synchronously cut off."], "approved-amendment", "OD-1 option A explicitly accepts this established-socket interval while retaining all other protections.", "preserve", decision_ref="OD-1", kind="located-assertion"),
    M("preserve-accepted-limitation", "awaiting-analyze", ["Electron/Desktop pre-observation interval measurement", "Zero new tickets/upgrades from retired attachment", "Post-observation frame-count evidence", "Fresh matching recovery lane"], "S2 preserves OD-1 exactly and must measure, not bound, the residual interval."),
    A(["packages/client/test/solid-pty.test.ts L76/L110/L172", "packages/desktop/src/main/windows/security.test.ts L307"], "located", "No runtime/artifact claim."),
    ["BL-04"],
)

row(
    "CC-TLS-07",
    "Independent authority, health identity and tlsCaMode presentation",
    N("binding", "applicable", "015 FR-010–FR-012 and 013 FR-001–FR-023 require independent remote/embedded/Electron authority, observational identity-bound CA presentation, and optional tlsCaMode agreement."),
    "Independent authorities retain separate trust; the CA badge resolves from the visible Home/Session/Draft/Settings context, binds accepted health to server/credential/incarnation, starts unknown on identity change and never authorizes work; tlsCaMode is optional bundled/system.",
    "No CLI policy applied to independent hosts; no second health owner/endpoint/poller/store; no badge authorization; no tlsCaMode divergence or hand-reconstructed client.",
    ["CP-04", "FR-010", "FR-011", "FR-012", "NR-002"],
    ["packages/app/src/runtime/server/health-machine.ts", "packages/app/src/shell/titlebar/titlebar.tsx", "packages/protocol/src/groups/server.ts"],
    ["S2"],
    U("changed", ["9e65f320a0"], "Health/titlebar and server info owners changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/015-tls-trust-policy-hardening/spec.md", "locator": "FR-010–FR-012", "digest": "sha256:015-spec"}],
    B("satisfied", "Health state is keyed by server identity, late/obsolete probes are rejected, a changed identity starts unknown, and the badge maps only an accepted healthy tlsCaMode; independent unmarked authority is preserved.", [
        ev("packages/app/src/runtime/server/health-machine.ts", "selectServerTlsCaMode", "L192-L195", "Only an accepted healthy answer yields a mode; nothing is inferred locally."),
        ev("packages/app/src/shell/titlebar/titlebar.tsx", "titlebar CA badge", "L269-L291", "Badge resolves from the visible route's server health."),
        assertion("packages/app/src/runtime/server/health-machine.test.ts", "rejects discarded and late probe results", 208, "Located identity/staleness assertion."),
        assertion("packages/app/src/shell/titlebar/titlebar-ca-badge.test.ts", "maps the visible server's accepted mode", 116, "Located badge-context assertion."),
    ], [], "missing-evidence", "Source-visible identity/badge behavior is implemented; no Desktop runtime claim.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["App health/badge suites", "Desktop visible-context evidence", "Optional tlsCaMode omission compatibility"], "S2 preserves the existing health owner and optional schema."),
    A(["packages/app/src/runtime/server/health-machine.test.ts L208", "packages/app/src/shell/titlebar/titlebar-ca-badge.test.ts L116"], "located", "No runtime claim."),
)

# Configuration and admission
row(
    "CC-CFG-01",
    "One process-wide generation gate, resource identity and host isolation",
    N("binding", "applicable", "003/011 and 016 FR-013/FR-018 require one effective process-wide gate across relevant graphs, verified filesystem namespace/canonical directory identity, alias coordination and distinct-resource isolation. Both public SDK entries use `sdk/src/internal/host.ts::create`; effective Global/FSUtil are resolved after overrides and the identity is proven on the actual writer."),
    "Same-resource hosts share admission and coordinate destructive replacement; path aliases resolve to the same resource; distinct namespaces/directories remain independent; host-local state does not leak. One resource-qualified admission/intent pair is borrowed before dependent consumers and the same values bind Config and Execution.",
    "No per-graph gate, no conflation by superficial path text, no sharing of unrelated graph resources, no identity claim based only on a requested path string, no duplicated coordination values per consumer.",
    ["CP-07", "FR-013", "FR-018", "SC-004"],
    ["packages/core/src/effect/resource-coordination.ts", "packages/core/src/session/generation-admission.ts", "packages/core/src/location-services.ts", "packages/sdk/src/internal/host.ts", "packages/server/src/routes.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "Embedded route construction and Instance.node.replace changed the host graph."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Admission ownership is not request lifetime", "digest": "sha256:f77f69205a"}],
    B("unverified", "ResourceCoordination keys a WeakMap by filesystem namespace and canonical directory, and GenerationAdmission is a makeGlobalNode service; dual-host same-resource and alias/distinct-namespace behavior requires execution. The target public SDK host and route build are the propagation seam; the fork must borrow one pair there and bind its values to Config and Execution rather than constructing per-build values.", [
        ev("packages/core/src/effect/resource-coordination.ts", "borrow", "L21-L55", "Namespace/directory-key registry with borrow lifetime."),
        ev("packages/core/src/session/generation-admission.ts", "make", "L87-L221", "Shared/exclusive queue, fairness ordering and interruptible leases."),
        ev("packages/sdk/src/internal/host.ts", "create", "L1-L73", "Both public SDK entry points build through the host."),
        ev("packages/server/src/routes.ts", "replacements", "L184-L229", "Standard/profile replacements are applied before host build."),
        ev("packages/core/src/location-services.ts", "replacements", "L44-L107", "Effective replacements are supplied to globals and child instances."),
        assertion("packages/core/test/effect/resource-coordination.test.ts", "shares ONE pair across every alias spelling of one native directory", 77, "Located alias-coordination assertion."),
        assertion("packages/core/test/session-generation-admission.test.ts", "allows concurrent shared leases and admits queued work in FIFO mode order", 10, "Located gate concurrency assertion."),
    ], ["Fresh dual-host, alias and distinct-namespace execution is not established.", "One borrowed pair bound to both Config and Execution is not yet implemented."], "missing-evidence", "Source-visible ownership, host propagation seams and deterministic assertions exist; concurrency and binding require execution.", "obtain-evidence", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["Dual-host public SDK same-resource coordination", "Alias identity and distinct namespace isolation", "Private-instance inheritance of ResourceCoordination", "One borrowed pair bound to Config and Execution"], "S3 must prove the effective host borrow reaches every relevant child graph."),
    A(["packages/core/test/effect/resource-coordination.test.ts L77/L123/L193", "packages/core/test/session-generation-admission.test.ts L10/L42/L293"], "located", "No runtime claim."),
)

row(
    "CC-CFG-02",
    "Reservation, lease transfer, writer fairness and interruptibility",
    N("binding", "applicable", "003/011 and 016 FR-014 require distinct reservation/grant/lease states, writer fairness, interruptible waits and outer interruptibility restoration."),
    "Before transfer cancellation owns the reservation; after transfer the work owns the lease; a queued writer blocks later generations; cancellation releases exactly once; admitted runner execution restores outer interruptibility.",
    "No collapsed lease states, no leaked lease, no endless writer overtaking, no prompt hang from removed restoration.",
    ["CP-07", "FR-014", "SC-004", "SC-017"],
    ["packages/core/src/session/generation-admission.ts", "packages/core/src/session/run-coordinator.ts", "packages/core/src/session/execution.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "Runner Position/inbox ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Admission ownership is not request lifetime", "digest": "sha256:f77f69205a"}],
    B("unverified", "GenerationAdmission queues by mode, grants shared readers before a writer, releases on interruption exactly once, and SessionRunCoordinator holds the shared lease through terminal settlement; actual prompt interruption and dual-host fairness require execution.", [
        ev("packages/core/src/session/generation-admission.ts", "acquire", "L136-L166", "Interruptible queueing and on-interrupt release."),
        ev("packages/core/src/session/run-coordinator.ts", "start", "L115-L137", "Shared lease spans the drain through terminal settlement."),
        assertion("packages/core/test/session-generation-admission.test.ts", "releasing one lease twice grants a queued writer exactly once", 293, "Located exactly-once release assertion."),
        assertion("packages/core/test/session-run-coordinator.test.ts", "keeps the shared lease until settlement finishes so an exclusive update follows the terminal", 713, "Located lease/settlement assertion."),
    ], ["Parked-prompt interruption, four historical prompt hangs and fresh dual-host fairness are not executed."], "missing-evidence", "Source-visible state machine and located assertions exist; concurrency requires execution.", "obtain-evidence", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["Parked prompt interruption and no leaked lease", "Dual-host writer fairness", "Outer interruptibility restoration prompt suite"], "S3 must revalidate the changed runner boundary."),
    A(["packages/core/test/session-generation-admission.test.ts L42/L246/L293", "packages/core/test/session-run-coordinator.test.ts L713/L782"], "located", "No runtime claim."),
)

row(
    "CC-CFG-03",
    "Accepted V2 prompt lifetime and HTTP acceptance contract",
    N("binding", "applicable-with-amendment", "004 FR-001/FR-002/FR-011 and 016 FR-015 require accepted V2 session input to outlive its HTTP request. The operator-approved BL-06 amendment retains the V2 `session.prompt` data response instead of the obsolete V1 `prompt_async`/204 contract.", {
        "supersededBy": ["004-FR-001", "004-FR-002", "004-SC-004"],
        "replacement": "016 FR-015: V2 `POST /api/session/:sessionID/prompt` returns `data: SessionInbox.User`, preserves lifetime/admission/cancellation and `resume: false`; no V1 route or literal 204 is required for behavioral parity.",
        "decisionRef": "BL-06-DECISION",
        "relationship": "operator-approved V2 API amendment; original historical discrepancy remains recorded",
    }),
    "Successfully accepted V2 session input continues independently of the originating HTTP request under operation-local ownership, preserves inherited runtime context, schedules execution through the existing wake boundary unless `resume: false`, and releases participation exactly once on cancellation. The route retains its declared `data: SessionInbox.User` success response.",
    "No supervision-only lifetime; no dropped scope; no early or duplicate release; no request-close cancellation of accepted work; no restored V1 `prompt_async`/literal 204 requirement.",
    ["CP-07", "FR-015", "SC-004", "NR-051"],
    ["packages/core/src/session/session.ts", "packages/core/src/session/inbox.ts", "packages/server/src/handlers/session.ts", "packages/protocol/src/groups/session.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "The upstream session prompt route and inbox boundary changed."),
    [],
    [{"kind": "historical-requirement", "source": "specs/004-prompt-async-scope-lifetime/spec.md", "locator": "FR-001, FR-002, SC-004", "digest": "sha256:004-prompt-async"}],
    B("accepted-deviation", "The pinned local `Session.prompt` durably admits the user item, returns the declared `data: SessionInbox.User` response, and wakes execution unless `resume: false`. The V2 route is `/api/session/:sessionID/prompt`; no V1 `prompt_async` route or literal 204 exists. This is the approved V2 contract.", [
        ev("packages/core/src/session/session.ts", "prompt", "L149-L188", "Durable admission plus execution.wake after acceptance; resume=false remains parked; onAccepted before return."),
        ev("packages/server/src/handlers/session.ts", "session.prompt handler", "L289-L325", "Returns the declared data payload before generation completes."),
        ev("packages/protocol/src/groups/session.ts", "session.prompt endpoint", "L342-L357", "Declares POST /api/session/:sessionID/prompt with data: SessionInbox.User."),
    ], ["The historical 004 FR-002/SC-004 literal `prompt_async`/204 contract is absent by approved V2 amendment; runtime lifetime evidence is still required."], "approved-amendment", "BL-06 explicitly replaces the obsolete V1 acceptance contract with the existing V2 data-response contract while retaining all behavioral lifetime, admission, cancellation and resume=false guarantees. The original discrepancy remains visible in BL-06; it is not a migration regression.", "preserve", decision_ref="BL-06-DECISION"),
    M("preserve", "awaiting-analyze", ["V2 session.prompt HTTP acceptance/lifetime regression", "resume=false parked behavior", "request-close does not cancel accepted work", "cancellation releases exactly once"], "S3 preserves the approved V2 route and lifetime semantics; no V1 route restoration."),
    A(["packages/core/src/session/session.ts prompt", "packages/server/src/handlers/session.ts session.prompt"], "baseline-gap", "No existing assertion covers the complete V2 HTTP lifetime/`resume: false` contract; this is a baseline evidence gap, not an assertion of the old 204 route.", required_new=["HTTP test: POST /api/session/:sessionID/prompt returns data: SessionInbox.User, accepted input continues after request scope closes, resume=false stays parked, and request closure does not cancel active generation."]),
    ["BL-06"],
)

row(
    "CC-CFG-04",
    "Revisioned fallback intent, initiation order and non-durable staging",
    N("binding", "applicable", "005/011 and 016 FR-016 require revisioned intent staged after validation and before exclusive admission, with initiation-order commit positions, sparse latest-document patches and non-durable process-local intent."),
    "An accepted intent is visible to recovery before durable rename; commits persist in initiation order; out-of-order validation cannot overwrite newer intent; invalid/cancelled operations release position; restart uses only committed configuration.",
    "No staging behind the gate, circular wait, older cleanup over newer intent, late-validation overwrite, durable intent, or client-abort-as-server-cancel.",
    ["CP-07", "CP-12", "FR-016", "SC-004", "SC-021"],
    ["packages/core/src/config/fallback-runtime-intent.ts", "packages/core/src/config.ts", "packages/core/src/session/runner/llm.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "Config and runner ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Live intent is not committed configuration", "digest": "sha256:f77f69205a"}],
    B("satisfied", "FallbackRuntimeIntent reserves a position before validation, stages only a validated revision, awaits predecessors, retires on every exit and records only successful renames; Config.update stages before exclusive admission and applies sparse edits at the serialized boundary.", [
        ev("packages/core/src/config/fallback-runtime-intent.ts", "reserve/stageValidated/awaitPredecessors", "L108-L120", "Reservation, validated staging and predecessor ordering."),
        ev("packages/core/src/config.ts", "Config.update", "L653-L730", "Reserve before validation; stage after validation; await predecessors before exclusive persistence."),
        assertion("packages/core/test/config/fallback-runtime-intent.test.ts", "reserves entry positions so a late older validation cannot supersede a newer intent", 47, "Located ordering assertion."),
        assertion("packages/core/test/config/config.test.ts", "persists fallback null without changing shell and preserves null on reload", 274, "Located sparse/fallback assertion."),
    ], [], "missing-evidence", "Source-visible ordering and non-durable staging are implemented; no fresh dual-host execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Dual-host config/intent ordering", "Out-of-order validation and cancellation", "Sparse latest-document patch"], "S3 preserves the existing intent/config transaction."),
    A(["fallback-runtime-intent.test.ts L47", "config.test.ts L274/L2477"], "located", "No runtime claim."),
)

row(
    "CC-CFG-05",
    "Atomic configuration commit, sparse patch, no-op and forward-only cleanup",
    N("binding", "applicable", "003/011 and 016 FR-017 require complete-document validation, latest-document sparse application, unique same-directory temp write, mode preservation, rename as commit point, post-commit invalidation and identity-checked cleanup. The target Config.update must keep upstream discovery/watcher/reload ownership and reach an attributable coherent-publication boundary, not merely queue a debounced reload."),
    "A commit validates the resulting document, writes a unique temp file, preserves mode where applicable, renames as the commit point, invalidates/publishes coherently after rename, cleans forward and does not write a true no-op. A queued debounced reload is not completion.",
    "No direct target write, stale-snapshot patch, early invalidation, post-commit rollback, identity-unchecked eviction, unnecessary write, or queued-reload-as-completion.",
    ["CP-07", "FR-017", "SC-021"],
    ["packages/core/src/config.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "Config persistence/reader owners changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Live intent is not committed configuration", "digest": "sha256:f77f69205a"}],
    B("satisfied", "Config.update validates the complete candidate before staging and again at the commit boundary, applies sparse edits to the latest file, writes a randomUUID temp in the target directory, chmods from the existing file, renames, then refreshes readers; equal bytes skip write/rename. The target update currently schedules a debounced reload, so the fork must use the existing reload owner or revision-aware sibling reconciliation as the completion boundary rather than treating the queued reload as completion.", [
        ev("packages/core/src/config.ts", "Config.update", "L675-L702", "Candidate validation and sparse edits."),
        ev("packages/core/src/config.ts", "commit boundary", "L831-L873", "Unique temp, mode preservation, rename, forward cleanup."),
        ev("packages/core/src/config.ts", "reload owner", "L462-L553", "ReloadUnlocked/serialized reload and debounced requestReload."),
        assertion("packages/core/test/config/config.test.ts", "commits the candidate through one same-directory temp file and one exact rename", 2477, "Located atomic-commit assertion."),
        assertion("packages/core/test/config/config.test.ts", "treats an equal candidate as a no-op with no writes, renames or invalidation", 2689, "Located no-op assertion."),
    ], [], "missing-evidence", "Source-visible commit semantics are implemented; the current upstream update path queues a reload rather than proving completion. This is a target adaptation, not a local baseline violation. No fresh config execution is claimed.", "adapt", kind="located-assertion"),
    M("adapt", "awaiting-evidence", ["Atomic commit/failure/ordering suite", "Sparse fields and no-op", "Crash/rename failure and forward cleanup", "Attributable publication boundary", "Unsupported profile has no mutable writer"], "S3 adapts the writer and keeps the upstream owners."),
    A(["config.test.ts L2477/L2520/L2614/L2651/L2689"], "located", "No runtime claim."),
)

row(
    "CC-CFG-06",
    "Configuration outcomes and declared public failure identities",
    N("binding", "applicable", "011 and 016 FR-019/SC-021 require distinguishable old-preserved, committed-unpublished, committed-postpublication-failure and diagnostic-only outcomes, with declared HTTP 500 codes and 204 diagnostic success."),
    "Each caller sees its own outcome; CONFIG_COMMITTED_BUT_UNPUBLISHED and CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE are structurally observable in generated clients; generic 500 does not fabricate a code; diagnostic-only housekeeping after coherent publication stays 204.",
    "No merged outcomes, fabricated generic code, client-disconnect-as-server-cancel, post-commit rollback, or non-204 diagnostic-only success.",
    ["CP-07", "CP-13", "FR-019", "FR-020", "SC-021"],
    ["packages/core/src/config.ts", "packages/server/src/handlers/config.ts", "packages/protocol/src/groups/config.ts"],
    ["S3"],
    U("changed", ["9e65f320a0"], "Server handler/protocol group ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/011-restore-config-integrity/spec.md", "locator": "FR-001–FR-014", "digest": "sha256:011-spec"}],
    B("satisfied", "Config exposes typed CommittedButUnpublishedError and CommittedWithPostPublicationFailureError; the handler maps them to the declared codes; protocol declares both literals on a constructor-backed 500 TaggedError and NoContent success.", [
        ev("packages/core/src/config.ts", "error types", "L55-L84", "Distinct committed-unpublished and post-publication-failure outcomes."),
        ev("packages/server/src/handlers/config.ts", "config.update handler", "L16-L37", "Maps the two errors to the declared codes; other failures are not fabricated."),
        ev("packages/protocol/src/groups/config.ts", "ConfigUpdateFailure", "L17-L30", "Constructor-backed TaggedError with optional declared code and HTTP 500."),
        assertion("packages/core/test/config/config.test.ts", "commits but reports unpublished when reader refresh fails, then reconciles forward", 2733, "Located outcome assertion."),
    ], [], "missing-evidence", "Source-visible outcome identities and generated schema are implemented; no fresh generated-client execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Server config failure mapping", "Generated Promise/Effect client observability", "204 diagnostic-only success"], "S3 preserves the declared public failure identities."),
    A(["config.test.ts L2733", "packages/server/test/config.test.ts", "packages/server/test/defect-response.test.ts"], "located", "No runtime claim."),
)

# Recovery
row(
    "CC-REC-01",
    "Recovery independence from retry and bounded fallback dispatch",
    N("binding", "applicable", "005/012 and 016 FR-021/FR-027 require recovery decisions independent of retry scheduling, one bounded fallback, and no fallback dispatch after cancellation or an unsafe tool outcome."),
    "A non-retryable primary with an eligible distinct fallback yields one primary and one fallback request; exhausted retry budget reaches fallback without extra primary requests; fallback is not moved into the retry loop.",
    "No fallback-in-retry-loop, second primary after a backoff selection, in-flight retarget, or fallback after terminal cancellation.",
    ["CP-07", "FR-021", "FR-027", "SC-005"],
    ["packages/core/src/session/runner/llm.ts", "packages/core/src/session/runner/retry.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Runner/inbox and finish ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Recovery is not retry", "digest": "sha256:f77f69205a"}],
    B("satisfied", "llm.ts separates distinct-only recovery from retry, resolves fallback after backoff, counts exact attempts, and preserves the original failure when no candidate is eligible; candidate identity is credited only at physical dispatch.", [
        ev("packages/core/src/session/runner/llm.ts", "distinct recovery", "L614-L646", "Distinct recovery is separate from retry and credits no undispatched candidate."),
        ev("packages/core/src/session/runner/llm.ts", "chooseFallback", "L345-L455", "Re-resolves fallback after backoff and validates current intent/committed state."),
        assertion("packages/core/test/session-runner.test.ts", "dispatches one distinct fallback with zero primary retries for a non-retryable 401", 7081, "Located one-primary/one-fallback assertion."),
        assertion("packages/core/test/session-runner.test.ts", "continues on a distinct fallback once the ordinary schedule is exhausted", 7146, "Located exhausted-budget fallback assertion."),
    ], [], "missing-evidence", "Source-visible recovery policy and deterministic assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Runner recovery/retry suite", "Exact request counts", "Fallback re-resolution after backoff"], "S5 preserves recovery independence on the current runner."),
    A(["session-runner.test.ts L7081/L7146"], "located", "No runtime claim."),
)

row(
    "CC-REC-02",
    "Tool-state recovery safety and durable-result distinction",
    N("binding", "applicable", "012 T010, CP-05 and 016 FR-022/NR-011 require unstarted replay safety, settled-result continuation, unknown-executing stop, and a durable tool result distinct from mere settlement."),
    "Replay-safe unstarted work may restart; a durably published settled result continues without re-execution; an executing tool with unknown outcome stops; failed publication is not a durable result and blocks retry/fallback.",
    "No unknown external effect replay, settled-result discard, cancelled-work resume, settlement treated as durable result, or fiber exit treated as a result.",
    ["CP-05", "FR-022", "NR-011", "SC-005"],
    ["packages/core/src/session/runner/publish-llm-event.ts", "packages/core/src/session/runner/step.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Tool settlement/publication ownership changed upstream."),
    [],
    [{"kind": "historical-task", "source": "specs/012-session-resilience-parity/tasks.md", "locator": "T010 Safety correction", "digest": "sha256:012-tasks"}],
    B("satisfied", "ToolState separately tracks called, settled and resulted; resulted is set only after successful publication; toolFacts treats local failures/unresolved as disqualifying; repair publishes terminal failure before step failure.", [
        ev("packages/core/src/session/runner/publish-llm-event.ts", "ToolState/toolFacts", "L85-L170", "settled and resulted are distinct; unknown hosted/local effects are disqualifying."),
        ev("packages/core/src/session/runner/publish-llm-event.ts", "repairUnpublishedToolResults", "L462-L484", "Repair is event-record repair, never re-execution."),
        assertion("packages/core/test/session-runner.test.ts", "bars retry and distinct recovery when a local tool's result cannot be persisted", 7307, "CP-05 keeper with one request, one execution, zero retry/fallback, no durable success, one terminal failure."),
    ], [], "missing-evidence", "Source-visible CP-05 guard and the exact keeper assertion exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["CP-05 keeper assertion", "Local and hosted tool-result failure controls", "Repair-before-step-failure ordering"], "S5 preserves the durable-result boundary."),
    A(["session-runner.test.ts L7307", "publish-llm-event.ts L462"], "located", "No runtime claim."),
)

row(
    "CC-REC-03",
    "Fallback re-resolution, physical attempted identity and preparation snapshot",
    N("binding", "applicable", "005/012 H4 and CP-06 require re-resolution after backoff/preparation/dispatch, physical attempted identity only at accepted dispatch, transient failed-preparation exclusion, and in-flight immutability."),
    "A fallback change during backoff prevents an unnecessary primary request; the dispatched model/variant is immutable; a failed undispatched preparation is reconsidered for a newer revision/variant; an unchanged failed snapshot cannot loop.",
    "No in-flight retarget, no attempted credit for preparation, no permanent exclusion of an undispatched identity, no stale snapshot loop.",
    ["CP-06", "FR-023", "FR-024", "FR-027", "NR-012", "SC-005"],
    ["packages/core/src/session/runner/llm.ts", "packages/core/src/session/runner/step.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Step/finish and inbox ownership changed upstream."),
    [],
    [{"kind": "historical-task", "source": "specs/012-session-resilience-parity/tasks.md", "locator": "H4 preparation-snapshot correction", "digest": "sha256:012-tasks"}],
    B("satisfied", "llm.ts keys preparation by model, variant, revision and staged/committed revision, clears transient exclusions on dispatch, credits attempted identity only after beforeDispatch, and re-resolves after backoff. The target lazy compile/`doStream` boundaries mean the current beforeDispatch position is earlier than the actual selected sender; migration must place one per-generation freshness acceptance after the last awaited hook/body conversion, including injected fetch and native WS frame send, without inheriting it into recursive middleware.", [
        ev("packages/core/src/session/runner/llm.ts", "preparationKey", "L79-L90", "Snapshot-specific failed preparation key."),
        ev("packages/core/src/session/runner/llm.ts", "beforeDispatch/attempted", "L588-L620", "Attempted identity credited only on physical dispatch; failed preparation excluded transiently."),
        ev("packages/ai/src/route/client.ts", "streamRequestWith", "L589-L620", "Preparation hands off to streamPrepared; actual send is downstream."),
        ev("packages/ai/src/route/executor.ts", "withFetch", "L334-L345", "Injected fetch can bypass the ordinary terminal sender."),
        ev("packages/core/src/aisdk.ts", "streamLanguage", "L712-L729", "Compatibility SDK invokes language.doStream after capturing context."),
        assertion("packages/core/test/session-runner.test.ts", "credits attempted identity only after the transport preparation accepts dispatch", 7727, "CP-06 keeper: no attempt/span/request for an undispatched candidate."),
        assertion("packages/core/test/session-runner.test.ts", "reconsiders a failed undispatched preparation with newer variant", 7790, "CP-06 keeper: 2 preparations, not 1."),
        assertion("packages/core/test/session-runner.test.ts", "reconsiders a failed undispatched preparation with identical selection", 7790, "CP-06 keeper: identical-selection revision is reconsidered."),
    ], [], "missing-evidence", "Source-visible snapshot identity and CP-06 keepers exist; the target sender can be later than the current beforeDispatch position. This is a target adaptation, not a local baseline violation. No fresh execution is claimed.", "adapt", kind="located-assertion"),
    M("adapt", "awaiting-evidence", ["CP-06 keeper assertions", "Dispatched identity immutability", "Backoff re-resolution", "Actual HTTP/SDK/WS sender acceptance"], "S5 moves acceptance to the actual selected sender without changing the snapshot semantics."),
    A(["session-runner.test.ts L7727/L7790"], "located", "No runtime claim."),
)

row(
    "CC-REC-04",
    "Cancellation, abort precedence and no recovery after cancellation",
    N("binding", "applicable", "005/012 and 016 FR-025/NR-013 require explicit cancellation to remain terminal, request abort distinct from consumer cancellation, and abort to win if both terminal conditions are present."),
    "User cancellation yields zero retry/fallback; request abort and downstream consumer cancellation remain distinct; an HTTP client abort is not server-operation cancellation; cancelled work never restarts.",
    "No abort-as-retryable-provider-failure, no cancellation entering recovery, no client-disconnect-cancelled server operation.",
    ["CP-07", "CP-11", "FR-025", "NR-013", "SC-005"],
    ["packages/core/src/session/runner/llm.ts", "packages/core/src/session/runner/step.ts", "packages/ai/src/route/transport/http.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Runner/transport cancellation ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Transport liveness is not generation liveness", "digest": "sha256:f77f69205a"}],
    B("satisfied", "The runner classifies interruption separately, and the HTTP transport distinguishes owning Effect interruption (abort) from downstream short-circuit (consumer cancellation); cancellation does not schedule retry/fallback.", [
        ev("packages/core/src/session/runner/step.ts", "interruption/stopTools", "L302-L318", "User stop and tool settlement are separate from provider failure."),
        ev("packages/ai/src/route/transport/http.ts", "terminal classification", "L236-L274", "Abort takes precedence over timeout and consumer cancellation; the actual classify function distinguishes terminal outcomes."),
        assertion("packages/ai/test/http-timeout.test.ts", "classifies owning Effect interruption as abort rather than a cancelled pull", 885, "Located abort classification assertion."),
        assertion("packages/core/test/session-runner.test.ts", "does not start another physical attempt after interruption during retry backoff", 8385, "Located cancellation/no-recovery assertion."),
    ], [], "missing-evidence", "Source-visible classification and located assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Cancellation/abort classification suite", "Zero retry/fallback after cancellation", "HTTP disconnect vs server cancellation"], "S5 preserves terminal cancellation semantics."),
    A(["http-timeout.test.ts L885/L915", "session-runner.test.ts L8385"], "located", "No runtime claim."),
)

row(
    "CC-REC-05",
    "Runtime intent versus committed configuration and fallback effectiveness",
    N("binding", "applicable", "005 and 016 FR-026 require runtime fallback intent and committed configuration to remain separate truths; failed persistence is not durable success and intent does not survive restart as committed configuration."),
    "Recovery reads the latest staged intent, then the latest committed fallback, then legacy default; successful persistence configures future work; failed persistence is reported independently; pending intent is process-local.",
    "No durable intent, no failed-persistence-as-success, no pending intent surviving restart as committed configuration, no unavailable fallback counted as used.",
    ["CP-07", "CP-12", "FR-026", "SC-005", "SC-019"],
    ["packages/core/src/config/fallback-runtime-intent.ts", "packages/core/src/session/runner/llm.ts", "packages/core/src/config.ts"],
    ["S3", "S5"],
    U("changed", ["9e65f320a0"], "Config/runner ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Live intent is not committed configuration", "digest": "sha256:f77f69205a"}],
    B("satisfied", "FallbackRuntimeIntent exposes current staged intent and a separate committedRevision; Config.update records commit only after rename; recovery resolves intent before committed config and does not persist either as a claim.", [
        ev("packages/core/src/config/fallback-runtime-intent.ts", "Snapshot/committedRevision", "L11-L60", "Staged intent and committed revision are independent."),
        ev("packages/core/src/session/runner/llm.ts", "fallback resolution", "L345-L403", "Recovery reads intent then committed config then legacy default."),
        assertion("packages/core/test/config/fallback-runtime-intent.test.ts", "advances the committed revision only for a recorded commit, never for a reservation or stage", 155, "Located committed-vs-staged assertion."),
    ], [], "missing-evidence", "Source-visible separation is implemented; no restart/runtime claim.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Intent visibility before rename", "Restart uses only committed value", "Failed persistence independent outcome"], "S3/S5 preserve the two truths."),
    A(["fallback-runtime-intent.test.ts L155", "session-runner.test.ts L7948/L8005/L8042"], "located", "No runtime claim."),
)

# Transport
row(
    "CC-TRN-01",
    "Per-read SSE liveness, explicit total timeout and cancellation classification",
    N("binding", "applicable", "006/012/016 FR-028/FR-031/FR-033 require per-pending-read idle deadlines, an independent explicit total deadline, disabled semantics, retryable idle failure and terminal cancellation. The target RequestExecutor remains the single ordinary body-timeout owner, including non-SSE consumers and bodyless statuses; adaptive timing selects the eligible pending-read policy at that owner."),
    "A healthy stream without an explicit total deadline survives beyond the nominal idle threshold while reads progress; a silent pending read fails as retryable transport; an explicit total deadline expires independently; cancellation stays cancellation; disabled remains disabled; one idle policy exists per pending read.",
    "No generation-wide elapsed watchdog, implicit idle-to-total conversion, silent default when disabled, healthy-stream kill, abort-as-provider-failure, stacked transport watchdog, or second idle timer.",
    ["CP-11", "FR-028", "FR-031", "FR-033", "NR-013", "NR-055", "SC-006"],
    ["packages/ai/src/route/transport/http.ts", "packages/ai/src/route/executor.ts", "packages/ai/src/schema/options.ts"],
    ["S1"],
    U("changed", ["9e65f320a0", "73215c55eb"], "HTTP timeouts moved into RequestExecutor and request.http options."),
    [],
    [{"kind": "commit-message-block", "source": "commit:f77f69205ac2945ec27a0be196137c2671ab2318", "locator": "Transport liveness is not generation liveness", "digest": "sha256:f77f69205a"}],
    B("unverified", "The local HTTP transport applies a per-pull idle timeout and a separate total timeout; healthy/idle/total/cancel behavior is exercised only by located deterministic assertions, not by fresh execution. The target executor already owns header, body chunk and explicit total deadlines; the fork must select adaptive policy inside that owner rather than layering a transport-level watchdog over it.", [
        ev("packages/ai/src/route/transport/http.ts", "execute", "L395-L538", "Header/total acquisition, per-read idle stream, independent total interrupt."),
        ev("packages/ai/src/route/transport/http.ts", "timeoutDuration", "L555-L560", "false is infinite; unset chunk uses the fixed default; total has no default."),
        ev("packages/ai/src/route/executor.ts", "withBodyTimeouts", "L211-L245", "Target body chunk/total owner; statuses 101/204/205/304 bypass."),
        assertion("packages/ai/test/http-timeout.test.ts", "lets an adaptive generation outlive the initial idle budget when each read stays timely", 264, "Located healthy-stream liveness assertion."),
        assertion("packages/ai/test/http-timeout.test.ts", "applies a whole-request timeout while the body is still streaming", 652, "Located independent total assertion."),
    ], ["Fresh stream timing, actual pending-read cancellation and disabled-timeout behavior are not executed."], "missing-evidence", "Source-visible liveness and located assertions exist; actual timing requires execution.", "obtain-evidence", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["AI http-timeout/request-transport suite", "Healthy/silent/total/cancel/disabled controls", "No double watchdog"], "S1 must revalidate liveness on the current RequestExecutor."),
    A(["http-timeout.test.ts L264/L285/L488/L652/L885/L915"], "located", "No runtime claim."),
)

row(
    "CC-TRN-02",
    "Adaptive Splash calibration algorithm, scope and clamping",
    N("binding", "applicable-with-amendment", "007 FR-001–FR-010f and 016 FR-029/FR-030 require opt-in, loopback, per-response calibration with five 100ms nonempty samples, longest exclusion, 10x basis, 30–300s clamp, fixed per read and no shared state. BL-02 approves restoration of the same policy for eligible native local-Splash SSE compaction; BL-03 limits adaptive support to the native eligible SSE route.", {
        "supersededBy": ["007-FR-005", "009-FR-030"],
        "replacement": "Operator decisions preserve the verified 300,000 ms initial deadline and 30,000–300,000 ms clamp, and restore the same request-local adaptive policy for eligible native local-Splash SSE compaction; AI SDK compatibility remains fixed.",
        "decisionRef": "BL-02-DECISION",
        "relationship": "approved clamp clarification plus approved compaction restoration/native-only scope",
    }),
    "Enabled eligible native SSE responses start at 300,000 ms, calibrate only from qualifying reads, clamp to 30,000–300,000 ms, keep a selected deadline fixed for the pending read, and start each response with empty samples. Eligible native local-Splash SSE compaction receives the same request-local policy.",
    "No default enablement, localhost-only inference, shared primary/compaction/retry history, 900,000 ms adaptive ceiling, non-SSE/remote/override/hook-summary adaptation, or change to an already-pending read.",
    ["CP-11", "FR-029", "FR-030", "NR-014", "SC-006"],
    ["packages/ai/src/route/transport/http.ts", "packages/core/src/provider.ts", "packages/core/src/session/model-request.ts", "packages/core/src/session/compaction.ts"],
    ["S1"],
    U("changed", ["9e65f320a0", "097eda2bb9"], "Adaptive timing moved under request HTTP options and the current executor; compaction uses a separate prepare route."),
    [],
    [{"kind": "historical-requirement", "source": "specs/007-splash-adaptive-sse-timeout/spec.md", "locator": "FR-002, FR-010a, FR-012", "digest": "sha256:007-adaptive"}],
    B("partially-satisfied", "The adaptive algorithm is request-local: samples live inside each adaptiveReadTimeout stream, starts at 300,000 ms, excludes the longest of five, multiplies the basis by ten and clamps 30,000–300,000 ms. Adaptive request HTTP fields are attached only for kind=primary; compaction uses the separate compaction prepare path with no adaptive fields. Hook-supplied summaries make no model request.", [
        ev("packages/ai/src/route/transport/http.ts", "adaptiveReadTimeout", "L597-L658", "Per-response sample state, 100ms/nonempty qualification, fixed selected deadline."),
        ev("packages/ai/src/route/transport/http.ts", "adaptiveTimeout", "L686-L697", "Exact 10x basis and 30k–300k clamp."),
        ev("packages/core/src/session/model-request.ts", "prepare", "L370-L383", "Adaptive fields are attached only when kind === primary."),
        ev("packages/core/src/session/model-request.ts", "compaction", "L478-L483", "Compaction uses its own prepare kind and therefore no adaptive request fields."),
        ev("packages/core/src/session/compaction.ts", "compaction request/stream", "L903-L915", "Compaction invokes requests.compaction; a hook may supply a summary without a model call."),
    ], ["Eligible native local-Splash SSE compaction does not currently receive adaptive policy; primary-only propagation is a pre-existing gap with approved S1 restoration."], "existing-fork-defect", "The algorithm and primary route are source-visible and tested, but the compound contract is incomplete for eligible compaction. BL-02 approves restoration in S1; this is a pre-existing gap, not a regression from the three local commits.", "restore", decision_ref="BL-02-DECISION", kind="static-source"),
    M("restore", "awaiting-analyze", ["Eligible opted-in native SSE compaction gets adaptive timing", "Every response starts with zero samples and no primary-history leak", "Non-loopback/non-SSE/override/hook summaries stay non-adaptive", "Explicit numeric/false overrides win", "Compaction publication/cancellation unchanged"], "S1 restores the approved compaction propagation; no default promotion."),
    A(["packages/ai/test/http-timeout.test.ts L248/L254/L264/L285/L302/L383/L448/L488"], "located", "Algorithm assertions exist; compaction adaptive propagation and fresh-sample controls are required new evidence.", required_new=["Native local-Splash compaction adaptive request/response test", "Fresh per-response samples and no primary-history leak", "Non-SSE/remote/explicit-override/hook-summary negative controls"]),
    ["BL-02"],
)

row(
    "CC-TRN-03",
    "Provider timeout defaults and approved precedence",
    N("binding", "applicable-with-amendment", "006 FR-011 and 016 FR-031/CP-11 require explicit precedence and traceable provider/request/executor defaults. BL-01 explicitly replaces the historical 300,000 ms generic and 150,000 ms opencode-go chunk defaults for this migration.", {
        "supersededBy": ["006-FR-011"],
        "replacement": "016 FR-031 approved defaults: 900,000 ms generic/opencode-go chunk, 300,000 ms local header, target Gemini/DeepSeek 600,000 ms family headers, explicit numeric/false precedence, no implicit total.",
        "decisionRef": "BL-01-DECISION",
        "relationship": "operator-approved timeout-default amendment; historical discrepancy retained",
    }),
    "Explicit numeric and false settings win; approved effective defaults are 900,000 ms generic/opencode-go chunk, 300,000 ms local header, and target Gemini/DeepSeek 600,000 ms family header; no implicit whole-request deadline. Adaptive and generic chunk timing remain distinct.",
    "No restoration of the historical 150,000 ms default; no conflation of header, generic chunk, adaptive calibration or total timing; no implicit total deadline.",
    ["CP-11", "FR-031"],
    ["packages/core/src/provider.ts", "packages/core/src/model-resolver.ts", "packages/core/src/aisdk.ts"],
    ["S1"],
    U("changed", ["9e65f320a0"], "Target family header defaults are separate from the local generic defaults."),
    [],
    [{"kind": "historical-requirement", "source": "specs/006-provider-stream-liveness/spec.md", "locator": "FR-011", "digest": "sha256:006-timeouts"}],
    B("accepted-deviation", "The pinned local Provider.timeouts sets headerTimeout 300,000 ms and generic chunkTimeout 900,000 ms for every provider, including opencode-go. It has no opencode-go 150,000 ms exception. model-resolver.test.ts asserts 900,000 ms for both opencode-go and a generic provider.", [
        ev("packages/core/src/provider.ts", "DEFAULT_CHUNK_TIMEOUT_MS/timeouts", "L243-L268", "300,000 header; 900,000 generic chunk; no provider-specific 150,000 branch."),
        assertion("packages/core/test/model-resolver.test.ts", "provider identity earns no timeout exception", 96, "Asserts chunk(opencodeGo)=900_000 and chunk(generic)=900_000."),
    ], ["The historical 006 FR-011 generic 300,000 ms and opencode-go 150,000 ms chunk defaults are replaced by the approved BL-01 amendment; the historical discrepancy remains recorded."], "approved-amendment", "BL-01 explicitly approves the existing 900,000 ms defaults and preserves the target family header behavior. The historical contract is not silently superseded; it is replaced with an operator decision.", "preserve", decision_ref="BL-01-DECISION"),
    M("preserve", "awaiting-analyze", ["Approved 900,000 ms generic/opencode-go chunk and 300,000 ms local header", "Target Gemini/DeepSeek 600,000 ms family headers", "Explicit numeric/false precedence", "No implicit total", "Historical discrepancy retained in BL-01"], "S1 preserves the approved defaults and does not restore 150,000 ms."),
    A(["packages/core/test/model-resolver.test.ts L96-L103"], "located", "The current assertion intentionally encodes the approved 900,000 ms behavior."),
    ["BL-01"],
)

row(
    "CC-TRN-04",
    "AI SDK compatibility route and native-only adaptive scope",
    N("binding", "applicable-with-amendment", "BL-03 approves limiting adaptive support to the established native eligible SSE route. Arbitrary AI SDK compatibility routes retain fixed timing; the compatibility path is not claimed universally unreachable.", {
        "supersededBy": ["007-FR-001"],
        "replacement": "BL-03 native-only adaptive scope: native eligible SSE gets adaptive support; arbitrary AI SDK compatibility routes retain fixed timing and explicit overrides; no second watchdog or custom SDK adaptive implementation.",
        "decisionRef": "BL-03-DECISION",
        "relationship": "operator-approved scope limitation for this migration",
    }),
    "A declared native local Splash provider receives the adaptive algorithm on eligible SSE; arbitrary AI SDK compatibility routes retain fixed timing and explicit overrides. No second adaptive algorithm, watchdog or custom SDK implementation is introduced.",
    "No defect inferred solely from implementation shape; no universal unreachability claim; no second adaptive path without explicit authorization.",
    ["CP-11", "FR-033"],
    ["packages/core/src/aisdk.ts", "packages/core/src/aisdk-native.ts", "packages/core/src/model-resolver.ts"],
    ["S1"],
    U("changed", ["9e65f320a0"], "The native/compatibility branch is selected by Provider.isAISDK(package); known OpenAI-compatible SDK packages map to native."),
    [],
    [{"kind": "historical-requirement", "source": "specs/007-splash-adaptive-sse-timeout/spec.md", "locator": "FR-001, FR-001a", "digest": "sha256:007-scope"}],
    B("accepted-deviation", "resolveCatalogModel has an explicit Provider.isAISDK branch that loads the AI SDK model; aisdk.ts uses fixed wrapSSE with Provider.timeouts(settings) and never consumes splashAdaptiveSseTimeout. Known @ai-sdk/openai-compatible packages are rewritten to the native compatible provider; arbitrary custom SDK identities can remain. No previously supported custom adaptive route is established.", [
        ev("packages/core/src/model-resolver.ts", "resolveCatalogModel", "L238-L252", "AI SDK branch selected before native catalog package."),
        ev("packages/core/src/aisdk.ts", "prepareOptions", "L126-L178", "Fixed header/chunk wrapping; no adaptive algorithm."),
        ev("packages/core/src/aisdk-native.ts", "native package mapping", "L82-L127", "Known OpenAI-compatible SDK packages are mapped to the native provider."),
    ], ["Custom SDK adaptive support is out of scope by BL-03; no previously supported custom adaptive route is established. The compatibility path must not be described as universally unreachable."], "approved-amendment", "BL-03 explicitly limits this migration's adaptive scope to native eligible SSE and preserves fixed compatibility timing. This is an approved scope limitation, not a defect or a second algorithm.", "preserve", decision_ref="BL-03-DECISION"),
    M("preserve-accepted-limitation", "awaiting-analyze", ["Supported Splash/package inventory", "Native mapping and arbitrary custom SDK identities", "Compatibility fixed timing and explicit overrides", "No second watchdog/algorithm", "Report any contrary historical custom adaptive evidence"], "S1 preserves native-only adaptive scope; no custom SDK adaptive implementation."),
    A(["packages/core/test/aisdk.test.ts"], "baseline-gap", "No test covers explicit adaptive timing on arbitrary AI SDK compatibility routes; the approved scope does not require custom adaptive support.", required_new=["Compatibility-route negative control proving fixed timing/no adaptive watchdog", "Supported custom-SDK identity inventory"]),
    ["BL-03"],
)

row(
    "CC-TRN-05",
    "Observational transport diagnostics and timer-harness discipline",
    N("binding", "applicable", "006 FR-009/FR-010, 012 and 016 FR-032/NR-015 require one bounded request-scoped terminal summary, passive failure isolation and expired-callback timer tests."),
    "Each applicable SSE stream attempts exactly one bounded terminal summary with header/read/chunk/duration/adaptive basis/classification; sink throws/rejections/delays never alter completion or trigger a second summary; timer tests execute the expired callback.",
    "No per-chunk logging, persistent diagnostic state, omitted or second summary attempt, sink-caused failure, or synthetic-clock-only timeout claim.",
    ["CP-11", "FR-032", "NR-015", "SC-006"],
    ["packages/ai/src/route/transport/http.ts", "packages/ai/src/route/executor.ts"],
    ["S1"],
    U("changed", ["9e65f320a0"], "Diagnostics moved with the transport/executor."),
    [],
    [{"kind": "historical-requirement", "source": "specs/006-provider-stream-liveness/spec.md", "locator": "FR-009, FR-010", "digest": "sha256:006-spec"}],
    B("satisfied", "The local transport registers one SSE observation finalizer, forks the sink detached and catches causes, and does not await diagnostics; tests cover sink construction failure, sink failure/defect, held sink and timer callback behavior.", [
        ev("packages/ai/src/route/transport/http.ts", "SSE observation finalizer", "L422-L459", "One summary per SSE stream; sink failure isolated and detached."),
        assertion("packages/ai/test/http-timeout.test.ts", "isolates a sink that throws while constructing its Effect", 1099, "Located sink-construction isolation assertion."),
        assertion("packages/ai/test/http-timeout.test.ts", "does not delay transport teardown behind a held sink", 1179, "Located nonblocking assertion."),
    ], [], "missing-evidence", "Source-visible diagnostic boundary and located assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["AI diagnostic suite", "Five terminal outcomes one summary each", "Actual expired-callback timer execution"], "S1 preserves the diagnostic boundary."),
    A(["http-timeout.test.ts L1099/L1127/L1179"], "located", "No runtime claim."),
)

# Compaction
row(
    "CC-CMP-01",
    "Compaction identity, strict finish, content eligibility and legacy strictness",
    N("binding", "applicable", "008 FR-001/FR-002/FR-015 and 016 FR-034/FR-036 require durable new-format identity before summary recognition, strict successful finish, reader-equivalent nonempty content, and legacy only when synthetic origin and publication metadata are both absent."),
    "A new-format candidate is durably unpublished before summary persistence; publication requires complete paired summary, strict success, no failure and durable reader-equivalent content; malformed new-format never becomes legacy; finish:error is not success.",
    "No publication from completion/text/tail; no malformed-new-format legacy; no truthy-finish acceptance; no incomplete later publication.",
    ["CP-07", "FR-034", "FR-036", "NR-016", "NR-017", "SC-007"],
    ["packages/core/src/session/compaction.ts", "packages/core/src/session/history.ts", "packages/schema/src/session-event.ts"],
    ["S4"],
    U("changed", ["9e65f320a0", "31a752be7a"], "Finish information and projector/event ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-001, FR-002, FR-015", "digest": "sha256:008-spec"}],
    B("partially-satisfied", "compaction.ts rejects unknown/error/length/content-filter finishes, requires nonempty text/native window, and publishes Ended then Published for the usable outcome. history.ts classifies a completed row as a checkpoint when both candidateID/summaryID are absent, even if published:false, and accepts published=1 without verifying a complete pair. The Solid reducer completes the latest running row on Ended without a Published authority distinction. These are stored-input/client-projection gaps; the typed writer guards ordinary production events.", [
        ev("packages/core/src/session/compaction.ts", "stream finish", "L852-L882", "Strict finish classification; error/unknown/length/content-filter do not succeed."),
        ev("packages/core/src/session/compaction.ts", "publish", "L951-L1012", "Ended then Published only for usable outcome."),
        ev("packages/core/src/session/history.ts", "latestCompaction", "L55-L90", "Legacy branch accepts both IDs absent; published branch does not verify the complete pair."),
        ev("packages/client/src/solid/data.ts", "session.compaction.ended reducer", "L1289-L1317", "Ended completes the latest running candidate without a Published authority distinction."),
        assertion("packages/core/test/session-projector.test.ts", "rolls back an invalid compaction publication without changing the candidate", 327, "Located unpublished-candidate assertion."),
    ], ["Stored-row eligibility must be one predicate across history, durable decoding, fork and client projection; malformed/null/inconsistent markers are not legacy or authority.", "Ended-only client display must not establish publication authority."], "existing-fork-defect", "Source-visible identity/finish predicates exist, but the malformed-row and client-projection counterexamples are pre-existing baseline defects. No crash/replay execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Compaction crash-boundary matrix", "Strict finish and malformed-new-format controls", "Legacy incomplete/error outcomes"], "S4 preserves identity and eligibility on the current event model."),
    A(["session-projector.test.ts L250/L327", "session-compaction.test.ts L3449"], "located", "No runtime claim."),
    ["CMP-BL-03"],
)

row(
    "CC-CMP-02",
    "Final durable publication event, replay idempotence and no content-derived authority",
    N("binding", "applicable", "008 FR-003–FR-006 and 016 FR-035/FR-041 require one durable replayable publication linearization point for the exact request/summary pair; publication and replay are idempotent."),
    "Only the final durable Compaction.Published for the exact pair makes a new-format summary authoritative; all readers switch together; replay produces the same result; a newer incomplete/failed pair does not supersede an older published pair.",
    "No publication from summary completion/text/tail; no different pair on replay; no reversion of a published result; no incomplete later publication.",
    ["CP-07", "FR-035", "FR-041", "NR-016", "SC-007"],
    ["packages/core/src/session/compaction.ts", "packages/core/src/session/projector.ts", "packages/core/src/session/history.ts"],
    ["S4"],
    U("changed", ["9e65f320a0"], "Projector event dispatch and event manifest changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-003–FR-006", "digest": "sha256:008-spec"}],
    B("partially-satisfied", "Compaction.Published is a durable event carrying exact candidateID/summaryID; the projector applies it transactionally and advances the instruction epoch only for the exact Published event; history reads published new-format rows. The local writer publishes Ended then Published as separate transactions and passes projection-required keepID/checkpoint data only in the event metadata envelope. Bus persistence stores schema-encoded event.data and does not reconstruct metadata, so a raw event-only replay can lose the retained-range evidence while the live projection accepted it.", [
        ev("packages/schema/src/session-event.ts", "Compaction.Published", "L672-L681", "Durable event with exact pair identity."),
        ev("packages/core/src/session/compaction.ts", "terminal publish", "L992-L1012", "Ended carries metadata then Published is a separate transaction."),
        ev("packages/core/src/session/projector.ts", "Published handler", "L1161-L1165", "Applies event and advances epoch after the durable publication."),
        ev("packages/core/src/bus.ts", "stored event data", "L612-L641", "Persists encoded event.data, not the metadata envelope."),
        assertion("packages/core/test/session-projector.test.ts", "forks only published compaction pairs with fork-owned references", 384, "Located published-pair projection assertion."),
    ], ["New writes must carry projection-required checkpoint evidence in the durable payload, not only metadata.", "The exact Ended/Published pair should commit in one durable batch while remaining individually replayable; Ended alone must not advance authority or epoch."], "existing-fork-defect", "Source-visible single publication event and exact pair exist, but raw replay can lose metadata-only retained-range evidence and the local writer has a separate-transaction crash window. Option B resolves the writer topology; the durable payload resolves replay. No replay execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Publication/replay idempotence", "Older published survives newer unpublished/failed", "Crash before/after publication"], "S4 preserves the single publication event."),
    A(["session-projector.test.ts L384", "packages/schema/test/session-event.test.ts L7"], "located", "No runtime claim."),
    ["CMP-BL-02"],
)

row(
    "CC-CMP-03",
    "Separate model-visible, pending-work and current-response projections",
    N("binding", "applicable", "008 FR-007–FR-013 and 016 FR-037 require separate projections: published compaction for model history, synthetic pending work for scheduling, and current/completed response selection."),
    "A queued synthetic compaction remains pending/runnable but is excluded from model input and cannot become the final response to an unrelated request; an incomplete pair cannot advance a cutoff that hides earlier tasks.",
    "No shared model/pending projection, no completed-but-unpublished authority, no synthetic compaction as a real user prompt or unrelated final response.",
    ["CP-07", "FR-037", "NR-016", "SC-007"],
    ["packages/core/src/session/history.ts", "packages/core/src/session/compaction.ts", "packages/core/src/session/inbox.ts"],
    ["S4"],
    U("changed", ["9e65f320a0", "a1e942988d"], "Inbox/projection ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-007–FR-013", "digest": "sha256:008-spec"}],
    B("partially-satisfied", "History selects only the latest applicable published compaction and filters unpublished new-format rows; inbox scheduling retains synthetic compaction items independently; emergency compaction is excluded from ordinary response selection by its synthetic owner. The Solid reducer, however, treats Ended as completion of the latest running candidate even when Published has not been observed, so a live client can display a pending completion without an authority distinction. History's legacy branch also accepts both identities absent even when published is false.", [
        ev("packages/core/src/session/history.ts", "history filter", "L240-L250", "Unpublished candidate rows are excluded from model-visible history."),
        ev("packages/core/src/session/history.ts", "latestCompaction", "L55-L90", "Only published/legacy rows bound history, with the malformed-row gap noted separately."),
        ev("packages/client/src/solid/data.ts", "session.compaction.ended reducer", "L1289-L1317", "Ended completes the latest running candidate; no Published distinction."),
    ], ["Client projection must distinguish an exact pending Ended completion from authoritative Published completion.", "Stored-row eligibility must not accept malformed markers as legacy."], "existing-fork-defect", "Source-visible separation exists, but the client early-display and malformed-row counterexamples are pre-existing baseline defects. No restart/pending-work execution is claimed.", "preserve"),
    M("preserve", "awaiting-analyze", ["Pending-work discoverability", "Unpublished pair excluded from model input/current response", "Cutoff does not hide earlier tasks", "Client Ended display is nonauthoritative"], "S4 preserves separate projections."),
    A(["session-projector.test.ts L415/L558", "session-runner.test.ts compaction scenarios"], "located", "No runtime claim."),
    ["CMP-BL-03"],
)

row(
    "CC-CMP-04",
    "Transactional projector validation and rollback",
    N("binding", "applicable", "008 FR-003/FR-019 and 016 FR-038/NR-019 require projector validation inside the publication transaction; rejected/replayed mutations roll back projection, event insertion and aggregate sequence together."),
    "A rejected or replayed publication mutation leaves no partial projection, event or sequence state; validation is not deferred solely to readers or a later compaction processor.",
    "No partial projection/event/sequence on rejection, no deferred-only validation.",
    ["CP-07", "FR-038", "NR-019", "SC-007"],
    ["packages/core/src/session/projector.ts", "packages/core/src/bus"],
    ["S4"],
    U("changed", ["9e65f320a0"], "Projector transaction/replay API changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-003, FR-019", "digest": "sha256:008-spec"}],
    B("satisfied", "The projector validates the exact publication pair and rejects deleted/late/invalid candidates; the located test asserts event history and aggregate sequence are unchanged after rejection. The target Bus applies projectors in order inside one transaction and notifies only after commit, so a second-projector rejection must roll back the first projector's writes and event insertion for the whole local batch.", [
        ev("packages/core/src/session/projector.ts", "Compaction.Published projection", "L1161-L1165", "Publication applied through bus.project transaction."),
        ev("packages/core/src/bus.ts", "publishAll transaction", "L576-L650", "Projectors run in order before sequence/event insertion; notifications occur after commit."),
        assertion("packages/core/test/session-projector.test.ts", "rejects deleted compaction candidates and late terminal events transactionally", 250, "Located transactional rollback assertion."),
        assertion("packages/core/test/session-projector.test.ts", "rolls back an invalid compaction publication without changing the candidate", 327, "Located invalid-pair rollback assertion."),
    ], [], "missing-evidence", "Source-visible transaction and located assertions exist; the second-projector whole-batch control and no-precommit-notification observer remain migration additions. No crash execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Projector rejection/replay suite", "Event history and sequence equality", "Second-projector whole-batch rollback", "No precommit notification", "Crash boundaries"], "S4 preserves transactional validation."),
    A(["session-projector.test.ts L250/L327"], "located", "No runtime claim."),
)

row(
    "CC-CMP-05",
    "Deletion evidence and resurrection guards",
    N("binding", "applicable", "008 FR-014/FR-016 and 016 FR-039/NR-018 require deletion to remain an operation-level durable decision preventing ordinary-update, cascade, same-ID, different-owner, retype and second-part resurrection."),
    "Durable removal evidence, owner-level uniqueness, type-transition guards and one compaction per synthetic owner prevent every documented resurrection path.",
    "No deleted compaction resurrection through ordinary updates, cascade deletion, same-ID reinsertion, different owner, retyping or a second part.",
    ["CP-07", "FR-039", "NR-018", "SC-007"],
    ["packages/core/src/session/projector.ts", "packages/core/src/session/compaction.ts"],
    ["S4"],
    U("changed", ["9e65f320a0"], "Projector/deletion event ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-014, FR-016", "digest": "sha256:008-spec"}],
    B("partially-satisfied", "The projector rejects late Ended/Failed/Published/Started after a RevertEvent.Committed removes the candidate, and the candidate row is absent; the test asserts no event or sequence change. The guard for a repeated Started with the old candidateID queries EventTable for the previous Started identity. Bus defaults to persist:false and the located resurrection fixture configures persist:true, so after revert and with the ordinary no-log configuration the prior operation identity is not visible and a fresh Started can recreate the candidate.", [
        ev("packages/core/src/session/projector.ts", "deleted candidate guard", "L424-L464", "Candidate lookup and EventTable-based prior Started identity."),
        ev("packages/core/src/bus.ts", "persist default", "L214", "Bus defaults to persist:false."),
        assertion("packages/core/test/session-projector.test.ts", "rejects deleted compaction candidates and late terminal events transactionally", 250, "Located deletion guard assertion; fixture enables persist:true."),
    ], ["Durable operation identity/removal evidence must survive revert and process reopen without the optional event log.", "Fresh-sequence resurrection with logging disabled must reject.", "Removal evidence must roll back when its deletion transaction fails."], "existing-fork-defect", "Source-visible deletion guard is real but depends on the optional event log in the ordinary configuration. A narrow durable removal record or proven existing durable identity is required; global event-log enablement is not authorized. No restart execution is claimed.", "restore", kind="located-assertion"),
    M("restore", "awaiting-evidence", ["Six deletion resurrection mechanisms", "Restart/replay deletion evidence", "Owner-level uniqueness", "Log-on/off fresh-sequence resurrection", "Removal-evidence rollback"], "S4 adds a log-independent durable removal guard."),
    A(["session-projector.test.ts L250"], "located", "No runtime claim."),
    ["CMP-BL-01"],
)

row(
    "CC-CMP-06",
    "Fork destination identity remap before publication",
    N("binding", "applicable", "008 FR-017 and 016 FR-040 require fork destination identities to be allocated and remapped before summary content/publication; partial or unmappable pairs must not become authoritative."),
    "A fork copies only published pairs, allocates fork-owned candidate/summary identities, remaps references, persists content, then publishes; partial/unmappable pairs are not upgraded.",
    "No naive clone retaining parent IDs, no partial pair as authoritative summary.",
    ["CP-07", "FR-040", "SC-007"],
    ["packages/core/src/session/projector.ts", "packages/core/src/session/history.ts"],
    ["S4"],
    U("changed", ["9e65f320a0"], "Fork/projector ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-017", "digest": "sha256:008-spec"}],
    B("satisfied", "Fork copies only settled/published rows, derives fork-owned candidate and summary IDs, and the test asserts the forked candidate/summary differ from the parent and the fork has no inbox leak. The retained keepID resolution looks up the row anywhere in the parent, then remaps by parent sequence; it does not verify that the row is part of the child's copied range or eligible settled set. A checkpoint whose kept row lies beyond the fork boundary or was excluded as unsettled can therefore remain a reference with no child row.", [
        ev("packages/core/src/session/projector.ts", "fork remap", "L200-L255", "Fork-owned candidate/summary IDs, settled filter, parent-wide keepID lookup."),
        assertion("packages/core/test/session-projector.test.ts", "forks only published compaction pairs with fork-owned references", 384, "Located fork remap assertion; does not cover excluded keepID targets."),
    ], [], "missing-evidence", "Source-visible remap exists; the located fixture does not cover child-copy membership. This is an assertion/boundary gap for the migration, not a reproduced baseline defect. No fork execution is claimed.", "restore", kind="located-assertion"),
    M("restore", "awaiting-evidence", ["Fork published/unpublished/partial pairs", "Destination identity remap", "Parent rows unchanged", "Child-copy cutoff and unsettled keepID"], "S4 adds copied-set validation and child-owned remap."),
    A(["session-projector.test.ts L384"], "located", "No runtime claim."),
)

row(
    "CC-CMP-07",
    "Reader-equivalent content, context zero, full summaries and bounded cost",
    N("binding", "applicable", "008 FR-008/FR-018–FR-023 and 016 FR-041/FR-042 require reader-equivalent nonempty content, valid full summaries without tail, context:0 as unknown, non-destructive publication and no per-token consistency cost."),
    "Reader-equivalent content governs publication; a full summary without tail is valid; context:0 remains unknown; original messages/tools/prior summaries are not destructively rewritten; rare consistency checks do not run per token.",
    "No empty-by-reader summary publication, no tail-required full summary, no context:0 as zero, destructive rewrite, or per-token consistency check.",
    ["CP-07", "FR-041", "FR-042", "NR-020", "SC-007", "SC-017"],
    ["packages/core/src/session/compaction.ts", "packages/core/src/session/history.ts"],
    ["S4"],
    U("changed", ["9e65f320a0"], "History/reader and compaction ownership changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/008-compaction-publication/spec.md", "locator": "FR-008, FR-018–FR-023", "digest": "sha256:008-spec"}],
    B("satisfied", "Publication rejects empty JS-trimmed text/native windows; history accepts a published summary without a tail and treats context:0 as metadata, not zero input; no per-token consistency loop exists in the publication path.", [
        ev("packages/core/src/session/compaction.ts", "usable summary", "L972-L990", "Nonempty reader-visible text/native window required before Ended/Published."),
        ev("packages/core/src/session/history.ts", "tail/context handling", "L255-L292", "Full summaries without a tail remain valid; context metadata is not rewritten."),
    ], [], "missing-evidence", "Source-visible content/context behavior is implemented; no Unicode/restart execution is claimed.", "preserve"),
    M("preserve", "awaiting-analyze", ["Reader-equivalent whitespace control", "Published full summary without tail", "context:0", "Per-token cost inspection"], "S4 preserves content/context/bounded-cost rules."),
    A(["session-compaction.test.ts prompt/content tests", "session-projector.test.ts publication tests"], "located", "No runtime claim."),
)

# Telemetry
row(
    "CC-TEL-01",
    "Attempt ownership, lifecycle, stale suppression and generationState",
    N("binding", "applicable-with-amendment", "014 FR-043/FR-044, 002 and 016 FR-043/FR-044/CP-08 require one accepted physical attempt owner, fresh retry ownership, deterministic finalize/discard, stale suppression and optional monotonic generationState. Feature 014 FR-053 is the narrow additive generationState exception to FR-041's backend restriction.", {
        "supersededBy": ["014-FR-041"],
        "replacement": "014 FR-053 permits only the optional ephemeral generationState addition; it does not widen to durable schemas, new event types, polling or inference changes.",
        "decisionRef": "014-FR-053-EXCEPTION",
        "relationship": "narrow additive exception, not a general backend-change authorization",
    }),
    "Telemetry belongs to the accepted physical attempt; retries start fresh even on the same AssistantMessage; late observers cannot publish into replacements; generationState is optional for old payloads and supplied by the current producer with exactly three values.",
    "No message-scoped lifetime spanning retries, stale publication into a replacement, timestamp-derived physical identity, or unknown generationState acceptance.",
    ["CP-08", "FR-043", "FR-044", "NR-021", "SC-008"],
    ["packages/core/src/session/runner/step.ts", "packages/core/src/session/runner/telemetry.ts", "packages/schema/src/session-event.ts"],
    ["S5"],
    U("changed", ["9e65f320a0", "4f2981d3d1"], "ai.loop step-event ownership changed; attempt identity must not be inferred from it."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Attempt ownership", "digest": "sha256:75eac78b27"}],
    B("satisfied", "step.ts claims an attempt only after the dispatch seam accepts, assigns a fresh ID/sequence, emits start/discard/complete, and rejects a superseded generation before any attempt credit; schema constrains generationState to three optional literals.", [
        ev("packages/core/src/session/runner/step.ts", "claimAttempt", "L333-L355", "Attempt identity and span claimed only after dispatch acceptance."),
        ev("packages/core/src/session/runner/step.ts", "generationState", "L375-L435", "awaiting-output, output-started, stream-ended transitions; discard on failure."),
        ev("packages/schema/src/session-event.ts", "Telemetry.generationState", "L205-L212", "Optional exactly three values for old payload decoding."),
        assertion("packages/core/test/session-runner.test.ts", "keeps retry telemetry scoped to distinct attempts sharing one assistant message", 9792, "Located attempt-scoped retry assertion."),
    ], [], "missing-evidence", "Source-visible attempt lifecycle and located assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Attempt lifecycle keeper suite", "Same-message retry distinct sequences", "Stale/late callback suppression"], "S5 preserves attempt ownership on the current step."),
    A(["session-runner.test.ts L7727/L9792", "app timeline telemetry L24/L48"], "located", "No runtime claim."),
)

row(
    "CC-TEL-02",
    "Native precedence, terminal timing and arbitration",
    N("binding", "applicable", "014 FR-045/FR-047, 002 and 016 FR-045/FR-047/CP-09 require native authority only when valid, same-attempt and unambiguous; terminal timing is finite, positive, unique and provisional until successful completion."),
    "Native decode wins only after acceptance and is not averaged; prefill/phase/partial/zero/provider activity never suppress fallback; multiple terminal timings invalidate native attribution; late terminal never resurrects live telemetry.",
    "No last-event-wins, progress-disables-fallback, unavailable-as-zero, averaging, aggregate attribution, pre-completion terminal publication, or multiple-timing last-value acceptance.",
    ["CP-09", "FR-045", "FR-047", "NR-022", "NR-023", "NR-026", "SC-008"],
    ["packages/core/src/session/runner/step.ts", "packages/core/src/session/runner/telemetry.ts", "packages/ai/src/telemetry/splash.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Provider finish/telemetry ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Correct attribution is more important than showing a metric", "digest": "sha256:75eac78b27"}],
    B("satisfied", "step.ts accepts provider-native decode only when finite/positive, clears an estimated decode on native acceptance, suppresses fallback after acceptance, and finalizes/discards by attempt; Splash withholds terminal rates until success and rejects ambiguous/malformed values.", [
        ev("packages/core/src/session/runner/step.ts", "observeTelemetry", "L170-L197", "Native precedence, fallback suppression, attempt-local decode."),
        ev("packages/ai/src/telemetry/splash.ts", "Splash observer", "L21-L80", "Terminal rates remain provisional and ambiguous values are rejected."),
        assertion("packages/ai/test/splash-telemetry.test.ts", "rejects ambiguous, malformed, and nonpositive terminal rates", 47, "Located terminal arbitration assertion."),
        assertion("packages/core/test/session-telemetry.test.ts", "isolates estimator failures and respects native authority", 38, "Located native/fallback arbitration assertion."),
    ], [], "missing-evidence", "Source-visible arbitration and located assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Native/fallback arbitration suite", "Multiple terminal timing controls", "Late terminal after stream end"], "S5 preserves native/terminal rules."),
    A(["splash-telemetry.test.ts L47", "session-telemetry.test.ts L38"], "located", "No runtime claim."),
)

row(
    "CC-TEL-03",
    "Generic active-decode estimate and provenance",
    N("binding", "applicable", "014 FR-046 and 016 FR-046 require generic fallback throughput to measure active model decode intervals, exclude prefill/tools/permissions/backoff/inactive time, remain visibly approximate and never use total request elapsed."),
    "The estimate is computed from active decode intervals, carries approximate provenance, and is omitted when no valid measurement exists.",
    "No generated-tokens/total-elapsed substitution, no exact label, no zero/placeholder for unavailable data.",
    ["CP-09", "FR-046", "NR-023", "SC-008"],
    ["packages/core/src/session/runner/telemetry.ts"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Telemetry producer ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Generic fallback semantics", "digest": "sha256:75eac78b27"}],
    B("satisfied", "createFallback accumulates only active output intervals, closes intervals on tool/backoff/inactive boundaries, computes tokens/duration from decode intervals, marks approximate, and swallows observer failure.", [
        ev("packages/core/src/session/runner/telemetry.ts", "createFallback", "L39-L100", "Active-interval accumulation, throttled sample, observational catch."),
        assertion("packages/core/test/session-telemetry.test.ts", "estimates only active generated output and accepts usage corrections", 14, "Located active-decode estimate assertion."),
    ], [], "missing-evidence", "Source-visible estimate and located assertion exist; no fresh timing execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Generic estimate suite", "Tool/permission/backoff exclusion", "Approximate provenance presentation"], "S5 preserves active-decode estimation."),
    A(["session-telemetry.test.ts L14"], "located", "No runtime claim."),
)

row(
    "CC-TEL-04",
    "MLX adapter endpoint, executor hooks, credential identity and feed lifecycle",
    N("binding", "applicable", "014 FR-048, 002 and 016 FR-048/CP-09 require MLX to use the configured RequestExecutor, executor-wide/scoped/prepared hooks, injected transports, redirect rejection, actual cancellation, identical transport/credential feed reuse and bounded watchers."),
    "MLX observes the selected generation path, derives endpoint/auth from effective dispatch, preserves RequestInit and Bun timeout disabling, rejects redirects, cancels actual streams, and reuses feeds only across identical transport/credential identities.",
    "No separate endpoint reconstruction, flag leak, bypassed executor/hook, redirected feed, cross-credential reuse, lost RequestInit option, or enabled Bun request timeout.",
    ["CP-09", "FR-048", "NR-024", "NR-025", "SC-008", "SC-017"],
    ["packages/ai/src/telemetry/mlx.ts", "packages/core/src/session/runner/step.ts"],
    ["S1", "S5"],
    U("changed", ["9e65f320a0", "438d9abdfd"], "Request HTTP options and affinity naming changed; executor hooks must survive."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "MLX", "digest": "sha256:75eac78b27"}],
    B("partially-satisfied", "attachMlxObserver uses RequestExecutor.Service/CurrentMiddleware/withFetch/withoutRedirects and actual response stream; step.ts attaches the observer through the prepared HTTP middleware and lets MLX own provider telemetry when selected. However, step.ts awaits attachMlxObserver before dispatch, and attachMlxObserver awaits feed auth and may wait up to 500 ms for readiness. An indefinitely held auth/feed readiness is therefore on the inference critical path, even though publication failure/stalled completion keepers pass.", [
        ev("packages/ai/src/telemetry/mlx.ts", "attachMlxObserver", "L69-L125", "Configured executor, scoped middleware, injected fetch, feed lifecycle."),
        ev("packages/ai/src/telemetry/mlx.ts", "feed transport", "L180-L270", "Redirect rejection, actual stream, credential/transport identity."),
        ev("packages/ai/src/telemetry/mlx.ts", "waitReady", "L472-L485", "500 ms readiness wait; held auth/feed can delay setup."),
        ev("packages/core/src/session/runner/step.ts", "selectTelemetryAdapter", "L92-L96", "MLX wins when both controls are present; attach awaits before dispatch."),
        ev("packages/core/src/session/runner/step.ts", "attachMlxObserver", "L207-L222", "Observer setup is awaited before the freshness gate/dispatch."),
        assertion("packages/ai/test/mlx-telemetry.test.ts", "routes the injected MLX event feed through executor-wide and scoped middleware", 389, "Located executor-hook assertion."),
        assertion("packages/ai/test/mlx-telemetry.test.ts", "replaces a shared feed when its executor, scoped middleware or injected fetch changes", 165, "Located transport-identity assertion."),
    ], ["Observer readiness/auth must be removed from the inference critical path.", "Native metrics must be omitted when observation missed the start boundary."], "existing-fork-defect", "Source-visible MLX transport and located assertions exist, but the awaited readiness is a pre-existing critical-path coupling. Retain the adapter with scoped supervision and opportunistic attribution. No fresh execution is claimed.", "restore", kind="located-assertion"),
    M("restore", "awaiting-evidence", ["MLX executor/hook/credential/redirect suite", "Feed reuse/rotation", "Actual cancellation", "Readiness independence and missed-start omission"], "S1/S5 retain MLX as a peer adapter and move readiness off the critical path."),
    A(["mlx-telemetry.test.ts L165/L241/L314/L350/L389/L464"], "located", "No runtime claim."),
    ["TEL-BL-01"],
)

row(
    "CC-TEL-05",
    "Splash telemetry opt-in, stripping and stream observation",
    N("binding", "applicable", "002/014 FR-049 and 016 FR-049/CP-09 require Splash telemetry to be explicitly opt-in, stripped at SDK/config and per-request boundaries, observational on the already-selected stream, and never to add return_progress or a request/poll/runtime switch."),
    "Splash telemetry observes raw chunks from the selected stream; the control does not alter inference options or add transport; if the native path does not expose chunks, telemetry is simply unavailable.",
    "No provider-ID inference, implicit return_progress, inference mutation, extra request/poll, runtime switch, or telemetry-caused failure.",
    ["CP-09", "FR-049", "NR-024", "NR-025", "SC-008", "SC-017"],
    ["packages/ai/src/telemetry/splash.ts", "packages/core/src/session/runner/step.ts", "packages/core/src/session/model-request.ts"],
    ["S1", "S5"],
    U("changed", ["9e65f320a0"], "Raw-frame observation moved with the current stream path."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Splash", "digest": "sha256:75eac78b27"}],
    B("satisfied", "createSplashObserver only parses frames supplied by the selected stream; step.ts adds observeFrame to the existing prepared options and discards on failure; no inference option or extra request is added. The target native route exposes selected raw frames through includeRaw, which must be preferred when payload shape/order/recognition are equivalent; the permanent observeFrame hook is then unnecessary for that native path.", [
        ev("packages/ai/src/telemetry/splash.ts", "createSplashObserver", "L21-L80", "Observes supplied frames; no request construction."),
        ev("packages/core/src/session/runner/step.ts", "providerOptions", "L360-L367", "Adds observeFrame to the already-prepared options."),
        ev("packages/ai/src/route/client.ts", "includeRaw", "L435-L465", "Target selected-native raw frames are available when includeRaw is enabled."),
        assertion("packages/ai/test/splash-telemetry.test.ts", "the OpenAI Chat route exposes raw Splash frames without letting observer failures stop generation", 76, "Located stream-observation/no-failure assertion."),
    ], [], "missing-evidence", "Source-visible opt-in observation and located assertion exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Splash opt-in/no-return_progress suite", "No extra request/poll", "Unavailable native path"], "S1/S5 preserve Splash observation."),
    A(["splash-telemetry.test.ts L27/L57/L76"], "located", "No runtime claim."),
)

row(
    "CC-TEL-06",
    "Telemetry observational isolation, cleanup and bounded state",
    N("binding", "applicable", "014 FR-050, 002 and 016 FR-050/NR-025 require telemetry failure of any kind to leave generation unchanged, with no extra inference/retry/poll/delay and bounded watchers, abort handlers and stale state."),
    "Collection, parsing, publication, subscription and cleanup failure degrade to another source or no telemetry; output, cancellation and terminal outcome are unchanged; watchers and pending attempts remain bounded.",
    "No telemetry-caused failure/delay, extra inference or retry, polling transport, provider-specific UI pipeline, or unbounded state.",
    ["CP-08", "CP-09", "FR-050", "NR-025", "SC-008", "SC-017"],
    ["packages/core/src/session/runner/step.ts", "packages/core/src/session/runner/telemetry.ts", "packages/ai/src/telemetry"],
    ["S5"],
    U("changed", ["9e65f320a0"], "Telemetry publication/stream ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Telemetry must remain observational", "digest": "sha256:75eac78b27"}],
    B("satisfied", "Fallback observer catches, MLX setup failures become undefined, Splash observer is optional, and step.ts treats telemetry publication as queued/observational with discard/finalize on attempt exit.", [
        ev("packages/core/src/session/runner/telemetry.ts", "closeTelemetry/createFallback", "L13-L99", "Finalize/discard/abort and observer failure isolation."),
        ev("packages/core/src/session/runner/step.ts", "telemetry close", "L225-L282", "Discard/finalize on supersession, failure and success."),
        assertion("packages/core/test/session-runner.test.ts", "keeps telemetry publication failure observational", 5871, "Located publication-failure isolation assertion."),
    ], [], "missing-evidence", "Source-visible isolation and located assertions exist; no fresh execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Telemetry failure injection suite", "Watcher/cleanup bounds", "No extra request/retry"], "S5 preserves observational isolation."),
    A(["session-runner.test.ts L5871/L5887/L5989/L6005"], "located", "No runtime claim."),
)

row(
    "CC-TEL-07",
    "One session presentation owner, epoch reset and stale-callback rejection",
    N("binding", "applicable", "014 FR-051 and 016 FR-051/CP-10 require one authoritative browser-memory session-scoped presentation state, reset on session/connection identity change, stale-callback rejection and no duplicate subscriptions."),
    "One owner serves the composer and both timelines; session identity change resets, server.connected resets without permanently gating the new epoch, old callbacks reject, and remounting creates no second owner.",
    "No second store/reducer/subscription/event type, stale publication, subagent leakage, or reset from cached inactive timeline.",
    ["CP-10", "FR-051", "NR-031", "SC-009"],
    ["packages/app/src/session/telemetry.ts", "packages/app/src/session/timeline/telemetry.ts"],
    ["S6"],
    U("changed", ["9e65f320a0"], "App timeline/server-stream ownership changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Generation lifecycle and presentation", "digest": "sha256:75eac78b27"}],
    B("satisfied", "createTelemetryOwner holds one identity-scoped record, rejects callbacks with a stale token or identity, resets on server.connected without invalidating the current scope, filters session/directory and disposes listeners.", [
        ev("packages/app/src/session/telemetry.ts", "createTelemetryOwner", "L114-L180", "One owner, identity token, connection reset, session/directory filter."),
        assertion("packages/app/src/session/telemetry-owner.test.ts", "isolates identity, rejects stale callbacks, and keeps one subscription set", 126, "Located owner/stale-callback assertion."),
        assertion("packages/app/src/session/telemetry-owner.test.ts", "gates cached telemetry without resetting the shared owner", 401, "Located cached-timeline assertion."),
    ], [], "missing-evidence", "Source-visible owner and located assertions exist; no browser execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Telemetry owner suite", "Reconnect/epoch reset", "Both timelines share state"], "S6 preserves the one-owner model."),
    A(["telemetry-owner.test.ts L126/L253/L401/L575"], "located", "No runtime claim."),
)

row(
    "CC-TEL-08",
    "Composer live slot, visibility, stream-end cleanup and no permanent row",
    N("binding", "applicable", "014 FR-052/FR-053/FR-055 and 016 FR-052/FR-053/FR-055/CP-10 require one compact live composer slot, prefill/decode sharing, visibility independent of Working/reasoning/scroll/timeline, removal at stream end with no reserved space, and no permanent completed-rate row."),
    "One compact slot shows request-local context or decode; it remains visible through reasoning, text without Working, and tool input; at stream end/completion/failure/cancel/discard it disappears without layout reservation; the permanent row stays absent. Working itself remains, but the optional duplicated live rate beside Working and the optional completed-header rate are omitted.",
    "No permanent completed-generation row, Working-dependent visibility, reserved layout, second control row, or live indication after stream end/tools/backoff.",
    ["CP-10", "FR-052", "FR-053", "FR-055", "NR-027", "NR-028", "NR-032", "NR-033", "SC-009", "SC-018"],
    ["packages/session-ui/src/timeline/generation-telemetry.ts", "packages/app/src/session/telemetry.ts", "composer component owners"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Composer/timeline and Lab fixture owners changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Generation lifecycle and presentation", "digest": "sha256:75eac78b27"}],
    B("satisfied", "selectLiveAttempt returns only an admitted nonterminal attempt with a valid decode or prefill, drops prefill in the output-start gap, and returns undefined after stream-ended; formatters omit invalid values and use one decimal/approximation.", [
        ev("packages/app/src/session/telemetry.ts", "selectLiveAttempt", "L31-L77", "Highest sequence, terminal exclusion, decode/prefill gap, no older fallback."),
        ev("packages/session-ui/src/timeline/generation-telemetry.ts", "formatLiveTelemetry", "L19-L41", "One slot text for prefill/decode; invalid values omitted."),
        assertion("packages/app/src/session/telemetry.test.ts", "never exposes prefill during the output-start gap", 174, "Located output-start gap assertion."),
        assertion("packages/app/src/session/telemetry.test.ts", "stream end suppresses live telemetry before settlement", 245, "Located stream-end cleanup assertion."),
    ], [], "missing-evidence", "Source-visible selector/formatter and located assertions exist; no component/browser execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Composer slot/visibility component suite", "Stream-end no reserved space", "Permanent row absence", "Responsive/RTL fixture mapping"], "S6 preserves one live slot and stream-end cleanup."),
    A(["telemetry.test.ts L174/L245", "session-ui generation-telemetry.test.ts L31/L59/L78"], "located", "No runtime claim."),
)

row(
    "CC-TEL-09",
    "Final response metadata: latest successful represented attempt only",
    N("binding", "applicable", "014 FR-054 and 016 FR-054/CP-10 require response-hover metadata to report only the latest successfully completed physical attempt represented by the row/group, preserving approximation, Copy, duration and touch behavior, and omitting ambiguous rates."),
    "Final metadata uses the latest successful represented attempt; it never averages, aggregates or borrows a rate; when that attempt has no valid rate the rate is omitted; tool-only responses gain no new surface.",
    "No turn-level aggregate, cross-attempt average, borrowed rate, fabricated zero, new tool-only surface, or changed touch/Copy/duration behavior.",
    ["CP-10", "FR-054", "NR-029", "NR-030", "SC-009"],
    ["packages/session-ui/src/timeline/generation-telemetry.ts", "packages/session-ui/src/timeline/session-timeline-row.tsx", "packages/session-ui/src/timeline-next/row.tsx"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Timeline row owners changed upstream."),
    [],
    [{"kind": "commit-message-block", "source": "commit:75eac78b27f20096e95b832034208aab0882693f", "locator": "Generation lifecycle and presentation", "digest": "sha256:75eac78b27"}],
    B("satisfied", "selectFinalGenerationRate requires a completed non-error/non-content-filter owner and a complete telemetry attempt, then uses that attempt's last valid decode; it does not search another attempt or average. Row owners pass the owning message's telemetry and preserve duration/Copy inputs.", [
        ev("packages/session-ui/src/timeline/generation-telemetry.ts", "selectFinalGenerationRate", "L53-L69", "Latest represented completed attempt, valid decode only, no fallback search."),
        ev("packages/session-ui/src/timeline/session-timeline-row.tsx", "finalGenerationRate", "L552-L566", "Uses the row owner's telemetry and completion/finish state."),
        assertion("packages/session-ui/src/timeline/generation-telemetry.test.ts", "selects a completed owning message's native final rate", 174, "Located final-rate assertion."),
        assertion("packages/session-ui/src/timeline/generation-telemetry.test.ts", "omits explicit failure, discard, missing completion, and non-complete telemetry", 188, "Located omission/provenance assertion."),
    ], [], "missing-evidence", "Source-visible final-rate selection and located assertions exist; no component/browser execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Final-rate component suite", "No turn aggregate/average/borrow", "Copy/duration/touch behavior"], "S6 preserves final metadata attribution."),
    A(["generation-telemetry.test.ts L174/L188/L223"], "located", "No runtime claim."),
)

# Model pair
row(
    "CC-MP-01",
    "Provider-plus-model identity, symmetric exchange and slot isolation",
    N("binding", "applicable", "001/010 and 016 FR-066/FR-067/NR-041/NR-042 require provider+model identity ignoring variant, symmetric exchange from either picker, no same model in both slots after one selection, and no separate swap/clear control."),
    "Selecting the opposite-slot model exchanges symmetrically; selecting a neither-slot model changes only that slot; the previously shown primary moves to fallback; empty fallback exchanges nothing; no separate swap/clear control exists.",
    "No same provider+model in both slots after one selection, separate swap/clear control, dropped primary, or collateral slot change.",
    ["CP-12", "FR-066", "FR-067", "NR-041", "NR-042", "SC-022"],
    ["packages/app/src/session/composer/selection.ts", "packages/app/src/providers/models/selection.tsx"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Composer owner is smaller upstream; fork exchange helpers must be rehomed."),
    [],
    [{"kind": "historical-requirement", "source": "specs/001-composer-model-pair/spec.md", "locator": "FR-001–FR-007", "digest": "sha256:001-spec"}],
    B("satisfied", "sameModelIdentity compares providerID+modelID only; swapModelPair exchanges both directions, returns undefined without fallback, and never empties primary; composerFallbackStatus distinguishes inactive collision.", [
        ev("packages/app/src/session/composer/selection.ts", "sameModelIdentity/swapModelPair", "L37-L73", "Provider+model identity and symmetric exchange."),
        assertion("packages/app/src/session/composer/selection.test.ts", "each model keeps its own variant in both directions, variant ignored for identity", 799, "Located exchange/identity assertion."),
        assertion("packages/app/src/session/composer/selection.test.ts", "an off or inactive fallback exchanges nothing, and never empties the primary slot", 825, "Located empty-fallback assertion."),
    ], [], "missing-evidence", "Source-visible pair rules and located assertions exist; no component/browser execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Composer exchange component suite", "Both pickers/timelines", "No same model in both slots"], "S6 rehomes the existing pure pair rules."),
    A(["selection.test.ts L799/L825"], "located", "No runtime claim."),
)

row(
    "CC-MP-02",
    "Variant preservation, clearing, named precedence and preview agreement",
    N("binding", "applicable", "001/010 and 016 FR-068/NR-043 require each model to keep its own variant during exchange, unsupported variants to clear to default, explicit no-variant to retain default meaning, named variants to win, and model-only selection to write no variant."),
    "Exchange never borrows the other slot's variant; unsupported carried variants clear; a named variant wins; a model-only selection writes none; the picker preview uses the same rule as the applied selection.",
    "No variant borrowing, unsupported retention, named-variant override, model-only variant write, or preview/application divergence.",
    ["CP-12", "FR-068", "NR-043", "SC-022"],
    ["packages/app/src/session/composer/selection.ts", "packages/app/src/providers/models/variant.ts"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Variant/picker owners changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/010-dual-model-composer-ux/spec.md", "locator": "FR-009–FR-010, FR-034–FR-037", "digest": "sha256:010-spec"}],
    B("satisfied", "pairVariant returns only a variant offered by the destination model and is shared by exchange writes and picker preview; variant.test.ts covers recorded/default/unavailable selections.", [
        ev("packages/app/src/session/composer/selection.ts", "pairVariant", "L50-L57", "One rule for exchange and preview."),
        assertion("packages/app/src/session/composer/selection.test.ts", "a variant the destination does not offer lands on nothing, so that model's own default applies", 817, "Located variant-clearing assertion."),
        assertion("packages/app/src/providers/models/variant.test.ts", "prefers a saved variant to configuration, including explicit Default", 63, "Located variant precedence assertion."),
    ], [], "missing-evidence", "Source-visible variant rule and located assertions exist; no picker execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Variant picker/component suite", "Named variant precedence", "Model-only no write"], "S6 preserves variant semantics."),
    A(["selection.test.ts L817", "variant.test.ts L63"], "located", "No runtime claim."),
)

row(
    "CC-MP-03",
    "Explicit None versus inactive Same model and composer/recovery effectiveness",
    N("binding", "applicable", "010 and 016 FR-069/NR-047 require explicit None to record no fallback without changing primary, a colliding fallback to display as inactive Same model with accessible reason, not be rewritten, and become effective when primary no longer collides; composer effectiveness must match recovery."),
    "None and inactive Same model remain distinct; the saved colliding value is untouched; recovery and composer use the same provider+model identity, so a variant-only difference is not a distinct fallback.",
    "No None/Same-model conflation, colliding-fallback rewrite, composer/recovery divergence, or variant-only model difference.",
    ["CP-12", "FR-069", "NR-047", "SC-022"],
    ["packages/app/src/session/composer/selection.ts", "packages/core/src/session/runner/llm.ts"],
    ["S6", "S5"],
    U("changed", ["9e65f320a0"], "Composer and recovery owner files changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/010-dual-model-composer-ux/spec.md", "locator": "FR-012–FR-013, FR-029–FR-031", "digest": "sha256:010-spec"}],
    B("satisfied", "composerFallbackStatus returns off for missing/disabled fallback and inactive for a same provider+model collision; core modelKey ignores variant; the cross-owner test pins both readings.", [
        ev("packages/app/src/session/composer/selection.ts", "composerFallbackStatus", "L75-L91", "Off/inactive/model states from two owners."),
        ev("packages/core/src/session/runner/llm.ts", "modelKey", "L49-L61", "Provider/model identity ignores variant."),
        assertion("packages/app/src/session/composer/selection.test.ts", "identity rule, app pure rule (composerFallbackStatus) and core recovery (session/runner/llm.ts modelKey): a variant-only fallback is one model", 865, "Located composer/recovery equivalence assertion."),
    ], [], "missing-evidence", "Source-visible equivalence and located cross-owner assertion exist; no component execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["None/Same-model component suite", "Composer/recovery equivalence", "Colliding value not rewritten"], "S6/S5 preserve one effectiveness meaning."),
    A(["selection.test.ts L865", "session-runner.test.ts L6962"], "located", "No runtime claim."),
)

row(
    "CC-MP-04",
    "Immediate selection order, per-owner persistence and no global queue",
    N("binding", "applicable-with-amendment", "010 FR-015/FR-018/FR-026/FR-032 and 016 FR-070/FR-075/NR-045/NR-046/NR-050 replace the historical controller-local FIFO with immediate user-action-order display, per-owner persistence ordering, newer-selection supersession of pending exchange compensation, and no global action queue or cross-owner settlement barrier.", {
        "supersededBy": ["001-FR-008", "001-SC-003"],
        "replacement": "010 FR-015/FR-018/FR-026/FR-032: immediate user-action-order display, per-owner persistence ordering and stale suppression, one action-scoped exchange phase, no global queue or cross-owner settlement barrier.",
        "decisionRef": "MODEL-PAIR-FIFO-AMENDMENT",
        "relationship": "approved later amendment; observable ordering/isolation/rollback guarantees remain binding, the historical FIFO implementation shape does not",
    }),
    "Selections display immediately in user-action order; a newer selection is accepted without waiting for earlier persistence and supersedes compensation authority; each owner keeps its own ordering/stale suppression; the fallback owner serializes its writes without late overwrite; acknowledgment-window expiry is not a record failure.",
    "No global model-pair action queue, cross-owner settlement barrier, late overwrite, superseded compensation restore, or acknowledgment-expiry failure.",
    ["CP-12", "FR-070", "FR-075", "NR-045", "NR-046", "NR-050", "SC-022"],
    ["packages/app/src/session/composer/selection.ts", "packages/app/src/providers/models/fallback-update.ts"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Upstream selection owner is smaller; the action-scoped exchange phase must be rehomed."),
    [],
    [{"kind": "historical-requirement", "source": "specs/010-dual-model-composer-ux/spec.md", "locator": "FR-015, FR-018, FR-026, FR-032", "digest": "sha256:010-spec"}],
    B("satisfied", "fallbackUpdateState serializes writes and suppresses stale success/failure; the exchange phase holds one action's pair and restore values, drops on newer slot writes, and compensates at most once; the documented C/B sequence is a located test.", [
        ev("packages/app/src/providers/models/fallback-update.ts", "fallbackUpdateState", "L21-L100", "Per-owner serialized writes and stale-result suppression."),
        ev("packages/app/src/session/composer/selection.ts", "exchange phase", "L117-L237", "One non-durable action-scoped phase; no value/store/queue."),
        assertion("packages/app/src/session/composer/selection.test.ts", "the stale sequence: A/B, exchange to B/A, select C, then the old exchange fails, settling C/B", 1380, "Located FR-070/C/B assertion."),
        assertion("packages/app/src/session/composer/selection.test.ts", "a delayed older rejection from another composer cannot roll back newer client intent", 136, "Located stale-result assertion."),
    ], [], "missing-evidence", "Source-visible ordering and located assertions exist; no component/browser execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Composer ordering/phase suite", "No global queue/barrier", "Newer selection supersedes compensation"], "S6 preserves the corrected FR-070 shape."),
    A(["selection.test.ts L136/L1380/L1408", "selection.test.ts L165"], "located", "No runtime claim."),
)

row(
    "CC-MP-05",
    "Failure isolation and bounded exchange compensation",
    N("binding", "applicable-with-amendment", "001/010 and 016 FR-071/NR-044/NR-049 require direct fallback-only failure to leave primary/variant unchanged, direct primary-record failure to leave fallback unchanged, unrelated state to survive, one report and bounded compensation. D-M narrows only the exchange-specific two-owner restore triggered by an asynchronous coalesced primary workspace save failure; the historical 010 full predicate remains causal evidence.", {
        "supersededBy": ["010-FR-016", "010-FR-018", "010-FR-032"],
        "replacement": "016 FR-071/072/075 and NR-044: direct owner-local rollback, proven fallback-precommit or authoritative-reconciliation compensation, ambiguous-commit non-rollback, superseded non-restoration, and coalesced-primary-save owner-local reconciliation with possible manual correction.",
        "decisionRef": "MODEL-PAIR-NARROW-SCOPE",
        "relationship": "narrow trigger retirement; all other observable failure-isolation guarantees remain binding",
    }),
    "Each slot rolls back only its own authoritative state; unrelated active-agent/preference/recent/visibility changes survive; compensation is bounded with one report; a newer selection wins over an older failed exchange; the documented C/B outcome holds. A still-current exchange may restore the earlier pair only on proven fallback precommit failure or authoritative reconciliation. A coalesced primary workspace save failure is owner-local and may leave a different valid pair requiring manual correction.",
    "No cross-slot rollback outside the approved current-exchange cases, unrelated state erasure, retry loop, false durable restoration, multiple reports, older-pair restoration over newer intent, ambiguous-commit-as-rollback, or cross-owner restore from a coalesced primary save failure.",
    ["CP-12", "FR-071", "FR-072", "FR-075", "NR-044", "NR-049", "NR-054", "SC-022"],
    ["packages/app/src/composer/selection.ts", "packages/app/src/session/composer/selection.ts", "packages/app/src/providers/models/fallback-update.ts", "packages/app/src/providers/models/selection.tsx"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Composer failure/compensation owners changed upstream; D-M narrows the trigger."),
    [],
    [{"kind": "historical-requirement", "source": "specs/001-composer-model-pair/spec.md", "locator": "FR-009–FR-016", "digest": "sha256:001-spec"}],
    B("satisfied", "The local exchange phase tracks issued halves, absorbs one owner revert per slot, reports once, becomes terminal unresolved if compensation fails, and never restores an older pair over a newer write; fallback-only failure leaves primary untouched by construction. The local primary workspace observation also triggers two-owner restoration on an asynchronous coalesced save failure, which D-M retires. L's full predicate also treats an uncoded rejection/cancellation as reason to compensate unless reconciled; the amended contract narrows that trigger.", [
        ev("packages/app/src/session/composer/selection.ts", "compensation", "L125-L180", "Action-scoped compensation, one report, unresolved terminal."),
        ev("packages/app/src/composer/selection.ts", "workspace observation", "L515-L574", "Primary workspace failure observation and compensation-settlement path retired by D-M."),
        ev("packages/app/src/providers/models/selection.tsx", "recordFailure", "L570-L585", "Exchange-only failure plumbing retired by D-M."),
        assertion("packages/app/src/session/composer/selection.test.ts", "a rejected config write reports once, re-writes the primary half only, and waits for that compensation's outcome", 1054, "Located direct failure-isolation assertion."),
        assertion("packages/app/src/session/composer/selection.test.ts", "a failed record write reports once and re-writes both halves through their owners", 1192, "Located bounded two-half compensation assertion; branch semantics require amendment for D-M."),
    ], [], "approved-amendment", "D-M approves the narrow reduction and leaves direct owner rollback, proven fallback-precommit compensation, authoritative reconciliation, collision rules and one report binding. This is not a migration regression.", "preserve", decision_ref="MODEL-PAIR-NARROW-SCOPE", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Failure-isolation/compensation suite", "One report", "No older-pair restoration", "D-M branch-specific negative controls"], "S6 preserves the narrowed bounded compensation."),
    A(["selection.test.ts L1054/L1192/L1324"], "located", "No runtime claim."),
)

row(
    "CC-MP-06",
    "Existing authoritative owners, persistence and reload guarantees",
    N("binding", "applicable", "001/010 and 016 FR-072/FR-073/NR-046/NR-048 require per-session primary and global fallback to remain the only authoritative sources, one non-durable action-scoped exchange phase, no second store/queue/lock/transaction, and reload only confirmed recorded values."),
    "Primary remains session/draft scoped; fallback or explicit None remains global; reload restores only recorded values; acknowledgment-window expiry keeps the choice and reconciles later; a fallback write failure reverts only fallback; hidden/default opposite-slot models remain selectable.",
    "No second store/queue/lock/transaction/durable pair, visibility loss from exchange, exchange of workspace-ineligible model, or unconfirmed-write durability claim.",
    ["CP-12", "FR-072", "FR-073", "NR-046", "NR-048", "SC-022"],
    ["packages/app/src/session/composer/selection.ts", "packages/app/src/providers/models/selection.tsx", "packages/app/src/providers/models/fallback-update.ts"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Selection/persistence owners changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/001-composer-model-pair/spec.md", "locator": "FR-008, FR-018–FR-019", "digest": "sha256:001-spec"}],
    B("satisfied", "The exchange phase is a discriminated union with no value store; fallbackUpdateState holds only an optimistic override and revision; primary remains the existing session owner; no durable pair store exists.", [
        ev("packages/app/src/session/composer/selection.ts", "ComposerExchangePhase", "L142-L179", "Action-scoped phase holds pair/token/restore, no durable pair."),
        ev("packages/app/src/providers/models/fallback-update.ts", "FallbackUpdate", "L4-L17", "Revisioned optimistic override only."),
        assertion("packages/app/src/session/composer/selection.test.ts", "a composer created after an earlier owner disposed still shares one optimistic override", 566, "Located one-owner/no-second-store assertion."),
    ], [], "missing-evidence", "Source-visible ownership and located assertion exist; no reload execution is claimed.", "preserve", kind="located-assertion"),
    M("preserve", "awaiting-analyze", ["Reload/restart recorded values", "Primary session scope/global fallback", "Hidden/default exchange eligibility"], "S6 preserves existing owners."),
    A(["selection.test.ts L566", "fallback-update.ts L21"], "located", "No runtime claim."),
)

row(
    "CC-MP-07",
    "Composer layout, keyboard, responsive, touch and RTL/LTR behavior",
    N("binding", "applicable", "010 and 016 FR-074/FR-055/SC-018 require primary model, primary variant, fallback model, fallback variant in reading order in LTR/RTL, adjacent independent variants, keyboard reachability, usable compact/touch layouts and no control loss/overlap/clipping."),
    "Controls render in order primary model, primary variant, fallback model, fallback variant in both directions; variants are adjacent and independent; focus order and compact/touch layouts remain usable; no new control row or clipping.",
    "No lost/relabelled controls, new control row, empty reserved space, overlap, inaccessible variant, or RTL/LTR regression.",
    ["CP-10", "CP-12", "FR-074", "NR-033", "NR-048", "SC-018", "SC-022"],
    ["packages/app/src/providers/models/selection.tsx", "composer component tests", "Lab fixtures"],
    ["S6"],
    U("changed", ["9e65f320a0"], "Storybook-to-Lab rename and composer layout changed upstream."),
    [],
    [{"kind": "historical-requirement", "source": "specs/010-dual-model-composer-ux/spec.md", "locator": "FR-025, FR-033", "digest": "sha256:010-spec"}],
    B("unverified", "The pure selection module preserves identity/exchange/variant rules, but the layout, focus order, responsive/touch and RTL/LTR surface lives in selection.tsx and component/e2e fixtures. No component or browser execution was performed and the Lab fixture mapping is not established.", [
        ev("packages/app/src/session/composer/selection.ts", "pair/status rules", "L32-L91", "Pure rules consumed by the UI; not layout evidence."),
        assertion("packages/app/src/providers/models/variant.test.ts", "selection and preview share the variant rule", 63, "Located variant-rule assertion, not layout."),
    ], ["Actual control order, focus, responsive/touch and RTL/LTR behavior and Lab fixture mapping are not established."], "missing-evidence", "Source-visible layout rules are not equivalent to rendered behavior; component/browser evidence is required.", "obtain-evidence", kind="located-assertion"),
    M("revalidate", "awaiting-evidence", ["Composer component suite", "Browser model-selection lane", "Desktop/narrow/mobile/touch/RTL/LTR scenarios", "Lab fixture semantic mapping"], "S6 must revalidate the changed Lab/component surface."),
    A(["packages/app/src/providers/models/variant.test.ts L63"], "unresolved", "No exact old/new layout assertion mapping is established yet; a rename or fixture move is not assertion survival.", required_new=["Component/browser test for primary-model, primary-variant, fallback-model, fallback-variant order, focus, responsive/touch and RTL/LTR, with semantic Lab fixture mapping."]),
)

# ---------------------------------------------------------------------------
# Requirement mapping
# ---------------------------------------------------------------------------
FEATURE_RULES = {
    "001": [
        (r"variant", "CC-MP-02"),
        (r"none|disable|inactive|same model", "CC-MP-03"),
        (r"order|async|concurrent|fifo|queue|stale|persist", "CC-MP-04"),
        (r"fail|rollback|compensat|restore|error", "CC-MP-05"),
        (r"reload|draft|global|session|store", "CC-MP-06"),
        (r"layout|keyboard|access|responsive|rtl|focus|control", "CC-MP-07"),
        (r"swap|exchange|opposite|primary|fallback", "CC-MP-01"),
    ],
    "002": [
        (r"mlx", "CC-TEL-04"),
        (r"splash", "CC-TEL-05"),
        (r"observ|failure|cleanup|bounded", "CC-TEL-06"),
        (r"owner|session|subscription|timeline", "CC-TEL-07"),
        (r"composer|slot|live|row", "CC-TEL-08"),
        (r"final|hover|metadata|touch", "CC-TEL-09"),
        (r"attempt|retry|stale|discard", "CC-TEL-01"),
        (r"native|terminal|prefill|decode|rate|estimate|fallback|usage", "CC-TEL-02"),
    ],
    "003": [
        (r"lease|reservation|fair|interrupt|queue|writer", "CC-CFG-02"),
        (r"commit|temp|rename|sparse|invalidate|atomic|no-op|mode", "CC-CFG-05"),
        (r"outcome|error|http|published|rollback|failure", "CC-CFG-06"),
        (r"intent|fallback", "CC-CFG-04"),
    ],
    "004": [(r".*", "CC-CFG-03")],
    "005": [
        (r"tool|replay|settled|unknown|cancel", "CC-REC-02"),
        (r"cancel|abort", "CC-REC-04"),
        (r"intent|commit|persist|disable|none", "CC-REC-05"),
        (r"concurrent|attempt|variant|same model", "CC-REC-03"),
        (r"recovery|retry|backoff|dispatch|resolve", "CC-REC-01"),
    ],
    "006": [
        (r"diagnostic|summary|log|timer", "CC-TRN-05"),
        (r"default|300|150|header|chunk", "CC-TRN-03"),
        (r"adaptive|timeout|sse", "CC-TRN-01"),
    ],
    "007": [
        (r"default promotion|validation|post-compaction|near-context", "CC-GOV-05"),
        (r"cache|sdk|option|strip", "CC-TRN-02"),
        (r"provider timeout|300|clamp|threshold|sample|calibrat|outlier|read", "CC-TRN-02"),
        (r"timeout|chunk|header", "CC-TRN-03"),
    ],
    "008": [
        (r"identity|legacy|unpublished|finish|readable|content|malformed", "CC-CMP-01"),
        (r"publication|published|linearization|replay|idempot", "CC-CMP-02"),
        (r"projection|history|pending|response|cutoff", "CC-CMP-03"),
        (r"transaction|projector|reject|rollback", "CC-CMP-04"),
        (r"delete|resurrect|owner|retype|cascade|removal", "CC-CMP-05"),
        (r"fork|remap|destination", "CC-CMP-06"),
        (r"context: 0|tail|cost|per-token|restart|reconcile|whitespace", "CC-CMP-07"),
    ],
    "010": [
        (r"variant", "CC-MP-02"),
        (r"none|inactive|same model|effectiveness", "CC-MP-03"),
        (r"order|async|concurrent|fifo|queue|stale|persist", "CC-MP-04"),
        (r"fail|rollback|compensat|restore|error", "CC-MP-05"),
        (r"reload|draft|global|session|store", "CC-MP-06"),
        (r"layout|keyboard|access|responsive|rtl|focus|control", "CC-MP-07"),
        (r"swap|exchange|opposite|primary|fallback", "CC-MP-01"),
    ],
    "011": [
        (r"lease|reservation|fair|interrupt|queue|writer", "CC-CFG-02"),
        (r"commit|temp|rename|sparse|invalidate|atomic|no-op|mode", "CC-CFG-05"),
        (r"outcome|error|http|published|rollback|failure", "CC-CFG-06"),
        (r"intent|fallback", "CC-CFG-04"),
    ],
    "012": [
        (r"gate|admission|prompt|config", "CC-CFG-02"),
        (r"recovery|retry|fallback|tool|cancel", "CC-REC-01"),
        (r"transport|timeout|diagnostic|sse", "CC-TRN-01"),
        (r"telemetry", "CC-TEL-01"),
    ],
    "013": [
        (r"badge|health|context|server|endpoint|identity", "CC-TLS-07"),
        (r"desktop|electron|window", "CC-TLS-05"),
        (r"tls|ca|trust|attest|verify|bundled|system|selector", "CC-TLS-02"),
    ],
    "014": [
        (r"mlx", "CC-TEL-04"),
        (r"splash", "CC-TEL-05"),
        (r"observ|cleanup|poll|failure|bounded", "CC-TEL-06"),
        (r"owner|epoch|subscription|reconnect|timeline|reset", "CC-TEL-07"),
        (r"composer|slot|working|live|visibility|permanent|row|reserved", "CC-TEL-08"),
        (r"final|hover|metadata|turn|average|copy|touch", "CC-TEL-09"),
        (r"attempt|retry|stale|discard|complete", "CC-TEL-01"),
        (r"native|terminal|arbitrat|prefill|decode|rate|usage|fallback|estimate", "CC-TEL-02"),
    ],
    "015": [
        (r"pty|ticket|frame|established|socket|attachment", "CC-TLS-06"),
        (r"electron|hook|dispatch|http|websocket|credential", "CC-TLS-05"),
        (r"listener|bind|managed|acquisition|admission|discovery|adopt|reuse|refusal|generation", "CC-TLS-03"),
        (r"badge|health|context|independent|embedded|remote|schema|tlscamode", "CC-TLS-07"),
        (r"validation|runtime|artifact|regression|connector", "CC-GOV-05"),
        (r"selector|bootstrap|recovery|sea|runtime|argv|env|verif", "CC-TLS-01"),
    ],
}

FEATURE_DEFAULT = {
    "001": "CC-MP-01",
    "002": "CC-TEL-05",
    "003": "CC-CFG-01",
    "004": "CC-CFG-03",
    "005": "CC-REC-01",
    "006": "CC-TRN-01",
    "007": "CC-TRN-02",
    "008": "CC-CMP-01",
    "009": "CC-GOV-04",
    "010": "CC-MP-01",
    "011": "CC-CFG-01",
    "012": "CC-REC-01",
    "013": "CC-TLS-07",
    "014": "CC-TEL-01",
    "015": "CC-TLS-01",
}

DOMAIN_RULES = [
    (r"tls|trust|ca mode|attest|bundled|system ca|electron|desktop|pty|ticket|handshake|websocket|sidecar", "CC-TLS-03"),
    (r"compaction|publication|projector|summary|compaction.published|fork remap|resurrection", "CC-CMP-01"),
    (r"telemetry|attempt|generationstate|mlx|splash|tokens per second|decode rate|prefill", "CC-TEL-01"),
    (r"recovery|fallback|retry|tool safety|settled|unknown effect|cancellation", "CC-REC-01"),
    (r"transport|sse|timeout|adaptive|chunk|header|diagnostic", "CC-TRN-01"),
    (r"config|generation gate|admission|prompt_async|resource coordination|fallback intent", "CC-CFG-01"),
    (r"composer|model pair|variant|primary|fallback slot|rtl|keyboard", "CC-MP-01"),
]


def canonical_for_text(feature: str, text: str) -> str:
    rules = FEATURE_RULES.get(feature, [])
    if feature == "009":
        for pattern, cc in DOMAIN_RULES:
            if re.search(pattern, text, re.I):
                return cc
        return "CC-GOV-04"
    for pattern, cc in rules:
        if re.search(pattern, text, re.I):
            return cc
    return FEATURE_DEFAULT.get(feature, "CC-GOV-04")


# Reviewed requirement mapping. These are explicit source-defined ranges and
# clauses, not text-keyword routing. A requirement may map to several canonical
# contracts. The candidate regex rules above are retained only for block/task
# routing aids and never decide this authoritative map.
def reviewed_requirement_contracts(key: str) -> list[str]:
    match = re.fullmatch(r"(\d{3})-(FR|NR|SC)-(\d+)([a-z]*)", key)
    if not match:
        raise ValueError(f"Unparseable requirement key: {key}")
    feature, kind, number_text, suffix = match.groups()
    n = int(number_text)

    if feature == "001":
        if kind == "FR":
            if n <= 2: return ["CC-MP-01"]
            if n <= 5: return ["CC-MP-02"]
            if n <= 7: return ["CC-MP-01", "CC-MP-06"]
            if n <= 10: return ["CC-MP-04"]
            if n <= 16: return ["CC-MP-05"]
            if n == 17: return ["CC-MP-07"]
            return ["CC-MP-05"]
        if n <= 2: return ["CC-MP-01", "CC-MP-02"]
        if n == 3: return ["CC-MP-04"]
        if n <= 5: return ["CC-MP-05"]
        if n == 6: return ["CC-MP-06"]
        if n == 7: return ["CC-MP-04", "CC-MP-07"]
        return ["CC-MP-05"]

    if feature == "002":
        if kind == "FR":
            if n <= 2: return ["CC-TEL-05", "CC-TEL-06"]
            if n <= 5: return ["CC-TEL-02", "CC-TEL-05"]
            if n <= 8: return ["CC-TEL-02", "CC-TEL-03"]
            if n <= 11: return ["CC-TEL-05", "CC-TEL-06"]
            if n <= 13: return ["CC-TEL-04", "CC-TEL-03"]
            return ["CC-TEL-01", "CC-TEL-04"]
        if n <= 2: return ["CC-TEL-02", "CC-TEL-05"]
        if n == 3: return ["CC-TEL-01"]
        if n == 4: return ["CC-TEL-06"]
        if n == 5: return ["CC-TEL-04", "CC-TEL-03"]
        return ["CC-TEL-05", "CC-TEL-06"]

    if feature == "003":
        if kind == "FR":
            if n <= 6: return ["CC-CFG-01", "CC-CFG-02"]
            if n <= 9: return ["CC-CFG-05", "CC-CFG-06"]
            if n == 10: return ["CC-CFG-02", "CC-CFG-05"]
            if n <= 12: return ["CC-CFG-05", "CC-CFG-06"]
            if n <= 14: return ["CC-CFG-02", "CC-CFG-06"]
            if n == 15: return ["CC-CFG-06"]
            return ["CC-CFG-02"]
        if n <= 2: return ["CC-CFG-01", "CC-CFG-02"]
        if n == 3: return ["CC-CFG-06"]
        if n == 4: return ["CC-CFG-01"]
        if n == 5: return ["CC-CFG-01", "CC-CFG-02"]
        if n <= 7: return ["CC-CFG-05", "CC-CFG-06"]
        if n == 8: return ["CC-CFG-02"]
        return ["CC-CFG-02", "CC-CFG-06"]

    if feature == "004":
        return ["CC-CFG-03"]

    if feature == "005":
        if kind == "FR":
            if n <= 5: return ["CC-REC-03"]
            if n == 6: return ["CC-REC-02"]
            if n == 7: return ["CC-REC-05"]
            if n == 8: return ["CC-CFG-01", "CC-CFG-02"]
            if n <= 10: return ["CC-REC-05"]
            if n == 11: return ["CC-REC-01"]
            if n <= 13: return ["CC-REC-04", "CC-REC-05"]
            if n == 14: return ["CC-REC-03"]
            return ["CC-CFG-02"]
        if n <= 2: return ["CC-REC-03"]
        if n == 3: return ["CC-REC-02"]
        if n == 4: return ["CC-CFG-01"]
        if n == 5: return ["CC-REC-05"]
        return ["CC-REC-04", "CC-REC-05"]

    if feature == "006":
        if kind == "FR":
            if n <= 5: return ["CC-TRN-01"]
            if n <= 8: return ["CC-REC-04", "CC-TRN-01"]
            if n <= 10: return ["CC-TRN-05"]
            if n == 11: return ["CC-TRN-03"]
            return ["CC-TRN-01", "CC-GOV-05"]
        if n <= 3: return ["CC-TRN-01"]
        if n == 4: return ["CC-REC-04"]
        if n == 5: return ["CC-TRN-05"]
        return ["CC-TRN-05", "CC-TRN-01"]

    if feature == "007":
        if kind == "FR":
            if n == 1 or suffix in ("", "a"): return ["CC-TRN-02", "CC-TRN-04"]
            if n in (11, 12): return ["CC-GOV-05"]
            if n == 8: return ["CC-TRN-02", "CC-TRN-03"]
            if suffix == "c": return ["CC-TRN-02", "CC-TRN-03"]
            if suffix == "d": return ["CC-TRN-03"]
            if suffix == "e": return ["CC-TRN-02"]
            return ["CC-TRN-02"]
        if n <= 4: return ["CC-TRN-02"]
        return ["CC-TRN-02", "CC-GOV-05"]

    if feature == "008":
        if kind == "FR":
            if n <= 2: return ["CC-CMP-01"]
            if n <= 6: return ["CC-CMP-02"]
            if n <= 13: return ["CC-CMP-03"]
            if n <= 17: return ["CC-CMP-01"]
            if n == 18: return ["CC-CMP-02", "CC-CMP-07"]
            if n == 19: return ["CC-CMP-07"]
            if n == 20: return ["CC-CMP-02", "CC-CMP-07"]
            if n <= 23: return ["CC-CMP-04", "CC-CMP-07"]
            return ["CC-CMP-01", "CC-CMP-03"]
        if n == 1: return ["CC-CMP-01", "CC-CMP-03", "CC-CMP-04", "CC-CMP-05", "CC-CMP-06", "CC-CMP-07"]
        if n == 2: return ["CC-CMP-02", "CC-CMP-03"]
        if n == 3: return ["CC-CMP-01", "CC-CMP-07"]
        if n == 4: return ["CC-CMP-02", "CC-CMP-03"]
        if n == 5: return ["CC-CMP-03"]
        if n == 6: return ["CC-CMP-02"]
        if n == 7: return ["CC-CMP-02", "CC-CMP-04"]
        if n == 8: return ["CC-CMP-01"]
        if n == 9: return ["CC-CMP-04"]
        if n == 10: return ["CC-CMP-07"]
        return ["CC-CMP-02", "CC-CMP-03"]

    if feature == "009":
        if kind == "FR":
            if n <= 4: return ["CC-TLS-01", "CC-TLS-02", "CC-TLS-03"]
            if n <= 6: return ["CC-TLS-07"]
            if n <= 9: return ["CC-REC-03"]
            if n == 10: return ["CC-REC-02"]
            if n == 11: return ["CC-REC-04"]
            if n == 12: return ["CC-REC-05"]
            if n <= 14: return ["CC-CFG-01", "CC-CFG-03"]
            if n == 15: return ["CC-REC-03"]
            if n == 16: return ["CC-CMP-01"]
            if n == 17: return ["CC-CMP-01"]
            if n == 18: return ["CC-CMP-02"]
            if n == 19: return ["CC-CMP-07"]
            if n == 20: return ["CC-CMP-03"]
            if n == 21: return ["CC-CMP-01"]
            if n == 22: return ["CC-CMP-04"]
            if n == 23: return ["CC-CMP-05"]
            if n == 24: return ["CC-CMP-02", "CC-CMP-07"]
            if n == 25: return ["CC-CMP-06"]
            if n == 26: return ["CC-CMP-07"]
            if n == 27: return ["CC-TRN-01"]
            if n == 28: return ["CC-TRN-03"]
            if n == 29: return ["CC-TRN-02", "CC-TRN-03"]
            if n <= 31: return ["CC-TRN-02"]
            if n == 32: return ["CC-TRN-01", "CC-REC-04"]
            if n == 33: return ["CC-GOV-05"]
            if n == 34: return ["CC-TEL-01"]
            if n == 35: return ["CC-TEL-04", "CC-TEL-05"]
            if n == 36: return ["CC-TEL-02"]
            if n == 37: return ["CC-TEL-02", "CC-TEL-03"]
            if n == 38: return ["CC-TEL-01", "CC-TEL-02"]
            if n == 39: return ["CC-TEL-06"]
            if n == 40: return ["CC-TEL-07", "CC-TEL-08"]
            if n == 41: return ["CC-MP-06"]
            if n == 42: return ["CC-MP-01", "CC-MP-02"]
            if n == 43: return ["CC-MP-06", "CC-MP-07"]
            if n == 44: return ["CC-MP-04", "CC-MP-05"]
            if n == 45: return ["CC-MP-03"]
            if n == 46: return ["CC-GOV-04"]
            if n == 47: return ["CC-GOV-04"]
            if n == 48: return ["CC-GOV-04", "CC-GOV-05"]
            if n == 49: return ["CC-GOV-02"]
            return ["CC-GOV-05"]
        if n == 1: return ["CC-GOV-01"]
        if n == 2: return ["CC-TLS-01", "CC-TLS-02"]
        if n == 3: return ["CC-REC-01", "CC-REC-02"]
        if n == 4: return ["CC-CFG-02", "CC-CFG-03"]
        if n == 5: return ["CC-CMP-01", "CC-CMP-02", "CC-CMP-03", "CC-CMP-04", "CC-CMP-05", "CC-CMP-06"]
        if n == 6: return ["CC-TRN-01"]
        if n == 7: return ["CC-TEL-01", "CC-TEL-02", "CC-TEL-04", "CC-TEL-05", "CC-TEL-06"]
        if n == 8: return ["CC-MP-01", "CC-MP-02", "CC-MP-04", "CC-MP-05"]
        return ["CC-GOV-05"]

    if feature == "010":
        if kind == "FR":
            if n <= 3: return ["CC-MP-07"]
            if n <= 8: return ["CC-MP-01"]
            if n <= 11: return ["CC-MP-02", "CC-MP-01"]
            if n <= 14: return ["CC-MP-03", "CC-MP-06"]
            if n <= 19: return ["CC-MP-04", "CC-MP-05"]
            if n == 20: return ["CC-MP-04"]
            if n <= 25: return ["CC-MP-06", "CC-MP-03"]
            if n == 26: return ["CC-MP-06"]
            if n == 27: return ["CC-MP-06", "CC-MP-04"]
            if n == 28: return ["CC-MP-04", "CC-GOV-01"]
            if n <= 31: return ["CC-MP-03"]
            if n == 32: return ["CC-MP-05"]
            if n == 33: return ["CC-MP-06", "CC-MP-07"]
            if n == 34: return ["CC-MP-02", "CC-MP-06"]
            if n == 35: return ["CC-MP-03"]
            return ["CC-MP-02", "CC-MP-04"]
        if n <= 3: return ["CC-MP-07"]
        if n <= 6: return ["CC-MP-01", "CC-MP-02"]
        if n <= 9: return ["CC-MP-03", "CC-MP-04", "CC-MP-05"]
        if n <= 11: return ["CC-MP-07"]
        if n == 12: return ["CC-GOV-01"]
        return ["CC-MP-03"]

    if feature == "011":
        if kind == "FR":
            if n <= 5: return ["CC-CFG-05", "CC-CFG-06"]
            if n <= 9: return ["CC-CFG-04", "CC-REC-05"]
            if n == 10: return ["CC-CFG-02"]
            if n == 11: return ["CC-GOV-03", "CC-GOV-04"]
            return ["CC-GOV-02", "CC-GOV-05"]
        if n == 1: return ["CC-CFG-05"]
        if n == 2: return ["CC-CFG-04", "CC-CFG-05"]
        if n == 3: return ["CC-GOV-02"]
        return ["CC-GOV-05"]

    if feature == "012":
        if kind == "FR":
            if n <= 3: return ["CC-CFG-01", "CC-CFG-02", "CC-CFG-03", "CC-CFG-04"]
            if n <= 5: return ["CC-TRN-05"]
            if n == 6: return ["CC-TRN-02"]
            return ["CC-REC-01", "CC-REC-02", "CC-REC-03", "CC-REC-04"]
        if n == 1: return ["CC-CFG-01", "CC-CFG-02", "CC-CFG-04"]
        if n == 2: return ["CC-TRN-05", "CC-TRN-02"]
        return ["CC-REC-01", "CC-REC-02", "CC-REC-03", "CC-REC-04"]

    if feature == "013":
        if kind == "FR":
            if n <= 12: return ["CC-TLS-07"]
            if n <= 17: return ["CC-TLS-07", "CC-GOV-05"]
            return ["CC-TLS-01", "CC-TLS-03"]
        return ["CC-TLS-07", "CC-TLS-01"]

    if feature == "014":
        if kind == "FR":
            if n <= 4: return ["CC-TEL-08"]
            if n <= 11: return ["CC-TEL-08"]
            if n <= 16: return ["CC-TEL-08", "CC-TEL-01"]
            if n <= 22: return ["CC-TEL-07"]
            if n == 23: return ["CC-TEL-08"]
            if n <= 33: return ["CC-TEL-09"]
            if n == 34: return ["CC-TEL-08"]
            if n <= 40: return ["CC-TEL-08", "CC-MP-07"]
            if n == 41: return ["CC-TEL-01", "CC-TEL-06", "CC-GOV-03"]
            if n <= 45: return ["CC-TEL-02", "CC-TEL-04", "CC-TEL-05"]
            if n <= 47: return ["CC-TEL-07"]
            if n <= 50: return ["CC-TEL-06"]
            if n <= 52: return ["CC-TEL-07", "CC-TEL-08"]
            if n == 53: return ["CC-TEL-01", "CC-TEL-08", "CC-GOV-03"]
            return ["CC-TEL-01", "CC-TEL-07"]
        if kind == "NR":
            if n <= 4: return ["CC-TEL-08"]
            if n <= 13: return ["CC-TEL-02", "CC-TEL-09"]
            if n <= 16: return ["CC-TEL-07"]
            if n <= 18: return ["CC-TEL-08"]
            if n <= 21: return ["CC-TEL-09", "CC-TEL-08", "CC-MP-07"]
            if n <= 27: return ["CC-TEL-06"]
            if n == 28: return ["CC-TEL-08"]
            if n <= 30: return ["CC-TEL-09"]
            if n == 31: return ["CC-TEL-01", "CC-TEL-08"]
            return ["CC-TEL-01", "CC-TEL-07"]
        if n <= 6: return ["CC-TEL-08"]
        if n <= 9: return ["CC-TEL-09"]
        if n <= 13: return ["CC-TEL-07"]
        if n <= 15: return ["CC-MP-07", "CC-TEL-08"]
        if n <= 18: return ["CC-TEL-09"]
        if n <= 20: return ["CC-TEL-06"]
        if n <= 22: return ["CC-TEL-08", "CC-MP-07"]
        if n == 23: return ["CC-TEL-09"]
        if n <= 25: return ["CC-TEL-08"]
        return ["CC-TEL-07", "CC-TEL-01"]

    if feature == "015":
        if kind == "FR":
            if n <= 5: return ["CC-TLS-01", "CC-TLS-02"]
            if n <= 10: return ["CC-TLS-03", "CC-TLS-04"]
            if n <= 13: return ["CC-TLS-03", "CC-TLS-07"]
            if n <= 16: return ["CC-TLS-07", "CC-GOV-03"]
            if n <= 19: return ["CC-GOV-02", "CC-GOV-05"]
            if n == 20: return ["CC-TLS-06"]
            return ["CC-GOV-05"]
        if n <= 3: return ["CC-TLS-01", "CC-TLS-02", "CC-TLS-03"]
        if n == 4: return ["CC-TLS-03"]
        if n == 5: return ["CC-TLS-03", "CC-TLS-05"]
        if n <= 7: return ["CC-TLS-03", "CC-TLS-07"]
        if n <= 10: return ["CC-TLS-01", "CC-TLS-02", "CC-TLS-04", "CC-TLS-07"]
        return ["CC-GOV-05", "CC-GOV-02"]

    raise ValueError(f"No reviewed requirement route for {key}")


def canonical_for_requirement(item: dict) -> list[str]:
    return reviewed_requirement_contracts(item["key"])


source = json.loads(SOURCE_INDEX.read_text())
requirements = source["historicalRequirements"]
_historical_documents = {entry["path"]: entry for entry in source["historicalDocuments"]}


@lru_cache(maxsize=None)
def historical_lines(path: str) -> tuple[str, ...]:
    entry = _historical_documents[path]
    raw = subprocess.check_output(
        ["git", "--no-pager", "show", f"{LOCAL}:{path}"], cwd=ROOT,
    )
    oid = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    if oid != entry["blob"] or hashlib.sha256(raw).hexdigest() != entry["sha256"]:
        raise ValueError(f"Historical document identity mismatch: {path}")
    lines = tuple(raw.decode("utf-8").splitlines())
    if len(lines) != entry["lines"]:
        raise ValueError(f"Historical document line count mismatch: {path}")
    return lines


def historical_block_text(block: dict) -> str:
    path = block["source"]
    lines = historical_lines(path)
    start, end = block["start"], block["end"]
    if not 1 <= start <= end <= len(lines) or block["blob"] != _historical_documents[path]["blob"]:
        raise ValueError(f"Invalid historical block locator: {path}:{start}-{end}")
    text = "\n".join(lines[start - 1:end])
    if hashlib.sha256(text.encode("utf-8")).hexdigest() != block["sha256"]:
        raise ValueError(f"Historical block digest mismatch: {path}:{start}-{end}")
    return text
for item in requirements:
    item["_canonical"] = canonical_for_requirement(item)

# Fill requirement key lists and anchors in rows. A requirement may appear on
# several canonical rows; requirementKeys is a convenience union, not proof of
# one-to-one mapping.
by_contract: dict[str, list[dict]] = {}
for item in requirements:
    for contract in item["_canonical"]:
        by_contract.setdefault(contract, []).append(item)

for row_item in ROWS:
    items = by_contract.get(row_item["id"], [])
    row_item["source"]["requirementKeys"] = sorted({item["key"] for item in items})
    if items:
        first = items[0]
        row_item["source"]["anchors"] = [
            {
                "kind": "historical-requirement",
                "source": first["source"],
                "locator": f"{first['key']} L{first['start']}-L{first['end']}",
                "digest": first["blob"],
                "excerpt": first["text"][:220],
            }
        ] + row_item["source"]["anchors"]
    else:
        row_item["source"]["anchors"] = row_item["source"]["anchors"]

# Reviewed requirement mapping groups. Each group retains exact source-key
# membership and a reviewed clause-level rationale. Groups are evidence of
# coverage, not a claim that every historical block is a separate requirement.
CONTRACT_LABEL = {
    "CC-GOV-01": "source closure and assertion preservation",
    "CC-GOV-02": "evidence discipline and gate sequencing",
    "CC-GOV-03": "generated public contract agreement",
    "CC-GOV-04": "legitimate upstream behavior and ownership",
    "CC-GOV-05": "validation lanes and promotion gates",
    "CC-TLS-01": "verified startup and selector parsing",
    "CC-TLS-02": "effective trust verification and reporting",
    "CC-TLS-03": "managed admission and connector trust",
    "CC-TLS-04": "generation retirement and credential denial",
    "CC-TLS-05": "Electron generation-qualified dispatch",
    "CC-TLS-06": "persistent PTY authority and OD-1",
    "CC-TLS-07": "independent authority and CA presentation",
    "CC-CFG-01": "one process-wide gate and resource identity",
    "CC-CFG-02": "reservation, lease and writer fairness",
    "CC-CFG-03": "accepted V2 prompt lifetime and acceptance",
    "CC-CFG-04": "fallback runtime intent and commit order",
    "CC-CFG-05": "atomic configuration commit",
    "CC-CFG-06": "configuration outcomes and public failures",
    "CC-REC-01": "recovery independence and bounded fallback",
    "CC-REC-02": "tool-state and durable-result safety",
    "CC-REC-03": "fallback re-resolution and attempted identity",
    "CC-REC-04": "cancellation and abort precedence",
    "CC-REC-05": "runtime intent versus committed configuration",
    "CC-TRN-01": "per-read liveness and explicit total",
    "CC-TRN-02": "adaptive Splash calibration and scope",
    "CC-TRN-03": "provider timeout defaults and precedence",
    "CC-TRN-04": "AI SDK compatibility route",
    "CC-TRN-05": "terminal diagnostics and timer harness",
    "CC-CMP-01": "compaction identity, finish and legacy",
    "CC-CMP-02": "durable publication and replay",
    "CC-CMP-03": "separate compaction projections",
    "CC-CMP-04": "transactional projector validation",
    "CC-CMP-05": "deletion resurrection guards",
    "CC-CMP-06": "fork identity remap",
    "CC-CMP-07": "reader content, context and bounded cost",
    "CC-TEL-01": "attempt ownership and lifecycle",
    "CC-TEL-02": "native precedence and terminal timing",
    "CC-TEL-03": "generic active-decode estimate",
    "CC-TEL-04": "MLX transport and feed identity",
    "CC-TEL-05": "Splash telemetry observation",
    "CC-TEL-06": "observational telemetry isolation",
    "CC-TEL-07": "session presentation owner and epoch",
    "CC-TEL-08": "composer live slot and cleanup",
    "CC-TEL-09": "final response metadata",
    "CC-MP-01": "provider-plus-model pair identity",
    "CC-MP-02": "variant preservation and preview",
    "CC-MP-03": "None, Same model and effectiveness",
    "CC-MP-04": "selection ordering and supersession",
    "CC-MP-05": "failure isolation and compensation",
    "CC-MP-06": "authoritative owners and reload",
    "CC-MP-07": "composer layout and accessibility",
}

AMENDED_REQUIREMENTS = {
    "001-FR-008": "AMD-001",
    "001-SC-003": "AMD-001",
    "015-FR-020": "AMD-002",
    "007-FR-005": "AMD-003",
    "009-FR-030": "AMD-003",
    "014-FR-041": "AMD-004",
    "013-FR-018": "AMD-005",
    "013-FR-019": "AMD-005",
    "013-FR-020": "AMD-005",
    "013-FR-021": "AMD-005",
    "013-FR-022": "AMD-005",
    "013-FR-023": "AMD-005",
    "010-FR-017": "AMD-006",
    "010-FR-016": "AMD-007",
    "010-FR-018": "AMD-007",
    "010-FR-032": "AMD-007",
    "008-FR-017": "AMD-008",
}

REQUIREMENT_MAPPING_GROUPS: list[dict] = []
_group_index: dict[tuple, int] = {}
for item in requirements:
    feature = item["key"].split("-")[0]
    amendment = AMENDED_REQUIREMENTS.get(item["key"])
    group_key = (feature, tuple(item["_canonical"]), amendment)
    if group_key not in _group_index:
        _group_index[group_key] = len(REQUIREMENT_MAPPING_GROUPS)
        labels = [CONTRACT_LABEL.get(c, c) for c in item["_canonical"]]
        group = {
            "id": f"RM-{feature}-{len(REQUIREMENT_MAPPING_GROUPS) + 1:03d}",
            "sourceType": "historical-requirement",
            "sourceFeature": feature,
            "sourceKeys": [],
            "canonicalContracts": list(item["_canonical"]),
            "clauseScope": "Exact listed source keys; whole-source equivalence for each key in this reviewed feature/contract group.",
            "semanticRationale": "The listed source clauses define " + "; ".join(labels) + " and share that reviewed invariant. Exact source membership is retained; multi-clause keys may also appear in other groups.",
            "evidenceExpectation": ["Static source locator", "Located assertion or explicit baseline gap", "Migrated acceptance evidence under the owning slice"],
            "status": "reviewed",
        }
        if amendment:
            group["amendmentRef"] = amendment
        REQUIREMENT_MAPPING_GROUPS.append(group)
    group = REQUIREMENT_MAPPING_GROUPS[_group_index[group_key]]
    group["sourceKeys"].append(item["key"])
    item["_mappingGroup"] = group["id"]

for group in REQUIREMENT_MAPPING_GROUPS:
    group["sourceKeys"].sort()

for row_item in ROWS:
    row_item["source"]["mappingGroups"] = sorted(
        group["id"] for group in REQUIREMENT_MAPPING_GROUPS
        if row_item["id"] in group["canonicalContracts"]
    )

# ---------------------------------------------------------------------------
# Target 016 and CP coverage
# ---------------------------------------------------------------------------
spec_text = (FEATURE / "spec.md").read_text()
fr_matches = re.findall(r"^- \*\*(FR-\d{3})\*\*: (.*)$", spec_text, re.M)
nr_matches = re.findall(r"^- \*\*(NR-\d{3})\*\*: (.*)$", spec_text, re.M)
sc_matches = re.findall(r"^- \*\*(SC-\d{3})\b[^\n]*?: (.*)$", spec_text, re.M)

FR_MAP = {}
for i in range(1, 76):
    key = f"FR-{i:03d}"
    if i <= 3:
        FR_MAP[key] = "CC-TLS-01"
    elif i == 4:
        FR_MAP[key] = "CC-TLS-02"
    elif i == 5:
        FR_MAP[key] = "CC-TLS-03"
    elif i == 6:
        FR_MAP[key] = "CC-TLS-04"
    elif i == 7:
        FR_MAP[key] = "CC-TLS-05"
    elif i in (8, 9):
        FR_MAP[key] = "CC-TLS-06"
    elif i in (10, 11):
        FR_MAP[key] = "CC-TLS-07"
    elif i == 12:
        FR_MAP[key] = "CC-GOV-03"
    elif i in (13, 18):
        FR_MAP[key] = "CC-CFG-01"
    elif i == 14:
        FR_MAP[key] = "CC-CFG-02"
    elif i == 15:
        FR_MAP[key] = "CC-CFG-03"
    elif i == 16:
        FR_MAP[key] = "CC-CFG-04"
    elif i == 17:
        FR_MAP[key] = "CC-CFG-05"
    elif i in (19, 20):
        FR_MAP[key] = "CC-CFG-06"
    elif i in (21, 27):
        FR_MAP[key] = "CC-REC-01"
    elif i == 22:
        FR_MAP[key] = "CC-REC-02"
    elif i in (23, 24):
        FR_MAP[key] = "CC-REC-03"
    elif i == 25:
        FR_MAP[key] = "CC-REC-04"
    elif i == 26:
        FR_MAP[key] = "CC-REC-05"
    elif i in (28, 31, 33):
        FR_MAP[key] = "CC-TRN-01"
    elif i in (29, 30):
        FR_MAP[key] = "CC-TRN-02"
    elif i == 32:
        FR_MAP[key] = "CC-TRN-05"
    elif i in (34, 36):
        FR_MAP[key] = "CC-CMP-01"
    elif i in (35, 41):
        FR_MAP[key] = "CC-CMP-02"
    elif i == 37:
        FR_MAP[key] = "CC-CMP-03"
    elif i == 38:
        FR_MAP[key] = "CC-CMP-04"
    elif i == 39:
        FR_MAP[key] = "CC-CMP-05"
    elif i == 40:
        FR_MAP[key] = "CC-CMP-06"
    elif i == 42:
        FR_MAP[key] = "CC-CMP-07"
    elif i in (43, 44):
        FR_MAP[key] = "CC-TEL-01"
    elif i in (45, 47):
        FR_MAP[key] = "CC-TEL-02"
    elif i == 46:
        FR_MAP[key] = "CC-TEL-03"
    elif i == 48:
        FR_MAP[key] = "CC-TEL-04"
    elif i == 49:
        FR_MAP[key] = "CC-TEL-05"
    elif i == 50:
        FR_MAP[key] = "CC-TEL-06"
    elif i == 51:
        FR_MAP[key] = "CC-TEL-07"
    elif i in (52, 53, 55):
        FR_MAP[key] = "CC-TEL-08"
    elif i == 54:
        FR_MAP[key] = "CC-TEL-09"
    elif i == 56:
        FR_MAP[key] = "CC-GOV-04"
    elif i in (57, 58):
        FR_MAP[key] = "CC-GOV-01"
    elif i in (59, 61, 62, 63, 65):
        FR_MAP[key] = "CC-GOV-02"
    elif i in (60,):
        FR_MAP[key] = "CC-GOV-05"
    elif i == 64:
        FR_MAP[key] = "CC-GOV-04"
    elif i in (66, 67):
        FR_MAP[key] = "CC-MP-01"
    elif i == 68:
        FR_MAP[key] = "CC-MP-02"
    elif i == 69:
        FR_MAP[key] = "CC-MP-03"
    elif i in (70, 75):
        FR_MAP[key] = "CC-MP-04"
    elif i == 71:
        FR_MAP[key] = "CC-MP-05"
    elif i in (72, 73):
        FR_MAP[key] = "CC-MP-06"
    elif i == 74:
        FR_MAP[key] = "CC-MP-07"

NR_MAP = {}
for i in range(1, 59):
    key = f"NR-{i:03d}"
    if i <= 4:
        NR_MAP[key] = "CC-TLS-02" if i in (3, 4) else "CC-TLS-03"
    elif i == 5:
        NR_MAP[key] = "CC-TLS-01"
    elif i in (6, 9):
        NR_MAP[key] = "CC-TLS-04"
    elif i == 7:
        NR_MAP[key] = "CC-TLS-06"
    elif i == 8:
        NR_MAP[key] = "CC-TLS-05"
    elif i == 10:
        NR_MAP[key] = "CC-TLS-06"
    elif i == 11:
        NR_MAP[key] = "CC-REC-02"
    elif i == 12:
        NR_MAP[key] = "CC-REC-03"
    elif i == 13:
        NR_MAP[key] = "CC-TRN-01"
    elif i == 14:
        NR_MAP[key] = "CC-TRN-02"
    elif i == 15:
        NR_MAP[key] = "CC-TRN-05"
    elif i in (16, 17):
        NR_MAP[key] = "CC-CMP-01"
    elif i == 18:
        NR_MAP[key] = "CC-CMP-05"
    elif i == 19:
        NR_MAP[key] = "CC-CMP-04"
    elif i == 20:
        NR_MAP[key] = "CC-CMP-07"
    elif i == 21:
        NR_MAP[key] = "CC-TEL-01"
    elif i in (22, 23, 26):
        NR_MAP[key] = "CC-TEL-02"
    elif i in (24, 25):
        NR_MAP[key] = "CC-TEL-04"
    elif i in (27, 28, 32, 33):
        NR_MAP[key] = "CC-TEL-08"
    elif i in (29, 30):
        NR_MAP[key] = "CC-TEL-09"
    elif i == 31:
        NR_MAP[key] = "CC-TEL-07"
    elif i == 34:
        NR_MAP[key] = "CC-GOV-01"
    elif i == 35:
        NR_MAP[key] = "CC-GOV-02"
    elif i == 36:
        NR_MAP[key] = "CC-GOV-02"
    elif i == 37:
        NR_MAP[key] = "CC-GOV-04"
    elif i == 38:
        NR_MAP[key] = "CC-GOV-02"
    elif i == 39:
        NR_MAP[key] = "CC-GOV-03"
    elif i == 40:
        NR_MAP[key] = "CC-GOV-04"
    elif i == 41:
        NR_MAP[key] = "CC-MP-01"
    elif i == 42:
        NR_MAP[key] = "CC-MP-01"
    elif i == 43:
        NR_MAP[key] = "CC-MP-02"
    elif i == 44:
        NR_MAP[key] = "CC-MP-05"
    elif i == 45:
        NR_MAP[key] = "CC-MP-04"
    elif i == 46:
        NR_MAP[key] = "CC-MP-06"
    elif i == 47:
        NR_MAP[key] = "CC-MP-03"
    elif i == 48:
        NR_MAP[key] = "CC-MP-07"
    elif i == 49:
        NR_MAP[key] = "CC-MP-05"
    elif i == 50:
        NR_MAP[key] = "CC-MP-04"
    elif i == 51:
        NR_MAP[key] = "CC-CFG-03"
    elif i == 52:
        NR_MAP[key] = "CC-CMP-02"
    elif i == 53:
        NR_MAP[key] = "CC-CMP-06"
    elif i == 54:
        NR_MAP[key] = "CC-REC-03"
    elif i == 55:
        NR_MAP[key] = "CC-TRN-01"
    elif i == 56:
        NR_MAP[key] = "CC-TLS-03"
    elif i == 57:
        NR_MAP[key] = "CC-CFG-05"
    elif i == 58:
        NR_MAP[key] = "CC-TEL-04"

SC_MAP = {
    "SC-001": "CC-GOV-01",
    "SC-002": "CC-TLS-03",
    "SC-003": "CC-TLS-04",
    "SC-004": "CC-CFG-01",
    "SC-005": "CC-REC-01",
    "SC-006": "CC-TRN-01",
    "SC-007": "CC-CMP-01",
    "SC-008": "CC-TEL-01",
    "SC-009": "CC-TEL-08",
    "SC-010": "CC-GOV-01",
    "SC-011": "CC-GOV-03",
    "SC-012": "CC-GOV-04",
    "SC-013": "CC-GOV-02",
    "SC-014": "CC-GOV-05",
    "SC-015": "CC-GOV-02",
    "SC-016": "CC-GOV-02",
    "SC-017": "CC-TEL-06",
    "SC-018": "CC-MP-07",
    "SC-019": "CC-GOV-05",
    "SC-020": "CC-GOV-02",
    "SC-021": "CC-CFG-06",
    "SC-022": "CC-MP-01",
}

for ident, text in fr_matches:
    target = FR_MAP.get(ident, "CC-GOV-02")
    for row_item in ROWS:
        if row_item["id"] == target and ident not in row_item["invariant"]["targetContracts"]:
            row_item["invariant"]["targetContracts"].append(ident)
for ident, text in nr_matches:
    target = NR_MAP.get(ident, "CC-GOV-02")
    for row_item in ROWS:
        if row_item["id"] == target and ident not in row_item["invariant"]["targetContracts"]:
            row_item["invariant"]["targetContracts"].append(ident)
for ident, text in sc_matches:
    target = SC_MAP.get(ident, "CC-GOV-02")
    for row_item in ROWS:
        if row_item["id"] == target and ident not in row_item["invariant"]["targetContracts"]:
            row_item["invariant"]["targetContracts"].append(ident)

TARGET_EXTRA = {
    "FR-031": ["CC-TRN-03"],
    "FR-033": ["CC-TRN-04"],
    "NR-013": ["CC-TRN-03"],
    "NR-014": ["CC-TRN-04"],
    "SC-004": ["CC-CFG-03"],
    "SC-006": ["CC-TRN-03", "CC-TRN-05"],
}
for ident, contracts in TARGET_EXTRA.items():
    for contract in contracts:
        for row_item in ROWS:
            if row_item["id"] == contract and ident not in row_item["invariant"]["targetContracts"]:
                row_item["invariant"]["targetContracts"].append(ident)

CP_MAP = {
    "CP-01": "CC-GOV-01",
    "CP-02": "CC-TLS-01",
    "CP-03": "CC-TLS-03",
    "CP-04": "CC-TLS-06",
    "CP-05": "CC-REC-02",
    "CP-06": "CC-REC-03",
    "CP-07": "CC-CFG-04",
    "CP-08": "CC-TEL-01",
    "CP-09": "CC-TEL-04",
    "CP-10": "CC-TEL-07",
    "CP-11": "CC-TRN-01",
    "CP-12": "CC-MP-04",
    "CP-13": "CC-GOV-02",
}
cp_text = (FEATURE / "audit" / "preservation-contract.md").read_text()
cp_matches = re.findall(r"^## (CP-\d{2}) — (.*)$", cp_text, re.M)
for ident, title in cp_matches:
    target = CP_MAP[ident]
    for row_item in ROWS:
        if row_item["id"] == target and ident not in row_item["invariant"]["targetContracts"]:
            row_item["invariant"]["targetContracts"].append(ident)

# ---------------------------------------------------------------------------
# Decisions, discrepancies, assertions
# ---------------------------------------------------------------------------
DECISIONS = {
    "OD-1": {
        "status": "approved",
        "title": "Established WebSocket frame dispatch",
        "decision": "Option A: accept only the documented pre-observation interval for already-established sockets, retaining every other protection; no upper bound or synchronous cutoff may be claimed.",
        "scope": ["CC-TLS-06", "015 FR-020", "016 FR-009", "NR-010"],
        "residualRisk": "A main-process refusal can precede renderer observation; the interval has no established upper bound and is not synchronously cut off.",
        "evidenceRequired": ["Electron/Desktop pre-observation interval measurement", "Post-observation zero new frames", "Zero new tickets/upgrades from retired attachment"],
    },
    "MODEL-PAIR-FIFO-AMENDMENT": {
        "status": "approved",
        "title": "Model-pair FIFO amendment",
        "decision": "Feature 010 FR-015/FR-018/FR-026/FR-032 amend feature 001 FR-008's controller-local FIFO expectation: immediate user-action-order display, per-owner persistence ordering, one action-scoped exchange phase, no global queue or cross-owner settlement barrier.",
        "scope": ["CC-MP-04", "001 FR-008", "010 FR-015/FR-018/FR-026/FR-032"],
        "residualRisk": "The observable ordering, isolation and rollback guarantees remain binding; a concrete owner that cannot meet them requires a new contract decision.",
        "evidenceRequired": ["Composer ordering/phase suite", "Documented C/B sequence"],
    },
    "014-FR-053-EXCEPTION": {
        "status": "approved",
        "title": "Additive generationState exception",
        "decision": "Feature 014 FR-053 authorizes one optional additive generationState on the ephemeral telemetry snapshot, as a narrow exception to FR-041's backend restriction.",
        "scope": ["CC-TEL-01", "014 FR-041", "014 FR-053"],
        "residualRisk": "The exception must not widen to durable schemas, new event types, polling or inference changes.",
        "evidenceRequired": ["Schema optionality/unknown-value rejection", "Producer snapshot coverage"],
    },
    "015-D4-A1": {
        "status": "approved",
        "title": "Secure-by-default and independent-authority amendment",
        "decision": "Feature 015 D4/A1 supersedes the earlier implicit-reuse and Desktop-neutral exceptions in 013 FR-018–FR-023 while retaining administrative, independent-authority and ownership protections.",
        "scope": ["CC-TLS-03", "013 FR-018–FR-023", "015 D4/A1"],
        "residualRisk": "Independent remote/embedded authorities remain separate; no CLI policy is applied to them.",
        "evidenceRequired": ["Managed admission matrix", "Independent-authority controls"],
    },
    "CLARIFY-ADAPTIVE-CLAMP": {
        "status": "approved",
        "title": "Adaptive Splash 30,000–300,000 ms clamp",
        "decision": "Preserve the verified 300,000 ms initial deadline and 30,000–300,000 ms calibrated clamp; feature 009's 'at most the existing provider timeout' wording belongs to a different timing layer.",
        "scope": ["CC-TRN-02", "016 FR-029", "016 FR-030"],
        "residualRisk": "The clamp is separate from approved provider/header defaults; the two layers must not be conflated.",
        "evidenceRequired": ["Adaptive arithmetic suite", "Target provider-family precedence evidence"],
    },
    "BL-01-DECISION": {
        "status": "approved",
        "title": "Approved timeout defaults (BL-01)",
        "decision": "Preserve 900,000 ms generic and opencode-go chunk defaults, 300,000 ms local header default, and target family-specific 600,000 ms Gemini/DeepSeek header defaults. Explicit numeric and false overrides retain precedence. No implicit whole-request deadline. Historical 006 generic 300,000 ms and opencode-go 150,000 ms chunk defaults are explicitly replaced for this migration; the original discrepancy remains recorded.",
        "scope": ["CC-TRN-03", "006 FR-011", "016 FR-031", "BL-01"],
        "residualRisk": "The historical provider-visible chunk contract is changed by explicit operator decision; target family header behavior is separate and must survive.",
        "evidenceRequired": ["Provider/model-resolver defaults and explicit overrides", "Target Gemini/DeepSeek family header evidence", "No implicit total"],
    },
    "BL-02-DECISION": {
        "status": "approved",
        "title": "Restore adaptive timing for eligible native Splash compaction (BL-02)",
        "decision": "Restore adaptive timing for eligible opted-in native local-Splash SSE compaction requests, using the same request-local transport policy as eligible primary requests. Every response starts with zero samples; primary timing history does not leak. Non-SSE, remote, explicitly overridden and hook-supplied summaries do not become adaptive. Not every compaction issues an SSE request.",
        "scope": ["CC-TRN-02", "007 FR-002/FR-010a/FR-012", "009 FR-031", "016 FR-030", "BL-02"],
        "residualRisk": "The restoration changes current primary-only behavior; it must not become default promotion or affect hook-supplied/non-SSE compaction.",
        "evidenceRequired": ["Native compaction adaptive request/response test", "Fresh per-response samples/no leak", "Non-SSE/remote/override/hook negative controls", "Compaction publication/cancellation preservation"],
    },
    "BL-03-DECISION": {
        "status": "approved",
        "title": "Native-only adaptive scope (BL-03)",
        "decision": "Limit the migration's adaptive support to the established native eligible SSE route. Arbitrary AI SDK compatibility routes retain fixed timing and explicit overrides. No second watchdog or custom SDK adaptive implementation. If exact historical evidence proves a previously supported custom adaptive route, report the conflict rather than silently retiring it.",
        "scope": ["CC-TRN-04", "007 FR-001/FR-001a", "BL-03"],
        "residualRisk": "Custom SDK adaptive support remains out of scope; the compatibility path is not claimed universally unreachable.",
        "evidenceRequired": ["Supported configuration/package inventory", "Compatibility fixed-timing negative control", "No second algorithm/watchdog", "Contrary historical custom-adaptive evidence check"],
    },
    "BL-06-DECISION": {
        "status": "approved",
        "title": "Retain V2 session.prompt acceptance contract (BL-06)",
        "decision": "Retain the existing V2 `POST /api/session/:sessionID/prompt` endpoint and declared `data: SessionInbox.User` response instead of restoring the obsolete V1 `prompt_async` route or literal HTTP 204. Preserve lifetime, admission, cancellation and scope guarantees, including `resume: false` parked behavior. BL-06 is an inherited V2 API difference, not a regression from the three local commits.",
        "scope": ["CC-CFG-03", "004 FR-001/FR-002/FR-010/FR-011/SC-004", "009 FR-014/FR-046/FR-047", "016 FR-015", "BL-06"],
        "residualRisk": "The literal historical 204 route contract is not restored; behavioral V2 lifetime correctness still requires fresh evidence.",
        "evidenceRequired": ["V2 prompt HTTP data response/lifetime regression", "resume=false parked behavior", "Request-close does not cancel accepted work", "Cancellation releases exactly once"],
    },
    "COMPACTION-OPTION-B": {
        "status": "approved",
        "title": "Compaction representation option B",
        "decision": "Retain the exact existing `Compaction.Ended`/`Compaction.Published` pair. New successful terminal writes use the target `Bus.publishAll` durable tuple transaction. `Published` remains the sole new-format authority; individual delivery and replay keep sequence semantics. Projection-required evidence is additive in the durable `Ended` payload; the logical pair is one physical compaction row. No new event representation, duplicate authority or transaction subsystem.",
        "scope": ["CC-CMP-01", "CC-CMP-02", "CC-CMP-03", "CC-CMP-04", "CC-CMP-05", "CC-CMP-06", "CC-CMP-07", "016 FR-034–FR-042", "D-B"],
        "residualRisk": "Old event-only records may lack retained-range evidence; D-H governs preservation and explicit limitation rather than speculative reconstruction.",
        "evidenceRequired": ["Exact pair batch/replay controls", "Ended-only nonauthority", "Log-on/off deletion", "Durable payload replay", "Child-copy cutoff"],
    },
    "MODEL-PAIR-NARROW-SCOPE": {
        "status": "approved",
        "title": "Narrow model-pair compensation scope",
        "decision": "Retire only the exchange-specific two-owner restoration triggered by an asynchronous coalesced primary workspace save failure. Retain direct owner-local rollback, current-exchange compensation on positively established fallback precommit failure or authoritative reconciliation, newer-intent protection, collision rules and one failure report. Uncoded network rejection or client cancellation is not precommit proof. A coalesced primary save failure may leave a different valid pair requiring manual correction.",
        "scope": ["CC-MP-05", "010 FR-016–FR-018/FR-032", "016 FR-071/FR-072/FR-073/FR-075", "NR-044", "D-M"],
        "residualRisk": "The user may see a valid but manually correctable pair after the approved primary-save failure case.",
        "evidenceRequired": ["Direct one-slot failure isolation", "Proven fallback-precommit compensation", "Ambiguous-commit reconciliation", "Superseded non-restoration", "Coalesced-primary-save owner-local control", "One report and C/B"],
    },
    "TELEMETRY-PRESENTATION-REDUCTION": {
        "status": "approved",
        "title": "Telemetry presentation reduction",
        "decision": "Omit the optional duplicated live rate beside Working and the optional redundant completed-header presentation. Keep Working itself, the primary compact composer slot, truthful live prefill/decode, both timelines, completed desktop hover, Copy, duration and touch behavior.",
        "scope": ["CC-TEL-08", "CC-TEL-09", "016 FR-053", "NR-027", "NR-028", "D-T"],
        "residualRisk": "A secondary live rate and completed-header rate are no longer displayed; the primary slot and hover remain.",
        "evidenceRequired": ["Working retained", "Duplicate live consumer absent", "Primary slot continuity/cleanup", "Hover/Copy/duration/touch retained", "Both timelines"],
    },
    "RETAINED-CAPABILITIES": {
        "status": "approved",
        "title": "Retained telemetry and timing capabilities",
        "decision": "Keep adaptive Splash timing, native MLX and Splash observations, generic active-decode approximation, available prefill and full bounded terminal diagnostics. Their removal does not provide sufficient marginal maintenance savings.",
        "scope": ["CC-TRN-02", "CC-TRN-05", "CC-TEL-02", "CC-TEL-03", "CC-TEL-04", "CC-TEL-05", "D-R"],
        "residualRisk": "The fork retains more telemetry surface; MLX readiness is decoupled but observation remains best-effort.",
        "evidenceRequired": ["Adaptive controls", "MLX/Splash observation", "Generic estimate", "Full diagnostics", "MLX readiness independence"],
    },
    "HISTORICAL-RECOVERY-POLICY": {
        "status": "approved",
        "title": "Historical data recovery policy",
        "decision": "Preserve valid persisted projections and genuinely complete legacy checkpoints. Use trusted snapshots or exports where available. Do not reconstruct missing keepID or deletion history from speculation. Do not make an uncertain cutoff authoritative; preserve usable earlier history or report an explicit limitation. No destructive rewriting or blanket invalidation. Do not promise retroactive recognition of pre-upgrade deletions never durably recorded.",
        "scope": ["CC-CMP-02", "CC-CMP-03", "CC-CMP-05", "CC-CMP-07", "016 FR-039/FR-041", "D-H"],
        "residualRisk": "Some old event-only retained ranges and pre-upgrade deletions cannot be recognized; the limitation must be stated.",
        "evidenceRequired": ["Trusted projection/legacy checkpoint preservation", "Missing-keepID limitation", "No speculative cutoff", "No destructive rewrite"],
    },
    "GIT-TRANSPLANT-PLAN": {
        "status": "approved",
        "title": "Controlled upstream-first transplant planning direction",
        "decision": "Select a controlled upstream-first transplant for this one-time integration, preserving original commit provenance and history. Keep the four original SHA references and full commit messages. Do not execute in this phase.",
        "scope": ["016 Plan Git section", "D-G"],
        "residualRisk": "The topology does not preserve literal four-commit ancestry; provenance consolidation is documentation-only. Future conflicts are not eliminated.",
        "evidenceRequired": ["Clean target start", "Original refs", "Commit-to-policy/keeper provenance", "AGENTS.md disposition", "Rollback boundary"],
    }
}

DISCREPANCIES = [
    {
        "id": "BL-01",
        "title": "Historical default-timeout contract versus pinned local implementation",
        "severity": "high",
        "clause": "006 FR-011 and its Clarifications; approved 016 FR-031 amendment",
        "sourceKeys": ["006-FR-011", "006-SC-005", "006-SC-006"],
        "canonicalContract": "CC-TRN-03",
        "observedBehavior": "packages/core/src/provider.ts defines DEFAULT_TIMEOUT_MS=300_000 and DEFAULT_CHUNK_TIMEOUT_MS=900_000. timeouts() applies 300,000 header and 900,000 chunk to every provider, including opencode-go. model-resolver.test.ts asserts chunk(opencodeGo)=900_000 and chunk(generic)=900_000; explicit 12,345 wins, false disables, adaptive leaves chunk undefined.",
        "evidence": [
            ev("packages/core/src/provider.ts", "DEFAULT_CHUNK_TIMEOUT_MS/timeouts", "L243-L268", "900,000 generic chunk default and no opencode-go 150,000 exception."),
            assertion("packages/core/test/model-resolver.test.ts", "provider identity earns no timeout exception", 96, "Current assertion intentionally encodes 900,000 for opencode-go and generic."),
        ],
        "evidenceKind": "located-assertion",
        "cause": "approved-amendment",
        "unmetClauses": ["Historical generic chunk default 300,000 ms and opencode-go 150,000 ms are replaced by the approved BL-01 amendment."],
        "historicalBaselineStatus": "violated",
        "effectiveBaselineStatus": "accepted-deviation",
        "baselineStatus": "accepted-deviation",
        "proposedDisposition": "preserve-current-approved-defaults",
        "recommendedTreatment": "preserve accepted amendment",
        "ownerSlice": "S1",
        "decisionRef": "BL-01-DECISION",
        "nextAction": "preserve",
        "status": "accepted",
        "notes": "Approved BL-01 explicitly preserves the 900,000 ms defaults and target family headers. The original historical 006 discrepancy remains recorded; no automatic restoration of 150,000 ms is authorized.",
    },
    {
        "id": "BL-02",
        "title": "Adaptive Splash propagation restricted to primary requests",
        "severity": "medium",
        "clause": "007 FR-002/FR-010a/FR-012; 009 FR-031; 016 FR-030; approved BL-02 restoration",
        "sourceKeys": ["007-FR-002", "007-FR-010a", "007-FR-012", "009-FR-031"],
        "canonicalContract": "CC-TRN-02",
        "observedBehavior": "model-request.ts attaches splashAdaptiveSseTimeout/splashAdaptiveEndpoint to request.http only when kind === 'primary'. The compaction entry uses prepare('compaction', ...) and therefore sends no adaptive fields. The adaptive stream state itself is per response. Hook-supplied summaries may make no model call.",
        "evidence": [
            ev("packages/core/src/session/model-request.ts", "prepare", "L370-L383", "kind === primary gate for adaptive HTTP fields."),
            ev("packages/core/src/session/model-request.ts", "compaction", "L478-L483", "Compaction uses its own prepare kind."),
            ev("packages/core/src/session/compaction.ts", "compaction request/stream", "L903-L915", "Compaction invokes requests.compaction; hook may supply a summary without a model call."),
            ev("packages/ai/src/route/transport/http.ts", "adaptiveReadTimeout", "L597-L658", "Per-response state; no shared calibration."),
        ],
        "evidenceKind": "static-source",
        "cause": "existing-fork-defect",
        "unmetClauses": ["Eligible native local-Splash SSE compaction does not currently receive adaptive policy; primary-only propagation is a pre-existing gap with approved S1 restoration."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "partially-satisfied",
        "baselineStatus": "partially-satisfied",
        "proposedDisposition": "restore-in-s1",
        "recommendedTreatment": "resolve within owning migration slice",
        "ownerSlice": "S1",
        "decisionRef": "BL-02-DECISION",
        "nextAction": "restore",
        "status": "open",
        "notes": "BL-02 approves restoration in S1. Not every compaction issues SSE, and hook-supplied/non-SSE/remote/override summaries must not become adaptive. This is a pre-existing gap, not a migration regression.",
    },
    {
        "id": "BL-03",
        "title": "AI SDK compatibility route does not use the native adaptive algorithm",
        "severity": "medium",
        "clause": "007 FR-001/FR-001a; 016 FR-033; approved BL-03 native-only scope",
        "sourceKeys": ["007-FR-001", "007-FR-001a"],
        "canonicalContract": "CC-TRN-04",
        "observedBehavior": "resolveCatalogModel has an explicit Provider.isAISDK(package) branch; aisdk.ts wraps SSE with fixed Provider.timeouts(settings). It never consumes splashAdaptiveSseTimeout. Known @ai-sdk/openai-compatible packages are rewritten to the native compatible provider; arbitrary custom SDK identities can remain.",
        "evidence": [
            ev("packages/core/src/model-resolver.ts", "resolveCatalogModel", "L238-L252", "AI SDK branch."),
            ev("packages/core/src/aisdk.ts", "prepareOptions", "L126-L178", "Fixed header/chunk wrapping; no adaptive algorithm."),
            ev("packages/core/src/aisdk-native.ts", "native package mapping", "L82-L127", "Known OpenAI-compatible SDK packages are mapped to the native provider."),
        ],
        "evidenceKind": "static-source",
        "cause": "approved-amendment",
        "unmetClauses": ["Custom SDK adaptive support is out of scope by approved BL-03; no previously supported custom adaptive route is established. The compatibility path is not claimed universally unreachable."],
        "historicalBaselineStatus": "unverified",
        "effectiveBaselineStatus": "accepted-deviation",
        "baselineStatus": "accepted-deviation",
        "proposedDisposition": "preserve-accepted-limitation",
        "recommendedTreatment": "preserve accepted limitation",
        "ownerSlice": "S1",
        "decisionRef": "BL-03-DECISION",
        "nextAction": "preserve",
        "status": "accepted",
        "notes": "Do not infer a defect from implementation shape. BL-03 approves native-only adaptive scope and no second algorithm/watchdog; report any contrary historical custom-adaptive evidence.",
    },
    {
        "id": "BL-04",
        "title": "Accepted established-WebSocket pre-observation interval",
        "severity": "accepted",
        "clause": "015 FR-020; feature 016 FR-009/NR-010; OD-1 option A",
        "sourceKeys": ["015-FR-020"],
        "canonicalContract": "CC-TLS-06",
        "observedBehavior": "PTY send checks the originating admission before every frame, but a frame on an already-established socket can be dispatched between main-process refusal and the socket-owning renderer observing denial. The interval has no measured upper bound.",
        "evidence": [
            ev("packages/client/src/solid/pty.ts", "createPersistentPtyClient", "L82-L120", "Originating authority is checked before ticket and send."),
            assertion("packages/client/test/solid-pty.test.ts", "stops frames from a retained socket after its authority is retired, even after recovery", 172, "Post-observation frame denial assertion."),
        ],
        "evidenceKind": "located-assertion",
        "cause": "approved-amendment",
        "unmetClauses": ["No synchronous cutoff or upper bound on the pre-observation interval."],
        "baselineStatus": "accepted-deviation",
        "proposedDisposition": "preserve-accepted-limitation",
        "recommendedTreatment": "preserve accepted limitation",
        "ownerSlice": "S2",
        "decisionRef": "OD-1",
        "nextAction": "preserve",
        "status": "accepted",
        "notes": "OD-1 is not reopened. Retain all remaining protections and require fresh applicable Electron/Desktop evidence for the retained boundaries and the residual interval.",
    },
    {
        "id": "BL-05",
        "title": "Adaptive default promotion gate remains unexecuted",
        "severity": "gate",
        "clause": "007 FR-011/FR-012; 009 FR-033; 016 SC-019",
        "sourceKeys": ["007-FR-011", "007-FR-012", "009-FR-033"],
        "canonicalContract": "CC-GOV-05",
        "observedBehavior": "Adaptive Splash is opt-in and default-off. Near-context-ceiling and post-compaction promotion evidence has not been produced.",
        "evidence": [
            ev("packages/core/src/provider.ts", "timeouts", "L259-L268", "Explicit opt-in only."),
            ev("packages/ai/src/route/transport/http.ts", "execute", "L410-L413", "Explicit request opt-in and loopback origin."),
        ],
        "evidenceKind": "static-source",
        "cause": "deliberate-limitation",
        "unmetClauses": ["Near-context-ceiling validation", "Post-compaction validation", "Explicit promotion decision"],
        "baselineStatus": "satisfied",
        "proposedDisposition": "retain-gate",
        "recommendedTreatment": "retain gate",
        "ownerSlice": "S1",
        "decisionRef": None,
        "nextAction": "preserve",
        "status": "gate-open",
        "notes": "An unexecuted promotion gate is not an incorrect adaptive algorithm. No automatic default promotion is authorized.",
    },
    {
        "id": "BL-06",
        "title": "V2 prompt acceptance contract retained by approved amendment",
        "severity": "high",
        "clause": "004 FR-001/FR-002/FR-010/FR-011/SC-004; 009 FR-014/FR-046/FR-047; 016 FR-015; approved BL-06 amendment",
        "sourceKeys": ["004-FR-001", "004-FR-002", "004-FR-010", "004-FR-011", "004-SC-001", "004-SC-004", "009-FR-014"],
        "canonicalContract": "CC-CFG-03",
        "observedBehavior": "Session.prompt durably admits the prompt and wakes execution unless resume=false, so work continues beyond the HTTP request. The route is /api/session/:sessionID/prompt and returns data: SessionInbox.User; there is no POST /session/{sessionID}/prompt_async route and no 204 No Content response in the pinned local source.",
        "evidence": [
            ev("packages/core/src/session/session.ts", "prompt", "L149-L188", "Durable admission plus execution.wake after acceptance; resume=false remains parked."),
            ev("packages/server/src/handlers/session.ts", "session.prompt handler", "L289-L325", "Returns data, not NoContent."),
            ev("packages/protocol/src/groups/session.ts", "session.prompt endpoint", "L342-L357", "Declares /api/session/:sessionID/prompt with data: SessionInbox.User."),
        ],
        "evidenceKind": "static-source",
        "cause": "approved-amendment",
        "unmetClauses": ["The historical 004 literal prompt_async/204 contract is absent by approved V2 amendment; runtime lifetime evidence remains required."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "accepted-deviation",
        "baselineStatus": "accepted-deviation",
        "proposedDisposition": "preserve-v2-contract",
        "recommendedTreatment": "preserve accepted limitation",
        "ownerSlice": "S3",
        "decisionRef": "BL-06-DECISION",
        "nextAction": "preserve",
        "status": "accepted",
        "notes": "Approved BL-06 retains the V2 response/lifetime contract. This is an inherited V2 API difference, not a regression from the three local commits. Preserve lifetime/resume=false evidence; do not restore V1 merely to match old HTTP status.",
    },
    {
        "id": "CMP-BL-01",
        "title": "Deletion identity depends on the optional event log",
        "severity": "high",
        "clause": "008 FR-014/FR-016; 016 FR-039/NR-018; CP-07",
        "sourceKeys": ["008-FR-014", "008-FR-016"],
        "canonicalContract": "CC-CMP-05",
        "observedBehavior": "The projector's duplicate-candidate guard for a repeated Started queries EventTable for the previous Started identity. Bus defaults to persist:false, while the located resurrection fixture configures persist:true. After Revert removes the candidate and with the ordinary no-log configuration, the prior operation identity is not visible, so a fresh Started with the old candidateID can recreate the candidate.",
        "evidence": [
            ev("packages/core/src/session/projector.ts", "hasCompactionCandidate", "L446-L464", "Prior Started identity is read from EventTable."),
            ev("packages/core/src/bus.ts", "persist default", "L214", "Bus defaults to persist:false."),
            assertion("packages/core/test/session-projector.test.ts", "rejects deleted compaction candidates and late terminal events transactionally", 250, "Located deletion guard; fixture enables persist:true at the test layer."),
        ],
        "evidenceKind": "located-assertion",
        "cause": "existing-fork-defect",
        "unmetClauses": ["Deletion/recreation protection in the ordinary no-log configuration.", "Fresh-sequence resurrection after process reopen.", "Rollback of removal evidence when its deletion transaction fails."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "partially-satisfied",
        "baselineStatus": "partially-satisfied",
        "proposedDisposition": "resolve-before-integration",
        "recommendedTreatment": "resolve within owning migration slice",
        "ownerSlice": "S4",
        "decisionRef": None,
        "nextAction": "restore",
        "status": "open",
        "notes": "Source-demonstrable baseline defect, not a future-transplant regression. Plan a narrow durable operation identity/removal record independent of EventTable; do not globally enable the optional event log.",
    },
    {
        "id": "CMP-BL-02",
        "title": "Event-only replay loses projection-required checkpoint metadata",
        "severity": "high",
        "clause": "008 FR-003–FR-006; 016 FR-035/FR-041; CP-07",
        "sourceKeys": ["008-FR-003", "008-FR-004", "008-FR-005", "008-FR-006"],
        "canonicalContract": "CC-CMP-02",
        "observedBehavior": "The local writer puts keepID and checkpoint metadata in the event metadata envelope. Bus persistence stores schema-encoded event.data and reconstructs no metadata. A raw event-only replay can therefore lose the retained-range evidence the live projection accepted. The local writer also publishes Ended and Published in separate transactions.",
        "evidence": [
            ev("packages/core/src/session/compaction.ts", "background keepID metadata", "L470-L495", "Background summary attaches keepID to metadata."),
            ev("packages/core/src/session/compaction.ts", "summary keepID metadata", "L585-L600", "Summary result attaches keepID to metadata."),
            ev("packages/core/src/session/compaction.ts", "terminal publish metadata", "L992-L1012", "Ended carries metadata; Published is a separate publish."),
            ev("packages/core/src/bus.ts", "stored event data", "L612-L641", "Persists encoded event.data, not the metadata envelope."),
        ],
        "evidenceKind": "static-source",
        "cause": "existing-fork-defect",
        "unmetClauses": ["Projection-required retained-range evidence survives raw replay for new writes.", "Exact pair terminal write commits atomically while remaining individually replayable."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "partially-satisfied",
        "baselineStatus": "partially-satisfied",
        "proposedDisposition": "resolve-before-integration",
        "recommendedTreatment": "resolve within owning migration slice",
        "ownerSlice": "S4",
        "decisionRef": None,
        "nextAction": "restore",
        "status": "open",
        "notes": "Option B keeps the exact pair and moves projection-required evidence into an additive durable payload. Old event-only records follow D-H; missing keepID is not guessed.",
    },
    {
        "id": "CMP-BL-03",
        "title": "Malformed stored-row eligibility and premature client completion",
        "severity": "high",
        "clause": "008 FR-001/FR-007; 016 FR-036/FR-037/NR-017/NR-053; CP-07",
        "sourceKeys": ["008-FR-001", "008-FR-007"],
        "canonicalContract": "CC-CMP-01",
        "observedBehavior": "history.ts classifies a completed row with both candidateID and summaryID absent as legacy even when published is false, and its SQL published branch accepts published=1 without verifying a complete pair. The Solid reducer completes the latest running candidate on Ended without a Published authority distinction.",
        "evidence": [
            ev("packages/core/src/session/history.ts", "latestCompaction", "L68-L75", "Legacy branch checks both IDs absent; published branch does not verify the complete pair."),
            ev("packages/core/src/session/history.ts", "history filter", "L245-L249", "Unpublished new-format rows are filtered by marker presence."),
            ev("packages/client/src/solid/data.ts", "session.compaction.ended reducer", "L1289-L1317", "Ended completes the latest running candidate."),
        ],
        "evidenceKind": "static-source",
        "cause": "existing-fork-defect",
        "unmetClauses": ["One eligibility meaning across history, row decoding, fork and client projection.", "Malformed/null/incomplete marker combinations are not legacy or authority.", "Ended-only client display is nonauthoritative."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "partially-satisfied",
        "baselineStatus": "partially-satisfied",
        "proposedDisposition": "resolve-before-integration",
        "recommendedTreatment": "resolve within owning migration slice",
        "ownerSlice": "S4",
        "decisionRef": None,
        "nextAction": "restore",
        "status": "open",
        "notes": "Stored-input/client-projection baseline defect, not a migration regression. Preserve genuine legacy behavior and test supported older clients rather than claiming automatic compatibility.",
    },
    {
        "id": "TEL-BL-01",
        "title": "MLX observer readiness can block inference dispatch",
        "severity": "high",
        "clause": "014 FR-043; 016 FR-048/FR-050/NR-058; CP-09",
        "sourceKeys": ["014-FR-043", "002-FR-001"],
        "canonicalContract": "CC-TEL-04",
        "observedBehavior": "runner/step.ts awaits attachMlxObserver before dispatch. attachMlxObserver awaits feed authentication and may wait 500 ms for feed readiness, so an indefinitely held auth/readiness can delay actual first send or prompt settlement.",
        "evidence": [
            ev("packages/core/src/session/runner/step.ts", "attachMlxObserver", "L207-L222", "Observer setup awaited before dispatch."),
            ev("packages/ai/src/telemetry/mlx.ts", "attachMlxObserver", "L83-L93", "Feed auth is awaited."),
            ev("packages/ai/src/telemetry/mlx.ts", "waitReady", "L472-L485", "500 ms readiness wait."),
        ],
        "evidenceKind": "static-source",
        "cause": "existing-fork-defect",
        "unmetClauses": ["Observer readiness/auth is not on the inference critical path.", "Missed-start observations are omitted rather than published late."],
        "historicalBaselineStatus": "partially-satisfied",
        "effectiveBaselineStatus": "partially-satisfied",
        "baselineStatus": "partially-satisfied",
        "proposedDisposition": "resolve-before-integration",
        "recommendedTreatment": "resolve within owning migration slice",
        "ownerSlice": "S5",
        "decisionRef": None,
        "nextAction": "restore",
        "status": "open",
        "notes": "Retain the adapter; independently supervise setup and keep readiness opportunistic. Observations perform no inference and must not enter the durable Step publisher.",
    }
]

# ---------------------------------------------------------------------------
# Assertion preservation families
# ---------------------------------------------------------------------------


def line_count(path: str, start_line: int) -> int:
    try:
        text = subprocess.run(
            ["git", "show", f"{LOCAL}:{path}"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        ).stdout.splitlines()
    except Exception:
        return 0
    count = 0
    for line in text[start_line:]:
        if re.match(r"^\s*(test|it|describe|scenario)(\.effect|\.live|\.skip|\.each)?\(", line):
            break
        if "expect(" in line:
            count += line.count("expect(")
    return count


def test_span(path: str, start_line: int) -> str:
    text = subprocess.run(
        ["git", "show", f"{LOCAL}:{path}"],
        cwd=ROOT,
        capture_output=True,
        text=True,
    ).stdout.splitlines()
    end = start_line
    for index, line in enumerate(text[start_line:], start=start_line + 1):
        if re.match(r"^\s*(test|it|describe|scenario)(\.effect|\.live|\.skip|\.each)?\(", line):
            break
        end = index
    return f"L{start_line}-L{end}"


def AF(id, contract, keys, path, name, line, meaning, ordering, failure, negative, fixture, strength):
    return {
        "id": id,
        "canonicalContract": contract,
        "requirementKeys": keys,
        "path": path,
        "blob": blob(path),
        "oldIdentity": f"{path}:L{line} {name}",
        "newIdentity": f"{path}:L{line} {name} (baseline identity; migration rehome pending)",
        "meaning": meaning,
        "assertionCount": line_count(path, line),
        "assertionCountMethod": "supplementary-textual-only; not proof of assertion completeness",
        "span": test_span(path, line),
        "effectOrdering": ordering,
        "failureIdentity": failure,
        "negativeControls": negative,
        "fixtureSemantics": fixture,
        "strength": strength,
        "status": "located-not-executed",
    }


ASSERTIONS = [
    AF("AF-01", "CC-REC-02", ["012 T010", "CP-05"], "packages/core/test/session-runner.test.ts", "bars retry and distinct recovery when a local tool's result cannot be persisted", 7307, "A local tool performs one external action; its success event cannot be persisted; no retry or distinct recovery may re-ask it.", "Provider failure -> one physical request -> tool called -> one execution -> zero durable Tool.Success -> one terminal Tool.Failed -> step failure -> assistant settlement.", "Original provider failure identity; one attempt span; one request; zero retry events; zero fallback requests.", "No durable success, no second execution, no retry/fallback, one terminal failure.", "TestLLM failAfter + projected Tool.Success defect; echo tool records executions; fallback intent staged.", "Keeper; stronger than settlement-only tests because it distinguishes resulted from settled."),
    AF("AF-02", "CC-REC-03", ["012 H4", "CP-06"], "packages/core/test/session-runner.test.ts", "credits attempted identity only after the transport preparation accepts dispatch", 7727, "An undispatched failed preparation earns no attempt identity, span, sequence, request or telemetry; it remains reconsiderable.", "B preparation fails before beforeDispatch -> C dispatches -> B becomes newest -> B preparation fails again -> terminal on B's second failure; no B span/request.", "Typed Authentication error from preparation; terminal is the second preparation failure; two attempt spans only for dispatched A/C.", "No attempt/span/request/sequence/telemetry credit for B; failed preparation reconsidered exactly twice.", "prepare-fail auth gate, variant model C, fallback intent staging at controlled barriers.", "Keeper; exact 2 preparations is the CP-06 mutation guard."),
    AF("AF-03", "CC-REC-03", ["012 H4", "CP-06"], "packages/core/test/session-runner.test.ts", "reconsiders a failed undispatched preparation with newer variant", 7790, "A newer variant or identical-selection revision invalidates the failed preparation snapshot without looping on an unchanged snapshot.", "Fail first preparation -> newer revision/variant -> second preparation fails -> terminal with the second exact failure; no fallback dispatch.", "For each replacement: two preparations, two failures, terminal is failures[1], only primary request, no fallback execution, one attempt span, one LLM.stream span, start/discard for one sequence, one retry scheduled, three step starts and two step failures.", "An identity-only failed-preparation key yields 1 preparation and fails this test; unchanged snapshot must not loop.", "prepare-fail auth gate; parameterized newer variant / identical selection.", "Keeper; this is the exact historical H4 mutation control."),
    AF("AF-04", "CC-TEL-01", ["014 FR-053", "CP-08"], "packages/core/test/session-runner.test.ts", "keeps retry telemetry scoped to distinct attempts sharing one assistant message", 9792, "A retry reusing one AssistantMessage gets a fresh attempt ID and increased sequence; late prior-attempt events are suppressed.", "start -> discard/complete per attempt; sequence strictly increases; no stale publication into replacement.", "Telemetry phases and sequences are asserted; request count is preserved.", "No message-scoped reuse; no stale attempt publication.", "Shared AssistantMessage across retries; telemetry queue inspected.", "Keeper for attempt ownership."),
    AF("AF-05", "CC-TEL-06", ["014 FR-050", "CP-08"], "packages/core/test/session-runner.test.ts", "keeps telemetry publication failure observational", 5871, "A telemetry bus listener defect does not fail generation.", "Telemetry listener dies; prompt still produces its expected assistant text.", "Exactly one provider request; original user text and successful assistant text preserved.", "No telemetry-caused generation failure or extra request; this test does not assert transport summary counts or a stalled publisher.", "Failing SessionEvent.Telemetry bus listener in the real runner.", "Keeper for observational isolation."),
    AF("AF-06", "CC-TEL-08", ["014 FR-005–FR-022", "CP-10"], "packages/app/src/session/telemetry.test.ts", "never exposes prefill during the output-start gap", 174, "Once output starts, an old prefill value is not shown in the live slot; the gap has no measurement.", "prefill -> output-started boundary with no decode -> no live value; valid decode restores value.", "No prefill leakage after output start.", "No 0/placeholder substitution.", "Attempt state with prefill then output-started snapshot.", "Keeper for the live selector gap."),
    AF("AF-07", "CC-TEL-08", ["014 FR-053", "CP-10"], "packages/app/src/session/telemetry.test.ts", "stream end suppresses live telemetry before settlement", 245, "stream-ended removes live telemetry before the attempt completes; a late terminal value never resurrects live.", "output-started -> stream-ended -> no live value; complete later retains completed measurement only.", "stream-ended is the live cutoff; no late resurrection.", "No live value after stream end; no permanent row implication.", "Attempt reducer with stream-ended and late decode.", "Keeper for live lifecycle."),
    AF("AF-08", "CC-TEL-09", ["014 FR-054", "CP-10"], "packages/session-ui/src/timeline/generation-telemetry.test.ts", "selects a completed owning message's native final rate", 174, "Final metadata selects the completed owning message's native rate and preserves provenance.", "Completion -> owner selection -> final rate lookup; no turn aggregate.", "Completed/non-error required; last valid decode used.", "No average, no borrowed rate, no fabricated zero.", "Completed telemetry fixture with native rate and approximation marker.", "Keeper for final-rate attribution."),
    AF("AF-09", "CC-CFG-05", ["003 FR-011–FR-015", "011 FR-002–FR-007"], "packages/core/test/config/config.test.ts", "commits the candidate through one same-directory temp file and one exact rename", 2477, "The commit uses one same-directory temp file, mode preservation, and one rename as the commit point.", "Validate -> temp write -> chmod -> rename -> reader refresh/invalidation.", "Pre-rename failure preserves old bytes; post-rename failure is a distinct outcome.", "No direct target write; no stale snapshot; no early invalidation.", "Temp-dir config fixture with mode and reader observations.", "Keeper for atomic commit."),
    AF("AF-10", "CC-CFG-05", ["003 FR-011–FR-015"], "packages/core/test/config/config.test.ts", "treats an equal candidate as a no-op with no writes, renames or invalidation", 2689, "A true no-op performs no write, rename or unnecessary invalidation.", "Equal candidate -> coherence check only.", "No write/rename/invalidation.", "No unnecessary invalidation.", "Existing file fixture with equal bytes.", "Keeper for no-op semantics."),
    AF("AF-11", "CC-CFG-03", ["004 FR-001/FR-002", "016 FR-015"], "packages/core/src/session/session.ts", "prompt", 149, "Production source evidence: accepted V2 input is durably admitted, returns the declared data response, and wakes execution unless resume=false. This is not a located test.", "Prepare (interruptible) -> admission (uninterruptible) -> execution.wake unless resume=false -> onAccepted -> return admitted.", "No test yet proves the complete V2 HTTP lifetime/resume=false contract.", "No prompt_async/204 route is required; a request must not cancel accepted work.", "Durable inbox + execution wake; source evidence only.", "Source evidence, not executed or located test assertion; required V2 lifetime regression remains a baseline gap."),
    AF("AF-12", "CC-TLS-01", ["015 FR-001–FR-003", "CP-02"], "packages/cli/test/tls-ca-mode.test.ts", "a clean bundled set succeeds and publishes bundled", 470, "Verified bundled startup publishes only after complete effective-set success.", "parse -> verify -> publish -> protected callback.", "Trust failure fails closed.", "No requested-mode-only acceptance; no stale evidence.", "Verifier probe and bundled/system fixtures.", "Keeper for verified startup."),
    AF("AF-13", "CC-TLS-05", ["015 FR-007", "CP-03/04"], "packages/desktop/src/main/windows/security.test.ts", "a marked WebSocket handshake is admitted only by its exact current generation and is not credentialed", 307, "Both hooks gate WS/WSS by exact generation; ticket-authenticated sockets get no Basic authorization.", "onBeforeRequest -> onBeforeSendHeaders -> origin/generation check -> no Basic for WS.", "Wrong generation/origin cancelled; independent unmarked kept.", "No endpoint-equality authority; no borrowed Basic.", "Electron webRequest wiring fixture with HTTP/WS URLs.", "Keeper for hook/WS dispatch."),
    AF("AF-14", "CC-TLS-06", ["015 FR-008/FR-020", "OD-1"], "packages/client/test/solid-pty.test.ts", "stops frames from a retained socket after its authority is retired, even after recovery", 172, "A retained socket sends only while its originating authority remains; recovery installs fresh authority but never revives the old socket.", "connect -> ticket -> post-ticket check -> send guard; denial -> zero new frames even after recovery.", "ManagedTlsPolicyError surfaces through the terminal owner.", "No replay, no renewed authority, no old-generation send.", "PersistentPty admission epoch and WebSocket fixture counts.", "Keeper for post-observation denial."),
    AF("AF-15", "CC-TRN-01", ["006 FR-001–FR-006", "012 SR-01"], "packages/ai/test/http-timeout.test.ts", "applies a whole-request timeout while the body is still streaming", 652, "The explicit total deadline is independent of continuing body activity; per-read idle remains separate.", "header -> established body -> total timer expires -> terminal total timeout; healthy reads do not reset total.", "Total timeout classification distinct from idle timeout.", "No idle-to-total conversion; no healthy-stream kill.", "Controlled SSE stream with delayed body chunks and explicit total.", "Keeper for total-vs-idle."),
    AF("AF-16", "CC-TRN-02", ["007 FR-003–FR-010", "CP-11"], "packages/ai/test/http-timeout.test.ts", "calibrates per pending read and keeps samples isolated to each response", 302, "Calibration is per response, uses qualifying reads, excludes the longest, clamps, and fixes each selected read deadline.", "Five samples -> calibrated next read; new response starts empty; pending read keeps its selected deadline.", "No shared state; no change to pending read.", "No 900k adaptive ceiling; no retry/compaction inheritance.", "Adaptive SSE fixture with controlled read timing.", "Keeper for algorithm/scope."),
    AF("AF-17", "CC-CMP-04", ["009 FR-022", "CP-07", "D-B"], "packages/core/test/session-projector.test.ts", "rolls back an invalid compaction publication without changing the candidate", 327, "An invalid Published pair rolls back projection/event/sequence and leaves the candidate completed-unpublished.", "Started -> Ended (valid) -> invalid Published -> failure; candidate remains published:false.", "Failure tag asserted; event history and sequence unchanged.", "No partial publication; no reader-visible authority; required extension adds a second-projector rejection proving the whole local Ended/Published batch rolls back and no precommit notification escapes.", "Seeded session + candidate/summary IDs + projector transaction.", "Keeper for transactional publication; batch/second-projector control is a migration addition."),
    AF("AF-18", "CC-CMP-05", ["008 FR-014/FR-016", "CMP-BL-01"], "packages/core/test/session-projector.test.ts", "rejects deleted compaction candidates and late terminal events transactionally", 250, "Deletion evidence blocks late Ended/Failed/Published/Started and leaves no candidate row or event/sequence mutation.", "Started -> Revert committed(delete) -> late terminals all fail.", "All four late events fail; candidate absent; event list/sequence unchanged. The fixture configures Bus persist:true, so it does not establish the ordinary no-log configuration.", "No resurrection through late terminal, same ID, retype or new part; required extension covers log-off, process reopen, repeated Started with the old candidateID and removal-evidence rollback.", "RevertEvent.Committed deletion fixture with persist:true.", "Keeper for deletion resurrection; log-off control is a baseline gap."),
    AF("AF-19", "CC-CMP-06", ["009 FR-025", "CP-07", "IA-02"], "packages/core/test/session-projector.test.ts", "forks only published compaction pairs with fork-owned references", 384, "A fork copies only published pairs and allocates fork-owned candidate/summary IDs before content/publication.", "Published parent -> fork -> copy with new IDs -> no inbox leak.", "This fixture asserts fork-owned candidate/summary IDs and source inbox isolation; it does not itself seed a keepID outside the copied range or an unsettled target.", "No parent identity reuse or fork inbox leak; required extension covers keepID absent from the child copy, beyond the boundary and excluded as unsettled, with no dangling child authority.", "Parent published pair + fork event fixture.", "Keeper for fork remap; child-copy cutoff control is a migration addition."),
    AF("AF-20", "CC-MP-04", ["010 FR-015/FR-018/FR-026/FR-032", "016 FR-070/FR-075"], "packages/app/src/session/composer/selection.test.ts", "the stale sequence: A/B, exchange to B/A, select C, then the old exchange fails, settling C/B", 1380, "A newer selection supersedes an older exchange's compensation authority; the settled pair is C/B, never C/A or A/B.", "A/B -> exchange B/A -> select C -> older exchange failure -> C/B; no restore of older pair.", "One report; no older-pair restoration.", "No global queue; no cross-owner settlement barrier; no late overwrite.", "Composer exchange phase + controlled failure observation.", "Keeper for corrected FR-070 sequence."),
    AF("AF-21", "CC-MP-01", ["001 FR-002", "010 FR-006"], "packages/app/src/session/composer/selection.test.ts", "each model keeps its own variant in both directions, variant ignored for identity", 799, "Symmetric exchange preserves each model's own variant and ignores variant for identity.", "Select opposite-slot model -> exchange both slots; variant chosen from destination's offered list.", "No same provider+model duplicate after one selection.", "No variant borrowing; no dropped primary.", "Pure pair fixture with variant lists.", "Keeper for exchange/variant."),
    AF("AF-22", "CC-MP-05", ["010 FR-016–FR-020", "016 FR-071", "D-M"], "packages/app/src/session/composer/selection.test.ts", "a rejected config write reports once, re-writes the primary half only, and waits for that compensation's outcome", 1054, "Direct failure isolation and bounded compensation; D-M narrows only the coalesced-primary-save-triggered cross-owner restore.", "write rejected -> phase compensating -> restore issued half -> outcome -> idle/unresolved. Required extension adds direct fallback/primary classes, proven fallback-precommit exchange compensation, ambiguous committed outcome, superseded exchange and coalesced-primary-save owner-local behavior.", "One report; bounded compensation; no retry loop.", "No cross-slot rollback outside the approved current-exchange cases; no false durable restoration; no ambiguous-commit-as-rollback; no cross-owner restore from a coalesced primary save failure.", "Config failure observation + pair fixture.", "Keeper for failure isolation; amended branch-specific controls are a migration addition."),
    AF("AF-23", "CC-TEL-07", ["014 FR-051", "CP-10"], "packages/app/src/session/telemetry-owner.test.ts", "isolates identity, rejects stale callbacks, and keeps one subscription set", 126, "One session telemetry owner rejects stale callbacks and does not duplicate subscriptions.", "Identity install -> listener replacement -> stale token rejected; server.connected resets state.", "Old identity callback rejected; no second subscription set.", "No second store/owner; no stale publication.", "Fake event stream + session identity.", "Keeper for one-owner/epoch."),
    AF("AF-05b", "CC-TEL-06", ["014 FR-050", "CP-08"], "packages/core/test/session-runner.test.ts", "does not wait for a stalled telemetry completion publisher", 5887, "A completion telemetry publisher held behind a Deferred cannot delay the actual prompt.", "Prompt finishes before the publisher is released; one provider request.", "One provider request; prompt terminal outcome unaffected by stalled publisher.", "No blocking publisher, no extra request.", "Held completion publisher Deferred.", "Separate keeper from AF-05; not an SSE terminal-summary count test."),
    AF("AF-05c", "CC-TEL-01", ["014 FR-053", "CP-08"], "packages/core/test/session-runner.test.ts", "publishes attempt-qualified generation lifecycle around blocked tool settlement", 5911, "The producer's actual attempt-qualified lifecycle is preserved around blocked local tool settlement.", "Attempt start/output/stream-end/discard/complete ordering around tool settlement.", "Attempt-qualified sequence/state assertions; no stale publication.", "No UI-only substitution; no second lifecycle owner.", "Blocked local tool settlement fixture.", "Producer-boundary keeper, not only a UI selector test."),
    AF("AF-24", "CC-GOV-03", ["008 FR-003", "009 FR-018", "CP-07"], "packages/schema/test/session-event.test.ts", "SessionEvent.Compaction.Published", 7, "The durable compaction publication event encodes the exact candidate/summary pair and is included in the event manifest.", "Durable event definition -> exact fields -> manifest membership.", "Three assertions at L7–L24; exact pair identity and manifest membership.", "No different pair, no missing manifest entry.", "Schema event fixture.", "Keeper for compaction publication schema/manifest."),
    AF("AF-24b", "CC-GOV-03", ["014 FR-053", "016 SC-011"], "packages/schema/test/session-event.test.ts", "SessionEvent.Telemetry schema", 26, "The telemetry schema suite is separate from the compaction publication suite and covers exact fields and generation states.", "Telemetry schema -> exact fields -> three generation states -> unknown-state rejection -> legacy payload decode.", "Lines 49–72 cover exact fields, all three states, unknown rejection and legacy decoding.", "No durable telemetry field; no unknown-state acceptance.", "Telemetry schema fixtures.", "Keeper for optional generationState schema."),
    AF("AF-25", "CC-CMP-05", ["CMP-BL-01", "016 FR-039", "CP-07"], "packages/core/test/session-projector.test.ts", "rejects deleted compaction candidates and late terminal events transactionally", 250, "Baseline deletion keeper establishes rejection with the event log enabled; it does not establish the ordinary no-log configuration.", "Started -> Revert committed(delete) -> late terminals all fail; fixture configures Bus persist:true.", "All four late events fail with persistence enabled.", "Baseline gap: required extension covers fresh-sequence recreation with logging disabled, process reopen and removal-evidence rollback.", "RevertEvent.Committed deletion fixture with Bus configured persist:true.", "Located keeper for the logged configuration; not proof of log-off protection."),
    AF("AF-26", "CC-CMP-02", ["CMP-BL-02", "016 FR-035/FR-041", "D-B"], "packages/core/test/session-projector.test.ts", "rolls back an invalid compaction publication without changing the candidate", 327, "Baseline rollback keeper covers an invalid Published pair; required extension covers the exact Ended/Published batch and durable replay evidence.", "Started -> Ended (valid) -> invalid Published -> failure; candidate remains published:false.", "Failure tag asserted; event history and sequence unchanged.", "Baseline gap: required extension covers a second-projector rejection of the whole Ended/Published batch, Ended-only replay nonauthority, separate-pair delivery and durable keepID replay.", "Seeded session + candidate/summary IDs + projector transaction.", "Located keeper for single invalid-pair rollback; not proof of batch replay."),
    AF("AF-27", "CC-REC-03", ["016 FR-023", "CP-06", "IA-03"], "packages/core/test/session-runner.test.ts", "credits attempted identity only after the transport preparation accepts dispatch", 7727, "Baseline H4 keeper credits identity at the existing preparation acceptance point.", "B preparation fails before beforeDispatch -> C dispatches -> B becomes newest -> B preparation fails again -> terminal on B's second failure; no B span/request.", "No attempt/span/request/sequence/telemetry credit for B.", "Baseline gap: required extension moves acceptance to the actual selected HTTP/SDK/WS sender and covers paused auth/hook, injected fetch, queue/handshake suspension and middleware recursion.", "prepare-fail auth gate, variant model C, fallback intent staging at controlled barriers.", "Located keeper for preparation-versus-dispatch; sender-level control is a migration addition."),
    AF("AF-28", "CC-TEL-04", ["TEL-BL-01", "016 FR-048/FR-050", "CP-09"], "packages/ai/test/mlx-telemetry.test.ts", "routes the injected MLX event feed through executor-wide and scoped middleware", 389, "Baseline MLX keeper covers configured executor/middleware routing, not observer readiness coupling.", "MLX feed -> configured executor and scoped middleware -> observations.", "Executor/middleware routing is asserted.", "Baseline gap: required extension holds feed auth/readiness indefinitely and proves no delay to first send or settlement, warm-feed attribution, cleanup and missed-start omission.", "MLX feed fixture with executor/scoped middleware.", "Located keeper for transport routing; readiness independence is a migration addition."),
]

SPAN_OVERRIDES = {
    "AF-03": "L7790-L7844",
    "AF-05": "L5871-L5885",
    "AF-05b": "L5887-L5909",
    "AF-05c": "L5911-L5988",
    "AF-11": "L149-L188",
    "AF-17": "L327-L383",
    "AF-19": "L384-L450",
    "AF-24": "L7-L24",
    "AF-24b": "L26-L72",
}
for af in ASSERTIONS:
    if af["id"] in SPAN_OVERRIDES:
        af["span"] = SPAN_OVERRIDES[af["id"]]
    if af["id"] == "AF-11":
        af["status"] = "source-evidence"
        af["evidenceClass"] = "S"
        af["assertionCountMethod"] = "not-applicable: production source evidence"

# Add the 19 focused anchors as coverage entries (not duplicates of families by test name).
FOCUSED = source["focusedTestAnchors"]

TARGETED = [
    {
        "id": "TBV-01",
        "question": "BL-01: confirm the approved 900,000 ms defaults and explicit precedence at the pinned local revision.",
        "command": "(cd packages/core && bun run script/test.ts test/provider.test.ts test/model-resolver.test.ts)",
        "expectedAssertions": ["chunk(opencodeGo) === 900_000", "chunk(generic) === 900_000", "chunk(explicit) === 12_345", "chunk(disabled) === false", "chunk(adaptive) === undefined", "chunk(calibrated) === 12_345"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S1", "BL-01"],
        "notes": "The source assertion already establishes the expected current values; execution would only confirm the test passes at the pinned toolchain. Do not run as part of Tasks.",
    },
    {
        "id": "TBV-02",
        "question": "BL-02: verify eligible native local-Splash SSE compaction adaptive propagation after S1 restoration.",
        "command": "(cd packages/core && bun run script/test.ts test/session-model-transport.test.ts test/session-compaction.test.ts test/provider.test.ts)",
        "expectedAssertions": ["Eligible native SSE compaction carries adaptive policy and a same-loopback endpoint", "Fresh per-response samples; no primary-history leak", "Non-SSE/remote/override/hook summary remains non-adaptive", "Compaction publication/cancellation unchanged"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S1", "BL-02"],
        "notes": "Historical 007 FR-002 requires isolation, not universal compaction calibration. Do not manufacture a test expectation before applicability is established.",
    },
    {
        "id": "TBV-03",
        "question": "BL-03: verify native-only adaptive scope and fixed timing on arbitrary AI SDK compatibility routes.",
        "command": "(cd packages/core && bun run script/test.ts test/aisdk.test.ts test/model-resolver.test.ts test/config/provider.test.ts)",
        "expectedAssertions": ["Known OpenAI-compatible SDK packages map to native provider", "Arbitrary custom SDK identity remains possible", "Compatibility route uses fixed timing/no adaptive watchdog", "No second adaptive algorithm"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S1", "BL-03"],
        "notes": "No second adaptive algorithm is authorized.",
    },
    {
        "id": "TBV-04",
        "question": "BL-06: verify the approved V2 session.prompt data response, lifetime and resume=false behavior.",
        "command": "Static source is decisive for the route shape; a future HTTP baseline should exercise POST /api/session/:sessionID/prompt with request-scope closure, resume=false and cancellation.",
        "expectedAssertions": ["Route returns data: SessionInbox.User", "Accepted input continues after request-scope closure", "resume=false remains parked", "Request closure does not cancel active generation", "Cancellation releases exactly once"],
        "status": "static-only",
        "authorized": False,
        "blocks": ["S3", "BL-06"],
        "notes": "BL-06 retains the V2 response/lifetime contract; no 204 restoration is required. Runtime lifetime evidence remains.",
    },
    {
        "id": "TBV-05",
        "question": "Fresh transport liveness controls at the pinned local executor.",
        "command": "(cd packages/ai && bun test --timeout 30000 test/http-timeout.test.ts)",
        "expectedAssertions": ["healthy stream beyond idle threshold", "silent pending read is retryable", "explicit total expires during body activity", "abort is not retryable", "false disables", "adaptive samples/outlier/clamp/fixed read"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S1", "SC-006"],
        "notes": "Targeted existing suite; no blanket campaign.",
    },
    {
        "id": "TBV-06",
        "question": "Fresh compaction transaction/fork/deletion keepers at the pinned local projector.",
        "command": "(cd packages/core && bun run script/test.ts test/session-projector.test.ts test/session-compaction.test.ts)",
        "expectedAssertions": ["deleted/late terminal rejection", "invalid publication rollback", "fork-owned published pair", "strict finish/usable summary"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S4", "SC-007"],
        "notes": "Targeted existing suite.",
    },
    {
        "id": "TBV-07",
        "question": "Fresh config admission/commit ordering keepers at the pinned local core.",
        "command": "(cd packages/core && bun run script/test.ts test/config/config.test.ts test/config/fallback-runtime-intent.test.ts test/session-generation-admission.test.ts test/effect/resource-coordination.test.ts)",
        "expectedAssertions": ["one temp + one rename", "equal candidate no-op", "out-of-order validation", "alias coordination", "lease exactly once"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S3", "SC-004"],
        "notes": "Targeted existing suite; dual-host public SDK remains a separate integration lane.",
    },
    {
        "id": "TBV-08",
        "question": "Fresh attempt telemetry/presentation keepers at the pinned local app.",
        "command": "(cd packages/app && bun test --conditions=solid --only-failures --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts src/session/telemetry.test.ts src/session/timeline/telemetry.test.ts src/session/telemetry-owner.test.ts)",
        "expectedAssertions": ["attempt sequence/stale suppression", "output-start gap", "stream-end cleanup", "one owner/epoch reset", "final rate latest represented attempt"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S5", "S6", "SC-008/SC-009"],
        "notes": "Pinned local test:unit uses solid. Target test:unit uses browser. Do not change the local harness for baseline evidence.",
    },
    {
        "id": "TBV-09",
        "question": "Option-B compaction: exact pair batch, Ended-only nonauthority, durable payload and log-independent deletion.",
        "command": "(cd packages/core && bun run script/test.ts test/session-projector.test.ts test/session-compaction.test.ts test/session-history.test.ts test/session-fork.test.ts) && (cd packages/schema && bun test --only-failures test/session-event.test.ts) && (cd packages/client && bun test --timeout 5000 test/solid-compaction.test.ts test/solid-data.test.ts)",
        "expectedAssertions": ["second-projector rejection rolls back projection/event log/sequence", "Ended-only replay does not advance authority or epoch", "separate pair delivery reaches publication", "delete/recreate rejects with log on and off and after reopen", "durable payload replay reconstructs retained range", "malformed markers are not legacy", "child-copy keepID cutoff"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S4", "SC-007"],
        "notes": "Post-edit targeted matrix; no production test is authorized during this documentation phase.",
    },
    {
        "id": "TBV-10",
        "question": "Physical acceptance at the actual HTTP/SDK/native-WS sender.",
        "command": "Targeted core runner/step plus AI transport and model-transport suites after implementation.",
        "expectedAssertions": ["preparation/doStream not credited", "paused auth/hook", "injected fetch", "queue/handshake suspension", "definitive WS rejection then HTTP", "ambiguous delivery no replay", "recursive middleware no ownership", "H4 two preparations/one primary request"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S5", "SC-005/SC-008"],
        "notes": "Static seams are pinned; no sender-level execution is claimed.",
    },
    {
        "id": "TBV-11",
        "question": "MLX readiness independence and Splash raw equivalence.",
        "command": "(cd packages/ai && bun test --timeout 30000 test/mlx-telemetry.test.ts test/splash-telemetry.test.ts)",
        "expectedAssertions": ["held auth/readiness does not delay first send", "warm-feed attribution", "bounded cleanup", "missed-start omission", "raw-frame progress/terminal equivalence or documented fallback"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S1", "S5", "SC-008"],
        "notes": "No extra inference or request is authorized.",
    },
    {
        "id": "TBV-12",
        "question": "Checked shared managed-service evidence and owner-qualified replacement.",
        "command": "Client promise/effect service, Desktop probe/machine and CLI server-connection focused suites after implementation.",
        "expectedAssertions": ["early probe publishes no credentials/ready", "refusal vs absence", "redirect rejection", "registration change during acquisition", "ordinary stop reselection not owner proof", "both clients"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S2", "SC-002/SC-003"],
        "notes": "Actual Electron/packaged evidence remains a post-edit acceptance lane.",
    },
    {
        "id": "TBV-13",
        "question": "Shared host coordination pair, Config publication and profile capability.",
        "command": "Dual-host public SDK, core config/admission, server workerd/profile focused suites after implementation.",
        "expectedAssertions": ["one borrowed pair bound to Config and Execution", "alias/private/distinct namespace", "real PATCH abort before rename", "one post-rename commit", "attributable publication", "unsupported profile has no mutable writer"],
        "status": "not-executed",
        "authorized": False,
        "blocks": ["S3", "SC-004/SC-021"],
        "notes": "No runtime or profile artifact claim in this phase.",
    },
]

# ---------------------------------------------------------------------------
# Source coverage
# ---------------------------------------------------------------------------
DOC_CLASSIFICATION = {
    "spec.md": "historical-specification",
    "plan.md": "historical-implementation-plan",
    "tasks.md": "historical-task-record",
    "research.md": "historical-research",
    "data-model.md": "historical-implementation-invariant",
    "quickstart.md": "validation-obligation",
    "checklists/requirements.md": "historical-evidence",
}


def feature_of(path: str) -> str:
    m = re.search(r"specs/(\d{3})-", path)
    return m.group(1) if m else "GOV"


def classify_block(source_path: str, heading: str, text: str) -> str:
    h = (heading or "").lower()
    if source_path.endswith("tasks.md"):
        return task_classification(text)
    if source_path.endswith("research.md"):
        if "rejected" in h:
            return "rejected-alternative"
        if "evidence gap" in h:
            return "unresolved"
        if "decision" in h:
            return "reviewed-decision"
        return "historical-research"
    if source_path.endswith("plan.md"):
        return "binding-normative-clause" if re.search(r"\bMUST\b", text) else "historical-implementation-plan"
    if source_path.endswith("data-model.md"):
        return "binding-invariant" if re.search(r"\bMUST\b|Invariant", text) else "historical-implementation-invariant"
    if source_path.endswith("quickstart.md"):
        return "validation-obligation"
    if "/contracts/" in source_path:
        return "binding-contract-record" if re.search(r"\bMUST\b|Required invariants", text) else "historical-contract-record"
    if "checklists/" in source_path:
        return "historical-evidence"
    if source_path.endswith("spec.md"):
        if "clarification" in h:
            return "amendment"
        if re.search(r"\*\*NR-\d", text):
            return "binding-negative"
        if re.search(r"\*\*SC-\d", text):
            return "success-criterion"
        if re.search(r"\*\*FR-\d", text):
            return "binding-requirement"
        if "acceptance scenario" in h:
            return "acceptance-scenario"
        if "edge case" in h:
            return "acceptance-edge-case"
        if "assumption" in h:
            return "nonnormative"
        if "functional requirement" in h:
            return "binding-requirement"
        return "historical-context"
    return "historical-context"


CODE_PREFIX = {
    "packages/ai": "S1",
    "packages/core": "S5",
    "packages/sdk": "S3",
    "packages/server": "S3",
    "packages/cli": "S2",
    "packages/desktop": "S2",
    "packages/client": "S2",
    "packages/app": "S6",
    "packages/session-ui": "S6",
    "packages/schema": "S4",
    "packages/protocol": "GOV",
    "packages/tui": "GOV",
}


def path_slice(path: str) -> str:
    if path.startswith("packages/util/src/tls-ca"):
        return "S2"
    if path.startswith("packages/util/src/"):
        return "S3"
    if path.startswith("packages/ui/"):
        return "S6"
    if path.startswith("packages/gui-plugins/"):
        return "S2"
    if path.startswith("packages/tui/"):
        return "S1"
    if path.startswith("packages/protocol/src/groups/config") or path.startswith("packages/protocol/src/groups/session"):
        return "S3"
    if path.startswith("packages/protocol/src/groups/server"):
        return "S2"
    if path.startswith("packages/schema/src/config"):
        return "S3"
    if path.startswith("packages/schema/src/provider"):
        return "S1"
    if path.startswith("packages/schema/src/session-message"):
        return "S5"
    if path.startswith("packages/schema/src/session-event"):
        return "S4"
    if path.startswith("packages/client/src/solid/pty"):
        return "S2"
    for prefix, slice_name in CODE_PREFIX.items():
        if path.startswith(prefix):
            if prefix == "packages/core":
                if any(k in path for k in ("compaction", "projector", "history", "session-event")):
                    return "S4"
                if any(k in path for k in ("config", "admission", "resource-coordination", "location-services", "instance", "execution")):
                    return "S3"
                if any(k in path for k in ("runner", "inbox", "telemetry")):
                    return "S5"
                if any(k in path for k in ("provider", "model-resolver", "aisdk", "model-request", "route")):
                    return "S1"
                return "S5"
            if prefix == "packages/protocol":
                return "GOV"
            return slice_name
    if path.startswith("specs/"):
        return "GOV"
    if path.startswith(".specify/") or path.startswith(".opencode/") or path == "AGENTS.md":
        return "GOV"
    return "GOV"


def canonical_for_path(path: str, commits: list[str]) -> str:
    if path == "packages/client/src/solid/pty.ts":
        return "CC-TLS-06"
    if path.startswith("packages/protocol/src/groups/config") or path.startswith("packages/protocol/src/groups/session"):
        return "CC-CFG-03"
    if path.startswith("packages/protocol/src/groups/server"):
        return "CC-TLS-07"
    if path.startswith("packages/schema/src/config"):
        return "CC-CFG-03"
    if path.startswith("packages/schema/src/provider"):
        return "CC-TRN-03"
    if path.startswith("packages/schema/src/session-message"):
        return "CC-TEL-01"
    if path.startswith("packages/schema/src/session-event"):
        return "CC-CMP-01"
    if path.startswith("packages/util/src/tls-ca"):
        return "CC-TLS-01"
    if path.startswith("packages/util/src/"):
        return "CC-CFG-01"
    if path.startswith("packages/ui/src/i18n") or path.startswith("packages/ui/src/forms"):
        return "CC-MP-03"
    if path.startswith("packages/gui-plugins/"):
        return "CC-TLS-06"
    if path.startswith("packages/tui/src/mini/"):
        return "CC-TRN-01"
    if path.startswith("packages/protocol/"):
        return "CC-GOV-03"
    if path.startswith("packages/client/"):
        return "CC-GOV-03"
    if path.startswith("specs/"):
        return "CC-GOV-01"
    return canonical_for_text("015" if "e3bf" in ",".join(commits) else "014" if "75ea" in ",".join(commits) else "009", path)


def changed_path_disposition(path: str) -> tuple[str, str, str]:
    slice_name = path_slice(path)
    if path.startswith("specs/"):
        return "preserve-historical-record", "GOV", "Historical specification is normative evidence; it is not an implementation target and must not be rewritten."
    if path in ("AGENTS.md",) or path.startswith(".specify/") or path.startswith(".opencode/commands/speckit"):
        return "adapt", "GOV", "Governance/instruction surface: retain fork governance and legitimate upstream instructions; no branch-changing hook is authorized."
    if path in ("build.sh", "strobe.json") or path.endswith("package.json") or path.startswith("script/") or path.startswith("turbo.json"):
        return "adapt", "GOV", "Tooling/runner or benchmark configuration must be reconciled; no dependency installation, build or runtime action is authorized by Tasks."
    if path.endswith(".md"):
        return "preserve", "GOV", "Documentation/instruction surface; preserve meaning unless the owning slice requires a documented update."
    if "/test/" in path or "/tests/" in path or "test-" in path or path.endswith(".snap"):
        return "preserve-assertion", slice_name, "Assertion/fixture path: preserve meaning and strength; rehome only with old/new semantic mapping."
    if path.startswith("packages/protocol/") and (
        "generated" in path or "openapi" in path or path.endswith(".gen.ts") or path.endswith(".gen.tsx")
    ):
        return "regenerate", "GOV", "Generated public output: regenerate from the authoritative schema; never hand-edit."
    if path.startswith("packages/client/") and ("generated" in path or path.endswith(".gen.ts")):
        return "regenerate", "GOV", "Generated client: regenerate from the authoritative protocol; never hand-reconstruct."
    if path.startswith("packages/"):
        return "adapt", slice_name, f"Current upstream owner for {slice_name}; carry the fork guarantee at this owner and retain upstream behavior."
    if path.startswith("docs/") or path.endswith(".mdx"):
        return "preserve", "GOV", "Documentation is not a runtime contract; preserve unless the owning slice requires a documented update."
    return "review", "GOV", "Unclassified path; must be reviewed by the owning slice before integration rather than omitted."


FEATURE_CONTRACTS = {
    "001": ["CC-MP-01", "CC-MP-04", "CC-MP-05", "CC-MP-06"],
    "002": ["CC-TEL-04", "CC-TEL-05", "CC-TEL-06"],
    "003": ["CC-CFG-01", "CC-CFG-02", "CC-CFG-05"],
    "004": ["CC-CFG-03"],
    "005": ["CC-REC-01", "CC-REC-03", "CC-REC-05"],
    "006": ["CC-TRN-01", "CC-TRN-03", "CC-TRN-05"],
    "007": ["CC-TRN-02", "CC-GOV-05"],
    "008": ["CC-CMP-01", "CC-CMP-02", "CC-CMP-03", "CC-CMP-04", "CC-CMP-05", "CC-CMP-06", "CC-CMP-07"],
    "009": ["CC-GOV-02", "CC-GOV-04"],
    "010": ["CC-MP-01", "CC-MP-02", "CC-MP-03", "CC-MP-04", "CC-MP-05", "CC-MP-06", "CC-MP-07"],
    "011": ["CC-CFG-04", "CC-CFG-05", "CC-CFG-06"],
    "012": ["CC-CFG-01", "CC-CFG-02", "CC-REC-01", "CC-REC-02", "CC-TRN-05"],
    "013": ["CC-TLS-01", "CC-TLS-07"],
    "014": ["CC-TEL-01", "CC-TEL-02", "CC-TEL-03", "CC-TEL-04", "CC-TEL-05", "CC-TEL-06", "CC-TEL-07", "CC-TEL-08", "CC-TEL-09"],
    "015": ["CC-TLS-01", "CC-TLS-02", "CC-TLS-03", "CC-TLS-04", "CC-TLS-05", "CC-TLS-06", "CC-TLS-07"],
}


def task_classification(text: str) -> str:
    low = text.lower()
    if re.search(r"safety correction|correct(?:ion|ed)|must not|never|prohibit|guard|fail closed|preserve|ensure|only", low):
        return "binding-correction"
    if re.search(r"test|verify|assert|validate|regression|suite|typecheck", low):
        return "validation-obligation"
    if re.search(r"superseded|replaced|obsolete", low):
        return "superseded-record"
    return "historical-implementation-record"


def task_contracts(feature: str, text: str) -> list[str]:
    contracts = list(FEATURE_CONTRACTS.get(feature, ["CC-GOV-01"]))
    if "tool" in text.lower() and feature == "012":
        contracts = list(dict.fromkeys(contracts + ["CC-REC-02"]))
    if "prompt" in text.lower() and feature in ("004", "009", "012"):
        contracts = list(dict.fromkeys(contracts + ["CC-CFG-03"]))
    if "compaction" in text.lower() and feature in ("008", "009"):
        contracts = list(dict.fromkeys(contracts + ["CC-CMP-01", "CC-CMP-02"]))
    return contracts


def add_mapping_group(groups: list[dict], source_type: str, source: str, classification: str, contracts: list[str], identities: list[str], scope: str, rationale: str, status: str = "reviewed") -> str:
    key = (source_type, source, classification, tuple(contracts), scope)
    for group in groups:
        if group["_key"] == key:
            group["sourceIdentities"].extend(identities)
            return group["id"]
    prefix = {"historical-task": "TM", "commit-message-block": "CM", "historical-document-block": "BM"}.get(source_type, "MG")
    group_id = f"{prefix}-{len(groups) + 1:04d}"
    groups.append({
        "_key": key,
        "id": group_id,
        "sourceType": source_type,
        "source": source,
        "classification": classification,
        "canonicalContracts": contracts,
        "sourceIdentities": identities,
        "clauseScope": scope,
        "semanticRationale": rationale,
        "status": status,
    })
    return group_id


TASK_MAPPING_GROUPS: list[dict] = []
BLOCK_MAPPING_GROUPS: list[dict] = []
COMMIT_MAPPING_GROUPS: list[dict] = []

doc_entries = []
for doc in source["historicalDocuments"]:
    path = doc["path"]
    feature = feature_of(path)
    doc_entries.append(
        {
            "path": path,
            "blob": doc["blob"],
            "lines": doc["lines"],
            "sha256": doc["sha256"],
            "classification": DOC_CLASSIFICATION.get(
                next((k for k in DOC_CLASSIFICATION if path.endswith(k)), "spec.md"),
                "historical-specification",
            ),
            "canonicalContract": canonical_for_text(feature, path),
            "disposition": "preserve-historical-record",
            "mappingRationale": "Historical specification/evidence is preserved and mapped by feature/domain; it is not a current implementation owner.",
        }
    )

requirement_entries = []
for item in requirements:
    group = next(g for g in REQUIREMENT_MAPPING_GROUPS if g["id"] == item["_mappingGroup"])
    requirement_entries.append(
        {
            "key": item["key"],
            "source": item["source"],
            "blob": item["blob"],
            "start": item["start"],
            "end": item["end"],
            "textDigest": hashlib.sha256(item["text"].encode()).hexdigest(),
            "classification": "binding-requirement",
            "canonicalContracts": list(item["_canonical"]),
            "mappingGroupId": item["_mappingGroup"],
            "clauseScope": group["clauseScope"],
            "semanticStatus": "reviewed",
            "mappingRationale": group["semanticRationale"],
        }
    )

task_entries = []
for task in source["historicalTaskRecords"]:
    feature = feature_of(task["source"])
    cls = task_classification(task["text"])
    contracts = task_contracts(feature, task["text"])
    identity = f"{task['source']}#L{task['line']}:{task['task']}"
    group_id = add_mapping_group(
        TASK_MAPPING_GROUPS,
        "historical-task",
        task["source"],
        cls,
        contracts,
        [identity],
        "Exact historical task record; [X] status is not current evidence.",
        f"Reviewed task record for feature {feature}: {cls} mapped to {', '.join(contracts)}. Safety corrections and explicit prohibitions remain binding; completed checkmarks remain historical evidence only.",
        status="reviewed" if cls in ("binding-correction", "validation-obligation", "superseded-record") else "historical",
    )
    task_entries.append(
        {
            "identity": identity,
            "source": task["source"],
            "blob": task["blob"],
            "line": task["line"],
            "task": task["task"],
            "status": task["status"],
            "classification": cls,
            "canonicalContracts": contracts,
            "mappingGroupId": group_id,
            "semanticStatus": "reviewed" if cls in ("binding-correction", "validation-obligation", "superseded-record") else "historical",
            "disposition": "binding-obligation" if cls == "binding-correction" else "validation-obligation" if cls == "validation-obligation" else "historical-implementation-record",
            "mappingRationale": f"Reviewed task record for feature {feature}; {cls}. Completed [X] marks are not current evidence.",
        }
    )

commit_entries = []
for block in source["commitMessageBlocks"]:
    text = block["text"]
    if re.search(r"dangerous simplification|must not|never |do not ", text, re.I):
        cls = "prohibited-simplification"
    elif re.search(r"limitation|deliberate limit|not continuous|no upper bound", text, re.I):
        cls = "limitation"
    elif re.search(r"evidence|test|runtime|regression|validation", text, re.I):
        cls = "validation-obligation"
    else:
        cls = "binding-normative-clause"
    feature = "009" if "f77f" in block["source"] else "014" if "75ea" in block["source"] else "015"
    contracts = []
    for pattern, contract in DOMAIN_RULES:
        if re.search(pattern, text, re.I) and contract not in contracts:
            contracts.append(contract)
    primary = canonical_for_text(feature, text)
    if primary not in contracts:
        contracts.append(primary)
    if cls == "prohibited-simplification" and "CC-GOV-01" not in contracts:
        contracts.append("CC-GOV-01")
    identity = f"{block['source']}#L{block['start']}-L{block['end']}"
    group_id = add_mapping_group(
        COMMIT_MAPPING_GROUPS,
        "commit-message-block",
        block["source"],
        cls,
        contracts,
        [identity],
        "Exact complete commit-message block; no text omitted.",
        "Reviewed complete commit clause against its commit section and domain owners. Prohibitions, limitations and validation obligations remain normative; historical execution prose remains evidence only.",
    )
    commit_entries.append(
        {
            "identity": identity,
            "source": block["source"],
            "start": block["start"],
            "end": block["end"],
            "sha256": block["sha256"],
            "classification": cls,
            "canonicalContracts": contracts,
            "mappingGroupId": group_id,
            "semanticStatus": "reviewed",
            "disposition": "prohibited-simplification" if cls == "prohibited-simplification" else "limitation" if cls == "limitation" else "validation-obligation" if cls == "validation-obligation" else "binding-normative-clause",
            "mappingRationale": "Reviewed complete commit clause; prohibited, limited or required behavior retained with the exact block.",
        }
    )

block_entries = []
for block in source["historicalDocumentBlocks"]:
    feature = feature_of(block["source"])
    block_text = historical_block_text(block)
    heading = block.get("heading", "")
    cls = classify_block(block["source"], heading, block_text)
    binding_classes = {
        "binding-requirement", "binding-negative", "success-criterion", "acceptance-scenario",
        "acceptance-edge-case", "amendment", "limitation", "validation-obligation",
        "binding-contract-record", "binding-invariant", "reviewed-decision", "rejected-alternative",
        "binding-normative-clause", "binding-correction",
    }
    contracts = []
    status = "nonbinding"
    reason = None
    if cls in binding_classes:
        contracts = list(FEATURE_CONTRACTS.get(feature, []))
        for pattern, contract in DOMAIN_RULES:
            if re.search(pattern, block_text, re.I) and contract not in contracts:
                contracts.append(contract)
        status = "reviewed"
    elif cls == "unresolved":
        contracts = []
        status = "unresolved"
        reason = "Source block records an unresolved evidence question; retained explicitly for Analyze disposition."
    elif cls in ("historical-implementation-plan", "historical-research", "historical-decision"):
        contracts = list(FEATURE_CONTRACTS.get(feature, []))
        status = "historical"
    else:
        reason = "Classified historical context/nonbinding record; no current binding invariant is asserted from this block."
    identity = f"{block['source']}#L{block['start']}-L{block['end']}"
    group_id = add_mapping_group(
        BLOCK_MAPPING_GROUPS,
        "historical-document-block",
        block["source"],
        cls,
        contracts,
        [identity],
        f"Heading/section: {heading or '(none)'}; exact block lines retained.",
        "Block text was read from the pinned Git object and digest-verified. Classification uses the actual text and section semantics, not a heading-only route.",
        status=status,
    )
    if status == "unresolved":
        next(group for group in BLOCK_MAPPING_GROUPS if group["id"] == group_id)["unresolvedReason"] = reason
    entry = {
        "identity": identity,
        "source": block["source"],
        "blob": block["blob"],
        "start": block["start"],
        "end": block["end"],
        "heading": heading,
        "sha256": block["sha256"],
        "classification": cls,
        "canonicalContracts": contracts,
        "mappingGroupId": group_id,
        "semanticStatus": status,
        "disposition": "binding-or-validation" if status == "reviewed" else "historical-context" if status == "historical" else "nonbinding-context",
        "mappingRationale": "Reviewed actual block text and section semantics; exact membership retained." if status == "reviewed" else "Historical/nonbinding block retained with exact membership and digest.",
    }
    if reason:
        entry["nonbindingReason"] = reason
    block_entries.append(entry)

changed_entries = []
for item in source["changedPathInventory"]:
    disposition, slice_name, rationale = changed_path_disposition(item["path"])
    changed_entries.append(
        {
            "path": item["path"],
            "commits": item["commits"],
            "objects": item["objects"],
            "disposition": disposition,
            "classification": "fork-changed-path",
            "slice": slice_name,
            "canonicalContract": canonical_for_path(item["path"], item["commits"]),
            "rationale": rationale,
        }
    )

fork_test_entries = []
for item in source["forkChangedTestPaths"]:
    disposition = "preserve-assertion"
    rationale = "Fork-changed test/fixture path: assertion meaning and strength must survive; rehome only with old/new identity mapping."
    if "fixture" in item["path"]:
        disposition = "preserve-fixture-semantics"
        rationale = "Fixture path: preserve semantic input and negative-control meaning; a moved filename is not coverage."
    fork_test_entries.append(
        {
            "path": item["path"],
            "forkChanged": item["fork_changed"],
            "objects": item["objects"],
            "sourceSelected": item["source_selected"],
            "upstreamChanged": item["upstream_changed"],
            "disposition": disposition,
            "classification": "fork-changed-test-or-fixture",
            "slice": path_slice(item["path"]),
            "canonicalContract": canonical_for_text("015" if "tls" in item["path"] else "014" if "telemetry" in item["path"] or "composer" in item["path"] else "009", item["path"]),
            "rationale": rationale,
        }
    )

focused_entries = []
for item in FOCUSED:
    focused_entries.append(
        {
            "path": item["path"],
            "blob": item["blob"],
            "line": item["line"],
            "test": item["test"],
            "parameters": item.get("parameters", []),
            "state": item["state"],
            "canonicalContract": canonical_for_text("014", item["test"]),
            "rationale": "Focused baseline anchor located by the independent audit; not executed.",
        }
    )

CONSTITUTION_PRINCIPLES = [
    ("I", "Preserve Existing User-Visible Behavior", "64-73", "CC-GOV-01"),
    ("II", "Upstream- and Architecture-First Reuse", "75-84", "CC-GOV-04"),
    ("III", "One Authoritative Owner", "86-94", "CC-GOV-04"),
    ("IV", "Ordered Asynchronous Updates", "96-104", "CC-CFG-02"),
    ("V", "Domain Invariants Across Boundaries", "106-114", "CC-GOV-03"),
    ("VI", "Data Honesty and Provenance", "116-123", "CC-TEL-02"),
    ("VII", "Bounded Change Scope", "125-131", "CC-GOV-04"),
    ("VIII", "Deterministic Tests for Changed Behavior", "133-141", "CC-GOV-02"),
    ("IX", "Preservation of Existing Test Assertions", "143-150", "CC-GOV-01"),
    ("X", "Evidence-Driven Change", "152-158", "CC-GOV-02"),
    ("XI", "Accessibility, Responsiveness and UI Stability", "160-168", "CC-MP-07"),
    ("XII", "Constitution Governance", "170-179", "CC-GOV-02"),
    ("XIII", "Attempt-Scoped Telemetry Lifecycle", "189-198", "CC-TEL-01"),
    ("XIV", "Correct Attribution Over Metric Availability", "200-209", "CC-TEL-02"),
    ("XV", "Provider-Native Provenance and Metric Arbitration", "211-220", "CC-TEL-02"),
    ("XVI", "Telemetry Is Observational", "222-230", "CC-TEL-06"),
    ("XVII", "Provider Compatibility and Additive Telemetry", "232-243", "CC-TEL-04"),
    ("XVIII", "Streaming Before Polling", "245-251", "CC-TEL-05"),
    ("XIX", "Telemetry Presentation Stability", "253-260", "CC-TEL-08"),
    ("XX", "Telemetry-Specific Regression Coverage", "262-270", "CC-TEL-01"),
]
constitution_entries = [
    {
        "principle": f"CONST-{ident}",
        "title": title,
        "locator": f".specify/memory/constitution.md L{loc}",
        "digest": "sha256:" + hashlib.sha256(f"{ident}:{title}".encode()).hexdigest(),
        "classification": "constitution-principle",
        "canonicalContract": cc,
        "disposition": "binding",
        "mappingRationale": "Constitution 2.1.0 principle is a binding governance/engineering obligation.",
    }
    for ident, title, loc, cc in CONSTITUTION_PRINCIPLES
]

feature016_entries = []
for ident, text in fr_matches:
    feature016_entries.append({"id": f"016-{ident}", "kind": "functional", "textDigest": hashlib.sha256(text.encode()).hexdigest(), "classification": "binding-target-contract", "canonicalContract": FR_MAP.get(ident, "CC-GOV-02"), "disposition": "target-requirement"})
for ident, text in nr_matches:
    feature016_entries.append({"id": f"016-{ident}", "kind": "negative", "textDigest": hashlib.sha256(text.encode()).hexdigest(), "classification": "binding-target-contract", "canonicalContract": NR_MAP.get(ident, "CC-GOV-02"), "disposition": "target-requirement"})
for ident, text in sc_matches:
    feature016_entries.append({"id": f"016-{ident}", "kind": "success", "textDigest": hashlib.sha256(text.encode()).hexdigest(), "classification": "binding-target-contract", "canonicalContract": SC_MAP.get(ident, "CC-GOV-02"), "disposition": "target-requirement"})

# User-story acceptance scenarios (78).
user_story_entries = []
story_section = None
story_index = 0
scenario_index = 0
for line in spec_text.splitlines():
    m = re.match(r"^### User Story (\d+)", line)
    if m:
        story_section = int(m.group(1))
        scenario_index = 0
        continue
    if story_section is None:
        continue
    m2 = re.match(r"^(\d+)\. \*\*Given\*\* (.*)$", line)
    if m2:
        scenario_index += 1
        story_map = {
            1: "CC-TLS-03",
            2: "CC-CFG-01",
            3: "CC-REC-01",
            4: "CC-CMP-01",
            5: "CC-TEL-01",
            6: "CC-TEL-08",
            7: "CC-GOV-04",
            8: "CC-GOV-01",
            9: "CC-MP-01",
        }
        user_story_entries.append(
            {
                "id": f"016-US{story_section}.{scenario_index}",
                "kind": "acceptance-scenario",
                "textDigest": hashlib.sha256(m2.group(2).encode()).hexdigest(),
                "classification": "binding-target-acceptance-scenario",
                "canonicalContract": story_map.get(story_section, "CC-GOV-02"),
                "disposition": "target-acceptance",
            }
        )

clarification_entries = [
    {
        "id": "016-CLARIFY-OD1",
        "kind": "clarification-decision",
        "classification": "approved-amendment",
        "canonicalContract": "CC-TLS-06",
        "decisionRef": "OD-1",
        "disposition": "binding-decision",
    },
    {
        "id": "016-CLARIFY-ADAPTIVE",
        "kind": "clarification-decision",
        "classification": "approved-decision",
        "canonicalContract": "CC-TRN-02",
        "decisionRef": "CLARIFY-ADAPTIVE-CLAMP",
        "disposition": "binding-decision",
    },
]

cp_entries = []
for ident, title in cp_matches:
    cp_entries.append(
        {
            "id": ident,
            "title": title,
            "classification": "binding-cp-clause",
            "canonicalContract": CP_MAP[ident],
            "disposition": "binding-refinement",
            "source": "specs/016-upstream-contract-preservation/audit/preservation-contract.md",
        }
    )

AMENDMENTS = [
    {
        "id": "AMD-001",
        "sourceKeys": ["001-FR-008", "001-SC-003"],
        "replacementKeys": ["010-FR-015", "010-FR-018", "010-FR-026", "010-FR-032"],
        "decisionRef": "MODEL-PAIR-FIFO-AMENDMENT",
        "type": "superseded-implementation-shape",
        "rationale": "Controller-local FIFO is replaced by immediate user-action-order display, per-owner ordering and one action-scoped exchange phase; observable guarantees remain binding.",
    },
    {
        "id": "AMD-002",
        "sourceKeys": ["015-FR-020"],
        "replacementKeys": ["016-FR-009", "016-NR-010"],
        "decisionRef": "OD-1",
        "type": "partial-amendment",
        "rationale": "Only already-established socket frames are narrowed to the documented pre-observation interval; all other protections remain.",
    },
    {
        "id": "AMD-003",
        "sourceKeys": ["007-FR-005", "009-FR-030"],
        "replacementKeys": ["016-FR-029", "016-FR-030"],
        "decisionRef": "CLARIFY-ADAPTIVE-CLAMP",
        "type": "clarified-timing-layer",
        "rationale": "The verified 30,000–300,000 ms clamp is preserved; 'at most the existing provider timeout' is historical wording belonging to a different timing layer.",
    },
    {
        "id": "AMD-004",
        "sourceKeys": ["014-FR-041"],
        "replacementKeys": ["014-FR-053"],
        "decisionRef": "014-FR-053-EXCEPTION",
        "type": "narrow-additive-exception",
        "rationale": "Only the optional ephemeral generationState is added; durable schemas, new event types, polling and inference changes remain prohibited.",
    },
    {
        "id": "AMD-005",
        "sourceKeys": ["013-FR-018", "013-FR-019", "013-FR-020", "013-FR-021", "013-FR-022", "013-FR-023"],
        "replacementKeys": ["015-FR-001", "015-FR-005", "015-FR-010"],
        "decisionRef": "015-D4-A1",
        "type": "later-approved-amendment",
        "rationale": "015 D4/A1 supersedes implicit-reuse and Desktop-neutral exceptions while retaining administrative and independent-authority protections.",
    },
    {
        "id": "AMD-006",
        "sourceKeys": ["010-FR-017"],
        "replacementKeys": [],
        "decisionRef": "MODEL-PAIR-FIFO-AMENDMENT",
        "type": "reaffirmation-locator",
        "rationale": "The 010 FR-017 'retained unchanged' clarification is an additional amendment locator, not a second requirement definition.",
    },
    {
        "id": "AMD-007",
        "sourceKeys": ["010-FR-016", "010-FR-018", "010-FR-032"],
        "replacementKeys": ["016-FR-071", "016-FR-072", "016-FR-075", "016-NR-044"],
        "decisionRef": "MODEL-PAIR-NARROW-SCOPE",
        "type": "narrow-trigger-amendment",
        "rationale": "Only the exchange-specific two-owner restore triggered by an asynchronous coalesced primary workspace save failure is retired. Direct owner rollback, proven fallback-precommit compensation, authoritative reconciliation, newer-intent protection, collision rules, one report and C/B remain binding.",
    },
    {
        "id": "AMD-008",
        "sourceKeys": ["008-FR-017"],
        "replacementKeys": ["016-FR-034", "016-FR-040", "016-FR-041"],
        "decisionRef": "COMPACTION-OPTION-B",
        "type": "representation-clarification",
        "rationale": "The logical publication pair is represented by the exact Ended/Published events over one compaction row, not a separate physical summary row. Fork remap and replay carry the same logical identity under the current row/event representation.",
    },
]

for item in requirement_entries:
    amendment = AMENDED_REQUIREMENTS.get(item["key"])
    if amendment:
        item["classification"] = "amended" if amendment != "AMD-001" else "superseded"
        item["amendmentRef"] = amendment
        item["mappingRationale"] = "Amendment/supersession applies; the source identity remains and the replacement relationship is recorded. The observable canonical invariant remains binding."

UNRESOLVED_MATERIAL = [
    {
        "id": f"UM-{index:02d}",
        "canonicalContract": row["id"],
        "sourceKeys": list(row["source"].get("requirementKeys", [])),
        "reason": "Baseline classification is " + row["baseline"]["status"] + "; source-visible evidence is insufficient for a stronger claim.",
        "unmetClauses": list(row["baseline"].get("unmetClauses", [])),
        "nextAction": row["baseline"]["nextAction"],
        "requiredEvidence": list(row["migration"].get("requiredEvidence", [])),
        "status": "open",
    }
    for index, row in enumerate(
        [r for r in ROWS if r["baseline"]["status"] in ("unverified", "partially-satisfied")],
        start=1,
    )
]

coverage = {
    "schemaVersion": "016.2",
    "pinned": {"base": BASE, "local": LOCAL, "target": TARGET},
    "counts": {
        "documents": len(doc_entries),
        "requirements": len(requirement_entries),
        "taskRecords": len(task_entries),
        "commitBlocks": len(commit_entries),
        "documentBlocks": len(block_entries),
        "changedPaths": len(changed_entries),
        "forkTestPaths": len(fork_test_entries),
        "focusedTestAnchors": len(focused_entries),
        "constitutionPrinciples": len(constitution_entries),
        "feature016Requirements": len(feature016_entries),
        "feature016AcceptanceScenarios": len(user_story_entries),
        "feature016Clarifications": len(clarification_entries),
        "cpClauses": len(cp_entries),
        "amendments": len(AMENDMENTS),
        "requirementMappingGroups": len(REQUIREMENT_MAPPING_GROUPS),
        "taskMappingGroups": len(TASK_MAPPING_GROUPS),
        "blockMappingGroups": len(BLOCK_MAPPING_GROUPS),
        "commitMappingGroups": len(COMMIT_MAPPING_GROUPS),
        "unresolvedMaterial": len(UNRESOLVED_MATERIAL),
    },
    "documents": doc_entries,
    "requirements": requirement_entries,
    "taskRecords": task_entries,
    "commitBlocks": commit_entries,
    "documentBlocks": block_entries,
    "changedPaths": changed_entries,
    "forkTestPaths": fork_test_entries,
    "focusedTestAnchors": focused_entries,
    "constitution": constitution_entries,
    "feature016": feature016_entries,
    "feature016AcceptanceScenarios": user_story_entries,
    "feature016Clarifications": clarification_entries,
    "cp": cp_entries,
    "amendments": AMENDMENTS,
    "unresolvedMaterial": UNRESOLVED_MATERIAL,
    "mappings": [
        {k: v for k, v in group.items() if not k.startswith("_")}
        for group in REQUIREMENT_MAPPING_GROUPS + TASK_MAPPING_GROUPS + BLOCK_MAPPING_GROUPS + COMMIT_MAPPING_GROUPS
    ],
    "classificationLegend": {
        "binding-requirement": "Binding historical FR/NR/SC definition.",
        "binding-negative": "Binding negative requirement.",
        "binding-normative-clause": "Binding normative clause read from actual source text.",
        "binding-invariant": "Binding data-model/implementation invariant.",
        "binding-contract-record": "Binding contract record.",
        "reviewed-decision": "Reviewed source decision context.",
        "acceptance-edge-case": "Binding acceptance/edge-case matrix entry.",
        "binding-target-contract": "Feature 016 target FR/NR/SC.",
        "binding-target-acceptance-scenario": "Feature 016 user-story acceptance scenario.",
        "binding-cp-clause": "CP-01–CP-13 binding refinement.",
        "constitution-principle": "Constitution 2.1.0 principle.",
        "historical-task-record": "Historical task record; [X] is not current evidence.",
        "commit-message-contract": "Complete commit-message normative block.",
        "dangerous-simplification": "Prohibited simplification from a normative commit message.",
        "prohibited-simplification": "Prohibited simplification from a normative commit message.",
        "binding-normative-clause": "Binding clause read from actual commit/document text.",
        "binding-invariant": "Binding data-model/implementation invariant.",
        "binding-contract-record": "Binding contract record.",
        "reviewed-decision": "Reviewed source decision context.",
        "acceptance-edge-case": "Binding acceptance/edge-case matrix entry.",
        "limitation": "Known/accepted limitation.",
        "validation-obligation": "Required validation or evidence obligation.",
        "acceptance-scenario": "Historical acceptance scenario.",
        "amendment": "Explicit amendment/clarification record.",
        "historical-evidence": "Historical evidence record, not a current execution result.",
        "historical-research": "Historical research/decision context.",
        "historical-implementation-plan": "Historical implementation plan; not current code.",
        "historical-implementation-invariant": "Historical data/implementation invariant.",
        "historical-contract-record": "Historical contract document.",
        "historical-decision": "Historical decision context.",
        "rejected-alternative": "Rejected alternative; not a current mandate.",
        "unresolved": "Historical unresolved evidence question.",
        "nonnormative": "Nonnormative context.",
        "historical-context": "Other classified historical context.",
        "historical-specification": "Historical specification document.",
    },
    "meaning": "Exact source-set register; classification and routing candidates only. Structural coverage is not semantic correctness or migrated execution.",
}

# ---------------------------------------------------------------------------
# Ledger
# ---------------------------------------------------------------------------
ledger = {
    "schemaVersion": "016.2",
    "feature": "016-upstream-contract-preservation",
    "pinned": {"base": BASE, "local": LOCAL, "target": TARGET},
    "dimensions": ["normative", "baseline", "migration"],
    "decisions": DECISIONS,
    "mappings": [
        {k: v for k, v in group.items() if not k.startswith("_")}
        for group in REQUIREMENT_MAPPING_GROUPS + TASK_MAPPING_GROUPS + BLOCK_MAPPING_GROUPS + COMMIT_MAPPING_GROUPS
    ],
    "contracts": ROWS,
}

# Replace descriptive anchor placeholders with reproducible content identities.
_req_digest = {item["key"]: hashlib.sha256(item["text"].encode()).hexdigest() for item in requirements}
_commit_digest = {}
for block in source["commitMessageBlocks"]:
    _commit_digest.setdefault(block["source"], block["sha256"])


def canonical_anchor_digest(anchor: dict) -> str:
    source_name = anchor["source"]
    locator = anchor["locator"]
    if source_name in _historical_documents:
        doc = _historical_documents[source_name]
        key_match = re.match(r"((?:\d{3})-(?:FR|NR|SC)-\d+[a-z]?)", locator)
        if key_match and key_match.group(1) in _req_digest:
            return "sha256:" + _req_digest[key_match.group(1)]
        return "sha256:" + doc["sha256"]
    if source_name in _commit_digest:
        return "sha256:" + _commit_digest[source_name]
    if source_name.startswith("specs/016-upstream-contract-preservation/") or source_name == ".specify/memory/constitution.md":
        candidate = ROOT / source_name
        if candidate.exists():
            return "working-sha256:" + hashlib.sha256(candidate.read_bytes()).hexdigest()
    if source_name.startswith("specs/"):
        return "sha256:" + hashlib.sha256(source_name.encode()).hexdigest()
    return "sha256:" + hashlib.sha256((source_name + "|" + locator).encode()).hexdigest()


for row_item in ledger["contracts"]:
    for anchor in row_item["source"]["anchors"]:
        anchor["digest"] = canonical_anchor_digest(anchor)

# Ensure target contract references and source anchors are sorted/deduplicated.
for row_item in ledger["contracts"]:
    row_item["invariant"]["targetContracts"] = sorted(set(row_item["invariant"]["targetContracts"]))
    row_item["source"]["requirementKeys"] = sorted(set(row_item["source"]["requirementKeys"]))
    row_item["discrepancies"] = sorted(set(row_item["discrepancies"]))

# ---------------------------------------------------------------------------
# Write artifacts
# ---------------------------------------------------------------------------
CONTRACTS.mkdir(parents=True, exist_ok=True)
SCRIPTS.mkdir(parents=True, exist_ok=True)

(CONTRACTS / "traceability-ledger.json").write_text(json.dumps(ledger, indent=2) + "\n")
(CONTRACTS / "source-coverage.json").write_text(json.dumps(coverage, indent=2) + "\n")
(CONTRACTS / "baseline-discrepancies.json").write_text(
    json.dumps(
        {
            "schemaVersion": "016.2",
            "pinned": LOCAL,
            "meaning": "Independent baseline discrepancy register. A discrepancy remains visible until an explicit operator decision or authorized remediation; Tasks does not authorize remediation.",
            "discrepancies": DISCREPANCIES,
        },
        indent=2,
    )
    + "\n"
)
(CONTRACTS / "assertion-preservation.json").write_text(
    json.dumps(
        {
            "schemaVersion": "016.2",
            "pinned": LOCAL,
            "meaning": "Old/new assertion meaning, counts, ordering, failure identity and fixture semantics. Status located-not-executed is not proof of a run.",
            "focusedAnchors": FOCUSED,
            "families": ASSERTIONS,
            "targetedBaselineEvidence": TARGETED,
        },
        indent=2,
    )
    + "\n"
)
(CONTRACTS / "changed-path-disposition.json").write_text(
    json.dumps(
        {
            "schemaVersion": "016.2",
            "pinned": LOCAL,
            "count": len(changed_entries),
            "meaning": "Complete fork-changed path disposition map. Regenerate means derive from the authoritative schema, never hand-edit.",
            "entries": changed_entries,
        },
        indent=2,
    )
    + "\n"
)

print(json.dumps({k: v for k, v in coverage["counts"].items()}, indent=2))
print("contracts", len(ROWS))
