# S5 Contract — Runner, Recovery and Physical-Attempt Telemetry

**Slice**: S5
**Primary owners**: `packages/core/src/session/runner/{index.ts,llm.ts,step.ts,publish-llm-event.ts}`, `packages/core/src/session/inbox.ts`, `packages/core/src/session/model-request.ts`, `packages/core/src/aisdk.ts`, `packages/core/src/session/model-transport.ts`, `packages/ai/src/route/{client.ts,executor.ts,transport/http.ts,transport/websocket.ts}`, local attempt/telemetry owner, provider adapters.

## Required invariants

1. `Position`/`reach`/`plan`/`boundary` semantics: forced fresh, mid-turn steer, control precedence, between-turn idle, move/reload continuation.
2. A continued turn does not promote queued next-turn prompts.
3. Recovery remains independent of retry; re-resolve after backoff, preparation, and physical dispatch; in-flight attempt immutable.
4. Tool safety: unstarted replay; settled continuation; unknown executing stop; cancellation terminal; compaction precedence/blocked/unsafe guards.
5. Physical dispatch is credited only at the actual selected sender after the last awaited hook/body conversion. Preparation, provider compilation, `doStream` invocation and recursive middleware traffic are not dispatch.
6. The one per-generation acceptance operation is scoped to a generation and applies on native HTTP, injected fetch, compatibility SDK fetch/middleware and native WS frame send where those paths are actually reachable. An arbitrary SDK transport outside the supplied fetch is not claimed intercepted without sender evidence.
7. `endsTurnTool` sets endsTurn; `needsContinuation` condition preserved.
8. `finish` flattened reason/detail/raw; `LiveToolMetadata`; no synthetic `step-finish` or double-finalize.
9. The durable tool publisher keeps `settled` as the early duplicate-execution guard and `resulted` as affirmative durable-result evidence. A failed result publication repairs before step failure and never allows retry/fallback on an unpublishable external effect.
10. Attempt lifecycle: registration, dispatch, first output, stream end, settlement, failure, interruption, discard. `generationState` optional/monotonic; stale observers cannot publish.
11. Provider-native terminal data provisional until successful completion; repeated terminal timing invalidates native; fallback active-decode only; telemetry observational. MLX readiness is outside the inference path.
12. One normalized session telemetry owner/path; no provider-specific UI pipeline.
13. Native WS delivery distinguishes `not-sent` from ambiguous. A definitive rejected frame may fall back within one generation; an ambiguous delivery is never replayed. Revalidate before a replacement HTTP send; transport fallback does not mint a second generation identity. Wire-send counts remain separate from admitted-generation sequence counts.

## Positive assertions

- Non-retryable fallback; exhausted-budget fallback; backoff re-resolution; dispatched identity; tool states.
- Inbox Fresh/Continue/BetweenTurns; steer/control; move/reload; `endsTurnTool`.
- Late acceptance at actual HTTP/SDK/WS senders; paused auth/hook; injected fetch; queue/handshake suspension; no-send fallback; definitive WS rejection then HTTP; retired generation; middleware recursion.
- Finish flattening; LiveToolMetadata; attempt lifecycle; stale suppression; terminal timing; MLX/Splash; no extra request.
- Durable tool failure keeper: one external execution, one provider request, zero retry/fallback/durable success, one terminal tool failure, original failure identity, repair before terminal step settlement.

## Negative assertions

- No fallback-in-retry-loop, unknown-effect replay, settled-result discard, cancelled restart, in-flight retarget.
- No preparation-as-dispatch, `doStream`-as-dispatch, middleware-inherited generation ownership, ambiguous-delivery-as-not-sent, second generation identity for transport fallback, retry after an unpublishable external effect, or mock-classifier substitution for the real publisher keeper.
- No historical force/continuation/stepped restoration, provider-side synthetic step events, double-finalize, message-scoped telemetry, last-event-wins, unavailable-as-zero, or telemetry-caused failure/delay.

## Validation

Core `session-step`, `session-runner`, `session-runner-retry`, `session-runner-tool-events`, `session-telemetry`, `session-handoff-real`, `session-model-transport-live`; AI loop/event/provider adapters. Exact commands in `quickstart.md`.

## Unresolved

- Exact nonnative/compatibility package whose first send is not yet proven.
- Exact WS direct-execution reachability from a controlled generation.
- `endsTurnTool` interaction with settlement.
- No runner/telemetry runtime claim.
