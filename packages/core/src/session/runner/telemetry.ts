import type { StreamEvent } from "@opencode/ai"
import type { SessionEvent } from "../event.js"

export type Observation =
  | { readonly phase: "prefill"; readonly processed: number; readonly total: number }
  | { readonly phase: "decode"; readonly tokensPerSecond: number }

export interface Fallback {
  readonly push: (event: StreamEvent) => void
  readonly finalize: () => void
  readonly discard: () => void
}

/** A broken observer must not fail the physical request or prevent the next cleanup. */
export function tryTelemetry<T>(observe: () => T): T | undefined {
  try {
    return observe()
  } catch {
    return undefined
  }
}

/** Finalizes successful observations before abort can discard their pending terminal sample. */
export function closeTelemetry(input: {
  readonly completed: boolean
  readonly finalize: () => void
  readonly discard: () => void
  readonly abort: () => void
}) {
  tryTelemetry(input.completed ? input.finalize : input.discard)
  tryTelemetry(input.abort)
}

type Snapshot = SessionEvent.Telemetry["data"]

/** Each attempt sends cumulative snapshots in order, off the inference path. */
export function createTelemetryPublisher(send: (snapshot: Snapshot) => Promise<unknown>) {
  // Keep the in-flight event, one snapshot per remaining generation state, and the terminal event.
  // States only advance. A slow listener cannot turn a long decode into a replay queue.
  const pending: Snapshot[] = []
  const drain = async () => {
    while (pending.length) {
      try {
        await send(pending[0]!)
      } catch {
        // On a failed or expired delivery, skip directly to the newest available snapshot.
        if (pending.length > 2) pending.splice(1, pending.length - 2)
      }
      pending.shift()
    }
  }
  return (snapshot: Snapshot) => {
    if (snapshot.phase === "discard") pending.splice(1)
    if (
      pending.length > 1 &&
      (snapshot.phase === "prefill" || snapshot.phase === "decode") &&
      pending.at(-1)?.generationState === snapshot.generationState
    )
      pending.pop()
    pending.push(snapshot)
    if (pending.length === 1) queueMicrotask(() => void drain())
  }
}

const DECODE_THROTTLE_MS = 250
const MIN_INTERVAL_MS = 50

const isOutputStart = (event: StreamEvent) =>
  event.type === "text-start" || event.type === "reasoning-start" || event.type === "tool-input-start"

const isOutputDelta = (event: StreamEvent) =>
  event.type === "text-delta" || event.type === "reasoning-delta" || event.type === "tool-input-delta"

const usableTokens = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined

const estimatedTokens = (characters: number) => Math.max(0, characters / 4)

/** Estimates decode rate from active output intervals, excluding TTFT and tool waits. */
export function createFallback(input: {
  readonly observe: (observation: Observation) => void
  readonly suppressed: () => boolean
  readonly now?: () => number
  readonly throttleMs?: number
}): Fallback {
  const now = input.now ?? Date.now
  const throttleMs = input.throttleMs ?? DECODE_THROTTLE_MS
  let intervalMs = 0
  let intervalStart: number | undefined
  let characters = 0
  let lastPublishAt = 0
  let closed = false

  const closeInterval = (at: number) => {
    if (intervalStart === undefined) return
    intervalMs += Math.max(0, at - intervalStart)
    intervalStart = undefined
  }

  const emit = (at: number, throttled: boolean, outputTokens?: number) => {
    if (input.suppressed() || (throttled && at - lastPublishAt < throttleMs)) return
    const openMs = intervalStart === undefined ? 0 : Math.max(0, at - intervalStart)
    const duration = intervalMs + openMs
    if (duration < MIN_INTERVAL_MS) return
    // Finish usage covers the entire attempt, including the text estimated live.
    const tokens = usableTokens(outputTokens) ?? estimatedTokens(characters)
    if (!(tokens > 0)) return
    lastPublishAt = at
    input.observe({ phase: "decode", tokensPerSecond: (tokens / duration) * 1000 })
  }

  const finish = (outputTokens?: number) => {
    if (closed) return
    closed = true
    try {
      emit(now(), false, outputTokens)
    } catch {
      // Cleanup and clock errors remain observational.
    }
  }

  return {
    push: (event) => {
      if (closed) return
      try {
        if (isOutputStart(event)) {
          if (intervalStart === undefined) intervalStart = now()
          return
        }
        if (isOutputDelta(event)) {
          const at = now()
          if (intervalStart === undefined) intervalStart = at
          characters += event.text.length
          emit(at, true)
          return
        }
        if (event.type === "tool-call") {
          closeInterval(now())
          return
        }
        if (event.type === "finish") finish(event.usage?.outputTokens)
      } catch {
        // Malformed or unavailable telemetry cannot change inference.
      }
    },
    finalize: () => finish(),
    discard: () => {
      closed = true
      intervalStart = undefined
    },
  }
}
