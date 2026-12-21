import { Cause, Clock, Context, Effect, Exit, Pull, type Scope } from "effect"
import type { HttpClientError, HttpClientResponse } from "effect/http"
import type { AIError } from "../schema/errors.js"

export type TerminalOutcome = "completed" | "timeout" | "abort" | "consumer_cancel" | "other_error"

export type ReadDeadlineSource = "fixed_default" | "explicit" | "disabled" | "adaptive_initial" | "adaptive_calibrated"

export type TimeoutSource = "read_idle" | "whole_request"

export interface ReadDeadline {
  readonly source: ReadDeadlineSource
  readonly milliseconds?: number
  readonly basisWaitMs?: number
}

export interface SseTransportSummary {
  readonly terminalOutcome: TerminalOutcome
  readonly responseHeaderWaitMs: number
  readonly sseStreamDurationMs: number
  readonly firstReadWaitMs?: number
  readonly maxSuccessfulReadWaitMs?: number
  readonly successfulReadCount: number
  readonly chunkCount: number
  readonly splashAdaptiveSseTimeoutEligible: boolean
  readonly adaptiveSampleCount: number
  readonly readDeadlineSource?: ReadDeadlineSource
  readonly readDeadlineMs?: number
  readonly adaptiveBasisWaitMs?: number
  readonly timeoutReadWaitMs?: number
  readonly timeoutSource?: TimeoutSource
}

export type SseDiagnosticSink = (summary: SseTransportSummary) => Effect.Effect<unknown, unknown>

/** Internal observational seam; not a new request option or telemetry event. */
export const CurrentSseDiagnosticSink = Context.Reference<SseDiagnosticSink>("@opencode/AI/CurrentSseDiagnosticSink", {
  defaultValue: () => (summary) => Effect.logDebug("provider SSE transport summary", summary),
})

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

/** Request-level cancellation evidence, never inferred from a byte-pull interruption. */
export const CurrentSseRequest = Context.Reference<{
  readonly signal?: AbortSignal
  readonly consumerReturned?: () => boolean
}>("@opencode/AI/CurrentSseRequest", {
  defaultValue: () => ({}),
})

export interface SenderEvidence {
  readonly requestUrl: string
  readonly responseUrl: string
  /** The terminal response object, used to prove the selected response belongs to this sender. */
  readonly response?: HttpClientResponse.HttpClientResponse
}

export interface SenderEvidenceRecorder {
  /** The terminal sender owns the actual Web response body through this transport scope. */
  readonly scope?: Scope.Scope
  record(evidence: SenderEvidence): void
}

const responseProvenance = new WeakMap<object, object>()

/**
 * Marks a response as an attributable wrapper of the actual terminal sender response. Used by the Core response-hook
 * bridge, which reconstructs the response around the same body.
 */
export const preserveResponseProvenance = <A extends object>(source: object, response: A): A => {
  responseProvenance.set(response, responseProvenance.get(source) ?? source)
  return response
}

const terminalResponse = (response: object) => responseProvenance.get(response) ?? response

/**
 * Request-local terminal-sender evidence. The executor installs a fresh recorder around its actual sender, so
 * middleware cannot substitute an unrelated request or response, and nested executor calls clear it.
 */
export const CurrentSenderEvidence = Context.Reference<SenderEvidenceRecorder | undefined>(
  "@opencode/AI/RequestExecutor/CurrentSenderEvidence",
  { defaultValue: () => undefined },
)

export interface SseObservation {
  beginRead(started: number, deadline: ReadDeadline): void
  finishRead(exit: Exit.Exit<readonly Uint8Array[], unknown>): void
  timeoutError(error: HttpClientError.HttpClientError, source: TimeoutSource): HttpClientError.HttpClientError
  observeFailure(error: AIError): AIError
  readonly complete: Effect.Effect<void>
  classify(exit: Exit.Exit<unknown, unknown>, request: SseRequestEvidence): SseTransportSummary | undefined
  sampleCount(count: number): void
}

export interface SseRequestEvidence {
  readonly signal?: AbortSignal
  readonly consumerReturned?: () => boolean
}

interface LocalTimeout {
  readonly source: TimeoutSource
  readonly observedAt: number
  readonly readWaitMs?: number
}

const elapsedMs = (started: number, ended: number) => Math.max(0, ended - started)

const timeoutCause = (error: HttpClientError.HttpClientError): Cause.TimeoutError | undefined => {
  if (error.reason._tag !== "DecodeError") return undefined
  return Cause.isTimeoutError(error.reason.cause) ? error.reason.cause : undefined
}

