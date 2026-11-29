import { expect, test } from "bun:test"
import type { LocationRef, OpenCodeEvent, SessionTelemetry } from "@opencode/client/promise"
import { formatThinkingTelemetry } from "@opencode/session-ui/timeline/generation-telemetry"
import { batch, createRoot, createSignal } from "solid-js"
import type { OpenCodeEventStream } from "@/runtime/server/client"
import { createTelemetryOwner, workingMeasurement } from "./telemetry"
import { gateTimelineTelemetry } from "./timeline/cache"

type TelemetryEvent = Extract<OpenCodeEvent, { type: "session.telemetry" }>

type ConnectedEvent = Extract<OpenCodeEvent, { type: "server.connected" }>

function createEvents() {
  const handlers = new Map<string, Set<(event: OpenCodeEvent) => void>>()

  const on: OpenCodeEventStream["on"] = (type, handler) => {
    const set = handlers.get(type) ?? new Set()

    // SAFETY: this test emitter mirrors the SDK event API;
    // handlers are invoked only for their own event type.
    const erased = handler as (event: OpenCodeEvent) => void

    set.add(erased)
    handlers.set(type, set)

    return () => set.delete(erased)
  }

  return {
    on,
    emit(event: OpenCodeEvent) {
      handlers.get(event.type)?.forEach((handler) => handler(event))
    },
    handlers(type: OpenCodeEvent["type"]) {
      return [...(handlers.get(type) ?? [])]
    },
    count(type: OpenCodeEvent["type"]) {
      return handlers.get(type)?.size ?? 0
    },
    counts() {
      return {
        connected: handlers.get("server.connected")?.size ?? 0,
        telemetry: handlers.get("session.telemetry")?.size ?? 0,
      }
    },
  }
}

let eventSequence = 0

const telemetry = (data: Partial<SessionTelemetry["data"]> = {}, location?: LocationRef): TelemetryEvent => {
  const event: TelemetryEvent = {
    id: `evt_${++eventSequence}`,
    created: eventSequence,
    type: "session.telemetry",
    data: {
      sessionID: "ses_a",
      assistantMessageID: "msg_a",
      attemptID: "evt_attempt_a",
      attemptSequence: 1,
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
      ...data,
    },
  }

  return location ? { ...event, location } : event
}

const connected = (): ConnectedEvent => ({
  id: `evt_${++eventSequence}`,
  type: "server.connected",
  data: {},
})

const prefill = (processed: number, total = 100): SessionTelemetry["data"]["measurements"][number] => ({
  metric: "prefill-progress",
  processed,
  total,
  source: "provider-native",
  approximate: false,
})

const decode = (tokensPerSecond: number): SessionTelemetry["data"]["measurements"][number] => ({
  metric: "decode-rate",
  tokensPerSecond,
  source: "provider-native",
  approximate: false,
})

function setupOwner(
  input: {
    sessionID?: string
    sessionKey?: string
    directory?: string
  } = {},
) {
  const events = createEvents()
  const [sessionID, setSessionID] = createSignal<string | undefined>(input.sessionID)
  const [sessionKey, setSessionKey] = createSignal(input.sessionKey ?? "key-a")
  const [directory, setDirectory] = createSignal<string | undefined>(input.directory)
  let owner!: ReturnType<typeof createTelemetryOwner>

  const dispose = createRoot((disposeRoot) => {
    owner = createTelemetryOwner({
      sessionID,
      sessionKey,
      events,
      location: directory,
    })

    return disposeRoot
  })

  return {
    owner,
    events,
    setSessionID,
    setSessionKey,
    setDirectory,
    dispose,
  }
}

