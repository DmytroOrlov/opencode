# Validation Record — 017 Migration-Friendly Fork (S1: T001–T015)

## T001 — Pinned baseline (verified 2026-12-09)

- Branch: `dev-v2.4.2`; HEAD: `33681ab40c65a3d62a33ad35f25e6a5f0fff772c` (matches `research/baseline-manifest.json`).
- Bun: `1.4.4`.
- `tasks.md` SHA-256: `454b248f38b1b532d26c8a179352804b87fbd44a9bd6c1891275b657c2b66d8c` (matches reviewed hash).
- Requirements checklist: 15/16 checked; sole unchecked item "Feature meets measurable outcomes defined in Success Criteria" — intentionally deferred to post-evidence/independent acceptance (T026). Not marked by implementer.
- No `.specify/extensions.yml` (no extension hooks registered).
- Operator-staged Constitution amendment + feature docs preserved untouched; agent stages/commits nothing.
- Package test infrastructure present (core `script/test.ts` native runner with isolation + exit propagation; ai/sdk native scripts). No installs/scaffolding needed.

## T002 — G0 baseline (unmodified prefix, before any production edit)

All commands from package directories, native runners, exit codes unmasked:

| Command (cwd) | Exit | Result |
| --- | --- | --- |
| `bun run test test/config/fallback-runtime-intent.test.ts test/session-step.test.ts test/session-telemetry.test.ts test/session-handoff-real.test.ts` (packages/core) | 0 | 31 pass, 0 fail, 147 expect() across 4 files |
| `bun run test test/session-runner-tool-events.test.ts` (packages/core) | 0 | 24 pass, 0 fail, 60 expect() |
| `bun run test test/session-runner.test.ts -t "retries an incomplete stream from a settled local tool\|does not retry or fall back after ambiguous\|does not retry an incomplete stream after a settled local tool defect\|preserves the provider failure when tool output persistence also fails\|fails the attempt when an external tool result cannot be durably published"` (packages/core) | 0 | 5 pass, 261 filtered out, 0 fail |
| `bun run test test/embedded.test.ts -t "dispatches a sibling host\|retires only its own position"` (packages/sdk) | 0 | 3 pass, 32 filtered out, 0 fail (both mandatory cases at :2333 and :2468 executed; pattern also matches the identically-named case at :1317) |

Targeted equivalent-witness lookup for K-REC-02 (newer-identical failed preparation): no existing witness found in
`packages/core/test/session-runner.test.ts` (no fallback-recovery scenarios there at baseline; fallback coverage lives in
`session-handoff-real.test.ts` and SDK `embedded.test.ts`). New reference witnesses added under T003 before production edits.

## T003–T007 — Opportunity 1: Config-owned fallback observation (G1/G2)

Reference witnesses added in `packages/core/test/session-runner.test.ts` (actual runner fixture; harness now exposes the
real `FallbackRuntimeIntent` instance to scenarios and a wrapped TestLLM client that can fail a fallback stream before
selected-sender acceptance — the real compile/auth preparation position). All six passed on the unmodified baseline prefix
(6 pass, 21 expect(), 809ms) and on the candidate:

- "discards a fallback superseded during preparation with no stale send or credit" — suspension in fallback model
  resolution, newer variant staged; accepted request uses newer variant; exactly 2 `session.step.started.1`.
- "supersedes a no-eligible-fallback decision with a newer valid fallback" — staged explicit null retained across
  suspension, newer valid fallback staged; accepted request uses newer model+variant.
- "keeps accepted fallback attribution immutable under a newer intent" — intent staged while held fallback stream is
  in flight after acceptance; attribution stays with accepted variant, 2 physical requests.
- "reconsiders a failed fallback preparation under a newer variant" — exactly 2 preparations consumed, second failure
  identity exact (`toBe(second)`), 1 physical request (primary), 0 fallback executions, 1 telemetry attempt, no retry event.
- "reconsiders a failed fallback preparation under a newer identical selection" — same exact counts/identity with
  newer revision staging the identical model+variant.
- "terminates when a failed fallback preparation observation is unchanged" — 1 preparation, exact first failure, 1 request.

New owner-API tests in `packages/core/test/config/fallback-runtime-intent.test.ts` (written before T005; real intent
service): retained staged observation stale on newer-identical revision and on variant change; matching clear retaining
revision makes staged choice stale; committed observation survives unstaged clear, goes stale on committed-revision
change and on newer staging; zero protected reads on recheck (staged: 0 reads; committed: reads stay at 1); explicit
disabled + legacy-default observations; `preparationKey` stable when unchanged, distinct across revision/tier/variant,
and distinct from served-model key.

Production: `observeRuntime`/`RecoveryObservation` appended to `packages/core/src/config/fallback.ts` per reviewed
evidence; `llm.ts` consumes it (`Candidate {ref, observation}`, composite key with `observation.preparationKey`,
`freshIntent = observation?.isCurrent ?? succeed(true)` re-executed per call). `IntentSnapshot`/`sameRef` removed.

Sensitivity controls (temporary, restored, affected cases re-run green):
- Cached freshness (`isCurrent = Effect.succeed(true)`): both supersession witnesses FAILED as required (stale accepted).
- Dropped observation for disabled fallback (`{intent: undefined}` on null selection): no-eligible supersession witness FAILED as required.

