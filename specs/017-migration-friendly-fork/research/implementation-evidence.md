# Operator source review and implementation anchors

Planning input retained from the prior source review. The current 017 specification and Constitution 3.0.0 govern; no prior plan or tasks are activated. Establish decisive baseline witnesses before the corresponding production edit, consistent with the installed workflow. Proposed code remains uncompiled.

Verified all 49 files in the supplied committed-source bundle by size and SHA-256; baseline identity recorded in manifest. Static review only; no runtime tests executed here. The report's proposed four opportunities are supported by the available source. S2 remains conditional. Current package scripts: Core `bun run test` invokes `script/test.ts`; SDK `bun run test` invokes `../core/script/test.ts --timeout=5000`; client `bun run test` invokes `bun test --timeout 5000`. Core and SDK selector syntax must be checked in the actual local script before use (not in bundle). Run commands in package directories, not root `test` (explicitly rejects root tests). Use direct exit capture, no pipeline masking. Native typecheck scripts exist for all three packages.

## Proposal 1 — exact first edit (not compiled yet)
Append to `packages/core/src/config/fallback.ts` after `resolveRuntime`. Existing imports already provide Effect, ConfigModel and FallbackRuntimeIntent. This transfers the existing comparison, not the timing of checks. It intentionally preserves the old slash-composite model identity, variant normalization, revision and tier equivalence; do not change identity policy as part of this refactor. The selection copy is a small immutable-by-convention value, not a new service lifetime. Keep the resolver export unchanged. 

```ts
export type RecoveryObservation = {
  readonly selection: ConfigModel.Selection | null
  readonly isCurrent: Effect.Effect<boolean>
  readonly preparationKey: string
}

/** Resolve once; recheck the same observation at each later preparation/send boundary. */
export const observeRuntime = Effect.fn("ConfigFallback.observeRuntime")(function* <E, R>(
  intent: FallbackRuntimeIntent.Interface,
  readCommitted: Effect.Effect<ConfigModel.Selection | null | undefined, E, R>,
) {
  const resolved = yield* resolveRuntime(intent, readCommitted)
  const selection = resolved.selection === null ? null : { ...resolved.selection }
  // Preserve the existing runner's identity equivalence, including its variant normalization.
  const modelKey = (value: ConfigModel.Selection) => `${value.providerID}/${value.model}`
  const preparationKey = JSON.stringify([
    resolved.revision,
    !resolved.staged
      ? ["committed", resolved.committedRevision]
      : selection === null
        ? ["staged-disabled"]
        : ["staged", modelKey(selection), selection.variant ?? null],
  ])
  const isCurrent = Effect.gen(function* () {
    const current = yield* intent.current()
    if (current.revision !== resolved.revision) return false
    if (!resolved.staged) {
      return current.override.type === "none" &&
        (yield* intent.committedRevision()) === resolved.committedRevision
    }
    if (current.override.type !== "some") return false
    const value = current.override.value
    if (selection === null || value === null) return value === selection
    return modelKey(value) === modelKey(selection) && value.variant === selection.variant
  })
  return { selection, isCurrent, preparationKey } satisfies RecoveryObservation
})
```

Runner `llm.ts` baseline lines 55–105, 362, 386–476, 504–645: remove `sameRef` (only used in old freshness), `IntentSnapshot`, and local provenance branching. `type Candidate = { readonly ref: Model.Ref; readonly observation: ConfigFallback.RecoveryObservation }`. `preparationIntent` becomes `ConfigFallback.RecoveryObservation | undefined`. `preparationKey(candidate)` serializes `[modelKey(candidate.ref), candidate.ref.variant ?? null, candidate.observation.preparationKey]` (equivalent equality classes, no persisted key). Resolve via `ConfigFallback.observeRuntime` with same protected Config effect. Keep `intent` as returned observation, return `{ intent }` on null/unresolvable; eligible candidate `{ ref: served.ref, observation: intent }`. `freshIntent` becomes `observation?.isCurrent ?? Effect.succeed(true)` (ordinary function; repeated effect execution, no memoization). `fresh(candidate)` returns `freshIntent(candidate?.observation ?? preparationIntent)`. Keep chooseFallback checks before and after ineligible decision, context.load/compaction/request-preparation checks, final selected-send check through `steps.attempt({fresh: ...})`, `superseded`, `onDispatch`, failedPreparations add/clear, currentModel and attempted set. Preserve `selectionRef` for context model resolution. Do not change Config writer, global intent owner, admission or sender. No claim of new atomicity.

Test `packages/core/test/config/fallback-runtime-intent.test.ts`: existing cases at 193, 210, 224 cover committed default, staged explicit null and stage during read. Add retained observation checks: same observation before and after newer identical stage, variant change, matching clear retaining revision, commit revision change; distinct key across new revision/tier/variant, unchanged key for unchanged observation, no protected reads on recheck, no reads for staged. Use actual intent service; do not replace it with mock booleans. Distinguish key equality from actual served-model key.

Runner wiring: actual suspension before physical dispatch with no eligible fallback and later accepted fallback, stale send/Step.Started/attempt/telemetry counts zero, new actual model/variant. Complement accepted-send immutability. K-REC-02 H4 two-preparation/one-primary witness (new variant AND new identical-selection revision) needs exact current assertion verification: neither named H4 nor its explicit preparation scenario appears in supplied `session-runner.test.ts`. Do not infer absence across whole repository. Targeted search for current witness, reuse if equivalent, otherwise add in actual runner fixture (or SDK embedded fixture if real owner path requires it). Assert two preparations, exact second failure, only primary physical request, no fallback execution, one physical attempt and telemetry; unchanged failed observation terminates. Baseline reference test that exercises existing product behavior should pass before replacing runner logic; if not, record baseline defect, do not silently alter contract. `session-step.test.ts` 164/226 verifies discard and accepted dispatch; SDK `embedded.test.ts` 2333 and 2468 sibling staged/committed cases verify actual requests and cancellation; `session-handoff-real.test.ts` 199 real handoff. Run actual named cases.

