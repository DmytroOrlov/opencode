import { Context, Effect, Scope, Stream } from "effect"
import { Headers, HttpClientRequest } from "effect/http"
import { Auth } from "../auth.js"
import { render as renderEndpoint } from "../endpoint.js"
import { Framing } from "../framing.js"
import type { HttpMiddleware, Transport, TransportPrepareInput } from "./index.js"
import * as ProviderShared from "../../protocols/shared.js"
import { mergeJsonRecords, type LLMRequest } from "../../schema/index.js"
import { RequestExecutor } from "../executor.js"
import { CurrentGenerationDispatch } from "../generation.js"
import {
  CurrentSseDiagnosticSink,
  CurrentSsePolicy,
  CurrentSseRequest,
  makeSsePolicy,
  type SseObservation,
} from "../sse.js"

export { adaptiveTimeout, CurrentSseDiagnosticSink, CurrentSseRequest, sameLoopbackOrigin } from "../sse.js"
export type { ReadDeadlineSource, SseTransportSummary, TerminalOutcome, TimeoutSource } from "../sse.js"

export type JsonRequestInput<Body> = TransportPrepareInput<Body>

export interface JsonRequestParts<Body = unknown> {
  readonly url: string
  readonly jsonBody: Body | Record<string, unknown>
  readonly bodyText: string
  readonly headers: Headers.Headers
}

export interface HttpPrepared<Frame> {
  readonly request: HttpClientRequest.HttpClientRequest
  readonly framing: Framing.Definition<Frame>
  readonly middleware?: HttpMiddleware
}

const bodyWithOverlay = <Body>(body: Body, request: LLMRequest, encodeBody: (body: Body) => string) =>
  Effect.gen(function* () {
    if (request.http?.body === undefined) return { jsonBody: body, bodyText: encodeBody(body) }
    if (ProviderShared.isRecord(body)) {
      const overlaid = mergeJsonRecords(body, request.http.body) ?? {}
      return { jsonBody: overlaid, bodyText: ProviderShared.encodeJson(overlaid) }
    }
    return yield* ProviderShared.invalidRequest("http.body can only overlay JSON object request bodies")
  })

export const jsonRequestParts = <Body>(input: JsonRequestInput<Body>) =>
  Effect.gen(function* () {
    const endpoint = renderEndpoint(input.endpoint, { request: input.request, body: input.body })
    if (input.request.http?.query) {
      Object.entries(input.request.http.query).forEach(([key, value]) => endpoint.searchParams.set(key, value))
    }
    const url = endpoint.toString()
    const body = yield* bodyWithOverlay(input.body, input.request, input.encodeBody)
    const headers = yield* Auth.toEffect(input.auth)({
      request: input.request,
      method: "POST",
      url,
      body: body.bodyText,
      headers: Headers.fromInput({
        ...input.headers?.({ request: input.request }),
        ...input.request.http?.headers,
      }),
    })
    return { url, jsonBody: body.jsonBody, bodyText: body.bodyText, headers }
  })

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
    Effect.gen(function* () {
      const parts = yield* jsonRequestParts({ ...prepareInput })
      const request = yield* ProviderShared.jsonPostEffect({
        url: parts.url,
        body: parts.bodyText,
        headers: parts.headers,
        encoding: prepareInput.request.http?.encoding,
      })
      return {
        request,
        framing: input.framing,
        middleware: prepareInput.middleware,
      }
    }),
  execute: (prepared, request, runtime, options) => {
    const policy =
      prepared.framing.id === "sse"
        ? makeSsePolicy({
            adaptive: request.http?.splashAdaptiveSseTimeout === true,
            endpoint: request.http?.splashAdaptiveEndpoint,
          })
        : undefined
    const send = RequestExecutor.withTimeout(
      RequestExecutor.withTls(runtime.http.execute, request.http?.tls),
      request.http?.timeout,
    )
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
