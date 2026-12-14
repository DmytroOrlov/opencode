# Implementation Plan: Migration-Friendly Fork — Contract-Preserving Architectural Simplification

**Branch**: `dev-v2.4.2` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/017-migration-friendly-fork/spec.md`, including the Session 2026-12-09 clarification decisions Q1–Q4; operator implementation anchors in `research/implementation-evidence.md`.

**Note**: This plan consolidates the completed architectural investigation, operator source review and clarification decisions into an executable design. It does not repeat discovery. Proposed code in `research/implementation-evidence.md` is uncompiled and unexecuted; behavioral reference witnesses in this plan establish current behavior before the corresponding production edit; new-API tests follow test-first ordering but execute against the implemented API. Planning executes no product tests and claims no results. Residual release gate F04 remains OPEN.

## Summary

Feature 017 removes four verified reasoning burdens without behavior change: (1) recovery reconstructing Config fallback freshness and preparation identity, (2) the runner reconstructing publisher durable-result evidence from settlement counts, (3) conditional — duplicate completed-probe interpretation in the Promise and Effect managed-service clients, and (4) duplicate decode-authority state in the generation attempt. Two test-only improvements are separately attributable: the FR-054 stalled unsuccessful-HTTP-body witness (conditional on a strict existing-coverage check) and the FR-037 Q1 targeted PTY/composer assertion replacements.

Delivery is two execution slices plus one independent final acceptance. S1 (Core): opportunities 1, 2, 4 and the FR-054 witness. S2 (Managed service + portable assertions): opportunity 3 disposition and FR-037 PTY/composer changes. All four production opportunities and both test-only improvements keep separately attributable patches and evidence; a reconstructible opportunity-1-only variant is preserved without a separate agent invocation. No commits or staging by the agent; operator-controlled checkpoints/patch records preserve attribution identities. The first later migration comparison (original vs complete qualified feature, skill withheld from both arms) is evaluation only and never gates acceptance (FR-055).

## Technical Context

**Language/Version**: TypeScript on Bun `1.4.4` (root `packageManager`); Effect-based core/client code per existing package conventions.

**Primary Dependencies**: Existing monorepo packages only — `packages/core` (Config fallback + intent, session runner/publisher/step), `packages/ai` (native executor), `packages/client` (`service-probe.ts`, Promise/Effect services), `packages/app` (composer selection tests), `packages/sdk` (embedded host tests). No new dependency, service, store, subscription or framework.

**Storage**: None added. No persisted observation, event format, schema, wire contract or generated-client change. All new values are transient, in-memory and derived from existing state (see [data-model.md](data-model.md)).

**Testing**: Package-native runners only, from affected package directories (commands in [quickstart.md](quickstart.md)). Core `bun run test` forwards selectors to Bun test under isolated HOME/XDG/TMPDIR with credential filtering and real exit-code propagation; SDK reuses the Core runner; AI/Client use `bun test` package scripts; App targeted unit run preserves `--conditions=browser --isolate` preloads. Deterministic fakes, controlled streams, `TestClock`, `Deferred`/`Fiber` barriers; no live services, wall-clock sleeps or network as primary evidence.

**Target Platform**: Existing supported development/runtime platforms unchanged. No packaged-artifact claim is made; F04 packaged Electron/renderer lanes remain OPEN and out of scope.

**Project Type**: TypeScript monorepo (library/core + clients + app) internal refactoring with test-only changes in AI/Client/App.

**Performance Goals**: Behavior-equivalence bounds, not new targets: zero added protected Config reads on freshness recheck (FR-003); zero added provider requests, retries, probes, polls or per-token publication (SC-011/SC-012); `isCurrent` consults the in-process intent owner per execution with no filesystem/network/subscription cost.

**Constraints**: Contract-preserving (no observable behavior, public schema, event, wire or persistence change); Constitution IX binding with the sole Q1-authorized exception in FR-037; helper-level PASS insufficient where send/persistence/lifecycle/ordering matters (FR-040); preventive refactoring never represented as a defect (FR-038); F04 neither closed nor weakened (FR-049).

**Scale/Scope**: Two slices, six separately attributable change groups (Opp 1, Opp 2, Opp 4, FR-054 witness, Opp 3, FR-037 PTY+composer). Source touched is confined to the Paths section below; retained transport/compaction/accepted-prompt/writer/composer production architectures are untouched.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design below.*

| Principle / gate | Pre-design assessment |
| --- | --- |
| I. Preserve Existing User-Visible Behavior | PASS — no product change; current behavior is the regression contract (FR-035). Q1 replacements must be demonstrably equivalent-or-stronger. |
| II. Upstream- and Architecture-First Reuse | PASS — every change reuses the existing owner (Config resolver, publisher tool map, attempt measurement, `service-probe.ts`, native executor fixtures); no parallel implementation. |
| III. One Authoritative Owner | PASS — Config owner gains observation currency/preparation identity; publisher gains the affirmative durable-result fact; attempt retains one decode authority; shared probe interpretation stays in `service-probe.ts` with runtime effects at runtime owners. No competing authority (NR-002). |
| IV. Ordered Async Updates / Stale-Result Suppression | PASS — `isCurrent` re-executes against the intent owner at every consequential boundary including final selected-sender acceptance; stale preparations discarded with zero credit; discarded-attempt telemetry isolation preserved. |
| V. Domain Invariants Across Boundaries | PASS — observation/preparation identity composed with served model+variant at the runner boundary; durable-result fact never upgraded to retry permission; provider-native provenance retained. |
| VI. Data Honesty & Provenance | PASS — estimate vs provider-native source preserved from the single measurement; synthetic repair never counts as a result; unavailable native timing omits rather than fabricates. |
| VII. Bounded Change Scope | PASS — only the four opportunities plus FR-054/FR-037 test-only items; retained architectures explicitly untouched (FR-050). |
| VIII. Deterministic Tests | PASS — baseline-first witnesses, positive + negative controls, actual-owner evidence; see Evidence Gates. |
| IX. Preservation of Existing Assertions | PASS with one authorized exception — Q1 targeted replacements only, operator-authorized in Clarifications, equivalence-or-stronger with recorded old/new mapping (FR-037). All other assertions unchanged; count/strength equal-or-greater (SC-008 as amended). |
| X. Evidence-Driven Change | PASS — preventive refactoring under Constitution 3.0.0: concrete recurring reasoning burdens identified per opportunity in `research/implementation-evidence.md`; preservation demonstrated by baseline-equivalent witnesses; no fabricated defect; FR-054 pilot finding explicitly not attributed to HEAD. |
| XI. Accessibility / UI Stability | PASS — no presentation change authorized; composer production code untouched (test-only FR-037 with retained assertions where no equivalent fixture exists). |
| XII. Governance | PASS — no silent narrowing; F04 OPEN; independent final review required (FR-052). |
| XIII–XVII. Attempt-scoped telemetry domain | PASS — one attempt owner, no new event/store/schema; arbitration derived from accepted measurement; MLX readiness independence and Splash/MLX/generic coexistence retained; telemetry remains observational. |
| XVIII. Streaming Before Polling | PASS — no polling/request added; FR-054 witness exercises the existing executor body path only. |
| XIX. Presentation Stability / Bounded Overhead | PASS — no presentation or publication-cadence change. |
| XX. Telemetry Regression Coverage | PASS — attempt-level producer witness added beyond standalone estimator tests; existing lifecycle/abort/stale/concurrency coverage retained. |
| Evidence gate | PASS — defects, preventive risks and hypotheses kept distinct; the two evidence gaps (K-REC-02 identical-selection, K-REC-03 recovery veto) are acceptance obligations with named controls, not defect claims. |
| Complexity gate | PASS — accidental complexity removed at owners (runner provenance branching, count reconstruction, duplicate boolean, duplicated probe interpretation); no compensating layer, wrapper, mode system or universal interpreter introduced. Retained layers keep documented contract purposes. |

No gate violation is claimed. No constitutional exception is requested; if implementation evidence ever required one, work stops for separate operator disposition.

## Project Structure

### Documentation (this feature)

```text
specs/017-migration-friendly-fork/
├── plan.md              # This file
├── research.md          # Phase 0: consolidated decisions
├── data-model.md        # Phase 1: transient entities/ownership (no persisted model)
├── quickstart.md        # Phase 1: validation guide
├── spec.md              # Feature specification incl. Clarifications Q1–Q4
├── checklists/
│   └── requirements.md  # Specification quality checklist (15/16; post-evidence item open)
└── research/            # Preserved operator evidence (immutable)
    ├── astra-study.md
    ├── implementation-evidence.md
    ├── baseline-manifest.json
    └── migration-friendly-fork/
        └── SKILL.md     # Original draft; final reviewed skill derived post-implementation
