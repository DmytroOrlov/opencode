# Research: Migration-Friendly Fork (017) — Consolidated Planning Decisions

**Purpose**: Phase 0 consolidation for [plan.md](plan.md). The investigation is complete; this file records decisions, rationale and rejected alternatives by reference to the preserved evidence. It introduces no new unknowns and dispatches no further research.

**Preserved evidence (immutable inputs)**:

- `research/astra-study.md` — original architectural study (read-only; proposals uncompiled/unexecuted).
- `research/implementation-evidence.md` — operator source-reviewed anchors and the exact proposed first Config edit.
- `research/baseline-manifest.json` — baseline identity (HEAD `33681ab40c65a3d62a33ad35f25e6a5f0fff772c`, branch `dev-v2.4.2`).
- `research/migration-friendly-fork/SKILL.md` — original skill draft.
- Authority: `specs/016-upstream-contract-preservation/maintenance/{fork-contract,fork-keepers,fork-seams}.md`; specification `spec.md` incl. Clarifications Q1–Q4.

No Technical Context item remains unresolved: stack, runners, fixtures and commands were operator-verified (re-confirmed during planning: Bun 1.4.4; Core/SDK runner forwards selectors with isolation and exit propagation; package `test`/`typecheck` scripts exist for core, ai, client, app, sdk).

## D1 — Opportunity 1: Config-owned `observeRuntime` (adopt evidenced shape verbatim)

- **Decision**: Add `RecoveryObservation { selection, isCurrent, preparationKey }` + `observeRuntime` beside `resolveRuntime` in `packages/core/src/config/fallback.ts`, exactly as in `implementation-evidence.md` §Proposal 1. Runner composes observation key with served model+variant; `isCurrent` re-executes per boundary; `resolveRuntime` export shape unchanged.
- **Rationale**: Transfers the existing comparison to the owner holding revision/tier facts; keeps identical equivalence classes (provider/model key, variant normalization, staged-disabled vs committed tiers, clearing retains revision); zero protected reads on recheck; no new lifetime/service.
- **Alternatives rejected**: runner-side helper wrapper (moves branches, keeps reasoning burden — violates D-017.4); capturing a freshness boolean at observation time (fails after suspended hooks); changing identity normalization opportunistically (out of scope, breaks equivalence classes); new persisted observation store (forbidden by FR-011).

## D2 — Opportunity 2: publisher predicate, counts retained

- **Decision**: Add `allCalledToolsHaveResults()` to the publisher return; runner uses `tools.failure === undefined && publisher.allCalledToolsHaveResults()`. Keep `ToolFacts` as compatibility surface; evaluate after joins, before repair.
- **Rationale**: Source-verified equivalence — current count condition already requires a recorded result per called tool; `resulted` is set only post-publication, repair only sets `terminal`, so the predicate preserves provider-error-as-durable and repair-as-not-answered semantics exactly.
- **Alternatives rejected**: deleting `ToolFacts` (FR-018 — removal not separately justified); folding the predicate into a general retry decision (runner retains retry/fallback/continuation ownership, FR-017); moving the veto into the publisher (joined-fiber failure is runner-owned independent veto, FR-015).

## D3 — Opportunity 4: derive suppression from the accepted measurement

- **Decision**: Remove `providerDecodeAccepted`; suppress estimates and fallback-estimation via `decode?.source === "provider-native"` under the existing `telemetryOpen` guard.
- **Rationale**: While observation is open the boolean duplicates the measurement's source; assignment is synchronous before queued publication and clearing happens only after close, so derivation is exact. Smallest possible edit in `step.ts`.
- **Alternatives rejected**: retaining the boolean (drift risk the feature exists to remove); expiring measurements while retaining authority (would break the equivalence — noted in evidence; out of scope); telemetry redesign or new event/schema (forbidden).

## D4 — FR-054: conditional narrow witness in the real executor path

- **Decision**: One targeted strict-bar check first; absent an equally decisive existing witness, add the stalled-unsuccessful-body test to `packages/ai/test/http-timeout.test.ts` using `dynamicResponse` + `heldSseBody`, `chunk: 1_000`, headers/total disabled. Test-only; production executor untouched; any baseline violation reported, not fixed silently.
- **Rationale**: Located rejection tests (prompt 500s) never stall the body; the timed path (`withBodyTimeouts` before `statusError` reads `response.text`) is the invariant a future executor migration must preserve. The historical pilot finding concerns an older candidate and is not evidence of a HEAD defect.
- **Alternatives rejected**: unconditional duplicate test if equal coverage exists (maintenance cost without evidence gain — but inconclusive check fails safe toward inclusion); mocked timeout executor (would not prove the real owner consumes the body); asserting the HTTP 200 Transport/Timeout classification for the wrapped `statusError` failure (baseline identity governs).

