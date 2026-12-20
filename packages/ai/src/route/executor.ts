import { Clock, Context, Duration, Effect, Layer, Option, Scope, Stream } from "effect"
import {
  FetchHttpClient,
  Headers,
  HttpClient,
  HttpClientError,
  HttpClientRequest,
  HttpClientResponse,
} from "effect/http"
import { AIError, HttpContext, HttpRateLimitDetails } from "../schema/errors.js"
import { parseTimeouts, type ClientTls, type RequestTimeout, type Timeouts } from "../schema/options.js"
import { classifyProviderFailure, providerErrorMessage } from "../provider-error.js"
import { CurrentFetchTransform, type Fetch as PlatformFetch } from "@opencode/util/effect/fetch-transform"
import { CurrentGenerationDispatch, generationSuperseded, type GenerationDispatch } from "./generation.js"
import {
  BodyTimeoutError,
  ClientMiddleware,
  composeMiddleware,
  CurrentMiddleware,
  CurrentTimeout,
  CurrentTls,
  headerDetails,
  httpError,
  rootCause,
  responseStream,
  Service,
  type HttpMiddleware,
  type HttpOperation,
  type Interface,
} from "./executor-service.js"
import {
  adaptiveBasis,
  adaptiveTimeout,
  CurrentSenderEvidence,
  CurrentSsePolicy,
  makeSseObservation,
  preserveResponseProvenance,
  senderOriginProven,
  senderResponseProven,
  type ReadDeadline,
  type SenderEvidence,
  type SseObservation,
  type SsePolicy,
} from "./sse.js"

export { preserveResponseProvenance } from "./sse.js"

export {
  ClientMiddleware,
  composeMiddleware,
  CurrentMiddleware,
  CurrentTimeout,
  CurrentTls,
  responseBytes,
  responseHttp,
  responseStream,
  responseText,
  Service,
  withMiddleware,
} from "./executor-service.js"
export type { HttpHandler, HttpMiddleware, Interface, RequestExecutorService } from "./executor-service.js"

/** Wrap the already-selected platform fetch with this generation's late acceptance. */
const generationFetch =
  (dispatch: GenerationDispatch, context: Context.Context<never>) =>
  (fetch: PlatformFetch): PlatformFetch =>
  async (input, init) => {
    if (!(await Effect.runPromiseWith(context)(dispatch.accept))) throw generationSuperseded()
    return fetch(input, init)
  }

/** Inside a middleware call, a recursive executor request must not inherit the outer generation. */
const CurrentExecutorSend = Context.Reference<boolean>("@opencode/AI/RequestExecutor/CurrentExecutorSend", {
  defaultValue: () => false,
})

const clampRetryAfterMs = (millis: number) => Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.ceil(millis)))

const retryAfterMs = (headers: Record<string, string>) => {
  const rawMillis = headers["retry-after-ms"]?.trim()
  if (rawMillis) {
    const millis = Number(rawMillis)
    if (Number.isFinite(millis)) return clampRetryAfterMs(millis)
  }

  const value = headers["retry-after"]?.trim()
  if (!value) return undefined

  const seconds = Number(value)
  if (Number.isFinite(seconds)) return clampRetryAfterMs(seconds * 1000)

  const date = Date.parse(value)
  if (!Number.isNaN(date)) return clampRetryAfterMs(date - Date.now())
  return undefined
}

const addRateLimitValue = (target: Record<string, string>, key: string, value: string) => {
  if (key.length > 0) target[key] = value
}