Candidate gates:
- Core targeted scenarios + config suite: 6 pass / 17 pass (above).
- `session-handoff-real` + `session-step` targeted (carried attempted fallback; fresh-rejected discard; monotonic attempt): 3 pass.
- SDK mandatory cases on candidate: 3 pass (same selection as baseline).
- Core typecheck: exit 0 (after fixing `fresh` candidate→observation dereference and test typing).

Patch `01-config`: `evidence/patches/01-config.patch` SHA-256
`a4618fd2ef7a288ae47d6d60ed92dd5e86efde4d3b7e76116701f91b5072f1a3` (cumulative vs pinned HEAD; 4 files; no untracked
source/test paths).

## T008–T010 — Opportunity 2: Publisher-owned durable-result evidence (G3)

Publisher API tests in `packages/core/test/session-runner-tool-events.test.ts` (real publisher; written before T009):
uncalled partial input ignored (true; `toolFacts` still zero), called-unresolved false, durably recorded
provider-returned error true, local execution publishes true, synthetic terminal repair after rejected publication
false, rejected result publication false. Fixture extended with a `failToolSuccess` bus option (actual rejection boundary).

Runner veto controls in `packages/core/test/session-runner.test.ts` (actual `Tool.Success` projection rejection +
real echo execution), each with positive counterpart, all passing on qualified prefix and candidate:

- Ordinary retry: veto — 1 physical request, 1 execution, 0 retry scheduled, 0 durable success, repair
  (`tool.failed.2`) before `step.failed.1`; positive — retry dispatched (2 requests), 1 execution, success recorded.
- Distinct fallback: veto — 1 physical request (fallback never dispatched), 1 execution, 0 durable success,
  provider failure identity preserved (`provider.invalid-request` "Provider unavailable"), repair before step failure;
  positive — fallback dispatched (2 requests, replacement model), settled result carried into fallback request.

Production: `allCalledToolsHaveResults()` added beside `toolFacts` in `publish-llm-event.ts`; `step.ts` now uses
`tools.failure === undefined && publisher.allCalledToolsHaveResults()` at the same post-join/pre-repair point.
`ToolFacts` retained; comments updated preserving causal explanation and independent joined-fiber veto.

Sensitivity: settled-as-resulted mutation (`!tool.settled`) FAILED publisher witnesses (rejected publication and
synthetic repair returned true). At the runner boundary the same mutation was masked by the independent
joined-fiber veto (`tools.failure` from the rejected publication defect) — veto preserved, not weakened; predicate
sensitivity is established at the publisher, the actual boundary control for the recovery guarantee is above.
Mutation restored; affected cases re-run green. Core typecheck exit 0.

Patch `02-publisher`: `evidence/patches/02-publisher.patch` SHA-256
`40ab908b4a29b2ae1f6e04fffe471e8c767b25eaf11308d928f040eeee58a547` (cumulative vs pinned HEAD; 7 files; no untracked paths).

## T011–T013 — Opportunity 4: Single decode authority (G4)

New attempt-level witnesses in `packages/core/test/session-step.test.ts` (real `SessionStep.attempt` wiring with Splash
raw frames + fallback estimator; passed on qualified prefix before production edit):

- "accepts Splash native decode at finalize and does not let a later estimate override it" — estimate produced while
  publication of the native measurement is still pending (held stream, terminal Splash frame buffered); complete-phase
  decode is exactly provider-native 42 tps, not the estimate.
- "permits decode estimation after prefill only" — Splash prefill present, no native decode; estimated decode published.
- "permits decode estimation when repeated native terminal timing is invalid" — repeated terminal frames invalidate
  native timing; estimated decode published, no provider-native decode.
- "does not publish a discarded attempt's observations into its same-assistant replacement" — discarded attempt (failed
  stream after terminal frame) publishes no complete phase; same-assistant replacement completes with a fresh attempt
  identity and no provider-native decode from the discarded attempt.

Retained: `session-telemetry.test.ts` estimator/adapter controls, `session-step` discard + monotonic-attempt cases,
held-MLX-auth runner control — all pass.

Production (`step.ts` only): removed `providerDecodeAccepted`; estimate suppression and fallback `suppressed` now derive
from `decode?.source === "provider-native"` under the existing `telemetryOpen` guard. Validity, synchronous assignment,
prefill, MLX-over-Splash precedence, provisional Splash timing, finalize/discard ordering unchanged.

Sensitivity: removing both guards (estimate may override accepted native) FAILED the delayed-publication witness
(complete decode became estimated ≈1880 tps instead of native 42). Restored; affected suites re-run green (23 pass).
Core typecheck exit 0. No `providerDecodeAccepted` remains in `step.ts`.

Patch `03-decode`: `evidence/patches/03-decode.patch` SHA-256
`bfd40205f826f88b073bc2f21a1d2315fda5d43e2a13b7b9ef798192e5069095` (cumulative vs pinned HEAD; no untracked paths).

## T014–T015 — FR-054 stalled unsuccessful HTTP response-body witness (G5)

Strict-bar check across `packages/ai/test/` (per-element): prompt 500 rejections at `http-timeout.test.ts:1080–1114` and
`:1998+` complete their bodies promptly (no pending read); `heldSseBody` uses at `:898,924,954` and in `promise.test.ts`
are successful (200) streams; the stalled-200 witness at `:297–313` and healthy long-stream control at `:550–570` do not
combine unsuccessful status with a held read. No equally decisive existing witness — gap confirmed, narrow test added.