## D5 — Opportunity 3 (S2): implement narrow shared interpretation in `service-probe.ts`

- **Decision**: One synchronous tagged interpreter (stale / refused / current) over completed probe evidence + fresh reread + required mode, consumed by both `discover`s (after absence shortcuts) and both `ensure`s (freshness reset, refusal-before-count, owner-scoped timeout arithmetic only if it stays a simple synchronous calculation). Runtime loops, scheduling, and every later owner reread remain at runtime owners. Retain current code only on a concrete source contradiction, recorded under FR-030.
- **Rationale**: Operator review verified the duplicated ordering (freshness → refusal → timeout accounting) in both runtimes; `service-probe.ts` is already the Effect-free shared owner of `sameOwner`/`sameObservedRegistration`/`policyRefusal`/`decide`.
- **Alternatives rejected**: universal lifecycle-action interpreter or mode-based unification (forbidden, FR-031); sharing runtime loops/cancellation (genuinely independent, Principle III); reinterpreting `timedOut` as absence (contradicts observed-vs-absent semantics).

## D6 — FR-037/Q1: targeted assertion replacement, per-assertion proof

- **Decision**: PTY: replace the two serialized-URL comparisons with semantic assertions incl. complete sorted parameter entries. Composer: replace only expectations with an existing-fixture behavioral counterpart proving the same guarantee; retain and record the reason otherwise. Exact contract surfaces excluded.
- **Rationale**: Incidental query order and private reducer shape are not product contracts; sorted-entry and actual-value/write/report-count assertions are equivalent-or-stronger where proven, removing migration burden without weakening guarantees (Constitution IX via operator Q1 authorization).
- **Alternatives rejected**: blanket reducer conversion or second test composer (disproportionate, risky); `searchParams.get()`-only or object conversion (hides duplicates/extras); retaining everything unchanged (preserves the burden Q1 decided to remove).

## D7 — Validation: package-native commands, baseline-first, isolated sensitivity controls

- **Decision**: Run only the package-native commands in `quickstart.md` from package directories; establish existing-behavior reference baselines before each corresponding production edit; write new owner-API tests first and execute them after the API exists; demonstrate sensitivity with temporary negative controls (cached `isCurrent`, unprotected body, wrong/duplicate URL params, spurious composer restore) deleted before completion; capture raw exit codes/counts without pipeline masking.
- **Rationale**: Core/SDK runner isolation and credential filtering are part of the evidence; root `bun test` bypass would invalidate it. Baseline-first satisfies FR-037/FR-039 without fabricating failures (FR-038).
- **Alternatives rejected**: root test run; helper-only PASS for send/persistence/lifecycle behavior; leaving deliberate defects in the candidate; naming-based scenario claims without confirming execution.

## D8 — Attribution, experiment and skill sequencing (Q3/Q4)

- **Decision**: Six separately attributable groups across two slices; save cumulative binary patches against pinned HEAD after each targeted gate, as in quickstart.md; reconstructible Opp-1-only variant without additional invocation (read-only Git, no agent Git mutation, no new checkpoint framework). First migration comparison: original vs complete feature, skill withheld from both arms (FR-055) — aggregate effect only, never gates acceptance. Prepare the final skill candidate and narrow Keeper/Seam updates before independent review; activate only the reviewed skill after ACCEPT for relevant ordinary development (FR-056); no pre-acceptance install, no mandatory separate skill experiment.
- **Rationale**: Matches operator Q3=C and Q4=A decisions and the study's controlled-evaluation constraints (equal non-treatment inputs; combined comparison cannot attribute individual contributions).
- **Alternatives rejected**: Opp-1-only-first experiment (operator chose aggregate-first; isolation remains available follow-up); delaying skill adoption pending independent-contribution evaluation (operator chose immediate post-acceptance adoption; hypothesis labeling still required by FR-047/FR-053).

## Evidence boundaries carried into implementation

- Static/source evidence is not execution; planning ran no product tests.
- F04 packaged Electron/renderer lanes remain OPEN; nothing here evidences them.
- Arbitrary SDK transports outside the supplied sender, direct provider WS reachability, and historical records lacking retained-range/deletion evidence keep their recorded limits.
- If implementation surfaces a material contradiction (FR-030 retention trigger, FR-054 baseline violation, composer no-fixture case), the defined report/retain path applies — no silent redesign.
