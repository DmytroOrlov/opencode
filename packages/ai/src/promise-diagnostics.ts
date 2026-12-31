import { Effect } from "effect"
import type { SseTransportSummary } from "./route/sse.js"

/** @internal — adapts host/test diagnostic delivery without retaining an Effect waiter. */
export const adaptSseDiagnosticSink =
  (callback: (summary: SseTransportSummary) => void | PromiseLike<void>) => (summary: SseTransportSummary) =>
    Effect.sync(() => {
      try {
        const delivery = callback(summary)
        // Attach rejection handling in the same synchronous handoff. Never await or adopt delivery into Effect.
        void Promise.resolve(delivery).catch(() => undefined)
      } catch {
        // Observational delivery cannot fail the request.
      }
    })