New witness "bounds a stalled unsuccessful response body by the finite chunk deadline" in
`packages/ai/test/http-timeout.test.ts` (real `RequestExecutor`/`LLMClient` over fake `HttpClient` via `dynamicResponse`;
`heldSseBody` with `highWaterMark: 0`; `http.timeout = {headers:false, total:false, chunk:1_000}`): prompt 500 headers,
executor consumption reaches the controlled pending read (`readStarted`), request still pending before the deadline,
TestClock firing the finite chunk deadline completes the request while the body remains held; failure preserves HTTP 500
(`reason.http.status === 500`) with the wrapped chunk-timeout cause ("Timed out waiting for response data") via
`statusError`; clean reader cancellation (`cancelled` observed, body unlocked). No baseline contract violation found;
production executor untouched.

Sensitivity: with body timeouts deliberately disabled (temporary mutation), the witness hung and was caught only by the
8s bun-test watchdog (never counted as the production deadline). Mutation restored byte-identical (empty diff vs pinned
HEAD for `executor.ts`); full AI file re-run green.

AI gates: `bun run test test/http-timeout.test.ts` — 51 pass, 0 fail (includes prompt-rejection and healthy-long-stream
controls); AI typecheck exit 0 (both projects).

Patch `04-http-witness`: `evidence/patches/04-http-witness.patch` SHA-256
`2577cc93e3e913e99ba8075775d186390a904b56c979db6fe0cc6a7cac6d30e1` (cumulative vs pinned HEAD; 9 files; no untracked paths).

## S1 completion boundary (T001–T015)

Final focused coverage at the boundary (all package-native, exit codes unmasked):

- Core: `bun run test test/config/fallback-runtime-intent.test.ts test/session-runner-tool-events.test.ts
  test/session-runner.test.ts test/session-step.test.ts test/session-telemetry.test.ts
  test/session-handoff-real.test.ts` — 347 pass, 0 fail, 1611 expect() across 6 files. Typecheck exit 0.
- SDK: full `test/embedded.test.ts` — 35 pass, 0 fail (both mandatory cases also run targeted on baseline and
  candidate). Typecheck exit 0.
- AI: `test/http-timeout.test.ts` — 51 pass, 0 fail. Typecheck exit 0.

Gates: G0 baseline recorded; G1 config owner (zero protected reads on recheck counted); G2 runner wiring (stale /
no-eligible / accepted / both K-REC-02 cases + unchanged termination, SDK sibling + queued-writer, real handoff);
G3 publisher + both vetoes with positives; G4 attempt-level decode arbitration + discard isolation; G5 FR-054 witness
executed with sensitivity control. No assertion weakened or removed (new assertions only, plus harness exposure of the
real intent service and a pre-dispatch failure seam in test code); all temporary mutations restored and verified absent.
T016–T028 untouched; original research/study/skill draft bytes unchanged (staged operator additions only); F04 remains OPEN.
Patch identities: `01-config` a4618fd2…, `02-publisher` 40ab908b…, `03-decode` bfd40205…, `04-http-witness` 2577cc93…
(full hashes in sections above; each cumulative vs pinned HEAD `33681ab…`, verified contents list only allowed paths).

## S1 targeted evidence corrections (R02–R06, post-implementation review)

Original implementation record above is preserved unchanged. This section records only the targeted corrections;
no production code changed in this pass (verified: unstaged diff touches only the two test files below).

### R04 — Original failure identity (publisher veto scenarios)
Both veto scenarios now retain the exact failure object and assert `Effect.flip` identity (`toBe(failure)`):
ordinary-retry veto (`incompleteStream()`) and distinct-fallback veto (`providerRejected`), the latter retaining its
durable assistant-error assertion. Positive ordinary-retry control now asserts both request model identities
(`["fake-model", "fake-model"]`). All 4 scenarios pass with exact identity — no production contradiction.

### R06 — Scenario-local preparation-failure ownership
Removed module-scope `preparationFailures`/`stagedFallbackIntent`. The queue and real intent now belong to
per-scenario `RunnerState` (`preparationFailures` field beside `fallbackIntent`); the wrapped TestLLM client
resolves `RunnerState` from the shared `runnerStateLayer` (same memoized instance the scenario uses).
`setup()` global reset removed. Pre-dispatch failure position and ordering unchanged.

### R03 — Accepted-attempt evidence (spans/telemetry/Step.Started)
The five supersession/attribution/K-REC-02 scenarios now assert, beyond request counts:
- `SessionStep.attempt` span inventory (`acceptedAttemptSpans`) — exactly the accepted physical attempts;
- distinct telemetry attempt IDs matching the spans;
- durable `session.step.started.1` model references (variant included) via `recordedStepStartedModels`.
Supersession scenarios: exactly 2 spans/telemetry identities, exact accepted model+variant, no stale Step.Started.
K-REC-02 cases: exactly 1 span + 1 telemetry identity (primary), 0 fallback dispatches, exact second failure object;
their settlement Step.Started sequence is asserted exactly ([primary, prep1 model, prep2 model]) with a comment noting
Step.Started is published at settlement and is not dispatch credit — spans/telemetry are the dispatch evidence.
Unchanged case: 1 preparation, 1 span, exact first failure. Request-array counts are no longer described as
accepted-attempt proof (TestLLM records at `script.take` before `dispatch.accept`).

