# S5 Execution — Runner, Recovery, Physical Dispatch and Attempt Telemetry

Date: 2026-12-02
Branch: `rebase`
Checkpoint H: `6c50a76a3cdedda98bee51461b8641d34e28e8ca`
Historical baseline L: `75eac78b27f20096e95b832034208aab0882693f`
Upstream U: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
Evidence directory: `opencode-016-s5-run/`

## Seed application

The prepared five-file seed applied with all five expected SHA256 outputs:

- `publish-llm-event.ts` `9740af3128725e63433b9922c0eee8f7e6babf7c7dd6a42f54dfac2240d70404`
- `session-event.ts` `c482a67fe0a0e62f10a9ad9a4f8c5cc9921dbde71c01089d07aaa4438b55fac0`
- `runner/telemetry.ts` `e8c6d064e254a278317c282e2a93cd50ee84363180531d6aeccf7d827017ca73`
- `runner/llm.ts` `b8866c6a41922df82dea623528671b3721daa29e3f63faf6e87267453d3d56ca`
- `runner/index.ts` `1e40cb5304d13bb9cec88971acc04b06fdc12a290e7a7eae63f65d973cd20952`

One prerequisite guard was adjusted without changing any transformation: H is a sibling checkpoint of
HEAD with an identical tree SHA (`6565f4737a1024efb3081a6132c37715d2110658`), so the coordinator's
`merge-base --is-ancestor H HEAD` assertion could not hold on this branch. It was replaced by the
equivalent whole-tree equality guard. No Git state-changing command was used.

## Actual selected-sender seams

- Native HTTP: `packages/ai/src/route/executor.ts` supplies a request-local `CurrentFetchTransform`; the actual
  util `httpClientLayer` applies it to the captured `FetchHttpClient.Fetch` after middleware, auth, TLS and body
  conversion. The certificate lane applies it to the actual `ClientTls.sender(tls).fetch`.
- Injected fetch: `RequestExecutor.withFetch` wraps the selected `FetchHttpClient.Fetch` after body
  conversion; stale generations throw an identifiable `generation-superseded` transport error before fetch.
- Compatibility SDK: `packages/core/src/aisdk.ts` carries dispatch in the existing `AsyncLocalStorage`
  request-local store. Direct lane gates immediately before the selected send; hook lane extracts the body
  first, then gates, then invokes the selected send. Recursive/independent traffic does not inherit.
- Native WebSocket direct: `packages/ai/src/route/transport/websocket.ts::makeDirect` gates after
  `driver.create` and immediately before `sendText`.
- Session-owned WebSocket: `packages/core/src/session/model-transport.ts` gates after queue ownership,
  connection selection, `driver.create` and the awaited send interceptor, immediately before `sendText`.
  Definitive not-sent delivery falls back through the same exchange and HTTP closure revalidates; ambiguous
  delivery is never replayed.

## Generation and wire-send counts

- One `GenerationDispatch` per prepared generation; first accepted selected send mints one attempt ID and
  sequence and calls `onDispatch`; replacement sends revalidate freshness without another identity.
- The S5 core keepers assert one provider request for the durable tool failure case, one physical attempt
  for an accepted generation, and exactly one attempt identity/sequence for the attempt telemetry case.
- WebSocket keepers separately assert wire frames and admitted-generation acceptance: stale generations
  send zero frames; definitive not-sent falls back once; ambiguous delivery triggers zero fallbacks.

## Freshness revisions

`ConfigFallback.resolveRuntime` supplies the staged revision and, when no staged override exists, the
committed document revision. The runner retains both in `IntentSnapshot`. A staged candidate is fresh only
at the same staged revision and same provider/model/variant; a committed candidate is fresh only while no
newer staged revision landed and the committed revision is unchanged. Explicit staged `null` is retained as
a distinct snapshot so a newer accepted fallback can supersede an original-model preparation even when the
older decision had no candidate.

## Durable tool settlement

The seeded publisher distinguishes `settled` (early duplicate-execution guard) from `resulted`
(affirmative durable-result evidence). Step reads `toolFacts()` after tool fibers finish and before
synthetic cleanup, computes the historical `replaySafe` predicate, repairs unrecorded terminal calls, and
only then publishes terminal Step failure. The keeper
`fails the attempt when an external tool result cannot be durably published` exercises the real publisher
and runner: one external tool action, one physical provider request, one terminal tool failure, one Step
failure, zero retry, zero fallback, zero durable tool success, and the original tool/publisher failure
identity. A provider-stream failure keeps the provider failure identity when a tool result also fails to
persist.

## SDK physical recovery proof

Two historical SDK cross-host keepers were restored and pass:

1. a sibling host's staged fallback is physically dispatched while its commit is still unrenamed;
2. cancelling the queued writer's request with its host open retires only its own position and override,
   then the committed fallback is physically dispatched and the cancelled selection never reaches the
   provider.

Observed: staged variant settings reach the physical request; renames and temp writes remain zero until
the generation settles; the committed fallback is selected on the next recovery; the abandoned selection
never appears in provider requests.

## MLX independent dispatch/settlement

The real runner keeper holds MLX auth indefinitely while the provider first send occurs and the prompt
settles. The attachment is forked under the attempt scope with abort ownership; the finalizer does not join
it. A late-ready attachment is refused by the `arm` handshake, so it cannot claim a missed start or bind
unrelated feed traffic. Warm-feed finalization still emits the newest pending native sample before abort;
the adapter's register/bind/replayed/unbound/poisoned ownership is unchanged.