const rateLimitDetails = (headers: Record<string, string>) => {
  const limit: Record<string, string> = {}
  const remaining: Record<string, string> = {}
  const reset: Record<string, string> = {}

  Object.entries(headers).forEach(([name, value]) => {
    const openaiLimit = /^x-ratelimit-limit-(.+)$/.exec(name)?.[1]
    if (openaiLimit) return addRateLimitValue(limit, openaiLimit, value)

    const openaiRemaining = /^x-ratelimit-remaining-(.+)$/.exec(name)?.[1]
    if (openaiRemaining) return addRateLimitValue(remaining, openaiRemaining, value)

    const openaiReset = /^x-ratelimit-reset-(.+)$/.exec(name)?.[1]
    if (openaiReset) return addRateLimitValue(reset, openaiReset, value)

    const anthropic = /^anthropic-ratelimit-(.+)-(limit|remaining|reset)$/.exec(name)
    if (!anthropic) return
    if (anthropic[2] === "limit") return addRateLimitValue(limit, anthropic[1], value)
    if (anthropic[2] === "remaining") return addRateLimitValue(remaining, anthropic[1], value)
    return addRateLimitValue(reset, anthropic[1], value)
  })

  if (Object.keys(limit).length === 0 && Object.keys(remaining).length === 0 && Object.keys(reset).length === 0)
    return undefined

  return new HttpRateLimitDetails({
    limit: Object.keys(limit).length === 0 ? undefined : limit,
    remaining: Object.keys(remaining).length === 0 ? undefined : remaining,
    reset: Object.keys(reset).length === 0 ? undefined : reset,
  })
}

const MAX_BODY_CHARS = 2000

const requestTarget = (url: string) => {
  const parsed = URL.parse(url)
  return parsed ? `${parsed.origin}${parsed.pathname}` : url.split(/[?#]/)[0]
}

// Without a recognized message, show the raw body so the provider's explanation is never dropped.
const providerMessage = (request: HttpClientRequest.HttpClientRequest, status: number, body: string | void) => {
  const fallback = `Provider request failed with HTTP ${status}`
  const text = body?.trim() ?? ""
  const message = providerErrorMessage(text)
  if (message) return message
  // Gateway and proxy HTML error pages are markup, not an explanation.
  if (!text || /^<(?:!doctype|html)/i.test(text))
    return request.url ? `${fallback} (${request.method} ${requestTarget(request.url)})` : fallback
  return `${fallback}: ${text.length > MAX_BODY_CHARS ? `${text.slice(0, MAX_BODY_CHARS)}…` : text}`
}

const statusError = (response: HttpClientResponse.HttpClientResponse) =>
  response.status < 400 ? Effect.succeed(response) : Effect.flatMap(failedResponse(response), Effect.fail)

/** The failure a failed response reports, classified from its status, headers and body. */
export const failedResponse = (response: HttpClientResponse.HttpClientResponse) =>
  Effect.gen(function* () {
    const result = yield* response.text.pipe(Effect.result)
    return httpFailure({
      message: providerMessage(
        response.request,
        response.status,
        result._tag === "Success" ? result.success : undefined,
      ),
      url: response.request.url,
      status: response.status,
      responseHeaders: headerDetails(response.headers),
      responseBody: result._tag === "Success" ? result.success : undefined,
      cause: result._tag === "Failure" ? rootCause(result.failure) : undefined,
    })
  })

/** Preserve HTTP diagnostics for executor and externally captured failures alike. */
export const httpFailure = (input: {
  readonly message: string
  readonly url?: string | undefined
  readonly status?: number | undefined
  readonly data?: unknown
  readonly responseHeaders?: Record<string, string> | undefined
  readonly responseBody?: string | undefined
  readonly cause?: unknown
}) => {
  const headers = Headers.fromInput(input.responseHeaders)
  return new AIError({
    reason: classifyProviderFailure({
      message: input.message,
      status: input.status,
      data: input.data,
      rawBody: input.responseBody,
      retryAfterMs: retryAfterMs(headers),
      rateLimit: rateLimitDetails(headers),
      cause: input.cause,
      http:
        input.status === undefined || input.url === undefined
          ? undefined
          : new HttpContext({ url: input.url, status: input.status, headers }),
    }),
  })
}

const toTimeoutMs = (duration: Duration.Duration) =>
  Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.ceil(Duration.toMillis(duration))))