### R02/R05 — Deterministic attempt telemetry witnesses
`session-step.test.ts` fixture: completion now via Deferred on the actual `complete` telemetry event (no polling);
estimation scenarios barrier on the output-started telemetry event (estimator interval begun) before the bounded
real-time estimator interval (estimator uses `Date.now()`). Native-precedence test retained; prior guard-removal
sensitivity result stands (recorded above).
Late-observation witness: discarded-attempt test now captures the first attempt's real Splash producer callback via a
scoped `spyOn` interception of `createSplashObserver` (delegates to the real factory; restored with `mockRestore()`
in `finally`; capture held in test-local state). Ordering proven: attempt 1 accepts + registers producer → fails and
publishes discard → same-assistant replacement accepts (fresh attempt ID/sequence) → late decode observation (999 tps)
delivered through attempt 1's captured callback (delivery counted) → replacement completes. Assertions: no 999
measurement anywhere, no new telemetry under the discarded attempt ID after its discard publication, fresh
replacement identity, replacement completion intact.
Sensitivity: temporarily removing the `if (!telemetryOpen) return` guard made the late 999 tps observation publish
(test failed as required); guard restored byte-identical (no unstaged production diff).

### Validation (corrections pass)
- `bun run test test/session-runner.test.ts test/session-step.test.ts test/session-telemetry.test.ts` (packages/core):
  299 pass, 0 fail (final full run after restore; targeted affected runs also green throughout).
- `bun run typecheck` (packages/core): exit 0.
- SDK/AI suites not rerun (unchanged evidence sufficient per instructions).

### Corrected cumulative patches
Reconstructed mechanically in a scratch tree outside the checkout (archive of pinned HEAD + original patch +
correction hunks; no index/checkout manipulation). Each corrected patch `git apply --check`s cleanly against a fresh
pinned-HEAD tree; corrected 04 is byte-identical to the real cumulative `git diff HEAD` (SHA-256 below). Corrected
01 contains only the 4 Opp-1 files (no publisher/telemetry content, no veto scenarios).

Original identities (historical, preserved): 01 `a4618fd2…`, 02 `40ab908b…`, 03 `bfd40205…`, 04 `2577cc93…` (full hashes above).
Corrected identities:
- `01-config.patch` SHA-256 `ddd6771d7631f0a12e95b061d4d2ddc7dbcd0663192d4a45da54f4da51e3c425`
- `02-publisher.patch` SHA-256 `93abdf7c9ece514ecd26cb76bc4264429123fa15f1d648d4c7d20479655e7b55`
- `03-decode.patch` SHA-256 `9681af8116c17ad82f3ad953ba0b246ee1f138f5606012a095d47c0159e06f7f`
- `04-http-witness.patch` SHA-256 `3033221140326e2a0c1f9afae4a0581d53a3ae3c34b7d85778cb140d65804a30`


## Operator review — R05 synchronization refinement

The output-started event is queued before fallback.push
and is not an estimator-entry barrier. The three estimation
scenarios now wait for the controlled stream tail after
the head has been consumed before allowing elapsed real time.
No production change. Previous validation history retained.

Native command: `bun run test test/session-step.test.ts` (packages/core).
Exit code: 0.
Disposition: S1_REVIEW_CORRECTION_PASS.
Full output retained in operator receipt.

Corrected cumulative identities:
- `03-decode.patch` SHA-256 `8f4741da8c0b2efc6519fa3f65b12e1f301538e8800e1f971d5e1980dab055b8`
- `04-http-witness.patch` SHA-256 `458d154e6e02a93627e25770e704486df44a47277cf822f1821a9b086a69ee23`

---

# Validation Record — 017 Migration-Friendly Fork (S2: T016–T025)

Original S1 record above is preserved unchanged. This section records S2 only. No Git state was mutated (no stage/commit/reset/branch switch); all S1 bytes preserved. Actual checkout note: HEAD is the pinned baseline `33681ab…` with the Constitution/feature documents staged (byte-identical to commit object `cff3f98e…` for those paths, verified by cached diff) plus the nine accepted S1 product/test files staged; S2 edits are unstaged working-tree changes on top. Cumulative patches are taken against the pinned baseline per the quickstart recipe regardless of index state.

## S2 prerequisite verification (F-S1-01 partial, at S2 start)

- `04-http-witness.patch` SHA-256 `458d154e6e02a93627e25770e704486df44a47277cf822f1821a9b086a69ee23` — matches accepted identity.
- Live quickstart-recipe diff SHA-256 `8da6795e70b249fb90124d84936e7350328d9e227d47c8c90f410af0cfec9983` — matches independent-review value. Diff of the two serializations differs only at two hunk-header lines (function-context annotations at patch lines 1108/1117); source/test content identical.
- Reconstructed-bytes verification (completed at final boundary, see T022): patch 04 applied to a pristine `git archive` of pinned HEAD in a scratch tree outside the checkout reproduces all nine S1 files byte-identical (`cmp` MATCH ×9). Cosmetic diff serialization is not the identity; reconstructed source bytes are.

## T016 — Opp 3 baseline matrix (FR-028–FR-034), before any production edit

