import type { Accessor } from "solid-js"
import { createComputed, createMemo, createSignal, onCleanup, untrack } from "solid-js"
import type { OpenCodeEventStream } from "@/runtime/server/client"
import {
  reduce,
  validDecode,
  type AttemptTelemetry,
  type GenerationState,
  type Measurement,
  type State,
} from "./timeline/telemetry"

// data-model.md LiveTelemetry.attemptID, .attemptSequence, .phase,
// .generationState, .measurement
export type LiveTelemetry = {
  readonly assistantMessageID: string
  readonly attemptID: AttemptTelemetry["attemptID"]
  readonly attemptSequence: number
  readonly phase: "start" | "prefill" | "decode"
  readonly generationState: GenerationState
  readonly measurement: Measurement
}

/**
 * Selects the live presentation view from the highest admitted attempt.
 *
 * data-model.md LiveTelemetry: the highest attempt sequence is selected
 * before eligibility is tested, so an older attempt can never replace a
 * newer terminal or otherwise ineligible attempt.
 */
export function selectLiveAttempt(state: State): LiveTelemetry | undefined {
  let selected: { assistantMessageID: string; attempt: AttemptTelemetry } | undefined

  for (const [assistantMessageID, attempt] of Object.entries(state)) {
    if (!attempt) continue

    if (!selected || attempt.attemptSequence > selected.attempt.attemptSequence) {
      selected = { assistantMessageID, attempt }
    }
  }

  if (!selected) return undefined

  const { assistantMessageID, attempt } = selected
  const { attemptID, attemptSequence, phase, generationState } = attempt

  if (phase === "complete" || phase === "discard") return undefined

  if (!generationState || generationState === "stream-ended") return undefined

  const decode = attempt.measurements.findLast(validDecode)

  const result = (measurement: Measurement): LiveTelemetry => ({
    assistantMessageID,
    attemptID,
    attemptSequence,
    phase,
    generationState,
    measurement,
  })

  if (decode) return result(decode)

  if (generationState === "output-started" || phase === "decode") return undefined

  const prefill = attempt.measurements.findLast(
    (value) =>
      value.metric === "prefill-progress" &&
      Number.isFinite(value.processed) &&
      Number.isFinite(value.total) &&
      value.processed >= 0 &&
      value.total > 0 &&
      value.processed <= value.total,
  )

  return prefill ? result(prefill) : undefined
}

// data-model.md TelemetryOwner.sessionID, .sessionKey, .events, .location;
// AttemptTelemetryState.generationState
export type TelemetryOwnerInput = {
  sessionID: Accessor<string | undefined>
  sessionKey: Accessor<string>
  events: Pick<OpenCodeEventStream, "on">
  location?: Accessor<string | undefined>
}

// data-model.md SessionModelTelemetry
export type SessionTelemetryAccess = {
  live: Accessor<LiveTelemetry | undefined>
  attempt: (assistantMessageID: string) => AttemptTelemetry | undefined
}

type Identity = {
  readonly sessionID: string | undefined
  readonly sessionKey: string
  readonly directory: string | undefined
}

type IdentityScope = Identity & {
  readonly token: symbol
}

type OwnerRecord = {
  readonly scope: IdentityScope | undefined
  readonly state: State
}

const sameIdentity = (scope: Identity, identity: Identity) =>
  scope.sessionID === identity.sessionID &&
  scope.sessionKey === identity.sessionKey &&
  scope.directory === identity.directory

export function createTelemetryOwner(input: TelemetryOwnerInput): SessionTelemetryAccess & { dispose: () => void } {
  const [record, setRecord] = createSignal<OwnerRecord>({
    scope: undefined,
    state: {},
  })

  let disposed = false
  let unsubscribeConnected: VoidFunction | undefined
  let unsubscribeTelemetry: VoidFunction | undefined

  const readIdentity = (): Identity => ({
    sessionID: input.sessionID(),
    sessionKey: input.sessionKey(),
    directory: input.location?.(),
  })

  const activate = (identity: Identity) => {
    if (disposed) return
    // Invalidate the previous scope's callbacks and install the new
    // identity's empty state before replacing listeners. A stale callback
    // may still be subscribed for one synchronous step; its token and
    // identity checks below reject it.
    const scope: IdentityScope = { ...identity, token: Symbol("session-telemetry-scope") }
    setRecord({ scope, state: {} })

    const connected = unsubscribeConnected
    const telemetry = unsubscribeTelemetry
    unsubscribeConnected = undefined
    unsubscribeTelemetry = undefined
    connected?.()
    telemetry?.()

    if (identity.sessionID === undefined) return

    unsubscribeConnected = input.events.on("server.connected", () => {
      untrack(() => {
        if (disposed) return
        const current = record()

        if (current.scope?.token !== scope.token) return

        if (!sameIdentity(scope, readIdentity())) return
        // The connection epoch is an ordered reset boundary. It clears the
        // current identity without invalidating the active telemetry scope,
        // so a lower process-local sequence is accepted after reconnect.
        setRecord({ scope, state: {} })
      })
    })

    unsubscribeTelemetry = input.events.on("session.telemetry", (event) => {
      untrack(() => {
        if (disposed) return
        const current = record()

        if (current.scope?.token !== scope.token) return

        if (!sameIdentity(scope, readIdentity())) return

        if (event.data.sessionID !== identity.sessionID) return

        if (
          identity.directory !== undefined &&
          event.location !== undefined &&
          event.location.directory !== identity.directory
        )
          return

        const state = reduce(current.state, event.data)

        if (state !== current.state) setRecord({ scope, state })
      })
    })
  }

  createComputed(() => {
    if (disposed) return
    const identity = readIdentity()
    const current = untrack(record)

    if (current.scope && sameIdentity(current.scope, identity)) return
    activate(identity)
  })

  const state = (): State | undefined => {
    if (disposed) return undefined
    const current = record()

    if (!current.scope || !sameIdentity(current.scope, readIdentity())) return undefined

    return current.state
  }

  const liveValue = createMemo(() => {
    const value = state()

    return value ? selectLiveAttempt(value) : undefined
  })

  const live = () => (disposed ? undefined : liveValue())

  const dispose = () => {
    if (disposed) return
    disposed = true
    // Invalidate every callback before removing its subscription, then
    // clear state so both accessors fail closed.
    setRecord({ scope: undefined, state: {} })
    const connected = unsubscribeConnected
    const telemetry = unsubscribeTelemetry
    unsubscribeConnected = undefined
    unsubscribeTelemetry = undefined
    connected?.()
    telemetry?.()
  }

  onCleanup(dispose)

  return {
    live,
    attempt: (assistantMessageID) => state()?.[assistantMessageID],
    dispose,
  }
}

// data-model.md LiveTelemetry.measurement: Working must only show the
// selected live measurement when it belongs to its own active assistant.
export function workingMeasurement(
  live: LiveTelemetry | undefined,
  assistantMessageID: string | undefined,
): Measurement | undefined {
  return live?.assistantMessageID === assistantMessageID ? live?.measurement : undefined
}
