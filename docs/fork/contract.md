# OpenCode fork contract

## Product priorities

**1. Verified TLS CA policy is the highest priority.** By default, verify bundled trust before protected work or fail closed. Preserve explicit system mode. Require checked admission to managed services, including on native Desktop. A matching version, a healthy server or a CA badge cannot authorize work. Missing enforcement blocks acceptance. [F04](#original-acceptance-and-open-release-gate) defers only the specified packaged checks until Desktop release.

**2. Web requires model selection and generation telemetry.** Users must be able to choose primary and fallback models and see available live and completed generation metrics in the browser. Cover ordinary mouse and keyboard use as well as touch. “Desktop hover” in clause 45 includes a browser on a computer. Keep configuration, recovery, measurement and shared UI behavior intact.

**3. Only native Desktop UI parity for those two features is optional.** Keep what the shared implementation provides. As soon as matching the controls or displays would require substantial native-only patches, prolonged testing or repeated fixes, stop that work and briefly record the gap. That gap alone does not block acceptance. This exception never covers TLS, Web, shared logic, existing upstream behavior or build failures.

**Classify by reachability.** Web imports the shared app under `packages/desktop`. Check the build target and the live branch before calling a change native-only. A touch-only control leaves ordinary Web users without it.

This scope decision (2026-12-20) supersedes older requirements only for the two native-only UI cases above. All other obligations remain in force.

**When upstream replaces or adds a runtime**, carry the observable outcome to each applicable consumer. Use [Seams](seams.md) to find the route, [Keepers](keepers.md) to distinguish failure from success and [Validation](validation.md) to check what was observed. A limitation recorded during a migration does not amend approved scope.

For any local test use [`script/n.py`](validation.md#running-tests). During migration use the frozen project inputs and the approved commands. Leave the one-time fork preparation skill out of both engineering and review.

## Topic index

Use the rows that apply. The contract defines outcomes. Choose the implementation and the most direct evidence for the affected paths. Reuse evidence while its assumptions hold. Expand the review when a boundary moves or a result is uncertain.

| Behavior | Clauses | [Code map](seams.md) | [Regression cases](keepers.md) |
| --- | --- | --- | --- |
| [TLS CA, managed service, PTY](#trust-and-managed-authority) | 1–8 | [S2](seams.md#s2-tls-ca-and-managed-service) | [K-TLS](keepers.md#1-managed-trust-and-admission) |
| [Primary and fallback controls](#model-pair) | 47–52 | [S6](seams.md#s6-web-composer-model-pair-and-timeline), [S3](seams.md#s3-configuration-and-accepted-prompts) | [K-MP](keepers.md#7-model-pair), [K-CFG](keepers.md#2-prompt-lifetime-and-configuration) |
| [Generation metrics](#attempt-telemetry) and [display](#presentation) | 35–46 | [S5](seams.md#s5-recovery-dispatch-and-attempt-telemetry), [S6](seams.md#s6-web-composer-model-pair-and-timeline), [S1](seams.md#s1-transport-and-provider-observations) | [K-TEL](keepers.md#6-telemetry-and-presentation) |
| [Configuration and accepted prompts](#configuration-and-accepted-prompt-lifetime) | 9–14 | [S3](seams.md#s3-configuration-and-accepted-prompts) | [K-CFG](keepers.md#2-prompt-lifetime-and-configuration) |
| [Recovery and dispatch](#recovery-dispatch-and-settlement) | 15–20 | [S5](seams.md#s5-recovery-dispatch-and-attempt-telemetry), [S1](seams.md#s1-transport-and-provider-observations) | [K-REC](keepers.md#3-recovery-dispatch-and-settlement) |
| [Transport and timeouts](#transport-liveness) | 21–25 | [S1](seams.md#s1-transport-and-provider-observations) | [K-TRN](keepers.md#4-transport-liveness) |
| [Compaction and history](#compaction-authority-and-history) | 26–34 | [S4](seams.md#s4-compaction-and-history) | [K-CMP](keepers.md#5-compaction) |
| [External-directory approval](#external-directory-approval) | 53 | [Permissions](seams.md#permissions) | [K-PERM](keepers.md#9-external-directory-approval) |

For evidence and release limits see [validation](validation.md) and [K-GOV](keepers.md#8-evidence-and-governance). In a directed run follow the frozen paths in the batch state. Scala retains the original basenames. Follow headings and IDs in either view. Repository links may resolve only in the checkout.

## 1. Hard invariants

### Trust and managed authority

Clauses 6 and 8 name the Electron hooks used on the old branch. On Rune, preserve both decisions at the corresponding request and credential or data send boundaries. Trace the actual senders and account for a denial between the two checks. The historical F04 wording still records what must be demonstrated on the release artifact. Record unresolved equivalence explicitly. Earlier artifact results apply only to the artifacts tested.

1. Ordinary selector-free invocation establishes verified bundled trust before protected initialization and controlled managed work, or fails closed. Explicit system mode keeps its intentional semantics.
2. Requested configuration, environment markers, public HTTPS probes, process health, versions and badges are not effective or authenticated incumbent evidence.
3. Policy refusal is distinct from transport absence and authorizes zero automatic stop, replacement, spawn, handoff, fallback or protected work.
4. A managed service is used only after checked acquisition. The early Desktop probe is a lookup and grants no credentials or readiness. Automatic replacement proves the checked registration still identifies the owner before PTY effects or termination; ordinary stop reselection is not proof.
5. Denied SDK generations and retired PTY attachments are permanently retired. New tickets, upgrades, frames, hydration, mutation, streams, queued work and direct media do not inherit denied authority.
6. Both Electron hook boundaries remain. Independent unmarked traffic keeps its own credentials, CORS, SSE reconnect, POST, Range and ticket-authenticated WebSocket semantics.
7. OD-1 option A permits only the documented pre-observation interval for already-established sockets. No upper bound or synchronous cutoff is claimed; no input replay or renewed authority is permitted.
8. Native HTTP, native WSS, custom SDK/mTLS, MCP, npm Arborist/Pacote, Bun/SEA and Electron have distinct trust boundaries. Ordinary HTTPS evidence does not discharge them.

### Configuration and accepted prompt lifetime

9. One effective process-wide generation gate protects destructive configuration replacement. Resource identity uses the verified filesystem namespace and canonical configuration directory; aliases coordinate and distinct resources remain independent.
10. Reservation, grant, lease transfer, release, writer fairness, interruptibility and the outer interruptibility restore remain distinct.
11. Accepted V2 `POST /api/session/:sessionID/prompt` input returns the declared `data: SessionInbox.User`, outlives the HTTP request under operation-local ownership, and schedules through the existing wake boundary unless `resume: false`. Request closure does not cancel accepted work.
12. `Config.update` validates before staging, preserves initiation order, applies a sparse patch against the latest committed document, writes a unique temp, preserves mode where applicable, renames atomically, and reaches an attributable coherent-publication boundary. A queued debounced reload is not completion.
13. Declared `CONFIG_COMMITTED_BUT_UNPUBLISHED` and `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE` identities remain structurally observable; generic 500 does not fabricate them; diagnostic-only housekeeping success retains 204. No mandatory postpublication operation is invented merely to make a failure reachable.
14. An unsupported read-only, inline or injected configuration profile does not silently create a mutable isolated writer. Ordinary inference remains usable without a mutable config writer.

### Recovery, dispatch and settlement

15. Recovery is independent of primary retry scheduling. Unknown external effects are never replayed, settled results are continued without re-execution, executing work with unknown outcome stops, and cancelled work is not resumed.
16. A fallback change during backoff prevents an unnecessary second primary request. A dispatched or accepted generation is immutable; later edits do not retarget it.
17. Physical dispatch is credited only at the actual selected sender after the last awaited hook/body conversion. Preparation, provider compilation, `doStream` invocation and recursive middleware traffic are not dispatch. An arbitrary SDK transport outside the supplied fetch is not claimed intercepted without sender evidence.
18. Native WebSocket `not-sent` and ambiguous delivery remain distinct. A definitive rejected frame may fall back within one generation; an ambiguous delivery is never replayed. Replacement HTTP send revalidates without minting a second generation identity. Wire counts are separate from admitted-generation sequence counts.
19. The durable tool publisher keeps `settled` (early duplicate guard) separate from `resulted` (affirmative durable result). An unpublishable external action yields one execution, zero retry/fallback/durable success, one terminal failure and repair before step settlement.
20. `endsTurnTool`, `needsContinuation`, `LiveToolMetadata`, inbox boundary and continuation behavior retain their upstream semantics while respecting durable settlement.

### Transport liveness

21. The target request executor is the single ordinary header/chunk/total timeout owner, including non-SSE consumers and bodyless statuses. Adaptive timing selects one idle policy for the eligible pending read inside the existing body owner; no second watchdog is stacked.
22. A healthy stream without an explicit total deadline survives beyond the nominal idle threshold while reads progress. A silent pending read fails as retryable transport. An explicit total deadline remains independent. Cancellation remains cancellation. Disabled remains disabled.
23. Adaptive Splash timing is opt-in, loopback-scoped, per response, starts at 300,000 ms, uses five qualifying nonempty reads of at least 100 ms, excludes the longest, multiplies the second-largest by ten, clamps to 30,000–300,000 ms, and fixes each pending read. Eligible native local-Splash SSE compaction uses the same request-local policy; non-SSE, remote, explicit-override and hook-supplied summaries do not.
24. Approved defaults are 900,000 ms generic/opencode-go chunk, 300,000 ms local header and target family-specific 600,000 ms Gemini/DeepSeek header. Explicit numeric/`false` overrides win; no implicit total.
25. Each applicable SSE stream makes exactly one bounded terminal summary attempt, across completion, timeout, abort, consumer cancellation and other transport failure. Sink defects are observational and never alter completion or trigger a second summary.

### Compaction authority and history

26. The new-format compaction representation is the exact existing `Compaction.Ended`/`Compaction.Published` pair over one physical compaction row. New successful writes commit both events in one `Bus.publishAll` durable batch; individual delivery and replay keep sequence semantics.
27. `Ended` completes an exact unpublished row without checkpoint authority or instruction-epoch advance. `Published` alone validates the exact pair, makes it authoritative and advances the epoch. Successful summary text, tail metadata, completion or an ordinary update is not authority.
28. Projection-required retained-range/checkpoint evidence is additive in the durable `Ended` payload for new writes; event metadata is not the only carrier. Conflicting evidence is rejected.
29. One eligibility meaning applies to history, durable row decoding, fork and client projection. Genuine legacy requires all new-format markers absent; fork format requires a complete published pair. Malformed, null, inconsistent or incomplete combinations are not legacy or authority.
30. The projector validation is transactional for the whole local batch. A later projector rejection rolls back projection, event log and aggregate sequence; no precommit notification escapes.
31. Deletion is an operation-level durable decision. The guard survives `persist:false`, fresh sequences and process reopen without enabling the optional event log. Removal evidence rolls back with a failed deletion transaction.
32. A fork remaps destination identities and only accepts a `keepID` that belongs to the actual eligible copied child set. Parent-only, beyond-boundary and unsettled references do not suppress usable child history. Parent-only jobs/subagents are stripped; native provenance remains.
33. A full summary without a tail is valid; `context: 0` is unknown, not zero usable input. Rare consistency checks never run per token.
34. Historical recovery preserves trusted persisted projections and genuinely complete legacy checkpoints, may use trusted snapshots/exports, does not reconstruct missing `keepID` or pre-upgrade deletion evidence by speculation, does not make an uncertain cutoff authoritative, and does not destructively rewrite genuine history. Missing evidence is reported as a limitation.

### Attempt telemetry

35. Telemetry belongs to one accepted physical attempt, not an AssistantMessage, logical turn, session or retry chain. Retries start fresh; late observers from a failed/aborted/interrupted/superseded attempt cannot publish into a replacement.
36. `generationState` is optional for old payloads and supplied by the current producer with `awaiting-output`, `output-started` and `stream-ended`; unknown values reject. Physical identity is not derived from timestamps, retry deadlines, event order or measured values.
37. Native measurement takes precedence only when valid, authoritative for the same quantity and attributable to the same attempt. It is never averaged with estimates. Prefill does not establish decode authority. Multiple recognized terminal timings invalidate native attribution. Native timing is provisional until successful stream completion.
38. Generic throughput measures active model decode intervals, excludes prefill/tools/permissions/backoff/inactive time, and remains visibly approximate.
39. MLX and Splash remain peer adapters behind one attempt owner and one normalized session path. MLX owns provider telemetry when both controls are present; its endpoint/auth derive from effective dispatch and its feeds use the configured executor/hooks. Observer readiness is independently supervised and never delays inference; missed-start native metrics are omitted.
40. Splash is explicitly opt-in, does not imply `return_progress`, does not alter inference or add a request/poll/runtime switch, and prefers the selected-native `raw` path when equivalent.
41. Telemetry is observational: collection, parsing, publication, subscription or cleanup failure never fails, cancels or materially delays generation, and never adds inference/retry/polling.

### Presentation

The two timeline implementations in the old branch are historical references. Trace each supported timeline on the target, including distinct layouts, to the same observations. If a surface disappeared, account for its behavior and evidence before claiming parity. The only native UI exception is [the one above](#product-priorities).

42. One normalized session-scoped owner feeds the composer, both timelines and final metadata. It is browser-memory-only, resets on session identity/connection epoch change, and rejects stale callbacks.
43. The composer has one compact live slot for the foreground session. Prefill and decode share it; it survives reasoning/text/tool-input transitions; it does not depend on Working, disclosure, scroll or timeline choice; it disappears at stream end without reserved space.
44. The permanent completed-generation `tok/s` row remains absent. The optional duplicated live rate beside Working and the optional redundant completed-header rate MUST be omitted by approved D-T; Working itself remains.
45. Completed desktop hover reports only the latest successfully completed physical attempt represented by that row/group, preserves the approximation marker, Copy, whole-turn duration and touch behavior, and omits ambiguous or unavailable rates. No turn aggregate, average or borrowed rate.
46. Both timelines, keyboard/focus, compact desktop/phone, touch and RTL/LTR behavior remain usable without control loss, overlap or clipping. Preserve locale-aware grouping and decimal separators, one decimal place for decode rates and translated fallback status labels in every supported locale (016 FR-055).

### Model pair

[The original interaction rules](../../specs/010-dual-model-composer-ux/spec.md) distinguish hidden models from unavailable ones. Offer a hidden, available opposite model in either picker without changing its ordinary visibility. Reject an exchange if either destination cannot accept its model. Choosing `None` again when already off performs no write.

[Feature 016, FR-068 through FR-074](../../specs/016-upstream-contract-preservation/spec.md) also applies to Web. When no document specifies fallback, show the same default that recovery resolves. Keep the primary model, its variant, the fallback model and its variant in reading order in LTR and RTL. Each variant needs an independent, named, keyboard-accessible control beside its model. Preserve compact layouts without adding a control row.

47. The existing per-session primary and global fallback owners remain the only authoritative sources. Identity is provider+model, ignoring variant. After one user selection the same identity never occupies both slots.
48. Exchange is symmetric from either picker; no separate swap/clear control. A model in neither slot changes only that slot. Variants remain model-associated; named variant wins; model-only selection writes no variant; preview agrees.
49. Explicit `None` is distinct from inactive `Same model`; a colliding fallback is not rewritten and becomes effective when the collision ends. Composer effectiveness and recovery eligibility share one meaning.
50. Selections display immediately in user-action order. Per-owner persistence ordering and stale-result suppression remain; the fallback owner serializes its writes without late overwrite; newer intent supersedes pending exchange compensation; acknowledgment-window expiry is not a record failure.
51. Failure classes remain distinct: direct one-slot failure; still-current exchange with proven fallback precommit failure or authoritative reconciliation; committed/ambiguous server outcome; superseded exchange; coalesced primary workspace save failure. Only the last approves owner-local primary reconciliation without cross-owner restore and accepts possible manual correction. Uncoded network rejection or client cancellation is not precommit proof. One report; bounded compensation; no false durable restoration; C/B holds. In the [supersession example](../../specs/010-dual-model-composer-ux/spec.md), start at primary A and fallback B, exchange to B/A, then select primary C. If the exchange’s fallback write is rejected before commit and no later fallback write succeeds, keep C and recover B.
52. No second store, queue, lock, transaction layer or durable pair. A coalesced primary workspace save failure never triggers cross-owner restoration.

### External-directory approval

53. Without an applicable explicit or saved grant, ordinary agents require approval for access outside the active Location and its non-root project worktree, as recognized by native permission checks. Denial or an unanswered approval must not authorize a file mutation. Preserve normal in-project operations, scoped managed-directory exceptions, Explore's edit denial, Plan's own plan-directory allowance and existing configuration/session permission precedence. This restores the default policy, not mandatory OS-level filesystem containment; explicit approvals and AutoApprove retain their intended semantics.

## 2. Approved scope and degradations

| Decision | Scope | Reversible? |
| --- | --- | --- |
| [Web and native UI scope](#product-priorities) | Applies to the presentation of model selection and generation telemetry in clauses 42–52. D-M, D-T and D-R still apply within scope. | Native-only parity may be added when inexpensive |
| OD-1 option A | Established-socket pre-observation interval only; all other protections remain | No without a new operator decision |
| BL-01 | 900k generic/opencode-go chunk, 300k local header, target 600k family headers, explicit overrides, no implicit total | No; historical discrepancy retained |
| BL-02 | Adaptive policy for eligible native local-Splash SSE compaction | Implementation restoration |
| BL-03 | Native-only adaptive scope; no custom SDK adaptive algorithm/watchdog | No; contrary evidence must be reported |
| BL-06 | V2 `session.prompt` data response/lifetime; no V1 204 restoration | No; behavioral parity remains |
| D-B | Exact `Ended`/`Published` pair, one batch, durable payload | Yes; old replay always decodes |
| D-M | Remove only coalesced-primary-save-triggered cross-owner restore | Yes; UI owner can restore |
| D-T | Omit duplicate live rate beside Working and redundant completed-header rate | Yes; presentation-only |
| D-R | Retain adaptive timing, MLX/Splash, generic estimate, prefill, full diagnostics | No scope reduction authorized |
| D-H | No speculative historical reconstruction; preserve trusted history or report limitation | Policy |
| D-G | Upstream-first transplant planning direction | Authorization required to execute |

## 3. Evidence limits

- Use the accepted fork and upstream revisions for the current change. Screen moved boundaries against [the code map](seams.md). The pins below identify the original acceptance only.
- Source-visible behavior is not compiled/runtime behavior. Located tests are not execution. Follow the active native or browser branch through the [final action](seams.md#current-owners).
- For clauses 15–20 and 35–41, count preparations, accepted attempts, wire sends, durable Step events and tool results separately. An empty completion can trigger upstream continuation. A replacement transport can reuse an attempt. See [K-REC-02](keepers.md#k-rec-02--credit-dispatch-at-step-entry-compile-or-dostream).
- A selected profile, the ordinary pre-push checks and packaged qualification answer different questions. Check the [execution scope](validation.md#static-and-generated-checks) before reusing a result.
- The archived independent Analyze report and minimum-surface supplement remain supporting evidence, not authority.
- Historical specifications 001–016 and the three original commit messages remain binding inputs where not explicitly amended here.
- Preserve upstream tests under [Constitution Principle IX](../../.specify/memory/constitution.md). Keep legitimate changes at E. Never weaken or skip tests, discard a failure on retry, or add exclusions to accommodate a platform, filesystem, toolchain, CI, local setup or flakiness. Only a specific approved fork behavior or revert can justify a test change. Review both positive and negative coverage and preserve unaffected assertions.
- PASS means the applicable check ran and passed. FAIL retains the actual failure and exit even when [reproduced on clean upstream](validation.md#exclusions-and-reference-failures). NOT_RUN records missing execution. Missing required coverage, unknown exits, unresolved writers or cleanup, and unproven mandatory fork behavior block acceptance.
- Finish the five-commit candidate and remaining checks before asking about a new exception. Keep the reviewed series available locally with the accepted branch unchanged. Neither IMPLEMENT nor ACCEPT may expand exclusions. Only the operator can authorize review of a complete nonzero receipt for this exact candidate. Promotion still requires independent final ACCEPT explaining each failure and establishing the required behavior. This permission never carries to another update.
- The package-local instructions in `packages/ai/AGENTS.md` and `packages/ai-rs/AGENTS.md` to add private entries to the two upstream package changelogs are superseded for this private fork by operator policy; both files are otherwise left alone and remain in force. Private behavior is recorded only where needed in existing fork documents. Generated API help shipped with the product under `packages/core/src/plugin/skill/opencode/api/` is product output, not a changelog, and follows the schema at its owning stage.
- No arbitrary future rebase is promised conflict-free.

## 4. Change triggers

Targeted architecture review is required when a change touches authority, actual send boundaries, async lifetime, durable formats, replay/fork semantics, runtime trust or measurement semantics. Ordinary unchanged-owner updates may reuse demonstrated evidence and run affected keepers. See [review triggers](seams.md#review-triggers).

## 5. Delivery history

The delivered history directly above the selected upstream parent MUST consist of exactly five linear, non-merge commits in the following partition and order:

1. **Fork documentation and scaffolding.** This commit contains fork documentation, maintenance instructions, specification scaffolding and `script/n.py`. Feature-specific maintenance documentation belongs here. It excludes product code, feature tests, fixtures and feature verification tools; those belong with the feature they implement or verify.
2. **Verified TLS CA policy.** This commit contains the verified TLS CA policy, including implementation, tests, fixtures and verification tools. The CLI native matrix (`packages/cli/script/native-matrix.ts`) and both service smoke scripts (`packages/cli/script/service-smoke.ts` and `packages/cli/script/service-smoke-process.ts`) belong here.
3. **Long-running session resilience.** This commit contains long-running session resilience, including implementation, tests and fixtures.
4. **Attempt-scoped generation telemetry.** This commit contains attempt-scoped generation telemetry, including implementation, tests and fixtures.
5. **External-directory approval revert.** This commit contains only the external-directory approval revert of #53585 and its directly relevant regression tests.

Preserve existing ownership where applicable. Assign new, moved and shared code according to its actual responsibility. Split mixed changes when necessary: a mixed file, hunk or patch MUST be split by responsibility across the owning commits rather than assigned wholesale to a single commit, and splitting MUST NOT drop any change or its associated evidence.

Every delivered parent-to-child diff, from the upstream parent to the first commit and between each succeeding pair, MUST receive independent review before full validation, and that review MUST check the ownership of every change in the diff. An identical final tree is insufficient evidence of correct history: delivery also requires verification of the exact five-commit count, the upstream parent, the commit order and each parent-to-child diff against this partition.

Preserve each selected reference commit's complete raw message, author identity, author timestamp and time zone, and functional responsibility. Migration-generated commit IDs, parent links, trees and committer metadata may change. Adapt implementation and tests to the selected upstream while preserving the required behavior, evidence and ownership partition.

Nothing in this section weakens or replaces any other behavioral, evidence or validation requirement in this contract; all such requirements remain in force.

## Original acceptance and open release gate

The contract became active on 2026-12-02 and moved here on 2026-12-09. [Feature 016](../../specs/016-upstream-contract-preservation/) records the original implementation and evidence. Its development verdict does not qualify later revisions. **F04 remains open** for packaged Desktop.

**Pins**: base `7828491cc9d8e482eda4f7ca7bb2287fdbecca00`; functional baseline L `75eac78b27f20096e95b832034208aab0882693f`; target U `9e65f320a08ceb93528a22d718a4b3504a6a09b5`.

### Final operator decision and independent acceptance — 2026-12-02

Decision: F04-DEVELOPMENT-SCOPE.

The operator explicitly accepted option A: accept the integration
within its demonstrated development scope and transfer the residual
packaged Desktop controls to separate Desktop release acceptance.

Independent verdict: ACCEPT within this scope.

Affected acceptance obligations: T094, T097, FR-005–FR-009,
SC-002, SC-003, SC-014, and CC-TLS-03/04/05/06.

This decision changes the timing and scope of artifact acceptance,
not the required security behavior. No production protection,
OD-1 limitation, negative assertion, or runtime trust boundary
is removed or weakened.

Accepted evidence:
- Independent S1–S6 source and slice reviews.
- Final source snapshot: 319 existing changed paths.
- Snapshot SHA256:
  45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1
- Evidence archive: opencode-016-final-convergence-g83_21u1.zip.
- Archive SHA256:
  930abec139a590fe94d8aeb9b61be9909f5bd64f0225de163354fb610a764595
- 87 independently verified command/log records.
- Fifteen package typechecks, focused suites, generated agreement,
  cumulative lint, formatting, and structural validation.
- Final macOS arm64 native Bun and Node SEA artifact matrices.
- Actual packaged dev startup, matching adoption, system/unknown
  refusal, reconnect, and packaged CLI PTY.
- Deterministic Electron hook, admission, renderer retirement,
  and PTY negative controls remain accepted at their actual scope.

Residual F04 release gate — OPEN, not PASS:
1. Actual packaged renderer credential/admission observation.
2. Packaged Electron HTTP(S)/WS(S) hook cancellation and injection,
   including denial between callbacks and independent traffic.
3. Packaged renderer PTY attachment, denial, post-observation
   zero frames, and fresh recovery without replay or renewed
   authority of a retired attachment.
4. Actual OD-1 pre-observation interval evidence without any
   claimed synchronous cutoff or finite upper bound.

Residual risk: packaged renderer integration can differ from
deterministic source/component controls. The unexecuted lanes
must be established on the actual release artifact before full
Desktop release acceptance. No untested artifact is certified.

The final dev artifact could launch and exercise managed service
lanes, but renderer automation was blocked by the production
debugging/fuse boundary and unavailable macOS AX/Automation
permissions. No security setting was weakened.

T094 is closed only within the amended development scope.
T097 is independently accepted within that same scope.
T108 activates maintenance while retaining the open release gate.

Supplemental typecheck:e2e remains exit 2, 204 diagnostics in
142 files; not a T0 gate. BL-05 remains outside authorized scope.

No additional implementation, test rerun, artifact rebuild,
Git integration action, or retrospective global Analyze PASS
is claimed by this documentation closure.