const timeoutError = (
  url: string,
  operation: HttpOperation,
  message: string,
  scope: AIError.Timeout["scope"],
  timeoutMs?: number,
  http?: HttpContext,
) => new AIError({ reason: new AIError.Timeout({ message, operation, scope, timeoutMs, url, http }) })

const bodyTimeoutError = (
  response: HttpClientResponse.HttpClientResponse,
  scope: BodyTimeoutError["scope"],
  timeoutMs?: number,
) =>
  new HttpClientError.HttpClientError({
    reason: new HttpClientError.DecodeError({
      request: response.request,
      response,
      cause: new BodyTimeoutError(scope, timeoutMs),
    }),
  })

// A response with one of these statuses has no body to re-wrap.
const NO_BODY = new Set([101, 204, 205, 304])

/**
 * Re-wraps the body behind the chunk and whole-request limits, so every way of reading it (`stream`, `text`, `json`,
 * `formData`, ...) fails cleanly once it stalls. For an applicable SSE response, calibration and fixed-read observation
 * happen inside the source pull boundary, before the Web-stream bridge.
 */
const withBodyTimeouts = (
  raw: HttpClientResponse.HttpClientResponse,
  limits: {
    readonly chunk: Duration.Duration
    readonly total: Duration.Duration
    readonly deadline: number | undefined
    readonly observation: SseObservation | undefined
    readonly adaptive: boolean
    readonly chunkDeadline: ReadDeadline
  },
  scope: Scope.Scope | undefined,
): Effect.Effect<HttpClientResponse.HttpClientResponse> => {
  if (NO_BODY.has(raw.status)) return Effect.succeed(raw)
  const chunkDuration = limits.chunk
  if (limits.observation === undefined && !Duration.isFinite(chunkDuration) && limits.deadline === undefined)
    return Effect.succeed(raw)

  const idleTimeout = () => {
    const error = bodyTimeoutError(raw, "chunk", toTimeoutMs(chunkDuration))
    return limits.observation?.timeoutError(error, "read_idle") ?? error
  }
  const source = raw.stream.pipe(
    Stream.catchIf(
      (error) => error.reason._tag === "EmptyBodyError",
      () => Stream.empty,
    ),
  )
  const chunked = limits.adaptive
    ? adaptiveReadTimeout(source, ADAPTIVE_READ_TIMEOUT_MS, idleTimeout, limits.observation)
    : (limits.observation === undefined ? source : observeFixedReads(source, limits.observation, limits.chunkDeadline)).pipe(
        Stream.timeoutOrElse({
          duration: chunkDuration,
          orElse: () => Stream.fail(idleTimeout()),
        }),
      )
  const deadline = limits.deadline
  const body =
    deadline === undefined
      ? chunked
      : Stream.unwrap(
          Effect.map(Clock.currentTimeMillis, (now) =>
            chunked.pipe(
              Stream.interruptWhen(
                Effect.sleep(Duration.millis(Math.max(0, deadline - now))).pipe(
                  Effect.andThen(
                    Effect.suspend(() => {
                      const error = bodyTimeoutError(raw, "total", toTimeoutMs(limits.total))
                      return Effect.fail(limits.observation?.timeoutError(error, "whole_request") ?? error)
                    }),
                  ),
                ),
              ),
            ),
          ),
        )
  // The Web bridge starts channel setup before the first pull, even at highWaterMark: 0.
  // Defer the timed SSE channel itself until actual downstream demand, so abandoning an
  // unread response cannot leave an acquired source reader waiting for a read that never starts.
  const demandDriven = limits.observation === undefined ? body : Stream.make(body).pipe(Stream.flatten)
  const wrap = Stream.toReadableStreamEffect(
    demandDriven,
    limits.observation === undefined ? undefined : { strategy: { highWaterMark: 0 } },
  ).pipe(
    Effect.flatMap((readable) =>
      Effect.gen(function* () {
        const response = preserveResponseProvenance(
          raw,
          HttpClientResponse.fromWeb(raw.request, new Response(readable, { status: raw.status, headers: raw.headers })),
        )
        // An acquired but unconsumed SSE body bridge is owned by the transport scope. Cancel it there so the
        // underlying stream fiber and its reader lock are released before diagnostics are classified.
        if (scope !== undefined && limits.observation !== undefined) {
          yield* Scope.addFinalizer(
            scope,
            Effect.gen(function* () {
              const body = Option.getOrUndefined(HttpClientResponse.toWeb(raw))?.body
              // The Web bridge starts a detached fiber even before its first downstream pull. Stop it
              // regardless of whether it has acquired the source reader, then release any unowned body.
              yield* Effect.promise(() => readable.cancel()).pipe(Effect.catchCause(() => Effect.void))
              if (body !== null && body !== undefined && !body.locked) {
                yield* Effect.promise(() => body.cancel()).pipe(Effect.catchCause(() => Effect.void))
              }
            }),
          )
        }
        return response
      }),
    ),
  )
  // Creating the bridge and registering its release must not be separated by interruption.
  return scope !== undefined && limits.observation !== undefined ? Effect.uninterruptible(wrap) : wrap
}