```

No `contracts/` directory: no public interface, API or wire contract changes, so no contract artifact is invented. No `tasks.md` in this phase.

### Source Code (repository root)

```text
packages/core/
├── src/config/fallback.ts                    # Opp 1: observeRuntime + RecoveryObservation
├── src/session/runner/llm.ts                 # Opp 1: consume observation; remove provenance branching
├── src/session/runner/publish-llm-event.ts   # Opp 2: allCalledToolsHaveResults()
├── src/session/runner/step.ts                # Opp 2: consume predicate; Opp 4: single decode authority
└── test/
    ├── config/fallback-runtime-intent.test.ts  # Opp 1 Config-owner witnesses
    ├── session-runner.test.ts                  # Opp 1 H4 witnesses; Opp 2 recovery-veto controls
    ├── session-runner-tool-events.test.ts      # Opp 2 publisher witnesses
    ├── session-step.test.ts                    # Opp 1 discard/acceptance; Opp 4 attempt witnesses
    ├── session-telemetry.test.ts               # Opp 4 estimator/adapter controls (retained)
    └── session-handoff-real.test.ts            # Opp 1 real-handoff regression

packages/ai/
├── src/route/executor.ts                     # FR-054: READ-ONLY reference; architecture retained
└── test/http-timeout.test.ts                 # FR-054: witnessed only if FR-054 check finds gap

