# Phase 1 Data Model — Contract-Preserving Upstream Integration

**Feature**: 016
**Scope**: Logical entities, ownership, invariants, and state transitions. These are existing runtime concepts, not new domain entities or durable schemas.

## 1. Transport policy and request execution

### Request timeout policy

| Field | Meaning | Invariant |
| --- | --- | --- |
| `header` | Response-header deadline | Approved effective defaults: 300,000 ms local; target Gemini/DeepSeek 600,000 ms; explicit overrides win. |
| `chunk` | Body-read idle deadline | Approved 900,000 ms generic/opencode-go default; explicit numeric/false overrides win; per pending read, not a generation-wide elapsed limit. |
| `total` | Explicit whole-request deadline | Unbounded when not configured; independent of read-idle. |
| `splashAdaptiveSseTimeout` | Opt-in adaptive read policy | Local native SSE, loopback, per response, including eligible compaction; represented in SDK cache identity before stripping; arbitrary AI SDK compatibility stays fixed. |
| `splashAdaptiveEndpoint` | Effective adaptive route | Derived after the model.request hook; actual origin revalidated at transport. |

**Transitions**: `idle → request prepared → header wait → body read loop → terminal`. A pending read may transition to `data`, `eof`, `idle-timeout`, `total-timeout`, `cancelled`, or `transport-error`. `idle-timeout` is retryable transport failure; `cancelled` is terminal cancellation; `total-timeout` follows the explicit total policy.

### Adaptive read calibration

| Field | Meaning | Invariant |
| --- | --- | --- |
| `samples` | Last five qualifying nonempty reads ≥100 ms | Request-local; constant size. |
| `basis` | Second-largest wait after excluding the longest | Used only for the next reads. |
| `selectedDeadline` | `clamp(basis × 10, 30_000, 300_000)` | Fixed for each pending read. |
| `initialDeadline` | 300,000 ms | Before five qualifying samples. |
| `enabled` | Explicit opt-in + no explicit chunk timeout + loopback | Never inferred from provider ID/localhost alone. |

**Transitions**: `disabled → enabled → warming → calibrated → terminal`. A new request always starts at `warming` with no samples. `false` disables read-idle; an independent explicit total remains.

### Provider telemetry attempt

| Field | Meaning | Invariant |
| --- | --- | --- |
| `attemptID` / `attemptSequence` | Physical attempt identity | Not derived from projected message timestamps. |
| `phase` | Preparation, dispatch, streaming, settlement, failure, interruption, discard | Explicit lifecycle. |
| `generationState` | `awaiting-output`, `output-started`, `stream-ended` | Optional, monotonic within one attempt. |
| `native` | Provider-native measurements | Valid only when finite, positive, same attempt, unambiguous. |
| `fallback` | Active-decode estimate | Excludes prefill/tools/permissions/backoff/inactive. |
| `terminal` | Final measurement | Provisional until successful settlement. |

**Transitions**: `prepared → dispatched → output-started → stream-ended → complete | discard | fail | interrupt`. A retry creates a fresh attempt. A superseded attempt cannot publish into a replacement.

## 2. TLS trust and managed admission

### Process-local trust evidence

| Field | Meaning | Invariant |
| --- | --- | --- |
| `mode` | `bundled` or `system` | Optional when no usable evidence. |
| `effectiveSet` | Actual default CA set | Exact membership; bundled excludes ambient. |
| `verifiedAt` | Verification attempt | Evidence invalidated before every attempt. |
| `valid` | Usable now | False after any failed/partial attempt. |

**Transitions**: `unverified → verifying → verified | failed`. A later failed verification invalidates prior evidence. Reporting reads current evidence at response construction.

### Managed admission generation

| Field | Meaning | Invariant |
| --- | --- | --- |
| `generation` | SDK/admission epoch | Permanent retirement after observed refusal. |
| `endpoint` | Managed endpoint | Published only with coherent admission. |
| `credentials` | Sidecar credential state | Revoked synchronously at main-process denial. |
| `owner` | Registration/process identity | Decision bound to the checked owner. |

**Transitions**: `unadmitted → admitted → denied/retired → fresh admitted`. A stale endpoint, joining window, or delayed callback cannot restore denied authority.

### Persistent PTY attachment authority

| Field | Meaning | Invariant |
| --- | --- | --- |
| `sdk` | Originating SDK object | Actual identity preserved through ServerSDK/ServerRef. |
| `attachment` | PTY attachment | Bound to the originating epoch. |
| `ticket` | Ticket state | Rechecked after awaited response. |
| `socket` | Established WebSocket | Frames guarded after owner observes denial. |