test("isolates identity, rejects stale callbacks, and keeps one subscription set", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup

  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })

  events.emit(connected())

  events.emit(
    telemetry({
      phase: "start",
      generationState: "awaiting-output",
      attemptSequence: 10,
      measurements: [],
    }),
  )
  const aMeasurement = decode(41)
  events.emit(
    telemetry({
      phase: "prefill",
      generationState: "awaiting-output",
      attemptSequence: 10,
      measurements: [prefill(24)],
    }),
  )
  expect(owner.live()?.measurement).toMatchObject({ metric: "prefill-progress", processed: 24 })
  events.emit(
    telemetry({
      phase: "decode",
      generationState: "output-started",
      attemptSequence: 10,
      measurements: [aMeasurement],
    }),
  )
  expect(owner.live()?.measurement).toBe(aMeasurement)

  // SAFETY: the emitter stores the handler behind the typed SDK callback.
  const obsoleteA = events.handlers("session.telemetry")[0] as (event: OpenCodeEvent) => void

  batch(() => {
    setup.setSessionID("ses_b")
    setup.setSessionKey("key-b")
  })

  expect(owner.live()).toBeUndefined()
  expect(owner.attempt("msg_a")).toBeUndefined()
  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })

  const bMeasurement = decode(35)
  events.emit(
    telemetry({
      sessionID: "ses_b",
      assistantMessageID: "msg_b",
      attemptID: "evt_attempt_b",
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  events.emit(
    telemetry({
      sessionID: "ses_b",
      assistantMessageID: "msg_b",
      attemptID: "evt_attempt_b",
      phase: "decode",
      generationState: "output-started",
      measurements: [bMeasurement],
    }),
  )
  expect(owner.live()?.measurement).toBe(bMeasurement)

  batch(() => {
    setup.setSessionID("ses_a")
    setup.setSessionKey("key-a")
  })

  expect(owner.live()).toBeUndefined()

  const currentMeasurement = prefill(37)
  events.emit(telemetry({ attemptSequence: 5, measurements: [currentMeasurement] }))
  expect(owner.live()?.measurement).toBe(currentMeasurement)
  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })

  // A callback from the first A activation cannot write into the new A scope.
  obsoleteA(
    telemetry({
      attemptID: "evt_stale",
      attemptSequence: 50,
      phase: "start",
      generationState: "output-started",
      measurements: [decode(99)],
    }),
  )
  expect(owner.live()?.measurement).toBe(currentMeasurement)
  expect(owner.attempt("msg_a")?.attemptSequence).toBe(5)

  events.emit(
    telemetry({
      sessionID: "ses_other",
      attemptID: "evt_wrong_session",
      attemptSequence: 60,
      phase: "start",
      generationState: "output-started",
      measurements: [decode(78)],
    }),
  )
  expect(owner.live()?.measurement).toBe(currentMeasurement)

  events.emit(
    telemetry(
      {
        attemptID: "evt_wrong_directory",
        attemptSequence: 61,
        phase: "start",
        generationState: "output-started",
        measurements: [decode(79)],
      },
      { directory: "/other" },
    ),
  )
  expect(owner.live()?.measurement).toBe(currentMeasurement)
  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })

  owner.dispose()
  setup.dispose()
})

