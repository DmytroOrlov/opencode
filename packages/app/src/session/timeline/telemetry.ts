import type { SessionTelemetry } from "@opencode/client/promise"

// data-model.md AttemptTelemetryState.generationState
export type GenerationState = NonNullable<SessionTelemetry["data"]["generationState"]>

export type Measurement = SessionTelemetry["data"]["measurements"][number]

// data-model.md AttemptTelemetryState.attemptID, .attemptSequence, .phase,
// .generationState, .measurements
export type AttemptTelemetry = {
  readonly attemptID: SessionTelemetry["data"]["attemptID"]
  readonly attemptSequence: SessionTelemetry["data"]["attemptSequence"]
  readonly phase: SessionTelemetry["data"]["phase"]
  readonly generationState?: GenerationState
  readonly measurements: SessionTelemetry["data"]["measurements"]
}

export type State = Readonly<Record<string, AttemptTelemetry | undefined>>

const generationOrder: Record<GenerationState, number> = {
  "awaiting-output": 0,
  "output-started": 1,
  "stream-ended": 2,
}

export function validDecode(value: Measurement): value is Extract<Measurement, { metric: "decode-rate" }> {
  return value.metric === "decode-rate" && Number.isFinite(value.tokensPerSecond) && value.tokensPerSecond > 0
}

export function resetForConnectionEpoch(): State {
  return {}
}

export function reduce(state: State, event: SessionTelemetry["data"]): State {
  const current = state[event.assistantMessageID]

  if (event.phase === "start") {
    if (current && event.attemptSequence <= current.attemptSequence) return state

    // oxlint-disable-next-line anti-slop/no-known-value-widening -- reduce is the public State owner contract; callers consume the open attempt map.
    return {
      ...state,
      [event.assistantMessageID]: {
        attemptID: event.attemptID,
        attemptSequence: event.attemptSequence,
        phase: event.phase,
        generationState: event.generationState,
        measurements: event.measurements,
      },
    }
  }

  if (!current || current.attemptID !== event.attemptID || current.attemptSequence !== event.attemptSequence)
    return state

  // A discarded attempt is a tombstone. A completed attempt may
  // still be discarded but cannot return to a nonterminal phase.
  if (current.phase === "discard") return state

  if (current.phase === "complete" && event.phase !== "complete" && event.phase !== "discard") return state

  if (
    current.generationState !== undefined &&
    event.generationState !== undefined &&
    generationOrder[event.generationState] < generationOrder[current.generationState]
  )
    return state

  const generationState = event.generationState ?? current.generationState

  let measurements = event.phase === "discard" ? [] : event.measurements

  // The producer normally publishes cumulative snapshots. A delayed
  // prefill-only observation must not displace an already accepted
  // decode measurement belonging to this exact physical attempt.
  if (event.phase === "prefill" && !measurements.some(validDecode)) {
    const decode = current.measurements.findLast(validDecode)

    if (decode) {
      measurements = [...measurements.filter((value) => value.metric !== "decode-rate"), decode]
    }
  }

  // oxlint-disable-next-line anti-slop/no-known-value-widening -- reduce is the public State owner contract; callers consume the open attempt map.
  return {
    ...state,
    [event.assistantMessageID]: {
      attemptID: event.attemptID,
      attemptSequence: event.attemptSequence,
      phase: event.phase,
      generationState,
      measurements,
    },
  }
}

export function measurement(state: State, assistantMessageID: string, metric: string) {
  const attempt = state[assistantMessageID]

  if (!attempt) return undefined

  return attempt.measurements.find((value) => value.metric === metric)
}
