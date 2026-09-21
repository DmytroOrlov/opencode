import type { Endpoint } from "@opencode/client/service"
import { Effect } from "effect"

/**
 * Converts the Promise `Service.ensure` rejection into the Effect error channel. The default
 * `Effect.tryPromise` wraps a rejection in `UnknownError`, which would hide the stable policy code
 * from the background service machine. Keep the original `Error` (and its classification) instead.
 */
export function ensurePromise(run: () => Promise<Endpoint>) {
  return Effect.tryPromise({
    try: run,
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  })
}