test("continues after reconnect and rejects an obsolete identity-scope callback", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup

  // Capture a callback from A's first activation, then leave and return so
  // it is genuinely obsolete before the reconnect sequence.
  // SAFETY: the emitter stores the handler behind the typed SDK callback.
  const obsoleteA = events.handlers("session.telemetry")[0] as (event: OpenCodeEvent) => void

  batch(() => {
    setup.setSessionID("ses_b")
    setup.setSessionKey("key-b")
  })
  batch(() => {
    setup.setSessionID("ses_a")
    setup.setSessionKey("key-a")
  })

  events.emit(connected())

  events.emit(
    telemetry({
      attemptID: "evt_attempt_a",
      attemptSequence: 10,
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  const measurementA = decode(44.2)
  events.emit(
    telemetry({
      attemptID: "evt_attempt_a",
      attemptSequence: 10,
      phase: "decode",
      generationState: "output-started",
      measurements: [measurementA],
    }),
  )
  expect(owner.live()?.measurement).toBe(measurementA)

  events.emit(connected())
  expect(owner.live()).toBeUndefined()
  expect(owner.attempt("msg_a")).toBeUndefined()

  const measurementB = decode(28.5)
  events.emit(
    telemetry({
      attemptID: "evt_attempt_b",
      attemptSequence: 1,
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  events.emit(
    telemetry({
      attemptID: "evt_attempt_b",
      attemptSequence: 1,
      phase: "decode",
      generationState: "output-started",
      measurements: [measurementB],
    }),
  )
  expect(owner.live()).toMatchObject({
    attemptID: "evt_attempt_b",
    attemptSequence: 1,
    measurement: measurementB,
  })

  obsoleteA(
    telemetry({
      attemptID: "evt_obsolete",
      attemptSequence: 99,
      phase: "start",
      generationState: "output-started",
      measurements: [decode(90)],
    }),
  )

  expect(owner.live()).toMatchObject({
    attemptID: "evt_attempt_b",
    attemptSequence: 1,
    measurement: measurementB,
  })
  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })

  owner.dispose()
  setup.dispose()
})

test("applies a reconnect reset and a lower-sequence start in one transport flush", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup

  events.emit(
    telemetry({
      attemptID: "evt_before_reconnect",
      attemptSequence: 20,
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  events.emit(
    telemetry({
      attemptID: "evt_before_reconnect",
      attemptSequence: 20,
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(12)],
    }),
  )
  expect(owner.live()?.attemptSequence).toBe(20)

  const resumedMeasurement = decode(33)
  batch(() => {
    events.emit(connected())
    events.emit(
      telemetry({
        attemptID: "evt_after_reconnect",
        attemptSequence: 1,
        phase: "start",
        generationState: "awaiting-output",
        measurements: [],
      }),
    )
    events.emit(
      telemetry({
        attemptID: "evt_after_reconnect",
        attemptSequence: 1,
        phase: "decode",
        generationState: "output-started",
        measurements: [resumedMeasurement],
      }),
    )
  })

  expect(owner.live()).toMatchObject({
    attemptID: "evt_after_reconnect",
    attemptSequence: 1,
    measurement: resumedMeasurement,
  })

  owner.dispose()
  setup.dispose()
})

test("gates cached telemetry without resetting the shared owner", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup
  const [active, setActive] = createSignal(true)
  const cached = gateTimelineTelemetry(owner, active)

  const measurement = prefill(37)
  events.emit(telemetry({ measurements: [measurement] }))

  expect(cached.live()).toBe(owner.live())
  expect(cached.live()?.measurement).toBe(measurement)
  expect(cached.attempt("msg_a")).toBe(owner.attempt("msg_a"))

  setActive(false)
  expect(cached.live()).toBeUndefined()
  expect(cached.attempt("msg_a")).toBeUndefined()
  expect(owner.live()?.measurement).toBe(measurement)

  setActive(true)
  expect(cached.live()?.measurement).toBe(measurement)

  setActive(false)
  const oldView = cached

  batch(() => {
    setup.setSessionID("ses_b")
    setup.setSessionKey("key-b")
  })

  events.emit(
    telemetry({
      sessionID: "ses_b",
      assistantMessageID: "msg_b",
      attemptID: "evt_attempt_b",
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  events.emit(
    telemetry({
      sessionID: "ses_b",
      assistantMessageID: "msg_b",
      attemptID: "evt_attempt_b",
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(55)],
    }),
  )

  expect(owner.live()?.measurement).toMatchObject({ tokensPerSecond: 55 })
  expect(oldView.live()).toBeUndefined()
  expect(oldView.attempt("msg_a")).toBeUndefined()
  expect(cached.live()).toBeUndefined()

  owner.dispose()
  setup.dispose()
})

test("remounting consumers preserves the measurement and creates no subscriptions", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup
  const measurement = decode(46.9)

  events.emit(
    telemetry({
      phase: "start",
      generationState: "awaiting-output",
      measurements: [],
    }),
  )
  events.emit(
    telemetry({
      phase: "decode",
      generationState: "output-started",
      measurements: [measurement],
    }),
  )

  const first = createRoot((dispose) => {
    const view = gateTimelineTelemetry(owner, () => true)
    expect(view.live()).toBe(owner.live())
    expect(view.live()?.measurement).toBe(measurement)

    return dispose
  })

  first()

  const second = createRoot((dispose) => {
    const view = gateTimelineTelemetry(owner, () => true)
    expect(view.live()?.measurement).toBe(measurement)

    return dispose
  })

  second()

  for (let index = 0; index < 50; index++) {
    const dispose = createRoot((stop) => {
      const view = gateTimelineTelemetry(owner, () => index % 2 === 0)

      if (index % 2 === 0) expect(view.live()?.measurement).toBe(measurement)
      else expect(view.live()).toBeUndefined()

      return stop
    })

    dispose()
  }

  expect(events.counts()).toEqual({ connected: 1, telemetry: 1 })
  expect(owner.live()?.measurement).toBe(measurement)
  expect(owner.attempt("msg_a")?.measurements).toEqual([measurement])

  owner.dispose()
  setup.dispose()
})

test("Working uses the selected live measurement only for its own assistant", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup

  events.emit(telemetry({ measurements: [prefill(37)] }))

  expect(workingMeasurement(owner.live(), "msg_a")).toBe(owner.live()?.measurement)
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_a"))).toBe("Working · context 37%")
  expect(workingMeasurement(owner.live(), "msg_other")).toBeUndefined()
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_other"))).toBe("Working")

  events.emit(
    telemetry({
      phase: "decode",
      generationState: "output-started",
      measurements: [],
    }),
  )
  expect(owner.live()).toBeUndefined()
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_a"))).toBe("Working")

  const nativeMeasurement = decode(46.9)
  events.emit(
    telemetry({
      phase: "decode",
      generationState: "output-started",
      measurements: [nativeMeasurement],
    }),
  )
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_a"))).toBe("Working · 46.9 tok/s")

  events.emit(
    telemetry({
      phase: "decode",
      generationState: "stream-ended",
      measurements: [nativeMeasurement],
    }),
  )
  expect(owner.live()).toBeUndefined()
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_a"))).toBe("Working")

  events.emit(
    telemetry({
      phase: "decode",
      generationState: "stream-ended",
      measurements: [decode(52.3)],
    }),
  )
  expect(owner.live()).toBeUndefined()
  expect(formatThinkingTelemetry("Working", workingMeasurement(owner.live(), "msg_a"))).toBe("Working")

  owner.dispose()
  setup.dispose()
})

test("disposal removes listeners and rejects previously captured callbacks", () => {
  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  const { events, owner } = setup

  events.emit(telemetry({ measurements: [prefill(37)] }))
  expect(owner.live()).toBeDefined()

  // SAFETY: the emitter stores the handler behind the typed SDK callback.
  const stale = events.handlers("session.telemetry")[0] as (event: OpenCodeEvent) => void

  owner.dispose()
  owner.dispose()

  expect(events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(owner.live()).toBeUndefined()
  expect(owner.attempt("msg_a")).toBeUndefined()

  stale(
    telemetry({
      attemptSequence: 100,
      phase: "start",
      generationState: "output-started",
      measurements: [decode(70)],
    }),
  )
  expect(owner.live()).toBeUndefined()
  expect(owner.attempt("msg_a")).toBeUndefined()

  batch(() => {
    setup.setSessionID("ses_b")
    setup.setSessionKey("key-b")
  })
  expect(events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(owner.live()).toBeUndefined()
  expect(owner.attempt("msg_a")).toBeUndefined()

  setup.dispose()
})

test("parent root disposal removes listeners and no session has no listeners", () => {
  const noSession = setupOwner({ sessionKey: "key-a", directory: "/repo" })

  expect(noSession.events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(noSession.owner.live()).toBeUndefined()

  noSession.setSessionID("ses_a")
  expect(noSession.events.counts()).toEqual({ connected: 1, telemetry: 1 })

  noSession.events.emit(telemetry({ measurements: [prefill(37)] }))
  expect(noSession.owner.live()).toBeDefined()

  noSession.setSessionID(undefined)
  expect(noSession.events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(noSession.owner.live()).toBeUndefined()
  expect(noSession.owner.attempt("msg_a")).toBeUndefined()

  noSession.dispose()
  expect(noSession.events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(noSession.owner.live()).toBeUndefined()

  const setup = setupOwner({ sessionID: "ses_a", sessionKey: "key-a", directory: "/repo" })
  // SAFETY: the emitter stores the handler behind the typed SDK callback.
  const stale = setup.events.handlers("session.telemetry")[0] as (event: OpenCodeEvent) => void

  setup.events.emit(telemetry({ measurements: [prefill(37)] }))
  expect(setup.owner.live()).toBeDefined()

  setup.dispose()
  expect(setup.events.counts()).toEqual({ connected: 0, telemetry: 0 })
  expect(setup.owner.live()).toBeUndefined()
  expect(setup.owner.attempt("msg_a")).toBeUndefined()

  stale(
    telemetry({
      attemptSequence: 100,
      phase: "start",
      generationState: "output-started",
      measurements: [decode(70)],
    }),
  )
  expect(setup.owner.live()).toBeUndefined()
  expect(setup.owner.attempt("msg_a")).toBeUndefined()
})