// Initial per-read idle limit for adaptive calibration. Distinct from the fixed chunk default: it only seeds the first
// read until samples calibrate a tighter deadline.
const ADAPTIVE_READ_TIMEOUT_MS = 300_000

const observeFixedReads = <E, R>(
  source: Stream.Stream<Uint8Array, E, R>,
  observation: SseObservation,
  deadline: ReadDeadline,
) =>
  Stream.transformPull(source, (pull) =>
    Effect.gen(function* () {
      const clock = yield* Clock.Clock

      return Effect.suspend(() => {
        observation.beginRead(clock.currentTimeMillisUnsafe(), deadline)
        return pull.pipe(Effect.onExit((exit) => Effect.sync(() => observation.finishRead(exit))))
      })
    }),
  )

/**
 * Replaces the fixed per-read idle limit with a calibrated one. Qualifying nonempty reads of at least 100ms are
 * sampled (most recent five); the slowest sample is excluded from the basis, and the deadline becomes ten times that
 * basis, clamped to 30-300 seconds. State is created per stream, so retries and fallback attempts calibrate
 * independently, and the deadline selected for a read stays fixed while that read is pending.
 */
const adaptiveReadTimeout = <E, R>(
  source: Stream.Stream<Uint8Array, E, R>,
  initial: number,
  onTimeout: () => HttpClientError.HttpClientError,
  observation?: SseObservation,
) =>
  Stream.transformPull(source, (pull) =>
    Effect.sync(() => {
      const samples: Array<number> = []
      let current = initial
      return Effect.gen(function* () {
        const started = yield* Clock.currentTimeMillis
        const selected = current

        observation?.beginRead(started, {
          source: samples.length === 5 ? "adaptive_calibrated" : "adaptive_initial",
          milliseconds: selected,
          basisWaitMs: samples.length === 5 ? adaptiveBasis(samples) : undefined,
        })

        const chunk = yield* pull.pipe(
          Effect.timeoutOrElse({
            duration: Duration.millis(selected),
            orElse: () => Effect.fail(onTimeout()),
          }),
          Effect.onExit((exit) => Effect.sync(() => observation?.finishRead(exit))),
        )

        const elapsed = (yield* Clock.currentTimeMillis) - started
        if (elapsed >= 100 && chunk.some((bytes) => bytes.byteLength > 0)) {
          samples.push(elapsed)
          if (samples.length > 5) samples.shift()
          if (samples.length === 5) current = adaptiveTimeout(samples)
          observation?.sampleCount(samples.length)
        }

        return chunk
      })
    }),
  )

