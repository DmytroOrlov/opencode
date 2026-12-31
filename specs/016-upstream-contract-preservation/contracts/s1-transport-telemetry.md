# S1 Contract — Transport, Executor and Provider Telemetry Transport

**Slice**: S1
**Primary owners**: `packages/ai/src/route/{executor.ts,executor-service.ts,transport/http.ts}`, `packages/ai/src/schema/options.ts`, `packages/core/src/{provider.ts,model-resolver.ts,aisdk.ts}`, `packages/core/src/session/model-request.ts`, `packages/ai/src/telemetry/{mlx.ts,splash.ts}`.

## Required invariants

1. Header timeout, explicit whole-request timeout, read-idle timeout, and disabled semantics are distinct. Approved effective defaults are 900,000 ms generic/opencode-go chunk, 300,000 ms local header, and the target's family-specific 600,000 ms Gemini/DeepSeek header; explicit numeric and `false` overrides win; no implicit total deadline.
2. A whole-request deadline is unbounded unless explicitly configured.
3. A healthy stream without an explicit total deadline survives beyond its idle threshold while reads produce data.
4. A silent pending read terminates with the existing retryable `TransportError`.
5. Explicit user cancellation remains cancellation and does not enter recovery.
6. Adaptive Splash timing is opt-in, loopback-scoped, per response, 300,000 ms initial, 30,000–300,000 ms calibrated, fixed per pending read.
7. Explicit numeric chunk timeout prevents adaptation; `false` disables read-idle without disabling an independent explicit total.
8. Eligible native local-Splash SSE compaction requests receive the same request-local adaptive policy as eligible primary requests; every response starts empty. Non-SSE, remote, explicitly overridden and hook-supplied summaries do not become adaptive.
9. Adaptive support is limited to the established native eligible SSE route; arbitrary AI SDK compatibility routes retain fixed timing and explicit overrides. No second watchdog or custom SDK adaptive implementation.
10. Exactly one bounded terminal summary attempt is made per applicable SSE stream; at most one is insufficient. `chunkTimeout: false` and other established unwrapped exceptions retain their defined behavior.
11. One body timeout owner: adaptive timing selects the pending-read policy inside the existing `withBodyTimeouts`; no second idle watchdog or transport-level adaptive wrapper is stacked above it.
12. MLX feeds use the configured executor, executor-wide/scoped/prepared-request hooks, injected transports, redirect rejection, actual cancellation, and feed reuse keyed by identical transport/credential identity. Observer feed authentication and readiness are independently supervised with bounded cleanup and never delay actual first send or prompt settlement.
13. Splash observes the already-selected stream; the target's existing selected-native `includeRaw` path is preferred when payload shape, ordering, progress and terminal recognition are equivalent. No extra request, polling path, `return_progress` implication, runtime switch, or permanent raw hook added merely to preserve an old seam.
14. Telemetry remains observational; no extra inference/retry/poll and no generation dependency. A native metric whose observation missed the start boundary is omitted rather than published.
15. The old fixed transport timeout implementation is not transplanted; the target executor retains ordinary header/chunk/total ownership for non-SSE consumers and bodyless statuses.

## Interface boundaries

- `RequestExecutor.withTimeout` supplies `CurrentTimeout`; executor clears `CurrentMiddleware`/`CurrentTimeout` during execution.
- `withBodyTimeouts` owns body chunk/total deadlines; statuses 101/204/205/304 bypass wrapping. Adaptive policy is selected at this body-read owner.
- `session/model-request.ts` merges local HTTP policy fields into `request.http` without losing headers/query/body/encoding/TLS/middleware; compaction preparation carries the same eligible adaptive fields.
- `packages/core/src/aisdk.ts` keeps fixed timing on arbitrary compatibility routes and must not grow a second adaptive algorithm.
- `packages/ai/src/route/client.ts` exposes selected native raw frames through `includeRaw`; use it for Splash when equivalent.
- `attachMlxObserver` may return without readiness; readiness/auth waits must be scoped and skipped for the inference path.

## Positive assertions

- Healthy stream beyond idle threshold; explicit total expires despite body activity; disabled timeout preserved.
- Adaptive calibration arithmetic, outlier exclusion, clamp, fixed read, request-local reset, explicit numeric precedence.
- Eligible native local-Splash SSE compaction adaptive policy; fresh samples; no primary-history leak.
- MLX accepted/redirect-rejected/cancelled/credential-rotated feeds; warm-feed attribution; indefinite held auth/feed does not delay first send; missed-start omission; Splash opt-in/no extra request/raw equivalence.
- Approved provider defaults and explicit precedence; target family headers preserved separately.
- Exactly one terminal summary per applicable SSE stream, including the five outcomes and abort precedence.

## Negative assertions

- No generation-wide elapsed watchdog; no second idle timer; no adaptive default; no shared calibration; no 900,000 ms adaptive ceiling; no old fixed-timeout transplant.
- No adaptive non-SSE, remote, explicitly overridden, hook-supplied or arbitrary AI SDK compatibility route; no second adaptive algorithm.
- No zero-summary or second-summary acceptance; no omitted terminal summary.
- No abort-as-retryable failure; no silent default when disabled; no endpoint reconstruction; no flag leak; no runtime switch; no telemetry-caused failure or delay; no misleading native metric after a missed start.

## Validation

AI `http-timeout`, `request-transport`, `mlx-telemetry`, `splash-telemetry`, `promise`; core `provider`, `model-resolver`, `aisdk`, `session-model-transport`, `session-model-transport-live`, `session-compaction` (eligible adaptive path). Exact commands in `quickstart.md`.

## Unresolved

- Exact first executable body-read policy edit in the target executor.
- Exact current compaction-to-transport propagation seam and first executable edit.
- Raw-frame equivalence for the relevant native OpenAI Chat stream.
- No compiled/runtime claim.
