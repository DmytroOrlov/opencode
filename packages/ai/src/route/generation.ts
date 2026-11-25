import { Context, Effect } from "effect"
import { AIError } from "../schema/errors.js"

/**
 * One request-local physical-generation claim. The owning Step decides freshness and mints the attempt
 * identity; a transport may only ask whether its actual selected send is still allowed.
 */
export interface GenerationDispatch {
  readonly accept: Effect.Effect<boolean>
}

/** Request-local ownership for the selected sender. Recursive executor traffic clears it. */
export const CurrentGenerationDispatch = Context.Reference<GenerationDispatch | undefined>(
  "@opencode/AI/RequestExecutor/CurrentGenerationDispatch",
  { defaultValue: () => undefined },
)

/** Identifiable internal rejection: a stale generation must not be retried or treated as a provider failure. */
export const generationSuperseded = (transport: "http" | "websocket" = "http") =>
  new AIError({
    reason: new AIError.Network({
      message: "The prepared generation was superseded before its selected send",
      transport,
      operation: "request",
      code: "generation-superseded",
      phase: "send",
      delivery: "not-sent",
    }),
  })

export const isGenerationSuperseded = (error: AIError) =>
  error.reason._tag === "Network" && error.reason.code === "generation-superseded"

/** Recheck in the sending fiber after connection setup and frame preparation. */
export const admitWebSocketSend = Effect.gen(function* () {
  const dispatch = yield* CurrentGenerationDispatch
  if (dispatch !== undefined && !(yield* dispatch.accept)) return yield* generationSuperseded("websocket")
})
