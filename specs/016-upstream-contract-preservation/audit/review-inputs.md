# Archived Independent Review Inputs

**Feature**: 016-upstream-contract-preservation
**Archived**: 2026-12-01
**Status**: Supporting evidence only. The operator decisions and required corrections in the remediation request are authoritative where they differ from these reports.

## Immutable source identities

| Identity | Value |
| --- | --- |
| Common base | `7828491cc9d8e482eda4f7ca7bb2287fdbecca00` |
| Functional baseline L | `75eac78b27f20096e95b832034208aab0882693f` |
| Target U | `9e65f320a08ceb93528a22d718a4b3504a6a09b5` |
| Reviewed HEAD | `679013234e21b1eaccbb9f42e80e5c10ceecaf36` |
| Reviewed specification SHA256 | `715753009ec85f04fabd9cce69e328a553d0552d04c6898f0938e01c55fa4200` |
| Reviewed ledger SHA256 | `33063d589871b43091856e5bc8634fd0f2f578bc5c5fa8031146e80baf720955` |

## Archived files

| Archive path | Original path | SHA256 | Verdict / scope |
| --- | --- | --- | --- |
| `audit/reviews/independent-analyze-2026-12-01.md` | `Path(tempfile.gettempdir()) / "opencode-016-independent-analyze.md"` | `60e01b9c7d388b4e654dd8ced8e5a86ba57222766ded34007101f31a1d806571` | HOLD; IA-01–IA-08; static evidence only |
| `audit/reviews/minimum-surface-followup-2026-12-01.md` | `Path(tempfile.gettempdir()) / "opencode-016-minimum-surface-followup.md"` | `3cbc01809d1051d9a32a1763eeda42fc138ec082c953e70158b63c0985fe8b95` | Minimum-surface supplement; compaction option B, ranked reductions, static implementation prerequisites |

## Use boundary

The archived reports remain review evidence. They do not authorize implementation, Git integration, database inspection, runtime validation or a new historical census. Later operator decisions can supersede a recommendation in these files; where that happens, the amended `spec.md` and `review-record.md` govern.

The reports were produced against the reviewed specification and ledger hashes above. Any later change to those artifacts is recorded in the review record and is not retroactively attributed to the reviewers.