Baseline runs (package-native, unmasked exit codes):

| Command (cwd) | Exit | Result |
| --- | --- | --- |
| `bun run test test/service-decision.test.ts test/service-reconnect.test.ts test/service-fallback.test.ts test/solid-pty.test.ts` (packages/client) | 0 | 49 pass, 0 fail, 311 expect() |
| `bun run test test/service.test.ts test/promise-service.test.ts` (packages/client) | 0 | 98 pass, 0 fail, 683 expect() (runs `fixture/service-policy.ts` both-client matrix) |
| `bun run test test/solid-pty.test.ts` (packages/client) | 0 | 9 pass, 0 fail, 32 expect() |
| App selection command (packages/app, see T020) | 0 | 54 pass, 0 fail, 189 expect() |

FR-028–FR-034 matrix mapping (all parameterized Promise + Effect unless noted; no missing witness found, none added):

| Requirement | Decisive existing witnesses |
| --- | --- |
| Matching-policy adoption (FR-032) | Policy matrix `reuses both matching modes`, `projects 200/500/503 distinctly`; reconnect `still replaces a matching-policy old-version owner` (PTY handoff asserted); discover rotation positive controls return endpoint |
| Genuine no-response recovery (FR-032) | Policy `keeps a true no-response owner in the absence lane` (discover undefined, no refusal); service suites `evicts/signals an unresponsive registered service`; reconnect present-stale case: three unresponsive observations authorize recovery signal of old owner |
| Observed-but-unusable refusal (FR-032) | Policy matrix 13 rejection modes (incl. body-hang, wrong-pid/version, unsupported/malformed, redirect no-follow, legacy 404) — typed `ManagedTlsPolicyError`, 1 policy request, zero signal/handoff/started, registration unchanged; `decide` refusal-before-version tests |
| Credential rotation invalidation (FR-032) | Reconnect :216 ensure during acquisition, :369 discover during probe — stale answer discarded, 2 policy requests, zero starts/signal/PTY, rotated owner reused |
| Owner-scoped timeout accumulation (FR-032) | Reconnect :308 owner change resets accounting; :396 completed timeouts do not accumulate across credential rotations (zero signal/starts) |
| Registration transitions / churn (FR-032) | :183 replaced before automatic replacement; :248 discover replaced during probe; :275 required-policy churn fails closed after 4 attempts (exact error, 4 policy requests); :346 policy-neutral churn = absence; :441 absent/present stale observations cannot recruit after successor during preparation |
| Actual spawn/signal/PTY effects (FR-034) | Above scenarios assert `starts`, `.started`, `.signal`, PTY requests/handoff sidecar, successor/owner exit codes at the real fixture boundary, not helper returns |
| Later consequential rereads (FR-033) | Replacement/recovery owner checks, PTY handoff completion rechecks, recruitment `sameObservedRegistration`, terminate matches — exercised by :157/:183/:441 and policy/service suites |

## T017 — Shared completed-probe interpretation (implemented)

First production edit in `packages/client/src/service-probe.ts` beside `sameObservedRegistration`, exactly as source-reviewed:

```ts
/** Interpret completed probe evidence only against a fresh registration observation. */
export function interpretCompletedProbe(
  registration: ProbeResult & { readonly info: Info | undefined },
  current: Info | undefined,
  required: ServiceTlsCaMode | undefined,
)
```

(stale via `sameObservedRegistration` → observed-only `policyRefusal` → current; no Effect import, no new format/option/store/mode.)

Consumption: Promise and Effect `discover` (absence shortcuts for absent registration/current preserved **before** the helper; four-attempt churn unchanged; typed refusal via throw / `Effect.fail`) and `ensure` (Promise: reset `timeouts` + delay + continue; Effect: reset `timeouts` + `Option.none()`; refusal before timeout counting via throw / `Effect.fail`). Timeout arithmetic was **not** shared: the owner-qualified fact is the already-shared `sameOwner`; the remaining count ternary is runtime-local accumulator logic, and sharing it would have added a state-shaping helper without removing interpretation burden. Preserved untouched: full authenticated identity, all later rereads (PTY environment/completion, replace/recover, recruitment, terminate), Effect `incumbent` expected-address behavior, administrative `stopChecked`, runtime cancellation/scheduling/pool release. No FR-030 contradiction arose; sharing was implemented as planned.

## T018 — G6 gates + sensitivity

- Client typecheck after edit: exit 0. Focused G6 command: 49 pass, 0 fail (311 expect()).
- `service.test.ts` + `promise-service.test.ts`: 98 pass, 0 fail, 683 expect().
- Sensitivity (temporary, smallest bounded control): removed the stale branch from `interpretCompletedProbe` (accepting stale completed observations). Selected both-client rotation/replacement/churn witnesses: **6 fail, 4 pass** (Promise+Effect discover replaced-during-probe returned the superseded endpoint; credential-rotation discover made 1 not 2 policy requests; churn-fail-closed timed out waiting for re-observation), exit 1. (The 4 ensure witnesses in the selection still passed under the mutation because later replace/recover rereads independently protect ensure — recorded, not hidden.) Candidate restored byte-identical (SHA-256 `bed0c4c2…` verified), affected selection re-run: 10 pass, 0 fail, exit 0.