export const makeSseObservation = (
  clock: Clock.Clock,
  started: number,
  established: number,
  adaptive: boolean,
): SseObservation => {
  const now = () => clock.currentTimeMillisUnsafe()

  let firstReadWaitMs: number | undefined
  let maxSuccessfulReadWaitMs: number | undefined
  let successfulReadCount = 0
  let chunkCount = 0
  let adaptiveSampleCount = 0

  let activeReadStarted: number | undefined
  let interruptedRead: { readonly observedAt: number; readonly readWaitMs: number } | undefined
  let selected: ReadDeadline | undefined
  let eofAt: number | undefined
  let completedAt: number | undefined
  let classified = false

  let winningTimeout: LocalTimeout | undefined
  const localTimeouts = new Map<unknown, LocalTimeout>()

  const beginRead = (readStarted: number, deadline: ReadDeadline) => {
    activeReadStarted = readStarted
    interruptedRead = undefined
    selected = deadline
  }

  const finishRead = (exit: Exit.Exit<readonly Uint8Array[], unknown>) => {
    if (activeReadStarted === undefined) return

    const ended = now()
    const wait = elapsedMs(activeReadStarted, ended)

    firstReadWaitMs ??= wait
    activeReadStarted = undefined

    // Pending-pull interruption records the end of that read, not the terminal outcome of the owning request.
    // Preserve its timing before potentially delayed reader cleanup.
    if (Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)) {
      interruptedRead = { observedAt: ended, readWaitMs: wait }
      return
    }

    const eof = Exit.isFailure(exit) && Pull.isDoneCause(exit.cause)
    if (!Exit.isSuccess(exit) && !eof) return

    successfulReadCount++
    maxSuccessfulReadWaitMs = maxSuccessfulReadWaitMs === undefined ? wait : Math.max(maxSuccessfulReadWaitMs, wait)

    if (Exit.isSuccess(exit)) {
      chunkCount += exit.value.length
    } else {
      eofAt ??= ended
    }
  }

  const timeoutError = (error: HttpClientError.HttpClientError, source: TimeoutSource) => {
    // Fixed Stream.timeoutOrElse constructs its fallback error after closing the interrupted source scope. Use the
    // observed interrupted-read boundary, not cleanup latency.
    const interrupted = source === "read_idle" ? interruptedRead : undefined
    const observedAt = interrupted?.observedAt ?? now()

    const local = {
      source,
      observedAt,
      readWaitMs:
        interrupted?.readWaitMs ??
        (activeReadStarted === undefined ? undefined : elapsedMs(activeReadStarted, observedAt)),
    }
    localTimeouts.set(error, local)
    const cause = timeoutCause(error)
    if (cause !== undefined) localTimeouts.set(cause, local)
    return error
  }

  const observeFailure = (error: AIError) => {
    // A timer that fires but loses the stream race is not the winning timeout. Match the actual propagated error
    // identity, or the exact preserved root cause when an HTTP hook re-wrapped it.
    if (winningTimeout !== undefined) return error
    const cause = "cause" in error.reason ? error.reason.cause : undefined
    winningTimeout = localTimeouts.get(error) ?? (cause === undefined ? undefined : localTimeouts.get(cause))
    return error
  }

  const complete = Effect.sync(() => {
    completedAt ??= now()
  })

  const classify = (
    exit: Exit.Exit<unknown, unknown>,
    request: SseRequestEvidence,
  ): SseTransportSummary | undefined => {
    if (classified) return undefined
    classified = true

    const classifiedAt = now()
    const failure = Exit.isFailure(exit)
    const returned = request.consumerReturned?.() === true

    let outcome: TerminalOutcome
    if (request.signal?.aborted === true) {
      outcome = "abort"
    } else if (winningTimeout !== undefined) {
      outcome = "timeout"
    } else if (failure && Cause.hasInterrupts(exit.cause) && !returned) {
      outcome = "abort"
    } else if (failure && !Cause.hasInterruptsOnly(exit.cause)) {
      outcome = "other_error"
    } else if (completedAt !== undefined || eofAt !== undefined) {
      outcome = "completed"
    } else {
      outcome = "consumer_cancel"
    }

    const terminalAt =
      outcome === "timeout"
        ? winningTimeout!.observedAt
        : outcome === "completed"
          ? (completedAt ?? eofAt ?? classifiedAt)
          : classifiedAt

    const firstWait =
      firstReadWaitMs ?? (activeReadStarted === undefined ? undefined : elapsedMs(activeReadStarted, terminalAt))

    return Object.freeze({
      terminalOutcome: outcome,
      responseHeaderWaitMs: elapsedMs(started, established),
      sseStreamDurationMs: elapsedMs(established, terminalAt),
      firstReadWaitMs: firstWait,
      maxSuccessfulReadWaitMs,
      successfulReadCount,
      chunkCount,
      splashAdaptiveSseTimeoutEligible: adaptive,
      adaptiveSampleCount,
      readDeadlineSource: selected?.source,
      readDeadlineMs: selected?.milliseconds,
      adaptiveBasisWaitMs: selected?.basisWaitMs,
      timeoutReadWaitMs: winningTimeout?.readWaitMs,
      timeoutSource: winningTimeout?.source,
    })
  }

  return {
    beginRead,
    finishRead,
    timeoutError,
    observeFailure,
    complete,
    classify,
    sampleCount: (count) => {
      adaptiveSampleCount = count
    },
  }
}