export const stream = (
  executor: Interface,
  request: HttpClientRequest.HttpClientRequest,
  middleware?: HttpMiddleware,
): Stream.Stream<Uint8Array, AIError> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const response = yield* executor.execute(request, middleware)
      return responseStream(response)
    }),
  )

const captureSenderResponse = (
  input: HttpClientRequest.HttpClientRequest,
  response: HttpClientResponse.HttpClientResponse,
  recorder: { record(evidence: SenderEvidence): void },
  ownsWeb: boolean,
  scope: Scope.Scope | undefined,
): Effect.Effect<HttpClientResponse.HttpClientResponse> =>
  Effect.gen(function* () {
    if (!ownsWeb) {
      recorder.record({ requestUrl: input.url, responseUrl: response.url, response })
      return response
    }
    if (response.status >= 400) {
      recorder.record({ requestUrl: input.url, responseUrl: "", response })
      return response
    }
    const web = HttpClientResponse.toWeb(response)
    if (Option.isNone(web)) {
      recorder.record({ requestUrl: input.url, responseUrl: "", response })
      return response
    }
    // Transfer the actual Web body to this owner; the bridge below is the only reader.
    const owned = HttpClientResponse.fromWeb(response.request, web.value)
    recorder.record({ requestUrl: input.url, responseUrl: web.value.url, response: owned })
    if (scope !== undefined) {
      yield* Scope.addFinalizer(
        scope,
        Effect.promise(async () => {
          try {
            // The bridge may still own the reader here; only cancel an unlocked body. The bridge finalizer
            // releases its reader first, and this finalizer runs after it.
            if (!web.value.body?.locked) await web.value.body?.cancel()
          } catch {
            // The bridge already released or closed the owned body.
          }
        }),
      )
    }
    return owned
  })