Patch `05-managed-service`: `evidence/patches/05-managed-service.patch` SHA-256
`e4990e7a91355bb80814f88b10a4f6dff16bc52443b765f32e8432ceead92e64` (cumulative vs pinned HEAD, 12 files incl. accepted S1; no untracked product/test paths). Reconstruction verified at final boundary: applies cleanly to pristine pinned HEAD; service/core/ai files byte-identical to candidate (PTY test at baseline in this prefix, as expected).

## T019 — Portable PTY assertions (FR-037, implemented)

Original scenarios executed before editing (9 pass / 32 expect() above). Exactly two serialized socket-URL comparisons existed (baseline lines 37–39, 76–78); both replaced via one local helper `expectSocketURL` asserting protocol `wss:`, origin `wss://server.example`, exact pathname, empty username/password/hash, and the complete sorted `searchParams.entries()` (no `.get()`-only or object conversion).

Old/new mapping:

| Case | Old | New |
| --- | --- | --- |
| Authenticated socket | Full string `wss://server.example/api/experimental/persistent-pty/pty_1/connect?ticket=persistent-ticket&cursor=42&attachment_id=attachment_1&takeover=true&input_protocol=1` | pathname `/api/experimental/persistent-pty/pty_1/connect`; sorted entries `attachment_id=attachment_1, cursor=42, input_protocol=1, takeover=true, ticket=persistent-ticket` |
| Path-prefix socket | Full string `wss://server.example/base/api/experimental/persistent-pty/pty_1/connect?ticket=ticket-1&cursor=0&attachment_id=attachment_1&takeover=false&input_protocol=1` | pathname `/base/api/experimental/persistent-pty/pty_1/connect`; sorted entries `attachment_id=attachment_1, cursor=0, input_protocol=1, takeover=false, ticket=ticket-1` |

All ticket method/URL/authorization/header, `binaryType`, socket-return, admission/retirement/generation-marker and frame-denial assertions preserved. File counts: 9 pass, expect() 32 → 44 (+6/case: the 6 semantic components replacing 1 serialized comparison).

Sensitivity (temporary production mutations in `solid/pty.ts`, each restored; candidate SHA-256 `8f61a524…` verified, diff vs baseline empty, file re-run 9 pass):

| Control | Result |
| --- | --- |
| Reordered equivalent parameters | PASS (2 selected tests) — old serialized assertion would have failed |
| Wrong `cursor` value (`999`) | FAIL as required |
| Missing `takeover` parameter | FAIL both cases |
| Duplicate `ticket` parameter | FAIL (multiplicity preserved by sorted entries) |
| Extra parameter | FAIL |
| Wrong pathname (`connect-wrong`) | FAIL |
| Wrong origin (`evil.example`) | FAIL |
| Credential leakage (username/password/hash set) | FAIL |

## T020 — Composer assertions (FR-037): all retained, none replaced

Baseline executed before any edit: App selection command 54 pass, 0 fail, 189 expect() (identical at final). No production or test bytes changed in `packages/app` (file absent from cumulative patch). Per-expectation disposition for the operator-located candidate regions:

| Region | Retention reason (recorded per FR-037 bar) |
| --- | --- |
| Exchange phase (:1006–1240) — exact exchanging state (:1062), singleton identity (:1056, :1081…), exact `effects` arrays (report/restore.primary) | State/effects are the pure reducer's documented output contract: the driver no-ops on identical state (`composer/selection.ts` dispatch), executes `report`/`restore.primary` effects, and `accountForPair` reads `restore`/`applied`/`reverts`. Exact effects are the only proof of one-time reporting with exact failure identity, exact displaced model+variant restoration, no restoration after committed/confirmation/ambiguous outcomes, and no superseded write/report. The existing driver-level browser fixture (`test-browser/fixtures/model-selection.ts`) covers precommit restore+report-once and superseded-via-new-selection at model-id level, but does not assert restored variant, committed/ambiguous classifications, attempt-mismatch, or failure identity — not equivalent-or-stronger. Replacing them inside `selection.test.ts` would require rebuilding that Solid/context driver harness there (substantial new infrastructure). |
| Action claims (:1241–1350) — `intent` + claim fields (`named`/`value`/`sessionID`/`model`) | `intent` is the driver's pair-refined vs slot-changed decision; claim fields are read by subsequent transitions and by `accountForPair`. Subsequent-transition assertions in the same tests prove much of this, but direct field assertions additionally pin per-slot clearing (other slot untouched) and fallback-claim absence, which no existing fixture proves equivalently. No driver fixture exercises named-vs-unnamed asymmetry, other-model/other-session/other-slot scoping at this boundary. |
| Direct primary rejection + D-M coalesced primary failure (:1392–1440, esp. 1415–1439) | These pin the D-M distinction: primary-side/precommit and coalesced-primary-save failures never restore the fallback (cross-owner), and supersession plus later stale rejection writes/reports nothing. The browser fixture has no primary-side failure injection (its config-write failure is a fallback `InvalidRequestError`); no existing fixture proves this guarantee behaviorally. |
| Earlier integration scenario (:650–843, not a candidate for change) | Untouched; already asserts chain/driver/reducer behavior across ten intents including attempt-mismatch effects. |

Negative controls: none required — no replacements were made. The retained assertions' sensitivity is their existing form (exact effects/state would fail under spurious restoration, duplicate reporting or superseded writes at the reducer boundary, which is the documented driver contract).