export interface SsePolicy {
  readonly adaptive: boolean
  readonly endpoint: string | undefined
  /** The request explicitly set a chunk timeout, so adaptive timing and fixed-default classification do not apply. */
  readonly chunkExplicit?: boolean
  establish(observation: SseObservation): void
  observation(): SseObservation | undefined
}

/** Request-local SSE policy supplied by the HTTP transport only for its selected SSE framing. */
export const makeSsePolicy = (input: {
  readonly adaptive: boolean
  readonly endpoint?: string
  readonly chunkExplicit?: boolean
}): SsePolicy => {
  let observation: SseObservation | undefined
  return {
    adaptive: input.adaptive,
    endpoint: input.endpoint,
    chunkExplicit: input.chunkExplicit,
    establish: (value) => {
      observation = value
    },
    observation: () => observation,
  }
}

export const CurrentSsePolicy = Context.Reference<SsePolicy | undefined>(
  "@opencode/AI/RequestExecutor/CurrentSsePolicy",
  { defaultValue: () => undefined },
)

/** Adaptive calibration only applies when the actual request URL shares the configured endpoint's loopback origin. */
export const sameLoopbackOrigin = (configured: string | undefined, actual: string) => {
  if (configured === undefined) return false
  try {
    const expected = new URL(configured)
    const request = new URL(actual)
    return (
      (expected.protocol === "http:" || expected.protocol === "https:") &&
      expected.origin === request.origin &&
      loopback(expected.hostname) &&
      loopback(request.hostname)
    )
  } catch {
    return false
  }
}

const loopback = (hostname: string) =>
  hostname === "localhost" ||
  hostname.endsWith(".localhost") ||
  hostname === "::1" ||
  hostname === "[::1]" ||
  (hostname.startsWith("127.") &&
    hostname.split(".").length === 4 &&
    hostname.split(".").every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255))

export const adaptiveTimeout = (samples: readonly number[]) =>
  Math.min(300_000, Math.max(30_000, adaptiveBasis(samples) * 10))

export const adaptiveBasis = (samples: readonly number[]) => {
  const ordered = [...samples].sort((left, right) => left - right)
  return ordered.at(-2) ?? 0
}

/**
 * Proves the request, the actual terminal sender and the selected response share the configured loopback origin.
 * Empty or unattributable sender evidence falls back to the ordinary fixed policy instead of calibrating.
 */
export const senderOriginProven = (input: {
  readonly endpoint: string | undefined
  readonly evidence: readonly SenderEvidence[]
  readonly responseUrl: string
  readonly responseRequestUrl: string
}) => {
  if (input.evidence.length !== 1) return false
  const sender = input.evidence[0]!
  if (sender.requestUrl.length === 0 || sender.responseUrl.length === 0) return false
  if (!sameLoopbackOrigin(input.endpoint, sender.requestUrl)) return false
  if (!sameLoopbackOrigin(input.endpoint, sender.responseUrl)) return false
  // A hook-reconstructed response can lose its final URL, so only the sender's resolved URL is mandatory. Any URL
  // the selected response does expose must still agree with the configured loopback origin.
  if (input.responseUrl.length > 0 && !sameLoopbackOrigin(input.endpoint, input.responseUrl)) return false
  return sameLoopbackOrigin(input.endpoint, input.responseRequestUrl)
}

/** Proves the selected response is the recorded terminal response, or an explicitly attributable wrapper of it. */
export const senderResponseProven = (input: {
  readonly evidence: readonly SenderEvidence[]
  readonly response: HttpClientResponse.HttpClientResponse
}) => {
  if (input.evidence.length !== 1) return false
  const sender = input.evidence[0]!
  if (sender.response === undefined) return false
  return terminalResponse(input.response) === sender.response
}