**Transitions**: `preparing → ticket → handshake → established → denied-observed → closed`. OD-1 option A permits only the documented pre-observation interval; zero new frames after observation; no replay/renewal.

## 3. Configuration and generation admission

### Configuration resource binding

| Field | Meaning | Invariant |
| --- | --- | --- |
| `namespace` | Verified filesystem namespace | Path aliases resolve to the same identity. |
| `directoryKey` | Canonical Config directory | Distinct directories remain independent. |
| `coordinationPair` | Borrowed `SessionGenerationAdmission` + `FallbackRuntimeIntent` | Same values bound to Config and Execution; borrow outlives dependent hosts and operations. |
| `writerIdentity` | Actual writer resource identity | Proven on the effective Global/FSUtil, not merely a requested path string. |
| `profileCapability` | Mutable writable config root vs inline/read-only/injected | Unsupported profile does not create a mutable isolated substitute. |

### Configuration operation

| Field | Meaning | Invariant |
| --- | --- | --- |
| `order` | Initiation-order position | Reserved before validation; released on invalid/cancel. |
| `revision` | Intent revision | Newer accepted revision wins; older cleanup cannot erase it. |
| `patch` | Sparse patch | Applied against latest committed document at serialized boundary. |
| `outcome` | Success, committed-unpublished, committed-postpublication-failure, diagnostic-only | Independent caller-visible result. |
| `errorCode` | `CONFIG_COMMITTED_BUT_UNPUBLISHED`, `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE` | Declared endpoint-specific HTTP 500; never fabricated by generic 500. |

**Transitions**: `reserved → validating → staged-intent → waiting → exclusive → patched → renamed → published | committed-unpublished | postpublication-failure`. `204` for diagnostic-only success after coherent publication. HTTP client disconnect ≠ server cancellation.

### Generation reservation/lease

| State | Owner | Transition |
| --- | --- | --- |
| Queued reservation | Caller/cancellation | Grant or cancel |
| Granted reservation | Caller | Transfer or cancel |
| Transferred lease | Actual work | Release on terminal |
| Released | None | — |

Writer fairness: a waiting config writer blocks later generation admissions. Outer interruptibility restoration remains.

## 4. Compaction publication

### Compaction candidate

| Field | Meaning | Invariant |
| --- | --- | --- |
| `candidateID` | Synthetic operation identity | Durable before summary persistence; exact row identity. |
| `origin` | `compaction` or future reserved origin | Malformed new-format never becomes legacy. |
| `summaryID` | Paired summary identity | Exact pair for publication; same physical row. |
| `finish` | Strict successful finish | Truthy is not enough; `finish:"error"` is not success. |
| `content` | Reader-equivalent summary content | Nonempty under reader semantics, including Unicode whitespace. |
| `published` | Row publication marker | `Ended` writes false; `Published` validates and sets true. |
| `durableEvidence` | Projection-required retained-range/checkpoint evidence in the additive `Ended` payload | Survives raw replay; metadata is not the only carrier for new writes. |
| `deletion` | Durable operation-level removal evidence | Survives `persist:false`, fresh sequences and process reopen; not speculative for pre-upgrade evidence. |

**Transitions**: `preparing → summary-complete → ended-unpublished → published | failed | cancelled | deleted`. Prior projection remains authoritative until `Published`. New successful writes commit `Ended` and `Published` in one `Bus.publishAll` batch; individual delivery/replay keeps sequence semantics. A second-projector rejection rolls back the whole batch. Fork remaps destination IDs and only accepts a `keepID` in the eligible copied set.

### Projections

| Projection | Source | Invariant |
| --- | --- | --- |
| Model-visible history | Latest applicable published compaction + ordering rules | Not derived from mere message existence. |
| Pending work | Durable synthetic identity + scheduling predicate | Queued compaction runnable but not model input. |
| Current/completed response | Existing response selection | Incomplete preparation not final response. |
| Client live projection | Exact `Ended` row; `Published` authority | `Ended` may show a pending/unpublished completion; it never makes it authoritative. Genuine legacy behavior is preserved. |

### Compaction eligibility (one meaning)

| Stored shape | Classification | Authority |
| --- | --- | --- |
| All new-format markers absent (`candidateID`, `summaryID`, `published`) | Genuine legacy | Legacy behavior, subject to strict finish/content rules |
| Complete `candidateID`+`summaryID` with `published:true` | Fork-format published | Authoritative |
| Complete pair with `published:false` | Unpublished preparation | Not authoritative |
| Missing/inconsistent/null markers, `published:false` without identities, `published:true` without complete pair | Malformed | Never legacy, never authority |