## Proposal 2 — publisher
`publish-llm-event.ts:143–177` fold: each called tool without resulted contributes one of three disqualifying counts; uncalled skipped. `Iterable` already imported; `Iterable.some` used at 717. Add `allCalledToolsHaveResults: () => !Iterable.some(tools.values(), tool => tool.called && !tool.resulted)` to returned publisher near `toolFacts: foldToolFacts` (723). Retain old ToolFacts compatibility. `step.ts:497–514`: delete `const toolFacts = publisher.toolFacts()` and replace replaySafe expression with `const replaySafe = tools.failure === undefined && publisher.allCalledToolsHaveResults()`. Update adjacent comments referencing old facts without losing causal explanation. Evaluate after joins and before `failUnrecordedTools`; keep provider failure identity and `needsContinuation` separate. `resulted` set only after publication (626/637/696), repair only terminal (470+). Do not merge into canRetry.

`session-runner-tool-events.test.ts` real publisher capture: assert uncalled input ignored, called unresolved false, provider-returned error durably answered true, synthetic repair false and failed result publication false. Keep existing recorded result distinctions. `session-runner.test.ts` 6904 settled positive, 6930 ambiguity, 6951 defect veto, 7596 simultaneous failure identity, 7622 real rejected Tool.Success (injection true, one request/execution, no success, Tool.Failed before Step.Failed). 7622 alone is successful-stream termination, NOT proof that an otherwise retryable or distinct-fallback-eligible failure is vetoed; 7596 uses nonretryable provider error without full replay counts. Historical K-REC-03 named 'bars retry and distinct recovery when a local tool's result cannot be persisted' not present under that name in supplied current runner file. Establish equivalent actual eligible-retry and distinct-fallback negative controls (with eligible positive counterpart); do not assume current PASS proves them. Use real projection rejection and actual request/attempt/execution counts, preserve provider cause, no retry/fallback/durable success, terminal repair order. Do not treat a synthetic terminal failure as a result.

## Proposal 4 — telemetry
`step.ts:124,187–202,260–273`: remove providerDecodeAccepted declaration and native branch assigning it and clearing estimated decode immediately before replacing decode. Change `if (source === "estimated" && providerDecodeAccepted) return` to `if (source === "estimated" && decode?.source === "provider-native") return`. `suppressed: () => decode?.source === "provider-native" || !telemetryOpen`. `decode` assignment only on accepted observation, only clear after telemetryOpen=false. Preserve prefill branch, validity checks, immediate assignment before queue, closure lifetime, finalize/discard order and all producer/consumer mechanics. `session-telemetry.test.ts` 35,67,73,99,155 covers observer/estimator controls; `session-step.test.ts` 226+ actual attribution; `session-runner.test.ts` 7868 held MLX. Add actual producer/attempt witness for accepted native decode while publication delayed and subsequent estimate cannot regain authority; invalid or prefill-only input allows estimate; late callback/discard never attributed to same-assistant successor. Do not confuse standalone estimator suppress callback with evidence of wiring.

## Proposal 3 — conditional S2
`service-probe.ts` already exports `sameOwner` (includes password), `sameObservedRegistration` (both absent matches), `policyRefusal` (only observed responses under required mode), `decide`. Both `promise/service.ts` and `effect/service.ts` discover have early absent-registration and absent-current return BEFORE refusal; bounded four attempts; policy-required churn fails, neutral churn returns undefined. Both ensure use `sameObservedRegistration`, reset timeouts on mismatch, refuse before counting, count only same full owner and timedOut with present registration. Preserve policy-neutral behavior even when observed body timed out. Do NOT reinterpret `timedOut` as proof of no response for all cases. Candidate shared helper takes completed registration (`ProbeResult & {readonly info: Info | undefined}`), fresh current Info and required mode; return `_tag: "stale" | "refused" | "current"` with typed refusal/checked result. Keep discover's absence shortcuts before helper; use only after actual fresh reread. For ensure, share synchronous timeout accumulation if simple; no new state or lifecycle interpreter. Later checks for PtyHandoff.environment/complete, replace/recover/terminate, incumbent expected URL and stopChecked stay intact. Preserve Promise/Effect different native scheduling and error behavior, no Effect import in helper. Current source supports meaningful duplication removal; final shape conditional on S2 implementation/review. Tests `service-decision`, `service-reconnect` 183,216,248,275,308,346,369,396,441 and actual service-policy fixture; matching policy adoption/genuine absence controls, observed unusable refusal and actual spawn/signal/PTY effects. No packaged F04 evidence from these.

## Evidence boundaries
Source bundle is selective; exact Core test runner implementation, entire test inventory and local Spec Kit command routing not included. Do not fabricate selectors or claim tests already executed. Existing accepted Contract 016 remains authority; no code or doc semantic expansion. The historical report and draft skill are immutable snapshots, not accepted implementation instructions in themselves. This plan preserves separately attributable proposal edits in two runs; a combined migration experiment estimates aggregate effect, not individual causal contribution.