## T021 — G7 gates

- Client focused command incl. `solid-pty.test.ts`: 49 pass, 0 fail, **323** expect() (311 baseline + 12 PTY semantic expects), exit 0.
- Client typecheck (final bytes): exit 0, 188 files.
- App selection command: 54 pass, 0 fail, 189 expect(), exit 0 (unchanged).
- App typecheck: exit 0, 2,573 files.
- App browser driver fixture lane (`test-browser/model-selection.test.ts`, spawns the model-selection fixture): 1 pass, exit 0 — executed as the existing-fixture analysis evidence for T020, not as a replacement claim.

Patch `06-portable-tests`: `evidence/patches/06-portable-tests.patch` SHA-256
`9dddd45abab8ee74ca5bf11117435451625beff4113f0d0f4e75f3323dd22876` (cumulative vs pinned HEAD, 13 files; composer file unchanged by design; no untracked product/test paths).

## T022 — Completion validation (final boundary, once)

| Command (cwd) | Exit | Actual result |
| --- | --- | --- |
| `bun run test` full suite (packages/client) | 0 | 385 pass, 0 fail, 2078 expect(), 28 files |
| `bun run test test/service-decision.test.ts test/service-reconnect.test.ts test/service-fallback.test.ts test/solid-pty.test.ts` (packages/client) | 0 | 49 pass, 0 fail, 323 expect() |
| `bun run typecheck` (packages/client) | 0 | 188 files |
| `bun run test test/config/fallback-runtime-intent.test.ts test/session-runner-tool-events.test.ts test/session-runner.test.ts test/session-step.test.ts test/session-telemetry.test.ts test/session-handoff-real.test.ts` (packages/core) | 0 | 347 pass, 0 fail, 1632 expect(), 6 files |
| `bun run typecheck` (packages/core) | 0 | 2,090 files, 2 projects — **F-S1-02: executed on final candidate bytes** (post-R05), exit 0 |
| `bun run test test/http-timeout.test.ts` (packages/ai) | 0 | 51 pass, 0 fail, 179 expect() |
| `bun run typecheck` (packages/ai) | 0 | 361 + 324 files |
| `bun run test test/embedded.test.ts -t "dispatches a sibling host\|retires only its own position"` (packages/sdk) | 0 | 3 pass, 32 filtered out, 0 fail, 51 expect() (both mandatory cases execute; full embedded suite evidence is the accepted S1 record, 35 pass — SDK/core bytes unchanged in S2, targeted cases re-run here for current counts) |
| `bun run typecheck` (packages/sdk) | 0 | 1,607 files, 2 projects |
| App selection command (packages/app) | 0 | 54 pass, 0 fail, 189 expect() |
| `bun run typecheck` (packages/app) | 0 | 2,573 files |
| App `test-browser/model-selection.test.ts` lane (packages/app) | 0 | 1 pass |

No exit code was masked by a pipeline. No bare root `bun test` was used; Core/SDK ran only through their native isolation scripts.

**F-S1-01 disposition**: patches 01–04 and their recorded identities preserved (hashes below re-verified unchanged at S2 start; patch 04 vs live recipe diff differs only by the two hunk-header function-context annotations). Reconstruction from pristine pinned HEAD in a scratch tree verified byte-identical source for patches 04, 05 and 06 (06: all 13 changed files MATCH). Identities are reconstructed source bytes, not diff serialization.

**F-S1-02 disposition**: Core typecheck executed on final candidate bytes — exit 0 (above). The R05 native step-test receipt recorded exit 0 without counts in the operator receipt; no counts are invented here — current counts are the final Core run above (347 pass / 1632 expect() across the six-file S1 command, vs 1611 expect() in the pre-R05 S1 record).

**F-S1-03 disposition**: S1 sensitivity records preserved as recorded above (cached-freshness and dropped-observation controls failed their witnesses; settled-as-resulted failed publisher witnesses while masked at the runner by the independent veto; decode guard-removal failed the delayed-publication witness; unprotected-body diagnostic hung under watchdog only; late-observation guard removal published into the replacement). No sufficient S1 campaign was repeated to manufacture historical logs; S2 added its own sensitivity records (Opp 3 stale-acceptance, PTY mutation set).

Assertion inventory: S1 — no assertion weakened/removed (accepted record). Opp 3 — no test files changed; counts identical. PTY — 2 replaced assertions mapped above, file expect() 32 → 44. Composer — 0 replaced, 0 removed (see T020 table). No count padding.

Patch identities (all cumulative vs pinned HEAD `33681ab…`; patches 01–04 not regenerated):

| Patch | SHA-256 | Disposition |
| --- | --- | --- |
| `01-config.patch` | `ddd6771d7631f0a12e95b061d4d2ddc7dbcd0663192d4a45da54f4da51e3c425` | S1 accepted, preserved |
| `02-publisher.patch` | `93abdf7c9ece514ecd26cb76bc4264429123fa15f1d648d4c7d20479655e7b55` | S1 accepted, preserved |
| `03-decode.patch` | `8f4741da8c0b2efc6519fa3f65b12e1f301538e8800e1f971d5e1980dab055b8` | S1 accepted (post-R05), preserved |
| `04-http-witness.patch` | `458d154e6e02a93627e25770e704486df44a47277cf822f1821a9b086a69ee23` | S1 accepted (post-R05), preserved |
| `05-managed-service.patch` | `e4990e7a91355bb80814f88b10a4f6dff16bc52443b765f32e8432ceead92e64` | S2 Opp 3 implemented |
| `06-portable-tests.patch` | `9dddd45abab8ee74ca5bf11117435451625beff4113f0d0f4e75f3323dd22876` | S2 PTY replaced; composer retained |