/** The executor over `http`. */
export const make = (http: HttpClient.HttpClient): Interface => {
  const executeOnce = (
    request: HttpClientRequest.HttpClientRequest,
    middleware: HttpMiddleware | undefined,
    timeouts: Timeouts,
    policy: SsePolicy | undefined,
    dispatch: GenerationDispatch | undefined,
  ) =>
    Effect.gen(function* () {
      const clock = yield* Clock.Clock
      const started = yield* Clock.currentTimeMillis
      const total = timeouts.total
      const headersLimit = Duration.min(timeouts.headers, total)
      // A whole-request budget shorter than the header limit is the one that elapses first.
      const headersScope = Duration.isLessThan(total, timeouts.headers) ? "total" : "headers"
      const evidence: SenderEvidence[] = []
      // SSE owns the actual terminal response through the transport scope. Other requests keep the upstream client.
      const scope = Option.getOrUndefined(yield* Effect.serviceOption(Scope.Scope))
      const ownsWeb = policy !== undefined && scope !== undefined
      const recorder = {
        scope: ownsWeb ? scope : undefined,
        record: (item: SenderEvidence) => evidence.push(item),
      }
      // The actual configured fetch owner applies the late generation gate. A custom HttpClient that does not
      // consume the platform transform is not claimed as physical dispatch.
      const context = yield* Effect.context<never>()
      const execute = (
        input: HttpClientRequest.HttpClientRequest,
      ): Effect.Effect<HttpClientResponse.HttpClientResponse, Error> =>
        Effect.gen(function* () {
          const actual =
            ownsWeb && scope !== undefined
              ? HttpClient.withScope(http).execute(input).pipe(Effect.provideService(Scope.Scope, scope))
              : http.execute(input)
          return yield* dispatch === undefined
            ? actual
            : actual.pipe(Effect.provideService(CurrentFetchTransform, generationFetch(dispatch, context)))
        })
      const capture = <E, R>(
        input: HttpClientRequest.HttpClientRequest,
        effect: Effect.Effect<HttpClientResponse.HttpClientResponse, E, R>,
      ) => effect.pipe(Effect.flatMap((response) => captureSenderResponse(input, response, recorder, ownsWeb, scope)))
      const forwarded = (input: HttpClientRequest.HttpClientRequest) => capture(input, execute(input))
      const send: Effect.Effect<HttpClientResponse.HttpClientResponse, AIError> = !middleware
        ? forwarded(request).pipe(Effect.mapError((error) => httpError({ error, request, operation: "request" })))
        : middleware(request, forwarded).pipe(
            Effect.provideService(CurrentGenerationDispatch, dispatch),
            Effect.provideService(CurrentExecutorSend, true),
            // A middleware may fail the call with its own AIError, e.g. a refusal it decided on.
            Effect.mapError((error) =>
              error instanceof AIError ? error : httpError({ error, request, operation: "request" }),
            ),
          )
      const raw = yield* send.pipe(
        Effect.provideService(CurrentSenderEvidence, recorder),
        Effect.timeoutOrElse({
          duration: headersLimit,
          orElse: () =>
            Effect.fail(
              timeoutError(
                request.url,
                "request",
                "Timed out waiting for response headers",
                headersScope,
                toTimeoutMs(headersLimit),
              ),
            ),
        }),
      )
      const established = yield* Clock.currentTimeMillis
      const adaptive =
        policy !== undefined &&
        policy.adaptive &&
        raw.status < 400 &&
        policy.chunkExplicit !== true &&
        senderResponseProven({ evidence, response: raw }) &&
        senderOriginProven({
          endpoint: policy.endpoint,
          evidence,
          responseUrl: raw.url,
          responseRequestUrl: raw.request.url,
        })
      const observation =
        policy !== undefined && raw.status < 400
          ? makeSseObservation(clock, started, established, adaptive)
          : undefined
      if (observation !== undefined) policy?.establish(observation)
      const deadline = Duration.isFinite(total) ? started + Duration.toMillis(total) : undefined
      const chunkDeadline: ReadDeadline = !Duration.isFinite(timeouts.chunk)
        ? { source: "disabled" }
        : policy?.chunkExplicit === true
          ? { source: "explicit", milliseconds: toTimeoutMs(timeouts.chunk) }
          : { source: "fixed_default", milliseconds: toTimeoutMs(timeouts.chunk) }
      const response = yield* withBodyTimeouts(
        raw,
        {
          chunk: timeouts.chunk,
          total,
          deadline,
          observation,
          adaptive,
          chunkDeadline,
        },
        scope,
      )
      return yield* statusError(response)
    })
  return Service.of({
    // Scoped middleware and timeouts are cleared while the request runs, so a request a middleware makes itself
    // isn't wrapped again and starts with default timeouts. Client middleware wraps scoped middleware.
    execute: (request, next) =>
      Effect.gen(function* () {
        const inherited = yield* CurrentGenerationDispatch
        const dispatch = (yield* CurrentExecutorSend) ? undefined : inherited
        const middleware = composeMiddleware(yield* ClientMiddleware, composeMiddleware(yield* CurrentMiddleware, next))
        const timeouts = yield* CurrentTimeout
        const policy = yield* CurrentSsePolicy
        return yield* executeOnce(request, middleware, timeouts, policy, dispatch).pipe(
          Effect.provideService(CurrentMiddleware, undefined),
          Effect.provideService(CurrentTimeout, CurrentTimeout.defaultValue()),
          Effect.provideService(CurrentSsePolicy, undefined),
          Effect.provideService(CurrentGenerationDispatch, undefined),
          Effect.provideService(CurrentSenderEvidence, undefined),
        )
      }),
  })
}
/** The executor over the `HttpClient` in context. */
export const current = HttpClient.HttpClient.useSync(make)

export const layer: Layer.Layer<Service, never, HttpClient.HttpClient> = Layer.effect(Service, current)

/** The executor over the platform fetch client. */
export const fetchLayer = layer.pipe(Layer.provide(FetchHttpClient.layer))

export type Http = HttpClient.HttpClient