packages/client/
├── src/service-probe.ts                      # Opp 3: shared synchronous completed-probe interpretation
├── src/promise/service.ts                    # Opp 3: consume shared interpretation (discover/ensure)
├── src/effect/service.ts                     # Opp 3: consume shared interpretation (discover/ensure)
└── test/
    ├── service-decision.test.ts              # Opp 3 decision controls
    ├── service-reconnect.test.ts             # Opp 3 rotation/replacement/timeout controls
    ├── service-fallback.test.ts              # Opp 3 fallback/recovery controls
    ├── fixture/service-policy.ts             # Opp 3 actual-effect policy fixtures (both clients)
    └── solid-pty.test.ts                     # FR-037/Q1: two URL assertions replaced semantically

packages/app/
└── src/session/composer/selection.test.ts    # FR-037/Q1: narrow replacements only where proven

packages/sdk/
└── test/embedded.test.ts                     # Opp 1 sibling staged/committed + cancellation regressions
```

**Structure Decision**: Existing package layout is retained exactly. S1 changes stay inside `packages/core` production files plus the AI test file; S2 inside `packages/client` shared probe/consumers plus Client/App test files. No new module, service or directory is needed: `observeRuntime` joins `fallback.ts` beside `resolveRuntime`, the publisher predicate joins the existing publisher return, and the shared probe interpretation joins `service-probe.ts` (already Effect-free and shared by both clients).

## Slice S1 — Core Ownership Simplification + Transport Regression Witness

Order inside S1: establish existing-behavior reference witnesses for each group, then change one mechanism at a time, keeping patches separately attributable. Write tests for new owner APIs before implementing them; run those tests after the API exists. A missing symbol on baseline is not a product regression (FR-036/FR-039).

### S1.1 Opportunity 1 — Config-owned fallback observation (FR-001–FR-011)

**First production edit** (exact, from `research/implementation-evidence.md`, uncompiled at plan time): append `RecoveryObservation` type and `observeRuntime` to `packages/core/src/config/fallback.ts` after `resolveRuntime`, delegating selection to the existing resolver and preserving its exported result shape. The operator-supplied code in the evidence document is the design; implementation reproduces it without identity-policy changes (same `${providerID}/${model}` key, same variant normalization, same revision/tier equivalence classes). `selection` is a shallow copy; `isCurrent` is an `Effect` that reads `intent.current()` (and `committedRevision()` for the committed tier) on **each execution** — never a captured boolean; `preparationKey` is `JSON.stringify([revision, tier-tuple])` exactly as evidenced (committed tier / staged-disabled / staged+model+variant).

**Runner consumption** (`llm.ts`, evidenced anchors 55–105, 362, 386–476, 504–645): delete `sameRef`, `IntentSnapshot` and all local provenance branching; `Candidate` becomes `{ ref: Model.Ref; observation: RecoveryObservation }`; `preparationIntent` becomes `RecoveryObservation | undefined`; `resolveFallback` calls `ConfigFallback.observeRuntime(fallbackIntent, <same protected committed-read effect>)` and returns `{ intent }` for null/unresolvable, `{ candidate: { ref: served.ref, observation: intent }, intent }` when eligible; `preparationKey(candidate)` serializes `[modelKey(candidate.ref), candidate.ref.variant ?? null, candidate.observation.preparationKey]`. `freshIntent` becomes `observation?.isCurrent ?? Effect.succeed(true)` re-executed per call (no memoization); `fresh(candidate)` uses `candidate?.observation ?? preparationIntent`. Unchanged: both `chooseFallback` freshness checks (before eligibility and before returning ineligible), checkpoints after context load, compaction and request preparation, final selected-sender check via `steps.attempt({ fresh })`, `superseded()`, `onDispatch` credit/clear, `failedPreparations` add/clear, `currentModel`/`attempted` identities, `selectionRef` for model resolution, initial-primary-with-no-observation path. No new service lifetime, protected read, filesystem access, subscription, writer or admission mechanism; no atomicity claim added.

**Witnesses (reference behavior on baseline and candidate; new observation API after implementation):**

1. Config owner (`fallback-runtime-intent.test.ts`, actual intent service, no mock booleans): write new observation-API tests before the first production edit; execute existing resolver behavior on baseline and the new API tests once implemented. Then exercise a retained observation across newer identical stage (stale), variant change (stale), matching clear retaining revision (stale for staged choice; committed choice unaffected per rules), commit-revision change (stale); `preparationKey` distinct across new revision/tier/variant and stable when unchanged; zero protected reads on recheck and zero reads for staged observations; key equality kept distinct from served-model key. Existing cases (committed default, staged explicit null, stage-during-read) retained.
2. Runner wiring (actual runner fixture; use SDK embedded where appropriate to the real owner path, and run both mandatory sibling-host controls in item 4): suspended-preparation staleness produces zero stale send/`Step.Started`/attempt/telemetry and zero physical credit; no-eligible-fallback decision later superseded by newer valid fallback serves the newer model **and variant**; accepted send attribution immutable under later intent change.
3. K-REC-02 failed-preparation witnesses (FR-041 gap 1), each with exact counts: newer-variant case and newer-identical-selection case each observe **exactly two preparations, exact second failure identity, one primary physical request, zero fallback executions, one physical attempt with corresponding telemetry**; unchanged failed observation terminates with no repeated preparation. Targeted search first for an equivalent current witness; reuse only if counts/identities match, otherwise add in the actual runner fixture. Investigate a failing reference test narrowly: distinguish a fixture/expectation error from a demonstrated contract violation. Report the latter for operator disposition; never weaken a required assertion merely to obtain PASS.
4. Mandatory regressions: run both SDK `embedded.test.ts` sibling-host cases (baseline anchors 2333 and 2468): actual dispatched variant while temp writes and renames are zero; queued-writer cancellation with its host still open and recovery against committed state. Confirm both named cases execute on baseline and candidate. Run the real handoff case (`session-handoff-real.test.ts:199`, attempted identity across graphs), discard/acceptance (`session-step.test.ts`) and applicable cancellation/backoff controls.

**Sensitivity**: temporary isolated negative controls (e.g., cached `isCurrent` boolean, observation dropped for disabled fallback) must fail the witnesses; controls are removed before completion and never left in the candidate.

### S1.2 Opportunity 2 — Publisher-owned durable-result predicate (FR-012–FR-020)

**Production edit:** in `publish-llm-event.ts` add to the publisher return (beside `toolFacts: foldToolFacts`): `allCalledToolsHaveResults: () => !Iterable.some(tools.values(), (tool) => tool.called && !tool.resulted)` (`Iterable` already imported/used). `resulted` semantics unchanged — set only after the result event is published (local and hosted paths); synthetic terminal repair sets `terminal`, never `resulted`. In `step.ts` delete `const toolFacts = publisher.toolFacts()` and replace the three-count expression with `const replaySafe = tools.failure === undefined && publisher.allCalledToolsHaveResults()`; update adjacent comments without losing the causal explanation. Evaluation point unchanged: after tool-fiber joins, before `failUnrecordedTools` repair; provider-failure identity, `needsContinuation`, repair-before-step-failure ordering and cancellation/delivery-ambiguity ownership unchanged. `ToolFacts` remains as a compatibility surface (FR-018); the predicate is not merged into any general retry decision.

**Witnesses:**

1. Publisher (`session-runner-tool-events.test.ts`, real publisher capture): write the new predicate tests first; execute them after the API exists. Retain and execute existing settlement/publication behavior on baseline and candidate: uncalled partial input ignored (true when otherwise answered), called-unresolved false, provider-returned error result true, synthetic repair false, rejected/failed publication false.
2. Runner veto controls (FR-041 gap 2) — two separate negative controls with matching positive eligibility counterparts, actual projection rejection injection: (a) otherwise-eligible **ordinary retry** vetoed; (b) otherwise-eligible **distinct fallback** vetoed. Each asserts: one physical request, one external tool execution, zero retry/fallback dispatch, zero durable success, one terminal step failure, tool repair before step failure, original provider failure identity preserved. Existing anchors retained as regressions: settled positive continuation (no re-execution), ambiguous delivery, joined-defect veto (`tools.failure` independent), simultaneous provider+publication failure identity. Existing successful-stream `7622`-style case is **not** accepted as proof of either veto.

### S1.3 Opportunity 4 — Single decode-authority representation (FR-021–FR-027)

**Production edit** (`step.ts` only): delete `providerDecodeAccepted` declaration and its native-acceptance branch (including the now-obsolete conditional clear of an estimated `decode` immediately before assignment). Estimate suppression becomes `if (source === "estimated" && decode?.source === "provider-native") return`; fallback `suppressed: () => decode?.source === "provider-native" || !telemetryOpen`. Preserved exactly: `telemetryOpen` guard, validity checks before acceptance, synchronous assignment before queued publication, prefill branch, MLX-over-Splash precedence, provisional Splash terminal timing, close ordering (observation closes before measurements clear on discard), finalize-before-abort, all producer/consumer mechanics. No telemetry redesign, event, schema or adapter change.

**Witnesses (attempt-level, not standalone estimator):** prefill-then-estimate allowed; zero/ambiguous native timing rejected so estimate allowed; valid native decode accepted while publication delayed, subsequent estimate (including queued later estimate) cannot regain authority and native provenance is what publishes; discard-then-retry under same assistant identity admits zero late publications into the replacement; held-MLX-auth no-delay control and blocked-tool/finalization regressions retained from `session-telemetry.test.ts`, `session-step.test.ts`, `session-runner.test.ts`.

### S1.4 FR-054 — Stalled unsuccessful HTTP response body witness (test-only)

**Production path retained, not edited:** `executor.ts:541–551` timed response → `withBodyTimeouts` (`244–275`) → `statusError` (`164–180`) consuming `response.text` for status ≥ 400 with HTTP status preserved. If baseline execution exposes an actual contract violation, stop and report for operator disposition; do not silently change transport.

**Step 1 — targeted check (FR-054):** search AI tests for an equally decisive existing witness meeting all of: promptly rejected status, pending body read, executor consumption begun, chunk deadline fired, bounded completion with correct status/error semantics. Located evidence (`http-timeout.test.ts:297–313` successful-stall, `1080–1114` and `1998+` prompt rejections, `550–570` healthy long stream) does not meet the bar; reuse promptly-completed-rejection and healthy-stream controls instead of duplicating them.

**Step 2 — add the narrow test** in `packages/ai/test/http-timeout.test.ts` unless Step 1 finds an equal witness elsewhere. Use real fixtures only: `dynamicResponse` (`test/lib/http.ts`), `input.respond(body, { status: 500, … })`, `heldSseBody(payload)` or its smallest test-local adaptation, `it.effect`/`Deferred`/`Fiber`/`TestClock`; ordinary path with `http: { timeout: { headers: false, total: false, chunk: 1_000 } }`. Assertions: headers arrive promptly with 500; consumption reaches the controlled pending read (`readStarted`); request still pending before the deadline; firing the finite chunk deadline completes the request while the body remains held; failure preserves HTTP 500/status semantics through `statusError` wrapping (assert the actual wrapped identity from baseline — do not assume the HTTP 200 Transport/Timeout classification); cleanup leaves no hanging reader/fiber. No header/total timeout, watchdog, fixture release or unrelated failure may account for completion. **Sensitivity:** a bounded diagnostic control against a deliberately unprotected body path (temporary, not committed as product behavior) must hang/be caught only by an outer test watchdog, proving the witness distinguishes the paths; the watchdog never counts as deadline satisfaction.

## Slice S2 — Managed-Service Ownership + Portable Client/Application Assertions

### S2.1 Opportunity 3 — Shared completed-probe interpretation (FR-028–FR-034, conditional)

**Disposition: implement the narrow sharing.** Operator source review verifies actual duplicated interpretation; retain current implementations only if implementation reveals a concrete source-level contradiction showing added modes/coupling — recorded with evidence if so (FR-030).

**Design:** in `packages/client/src/service-probe.ts` (Effect-free, synchronous) add one small interpreter over a completed registration observation (`ProbeResult & { info: Info | undefined }` shape) plus the fresh current `Info` and required mode, returning a tagged result — stale observation / policy refusal (typed) / current checked result. It composes only existing facts: `sameObservedRegistration` freshness, `policyRefusal` (observed-only), and full `sameOwner` (incl. password) identity for timeout accounting. Discover keeps its absence shortcuts (absent registration; absent current) **before** the helper and its four-attempt bound/policy-neutral churn behavior at its boundary; ensure keeps mismatch reset, refusal-before-counting order, and threshold progression at its boundary. Timeout arithmetic may be shared only as the same simple owner-qualified synchronous calculation (`sameOwner` match → count+1 else 1); no new state type beyond the existing `{ info, count }` shape. Forbidden: universal lifecycle-action interpreter, new modes, registration-format/public-option changes, competing authority.

**Consumers:** both `promise/service.ts` and `effect/service.ts` (`discover` + `ensure`) call the helper after their actual fresh reread; all later checks stay in place — PTY preparation/completion rereads, `replace`/`recover` owner checks, recruitment `sameObservedRegistration`, `terminate` owner-qualified matching, Effect `incumbent` expected-address semantics, administrative `stopChecked` semantics, Promise/Effect scheduling, cancellation, failure and pool-release behavior. Neutral-policy handling and observed-but-unusable vs genuine-absence distinction preserved; `timedOut` is never reinterpreted as proof of no response.

**Witnesses (both clients, actual public-client fixtures):** matching-policy adoption; genuine no-response recovery; credential rotation during probe and between timeouts invalidates earlier observations; timeout evidence never accumulates across owners/credentials; registration change during preparation blocks spawn/terminate/handoff/credential publication; absent→present and present→absent classified correctly; observed-but-unusable response refuses without lifecycle effects (zero signal/handoff/started artifacts); actual spawn, signal and PTY counts at the real boundary (helper-return-only PASS insufficient, FR-034). Existing `service-decision`, `service-reconnect`, `service-fallback` and `fixture/service-policy.ts` controls retained. No packaged F04 claim.

### S2.2 FR-037/Q1 — Portable PTY handshake URL assertions (test-only)

In `packages/client/test/solid-pty.test.ts` replace exactly the two full serialized-URL comparisons (lines 37–39 authenticated socket; 76–78 path-prefix) with semantic assertions: protocol `wss:`, exact origin, exact prefixed pathname (`/api/...` and `/base/api/...` respectively), empty username/password/hash, and the **complete sorted** `searchParams.entries()` comparison (names, values, multiplicities, no extras) — first case `attachment_id/cursor=42/input_protocol=1/takeover=true/ticket=persistent-ticket`, second case `attachment_id/cursor=0/input_protocol=1/takeover=false/ticket=ticket-1`. A small test-local helper is permitted; no generic URL framework; no `get()`-only or object-converted checks that hide duplicates. All ticket method/URL, authorization, ticket header, `binaryType`, socket-return, admission/retirement/generation-marker/frame-denial assertions retained. **Sensitivity evidence:** demonstrate the replacement accepts reordered equivalent parameters and rejects wrong/missing/duplicate/extra parameters, wrong path/origin and credential leakage (temporary mutation/injection controls, removed after). Record old/new mapping in the validation record. Under FR-037 this substitution is authorized only because each removed expectation is proven equivalent by these controls.

### S2.3 FR-037/Q1 — Portable composer assertions (test-only, narrow)

In `packages/app/src/session/composer/selection.test.ts` (candidate areas lines 1006–1240 exchange, 1241–1350 claims, 1392–1440 direct-primary/D-M, esp. 1415–1439 private idle/effect objects): replace an expectation **only** where an existing usable caller/owner fixture proves the same guarantee behaviorally — actual selected primary/fallback values and variants, write observations, failure/reconciliation outcomes, report counts and identities (exact displaced restore after proven fallback precommit failure; one report; no restore after committed/ambiguous; no superseded write/report; C/B preservation; one-time revert accounting; no D-M cross-owner restore). Where no equivalent fixture exists without substantial new harness or production changes, **retain the assertion and record why** — candidate locations are not blanket proof. No second composer implementation in tests, no repository-wide reducer conversion, no count padding. Every retained private-state assertion stays unless its behavioral counterpart passes the FR-037 equivalence bar including negative controls (e.g., would catch a spurious restore, duplicate report, or superseded-write leak).

## Cross-Cutting Design Rules

- **Baseline before change (each group):** execute decisive existing-behavior reference witnesses on the current qualified prefix before the corresponding production edit, then rerun the same behavioral assertions afterward. The starting prefix is pinned HEAD; later prefixes contain only earlier qualified groups. New owner-API tests are written before implementation but run against the new API, not required to compile on HEAD. A missing new symbol is not a reproduced defect. Distinguish fixture/expectation errors from demonstrated contract violations; report the latter for operator disposition. Preventive changes need no failing baseline. Use targeted temporary negative controls to establish sensitivity, restore exact candidate bytes, and rerun affected controls (FR-037–FR-040).
- **Attribution:** after each of the six groups passes its targeted gate (and temporary negative controls are removed), save a cumulative binary patch against pinned HEAD using the recipe in quickstart.md. The first patch reconstructs Opp-1-only; successive patches reconstruct each qualified prefix, including overlapping files. Record patch SHA-256 and group disposition in the existing validation record; an already-covered/retained group may have an unchanged cumulative patch. Preserve actual bytes of any separately authorized new source/test file omitted by Git diff; otherwise all planned product/test paths are existing tracked files. No staging, commits, new checkpoint framework or additional review is required.
- **No surface change:** zero public schema/event/persisted/wire/generated-client edits. `resolveRuntime` export shape, `ToolFacts`, service public options and registration format are unchanged.
- **Maintenance (after implementation, before G9):** prepare narrow Keeper/Seam entry updates reflecting actual new ownership (Config observation owner; publisher predicate; single decode authority; shared probe interpretation if implemented; FR-054 witness location), preserving historical causal lessons, applicable witnesses, forgettable-rule notes and F04 limitations. Contract behavior unchanged; no regeneration, no new taxonomy (FR-043/FR-044). Include these updates in the final review candidate; do not claim new acceptance or repin accepted identities until supported by the actual verdict and operator checkpoint.
- **Skill (prepare before G9; activate after ACCEPT):** derive the final candidate skill at `skill/migration-friendly-fork/SKILL.md` within this feature from the preserved original draft plus actual implementation lessons, distinguishing demonstrated lessons from hypotheses (FR-046/FR-047). Include its exact bytes in G9 review alongside the maintenance updates. Keep the original study/draft untouched. Only after independent acceptance make those reviewed bytes available through the existing skill discovery mechanism, for use when relevant (FR-056); no mandatory activation or separate skill experiment. Do not install before acceptance.
- **Experiment (separate from acceptance):** first comparison is original vs complete qualified feature with skill withheld from both arms and equivalent non-treatment inputs (FR-055). It measures combined production+test effect, establishes no individual causal contribution, and does not gate FR-052 acceptance. No agent Git mutation is needed to preserve arm identities.

## Evidence Gates

| Gate | Pass condition (recorded with command, exit code, counts, named cases) |
| --- | --- |
| G0 Baseline | Existing-behavior reference witnesses executed before/after each corresponding production change; new-API tests written first and executed after API implementation; actual outcomes and any demonstrated baseline violation disposition recorded |
| G1 Config owner | Opp 1 owner witnesses pass; zero protected reads on recheck proven by read counting/fixture evidence |
| G2 Runner wiring | Stale/no-eligible/accepted/H4 witnesses pass at actual send boundary; sibling staging, writer cancellation, handoff regressions pass |
| G3 Publisher + veto | Publisher predicate cases pass; both eligible-recovery veto controls + positive counterparts pass with exact counts/orderings |
| G4 Telemetry arbitration | Attempt-level delayed-publication suppression, invalid/prefill allowance, discard isolation pass; existing adapter/estimator suites retained |
| G5 FR-054 | Strict-bar check recorded; witness present (or equal existing witness cited) with deadline-fired, bounded, status-preserving evidence; sensitivity control demonstrated and removed |
| G6 Managed service | Both-client scenario matrix passes with actual spawn/signal/PTY effects whether shared interpretation is implemented or retained; if retained, also record the evidence-backed FR-030 disposition |
| G7 Portable assertions | PTY replacements show accept-reordered/reject-wrong controls; composer replacements each equivalence-proven or retained-with-reason; assertion inventory shows no unexplained reduction |
| G8 Typecheck + broader validation | Package typechecks pass; broader affected-package suites pass without masking; skips/failures/limitations recorded verbatim |
| G9 Independent final acceptance | One review of the complete candidate: both slices, decisive evidence, attributable patches, prepared Keeper/Seam updates and final skill bytes; all applicable success criteria met, F04 OPEN, no unrelated gate claimed. Only after ACCEPT record accepted identity and activate the reviewed skill; substantive changes require targeted review of the change |

Validation commands, prerequisites and expected observable outcomes are in [quickstart.md](quickstart.md). Planning itself runs none of them.

## Constitution Check (post-design re-evaluation)

Phase 1 design preserves every pre-design assessment above: ownership moves the decision to the evidence owner in all four opportunities; no new authority, store, event or wrapper is introduced (Complexity gate); Q1 replacement scope is narrowed to two evidenced PTY assertions plus per-assertion-proven composer expectations (IX); telemetry change is a representation removal inside existing lifecycle (XIII–XX); Opp 3 sharing is confined to synchronous completed-evidence interpretation with all consequential rereads retained (III/IV/V, TLS keepers). **Result: PASS — no violations, no exceptions requested.** Re-evaluation at implementation review remains mandatory if any design assumption proves false (notably FR-030 retention, FR-054 baseline violation, or a composer assertion with no equivalent fixture — each has a defined retain/report path that keeps this check green).

## Complexity Tracking

No Constitution violations identified in the proposed design. `RecoveryObservation`/`observeRuntime` is an operation of the existing Config owner, not extraction of a shared abstraction: it removes the runner's duplicate interpretation of authoritative state (II/III/V), with no claim of multiple production consumers. Only the shared completed-probe interpreter is an extracted shared abstraction, justified by actual Promise and Effect implementations. Both changes must remove the identified reasoning burden without weakening behavior; execution and review still establish that result.
