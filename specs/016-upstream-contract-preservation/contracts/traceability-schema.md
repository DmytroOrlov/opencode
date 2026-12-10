# Traceability ledger contract — three independent dimensions (Tasks revision)

The [JSON Schema](traceability-schema.json) is the structural contract for `traceability-ledger.json`. The [preservation annex](../audit/preservation-contract.md) defines semantic closure. The [source census](../audit/source-index.json) is input, not a completed ledger. The [validator](../scripts/validate-traceability.py) checks source-set equality and structural integrity; it does not establish semantic correctness.

## Why the former `status` field was replaced

The prior row schema had one general `status` (`established`, `unresolved`, `baseline-gap`, `baseline-defect`, `blocked`). That field conflated three questions that must be answered independently:

1. **Normative dimension** — is the historical obligation binding, amended, superseded, evidence, implementation detail, a rejected alternative, a limitation, or unresolved? Applicability and amendment history live here.
2. **Baseline dimension** — what does the pinned local implementation at `75eac78b27f20096e95b832034208aab0882693f` actually do? Compliance is assessed independently of whether migration is planned or proven.
3. **Migration dimension** — what will the migration do, what evidence is required, and has migrated acceptance evidence been produced? Static local compliance never implies successful migrated execution.

A row can therefore be: binding normative obligation; locally violated; migration planned to adapt; migrated evidence not claimed. Or: binding; locally satisfied; migration must preserve; migrated evidence pending. Neither combination can be represented by one `status`.

## Row shape

Every canonical contract row has:

- `id` — stable `CC-<DOMAIN>-NN` identity.
- `title` — short canonical invariant name.
- `normative` — `classification`, `applicability`, optional `amendment` (`supersededBy`, `replacement`, `decisionRef`, `relationship`) and nonempty rationale.
- `invariant` — `observable` guarantee, `forbidden` negative behavior, and `targetContracts` (016 FR/NR/SC and CP identifiers).
- `ownership` — current owner paths, migration slice(s), and `upstreamChange` disposition/references/rationale.
- `source` — the union of historical requirement keys mapped to this canonical invariant, `mappingGroups` references, and exact locators (`source`, `locator`, `digest`, optional excerpt). A requirement may appear in several rows; `requirementKeys` is a convenience union, not a one-to-one claim.
- top-level `mappings` — reviewed, exact-membership mapping groups for requirements, historical tasks, commit-message blocks and document blocks. Each group states `sourceKeys` or `sourceIdentities`, one or more `canonicalContracts`, clause scope, semantic rationale, amendment reference and evidence expectation. `status: reviewed` means the mapping is reviewed; `historical`, `nonbinding` and `unresolved` groups are explicitly labelled and cannot masquerade as reviewed coverage.
- `baseline` — required independent baseline record (below).
- `migration` — planned disposition/status, required evidence, migrated evidence status/references/rationale.
- `assertions` — existing assertion identities, relocated identities, required new assertions, disposition, rationale.
- `discrepancies` — `BL-NN`, `CMP-BL-NN` or `TEL-BL-NN` references whose exact observed behavior, cause and proposed disposition are in `baseline-discrepancies.json`.

## Baseline record (required on every row)

| Field | Contract |
| --- | --- |
| `revision` | Exact pinned local SHA; schema constrains it to `75eac78b27f20096e95b832034208aab0882693f`. |
| `status` | `satisfied`, `partially-satisfied`, `violated`, `accepted-deviation`, `superseded`, `not-applicable`, `unverified`. |
| `observedBehavior` | Concrete current behavior, not a restatement of the requirement. |
| `evidence` | Exact source/assertion/historical-execution/artifact records with path, blob, symbol, locator and detail. |
| `evidenceKind` | `static-source`, `located-assertion`, `historical-execution`, `fresh-execution`, `artifact-evidence`, `unavailable`. |
| `unmetClauses` | Explicit unmet parts. Empty only for a justified `satisfied` row. |
| `cause` | `approved-amendment`, `inherited-upstream-behavior`, `previous-migration-loss`, `existing-fork-defect`, `deliberate-limitation`, `missing-evidence`, `not-applicable`, `unresolved-cause`. |
| `rationale` | Nonempty explanation of the classification. |
| `decisionRef` | Required for `accepted-deviation` and `superseded`; must name a `decisions` entry. |
| `nextAction` | `preserve`, `restore`, `adapt`, `obtain-evidence`, `explicit-operator-decision`, `approved-retirement`. |

Mapping rules:

- The 511 historical requirement keys must appear exactly once across reviewed requirement mapping groups. Multi-clause keys may link to several canonical contracts; the validator compares unique key sets independently of edge count.
- Every row's `source.mappingGroups` must equal the reviewed groups that name that row; every group's source membership must be reflected in the coverage register.
- Regex/keyword routing is only a candidate aid. A `reviewed` group must have a nonempty semantic rationale and clause scope; candidate/keyword-only language cannot be labelled reviewed.
- Task records are classified as binding corrections, validation obligations, historical implementation records or superseded records; they are not all evidence-only.
- Historical document blocks are read from the pinned Git object and digest-verified. Blocks are classified from actual text and section semantics, not headings alone. Nonbinding blocks carry an explicit nonbinding reason; reviewed blocks carry canonical contracts.
- Complete commit-message blocks receive specific clause dispositions: binding normative clause, prohibited simplification, limitation or validation obligation.

Rules enforced by the schema:

- `satisfied` requires at least one evidence record and an empty `unmetClauses` list.
- `partially-satisfied` and `violated` require at least one evidence record and at least one unmet clause.
- `accepted-deviation` and `superseded` require `decisionRef`.
- `not-applicable` requires `cause: not-applicable`.
- Evidence is never fabricated: an existing test assertion is evidence of expected behavior, not proof of a test run. `evidenceKind: located-assertion` says exactly that.
- `unverified` is not a synonym for `violated`. It records missing runtime, transport, trust, concurrency or artifact evidence while the source-visible behavior may be compatible.

## Migration record (independent)

| Field | Contract |
| --- | --- |
| `disposition` | `preserve`, `restore`, `adapt`, `preserve-accepted-limitation`, `revalidate`, `awaiting-bounded-evidence`, `awaiting-operator-decision`, `retire`. |
| `status` | Planning/evidence state, not execution state. |
| `requiredEvidence` | Nonempty exact evidence list for the migrated boundary. |
| `migratedEvidence.status` | `not-claimed`, `pending`, `proven`, `failed`. |
| `migratedEvidence.references` | Required when `proven`. |
| `migratedEvidence.rationale` | Nonempty; must distinguish static baseline compliance from migrated execution. |

A `baseline.status: satisfied` row may have `migration.status: planned` and `migratedEvidence.status: not-claimed`. That is the normal pre-implementation state. A `baseline.status: violated` row may have `migration.disposition: preserve` when the operator has not approved changing current behavior; the discrepancy remains visible.

## Normative supersession

`normative.classification: superseded` or `normative.applicability: applicable-with-amendment` requires an `amendment` object with at least one `supersededBy` source key, a replacement statement, and a `decisionRef`. The referenced decision must exist in the ledger `decisions` object. A source-visible contradiction alone does **not** authorize supersession. The current code or a current assertion contradicting a historical requirement is a discrepancy unless an explicit approved decision says otherwise.

## Source coverage and the validator

`source-coverage.json` is the exact bidirection register. It must contain:

- all 120 historical document paths;
- all 511 historical requirement keys (including `007-FR-001a`, `007-FR-001b`, `007-FR-010a`–`f`);
- all 348 historical task records;
- all 271 commit-message blocks;
- all 4,385 nonempty historical document blocks;
- all 557 fork-changed paths, including governance, generated output, fixtures and scripts;
- all 167 fork-changed test/fixture paths;
- the focused test anchors and constitution principles;
- all 016 FR/NR/SC identifiers, acceptance scenarios, Clarifications/decisions and CP-01–CP-13.

Every entry is classified and either maps to a canonical contract or states why it is non-binding historical material. The validator compares sets against `audit/source-index.json`; matching counts alone are not accepted.

## Validator checks

`scripts/validate-traceability.py` fails on:

- missing or extra source keys, paths, blocks or identities;
- duplicate ledger/coverage/mapping identities;
- invalid canonical-contract, target-contract or discrepancy references;
- invalid forward or reverse many-to-many mappings;
- unexplained coverage omissions or candidate-only reviewed mappings;
- missing or incomplete baseline fields;
- unsupported supersession or missing/pending decision references;
- `satisfied` without evidence, or `partially-satisfied`/`violated` without unmet clauses;
- discrepancy records without a proposed disposition, recommended treatment or owner;
- migrated `proven` evidence without references;
- static baseline compliance being represented as migrated execution;
- source requirement/block digests that do not match the pinned Git text;
- assertion spans outside their referenced source;
- an approved decision with an unapproved status or a mismatch between a discrepancy and its canonical row;
- a local baseline harness command incorrectly using the target browser condition.

`scripts/validate-mutations.py` applies six temporary in-memory/copy mutations: a removed source identity, a corrupted forward link, a corrupted reverse link, an out-of-range locator, a pending approved decision, and a binding clause left at candidate-only status. Every mutation must be rejected.

Structural validity does not establish semantic correctness. Independent Analyze must still verify source-set equality, semantic coverage, assertion strength and task feasibility.