/**
 * The context a custom API's stream runs in: an `HttpClient` that sends through `execute` with `middleware`. A failed
 * status fails as a `StatusCodeError` whose cause is the classified `AIError`, its response rebuilt from the body the
 * executor read.
 */
export const clientContext = (execute: Interface["execute"], middleware: HttpMiddleware | undefined) =>
  Context.make(
    HttpClient.HttpClient,
    // `makeWith` rather than `make`: the executor's own client traces requests, so this one adds no span or header.
    HttpClient.makeWith(
      (effect: Effect.Effect<HttpClientRequest.HttpClientRequest, HttpClientError.HttpClientError>) =>
        Effect.flatMap(effect, (request) =>
          execute(request, middleware).pipe(Effect.mapError((error) => clientError(request, error))),
        ),
      Effect.succeed,
    ),
  )

const clientError = (request: HttpClientRequest.HttpClientRequest, error: AIError) => {
  const http = error.reason._tag === "Network" || error.reason._tag === "Timeout" ? undefined : error.reason.http
  return new HttpClientError.HttpClientError({
    reason:
      http === undefined
        ? new HttpClientError.TransportError({ request, cause: error, description: error.message })
        : new HttpClientError.StatusCodeError({
            request,
            response: HttpClientResponse.fromWeb(
              request,
              new Response(error.reason.body ?? null, { status: http.status, headers: http.headers }),
            ),
            cause: error,
          }),
  })
}

/** Sends `request` with the `HttpClient` in context as `fetch` would: a failed status is a response, and no trace headers. */
export const fetchResponse = (request: HttpClientRequest.HttpClientRequest) =>
  HttpClient.execute(request).pipe(
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.catch((error) =>
      error.reason._tag === "StatusCodeError" ? Effect.succeed(error.reason.response) : Effect.fail(error),
    ),
  )

/** The `HttpClient` in context, for a client to provide to the downloads it makes. */
export const httpContext = HttpClient.HttpClient.useSync((http) => Context.make(HttpClient.HttpClient, http))

export const fetchHttp: Layer.Layer<HttpClient.HttpClient> = FetchHttpClient.layer

/** `fetchHttp` sending through `fetch` instead of `globalThis.fetch`. */
export const fetchHttpWith = (fetch: typeof globalThis.fetch): Layer.Layer<HttpClient.HttpClient> =>
  Layer.effect(
    HttpClient.HttpClient,
    HttpClient.HttpClient.useSync((client) =>
      HttpClient.transformResponse(client, Effect.provideService(FetchHttpClient.Fetch, fetch)),
    ),
  ).pipe(Layer.provide(FetchHttpClient.layer))

/**
 * Sends through `execute`, presenting `tls` on each request. Apply it only where a provider request is sent, so
 * downloads made through the plain executor never carry the certificate. The executor's HTTP client reads `CurrentTls`.
 */
export const withTls = (execute: Interface["execute"], tls: ClientTls | undefined): Interface["execute"] =>
  tls ? (request, middleware) => execute(request, middleware).pipe(Effect.provideService(CurrentTls, tls)) : execute

/** Sends through `execute` with `timeout` applied to the request and its response body. */
export const withTimeout = (
  execute: Interface["execute"],
  timeout: RequestTimeout | undefined,
): Interface["execute"] => {
  if (timeout === undefined) return execute
  return (request, middleware) =>
    Option.match(parseTimeouts(timeout), {
      onNone: () =>
        Effect.fail(
          new AIError({
            reason: new AIError.InvalidRequest({ message: "http.timeout is not a valid timeout" }),
          }),
        ),
      onSome: (timeouts) => execute(request, middleware).pipe(Effect.provideService(CurrentTimeout, timeouts)),
    })
}

/**
 * Per-call middleware that sends through `fetch` instead of the executor's HTTP client. Executor middleware and
 * `middleware` still wrap the call, and status classification still applies.
 */