Untracked check: `git ls-files --others` under `packages/{core,ai,client,app,sdk}` is empty at every capture. The only untracked paths overall are the intended feature artifacts (patches 05/06, final skill candidate). F04 remains OPEN; no packaged lane is claimed.

Limitations (recorded, none substituted for a mandatory check): the full App unit suite (`test:unit`, 298 files) was not run — App production/test bytes are unchanged by the entire feature and the touched seam (composer selection) ran targeted plus its browser driver lane and typecheck, per quickstart completion gate 1 ("where the changed seams require it"). The full SDK embedded suite was not re-run in S2 (bytes unchanged since accepted S1; mandatory cases re-run targeted above). Packaged Electron/renderer lanes remain unexecuted F04 evidence, unchanged.

## T024 — Maintenance updates (016 authority, narrow)

`fork-contract.md` behavior unchanged (SHA-256 `de815e73…` before and after). `fork-keepers.md` (+6 appended ownership/evidence bullets, historical causal text preserved): K-TLS-02 (shared completed-probe interpretation), K-CFG-02 (Config-owned observation), K-REC-02 (both H4 witnesses; recording/Step.Started lessons), K-REC-03 (publisher predicate + independent veto masking lesson), K-TRN-01 (FR-054 witness location/bar), K-TEL-01 (single decode authority; output-started and late-callback lessons). `fork-seams.md` (narrow row updates + one Fallback-observation row): shared probe/decision and Promise/Effect rows, coordination/fallback-observation row, durable-publisher row, attempt-telemetry row, ordinary-timeout-owner row. No regeneration, no new taxonomy.

## T025 — Final skill candidate

Created `specs/017-migration-friendly-fork/skill/migration-friendly-fork/SKILL.md` (SHA-256 `518be34b906089def3d7fd6ea31220fe41953e755d91457fc4f1b1bf9ec65bff`), derived from the preserved original draft plus actual 017 lessons: owner-local evidence, forgettable rules, narrow sharing with effects retained at owners, portable vs retained assertions, sensitivity at the fact owner, and an explicit demonstrated-vs-hypothesis section (behavior preservation demonstrated; improved future migration reliability remains an untested hypothesis, no percentage criterion). It imposes no cumulative-patch workflow, mutation ceremony, file-count limit, wrapper architecture or model-capability assumption. Original study (`f2837fec…`) and original draft (`b0867cb…`) hashes unchanged. The skill is a review candidate only — not installed or activated (activation is T027, post-acceptance).

## T023 — G9 candidate evidence index (pre-acceptance)

| FR / gate | Evidence (this record) |
| --- | --- |
| FR-001–011, G1/G2 (Opp 1) | S1 record T003–T007 + corrected identities; final Core run above |
| FR-012–020, G3 (Opp 2) | S1 record T008–T010; final Core run above |
| FR-021–027, G4 (Opp 4) | S1 record T011–T013 + R02/R05; final Core run above |
| FR-054, G5 | S1 record T014–T015; final AI run above |
| FR-028–034, G6 (Opp 3) | T016 matrix, T017 implementation, T018 gates/sensitivity above; client full suite |
| FR-037, G7 (Q1) | T019 PTY mapping + mutation set; T020 composer retention table; T021 gates |
| FR-035–042, FR-049–053, G0/G8 | Baseline-before-edit records per group; T022 final validation, assertion inventory, F01–F03 dispositions; F04 OPEN throughout |
| FR-043–048 (T024/T025) | Maintenance updates and skill candidate above, with originals byte-preserved |
| FR-052 / G9 | Reserved for independent acceptance (T026) — not claimed here |
| FR-055/FR-056 | Post-acceptance only (T027–T028) — not performed |

Dispositions summary: Opp 1 implemented (S1), Opp 2 implemented (S1), Opp 4 implemented (S1), FR-054 witness added (S1), Opp 3 implemented via shared completed-probe interpretation (S2), PTY assertions replaced semantically (S2), composer assertions retained with reasons (S2). No mandatory G0–G8 obligation is unresolved on the evidence above; the specification checklist's measurable-outcomes item remains unchecked pending independent final acceptance (T026).

S2 disposition: **READY_FOR_G9** pending independent review. T026–T028 not performed; skill not installed; no bundle collected.



## G9 — Independent review and operator closure

- Independent Astra review accepted all four architectural
  changes, behavioral evidence, Keepers and reusable skill.
- Its sole blocking finding concerned the HTTP ownership
  description in Seams (FR-043).
- The exact requested wording correction was applied and
  verified against the established executor source semantics.
- The nonblocking Step.Started comment was also corrected.
- No executable code, behavioral assertion or skill changed.
- Operator disposition: G9 ACCEPT; sole finding closed.
  No additional Astra invocation was required.
- F04 remains OPEN.
- Future weak-model migration reliability remains unmeasured.
- Further preventive refactoring is not recommended before
  the aggregate comparative migration experiment.