## Splash raw equivalence

Splash uses the already-selected native `includeRaw` path. Step sets `includeRaw` on the actual request and
feeds raw events into the attempt-local observer with the route protocol identity. No second inference
request, `return_progress` injection, polling or runtime switch was added. Repeated terminal timing
invalidates native authority; error/discard suppresses the pending terminal sample.

## Retained S1–S4 behavior

- S1 SSE finalizer, adaptive observation, TLS/injected-fetch identity, Bun timeout and response provenance
  are retained. The S1 focused transport gate: 103 pass / 0 fail / 453 assertions.
- S4 compaction publication controls: 79 pass / 0 fail / 362 assertions.
- Current inbox `Fresh`/`Continue`/`BetweenTurns`, move/reload continuation, control precedence and
  queued-prompt non-promotion remain intact; only the S5 `attempted` set is added to `Continue`.
- Existing finish flattening, `endsTurnTool`, durable publisher and LiveToolMetadata behavior is retained.

## Validation results

| Run                                  | Result                                                             | Exit |
| ------------------------------------ | ------------------------------------------------------------------ | ---- |
| S5 core focused gate                 | 329 pass / 0 fail / 1537 assertions                                | 0    |
| S1 focused AI transport gate         | 103 pass / 0 fail / 453 assertions                                 | 0    |
| AI loop/events/hooks/executor        | 99 pass / 0 fail / 354 assertions                                  | 0    |
| S4 compaction + certificate controls | 81 pass / 0 fail / 369 assertions                                  | 0    |
| SDK cross-host physical fallback     | 3 matched pass / 0 fail / 51 assertions                            | 0    |
| AI typecheck                         | 360 + 323 files, no errors                                         | 0    |
| Core typecheck                       | 2,090 files across 2 projects, no errors                           | 0    |
| Util typecheck                       | 76 files, no errors                                                | 0    |
| Schema typecheck                     | 136 files, no errors                                               | 0    |
| Client typecheck                     | 188 files, no errors                                               | 0    |
| Protocol typecheck                   | 163 files, no errors                                               | 0    |
| `git diff --check`                   | clean                                                              | 0    |
| Structural validator                 | structurally valid                                                 | 0    |
| Focused oxlint                       | no findings                                                        | 0    |
| Repository `lint:changed`            | 13 pre-existing anti-slop findings in desktop/app files outside S5 | 1    |

Generated protocol/client outputs were produced twice; the three authoritative content hashes matched:

- `packages/protocol/openapi.json` `4179956161ee64057ffad14252650168cc30374e97387d5d3f035b99fa66b61c`
- `packages/client/src/effect/api/api.ts` `b80e2055393a783cb42e293037794e9b8dcb6dadd1c81aaa3c1c06a9a22d6fd5`
- `packages/client/src/promise/generated/types.ts` `73496390d2c3ffe89abfc71942c6d68b5e96daea5fd325b7fb2e9b409c22664c`

## Targeted closure

The eight prior runner compaction/control failures are resolved:

- The test-only `replaySessionProjection` rebuild now clears `SessionCompactionIdentityTable` with the rows it
  already rebuilds, so duplicate candidate identity came from the fixture, not production publication.
- `history.ts` retains a structurally valid native checkpoint for `native.seq` instruction filtering while the
  existing final `replayable(...)` pass still removes an incompatible native payload from the model request.
- `compaction.ts` requires `successful === true` before accepting summary text, while tool-call-only and empty
  attempts still receive the one template reminder. The strict-finish keeper remains unchanged.

The configured production sender is now accepted at the real fetch owner. `packages/util` exposes a generic
request-local `CurrentFetchTransform`; `httpClientLayer` applies it to the captured `FetchHttpClient.Fetch`, and
the certificate lane applies it to the actual `ClientTls.sender(tls).fetch`. The AI executor supplies the
generation wrapper only for the selected model send, removes the premature `http.execute` gate, and recursive
middleware traffic starts with identity. The injected-fetch lane uses the same wrapper. The compatibility SDK
clears the AsyncLocalStorage generation and hook context for independent hook traffic while keeping the captured
generation in the legitimate forwarding callback.

Native WebSocket `sendText` keeps the known closed-state precheck as `not-sent`; a throwing `ws.send` is now
`ambiguous`. Step skips recovery/continuation, ordinary retry and DistinctOnly for ambiguous WebSocket delivery,
so a retry hook cannot authorize replay. The session channel performs its log and queue allocation before the
final acceptance check and attaches `channel.active` only after acceptance.

T105 MLX controls pass. Its native telemetry reader obligation remains pending because no pre-S6 telemetry
reader/event-stream consumer exists: `packages/client` contains only generated `SessionTelemetry` types, and
`packages/app/src/session/telemetry.ts` / `packages/app/src/session/timeline/telemetry.ts` do not exist
before S6. The exact missing owner is the S6 app telemetry reader/presentation. App presentation remains S6,
and packaged Desktop F04 remains a Convergence obligation.

## Final source snapshot

The targeted-closure evidence is under `opencode-016-s5-run/targeted-closure/`, with exact argv, cwd, Bun
runtime, exit files, raw logs and final source hashes. The authoritative S5 core gate is green at 329 pass /
0 fail / 1537 assertions. No Git state-changing command was performed.