export const withFetch = (
  fetch: typeof globalThis.fetch | undefined,
  middleware?: HttpMiddleware,
): HttpMiddleware | undefined => {
  if (fetch === undefined) return middleware
  const send = (request: HttpClientRequest.HttpClientRequest) =>
    Effect.gen(function* () {
      const evidence = yield* CurrentSenderEvidence
      const dispatch = yield* CurrentGenerationDispatch
      const context = yield* Effect.context<never>()
      const scope = evidence?.scope
      const ownsWeb = scope !== undefined
      // The terminal `fetch` boundary is after FetchHttpClient converted the body. A stale generation must be
      // rejected here, not at middleware entry, so a paused/recursive middleware cannot claim the physical send.
      const selected = (
        dispatch === undefined ? fetch : generationFetch(dispatch, context)(fetch)
      ) as typeof globalThis.fetch
      const executed = HttpClient.execute(request).pipe(
        Effect.provide(FetchHttpClient.layer),
        Effect.provideService(FetchHttpClient.Fetch, selected),
      )
      const response = yield* ownsWeb && scope !== undefined
        ? executed.pipe(Effect.provideService(Scope.Scope, scope))
        : executed
      return yield* captureSenderResponse(
        request,
        response,
        { record: (item) => evidence?.record(item) },
        ownsWeb,
        scope,
      )
    })
  return middleware === undefined ? send : (request) => middleware(request, send)
}

/**
 * Runs `effect` with fetch-based HTTP clients returning redirects instead of following them, so the caller decides
 * which headers reach each hop.
 */
export const withoutRedirects = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  Effect.contextWith((context: Context.Context<never>) =>
    effect.pipe(
      Effect.provideService(FetchHttpClient.RequestInit, {
        ...Context.getOrUndefined(context, FetchHttpClient.RequestInit),
        redirect: "manual",
      }),
    ),
  )

/** Capture the RequestInit visible to the current executor execution. */
export const currentRequestInit: Effect.Effect<RequestInit | undefined> = Effect.map(
  Effect.serviceOption(FetchHttpClient.RequestInit),
  Option.getOrUndefined,
)

/** Supply a captured RequestInit across an execution boundary without losing mandatory option merges. */
export const withRequestInit = <A, E, R>(
  effect: Effect.Effect<A, E, R>,
  init: RequestInit | undefined,
): Effect.Effect<A, E, R> => Effect.provideService(effect, FetchHttpClient.RequestInit, init ?? {})

/** Reject redirects without discarding existing transport options. */
export const rejectRedirects = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    const init = Option.getOrElse(yield* Effect.serviceOption(FetchHttpClient.RequestInit), () => ({}))
    return yield* effect.pipe(Effect.provideService(FetchHttpClient.RequestInit, { ...init, redirect: "error" }))
  })

/** Disable Bun's built-in request timeout without discarding existing transport options. */
export const withoutBunTimeout = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.gen(function* () {
    const init = Option.getOrElse(yield* Effect.serviceOption(FetchHttpClient.RequestInit), () => ({}))
    return yield* effect.pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { ...init, timeout: false } as BunFetchRequestInit),
    )
  })

/**
 * Run `fn` on every request: it sees the raw response before status classification, inside middleware already on
 * `executor`, and outside per-call and scoped ({@link withMiddleware}) middleware.
 */
export const middleware = (fn: HttpMiddleware, executor: Layer.Layer<Service> = fetchLayer): Layer.Layer<Service> =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const inner = yield* Service
      return Service.of({
        // Scoped middleware sits where per-call middleware does, inside `fn`; it is read here and cleared so the
        // executors below don't apply it again.
        execute: (request, next) =>
          Effect.gen(function* () {
            const scoped = composeMiddleware(yield* CurrentMiddleware, next)
            return yield* inner
              .execute(request, composeMiddleware(fn, scoped))
              .pipe(Effect.provideService(CurrentMiddleware, undefined))
          }),
      })
    }),
  ).pipe(Layer.provide(executor))

export * as RequestExecutor from "./executor.js"