## 5. Runner, inbox and physical attempt

### Runner position

| State | Meaning | Transition |
| --- | --- | --- |
| `Fresh` | New turn; forced or not | Enter input/control boundary |
| `Continue` | Continued turn at step | Does not promote queued next-turn prompts |
| `BetweenTurns` | Idle boundary | Promote next-turn work when eligible |

`reach(at, entering, promotable)` distinguishes input, control, and steer. `plan(pending, reach)` is pure; `boundary(...)` is effectful.

### Physical attempt

| Field | Meaning | Invariant |
| --- | --- | --- |
| `acceptance` | Per-generation check at the actual selected sender | After last awaited hook/body conversion; not Step entry, compile or `doStream`. |
| `ownership` | One admitted generation | Recursive middleware does not inherit; transport fallback does not mint a second identity. |
| `delivery` | Native WS `not-sent` / send-attempted / ambiguous | Ambiguous is never replayed; definitive rejected frame may fall back within one ownership. |
| `model` / `variant` | Dispatched identity | In-flight attempt immutable. |
| `endsTurnTool` | Successful named tool ends turn | Preserve `needsContinuation` condition. |
| `finish` | Flattened reason/detail/raw | Strict success predicate. |
| `settled` / `resulted` | Early duplicate guard / affirmative durable result | Never merged; repair before step failure. |
| `telemetry` | Attempt-owned measurements | Fresh on retry; stale suppressed; observational only. |

## 6. Model-pair selection

### Model identity

`providerID + modelID`, ignoring variant. The same identity cannot occupy both slots after one user selection.

### Selection/exchange phase

| Field | Meaning | Invariant |
| --- | --- | --- |
| `primary` | Existing per-session primary owner | Authoritative for its half. |
| `fallback` | Existing global fallback owner | Authoritative for its half. |
| `exchangeToken` | Non-durable action-scoped token | Owns no value; persists nothing; queues nothing. |
| `pendingCompensation` | Authority to compensate an exchange | Superseded by any newer selection in either slot. |

**Transitions**: `idle → selected → exchange-pending → applied | superseded | failed`. A newer selection is accepted without waiting for earlier persistence and supersedes compensation. Fallback owner serializes its own writes; late results cannot overwrite newer optimistic intent. Final documented sequence: A/B → exchange B/A → primary C → rejected fallback write = C/B unless a later fallback write succeeded.

### Failure classes

| Class | Trigger | Permitted response |
| --- | --- | --- |
| Direct one-slot failure | Direct fallback-only or direct primary record failure | Owner-local rollback for that slot only; fallback-owner serialization remains |
| Still-current exchange, proven fallback precommit | Exact failed fallback write positively precommit, or authoritative reconciliation | Bounded one-shot compensation may restore the earlier pair |
| Committed or ambiguous server outcome | Coded committed state, unknown read-back, uncoded network rejection, client cancellation | Reconcile against the authoritative owner; do not claim rollback or durable restoration |
| Superseded exchange | Newer accepted selection or cleanup | Restore nothing; preserve newer intent |
| Coalesced primary workspace save failure | Asynchronous primary document save failure | Primary-owner reconciliation only; no cross-owner restore; a different valid pair may require manual correction |

Every class preserves unrelated agent, preference, recent-model and visibility state and produces at most one report.

### Fallback effectiveness

| State | Display | Recovery meaning |
| --- | --- | --- |
| Explicit `None` | Saved no-fallback | No fallback |
| Inactive `Same model` | Accessible inactive state | Not effective while colliding; saved value unchanged |
| Active fallback | Configured model/variant | Eligible if other guards pass |

## 7. Traceability and evidence

### Traceability row

| Field | Meaning |
| --- | --- |
| `sourceKey` | Source-qualified FR/NR/SC or commit-message section |
| `sourceKind` | Requirement, negative, success criterion, amendment, failure mode |
| `amendment` | Supersession/replacement relationship |
| `failureModeID` | FM-* when applicable |
| `owner` | Current source owner |
| `slice` | S1–S6 |
| `evidenceBoundary` | B1–B10 |
| `assertions` | Existing/relocated assertion identities |
| `evidenceClass` | S/D/R/X/A/M/H |
| `status` | Established, unresolved, gap, defect, blocked |

### Evidence set

One evidence set may satisfy multiple requirements. A set is valid only when its applicability to the migrated boundary is demonstrated. New artifacts/runtimes require fresh evidence.
