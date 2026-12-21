import { Context, Effect, Scope, Stream } from "effect"
import { HttpClientRequest } from "effect/http"
import { Framing } from "../framing.js"
import { RequestExecutor } from "../executor.js"
import { Send } from "../send.js"
import { CurrentGenerationDispatch } from "../generation.js"
import {
  CurrentSseDiagnosticSink,
  CurrentSsePolicy,
  CurrentSseRequest,
  makeSsePolicy,
  type SseObservation,
} from "../sse.js"
import type { HttpMiddleware, Transport, TransportPrepareInput } from "./index.js"

export {
  adaptiveTimeout,
  adaptSseDiagnosticSink,
  CurrentSseDiagnosticSink,
  CurrentSseRequest,
  sameLoopbackOrigin,
} from "../sse.js"
export type { ReadDeadlineSource, SseTransportSummary, TerminalOutcome, TimeoutSource } from "../sse.js"

export type JsonRequestInput<Body> = TransportPrepareInput<Body>

export interface HttpPrepared<Frame> {
  readonly request: HttpClientRequest.HttpClientRequest
  readonly framing: Framing.Definition<Frame>
  readonly middleware?: HttpMiddleware
}

export interface HttpJsonInput<_Body, Frame> {
  readonly framing: Framing.Definition<Frame>
}

export type HttpJsonPatch<Body, Frame> = Partial<HttpJsonInput<Body, Frame>>

export interface HttpJsonTransport<Body, Frame> extends Transport<Body, HttpPrepared<Frame>, Frame> {
  readonly with: (patch: HttpJsonPatch<Body, Frame>) => HttpJsonTransport<Body, Frame>
}

export const httpJson = <Body, Frame>(input: HttpJsonInput<Body, Frame>): HttpJsonTransport<Body, Frame> => ({
  id: "http-json",
  with: (patch) => httpJson({ ...input, ...patch }),
  prepare: (prepareInput) =>
    Send.prepareJson(prepareInput).pipe(
      Effect.map((request) => ({
        request,
        framing: input.framing,
        middleware: prepareInput.middleware,
      })),
    ),
  execute: (prepared, request, runtime, options) => {
    const timeout = request.http?.timeout
    const chunkExplicit =
      timeout !== undefined &&
      timeout !== false &&
      typeof timeout === "object" &&
      timeout !== null &&
      !Array.isArray(timeout) &&
      "chunk" in timeout &&
      (timeout as { readonly chunk?: unknown }).chunk !== undefined
    const policy =
      prepared.framing.id === "sse"
        ? makeSsePolicy({
            adaptive: request.http?.splashAdaptiveSseTimeout === true,
            endpoint: request.http?.splashAdaptiveEndpoint,
            chunkExplicit,
          })
        : undefined
    const send = Send.execute(runtime.http.execute, request.http)
    return Effect.uninterruptibleMask((restore) =>
      Effect.gen(function* () {
        const scope = yield* Scope.Scope

        // Register the single diagnostic finalizer before the send becomes interruptible, so a response that
        // establishes the policy is classified even when interruption arrives before the send returns. It is
        // registered first, so later bridge and body finalizers release resources before this classification.
        if (policy !== undefined) {
          const requestEvidence = yield* CurrentSseRequest
          const sink = yield* CurrentSseDiagnosticSink
          const diagnosticContext = (yield* Effect.context<never>()).pipe(
            Context.omit(Scope.Scope, CurrentSseRequest, CurrentSseDiagnosticSink),
          )

          yield* Scope.addFinalizerExit(scope, (exit) =>
            Effect.gen(function* () {
              const observation = policy.observation()
              if (observation === undefined) return
              const summary = observation.classify(exit, requestEvidence)
              if (summary === undefined) return
              yield* Effect.suspend(() => sink(summary)).pipe(
                Effect.catchCause(() => Effect.void),
                Effect.forkDetach({ startImmediately: false }),
                Effect.provideContext(diagnosticContext),
              )
            }),
          )
        }

        const requested =
          policy === undefined
            ? send(prepared.request, prepared.middleware)
            : send(prepared.request, prepared.middleware).pipe(Effect.provideService(CurrentSsePolicy, policy))
        const response = yield* restore(
          options?.dispatch === undefined
            ? requested
            : requested.pipe(Effect.provideService(CurrentGenerationDispatch, options.dispatch)),
        )

        const observation: SseObservation | undefined = policy?.observation()
        let complete: Effect.Effect<void> | undefined
        let frames = prepared.framing.frame(RequestExecutor.responseStream(response))
        if (observation !== undefined) {
          frames = frames.pipe(Stream.mapError(observation.observeFailure))
          complete = observation.complete
        }

        return {
          frames,
          http: RequestExecutor.responseHttp(response),
          body: prepared.framing.body,
          raw: prepared.framing.raw,
          ...(complete === undefined ? {} : { complete }),
        }
      }),
    )
  },
})

export const sseJson = {
  id: "http-json/sse",
  with: <Body>() => httpJson<Body, string>({ framing: Framing.sse }),
} as const

export * as HttpTransport from "./http.js"
