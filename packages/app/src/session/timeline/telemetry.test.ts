import { expect, test } from "bun:test"
import { reduce, resetForConnectionEpoch, type State } from "./telemetry"
import type { SessionTelemetry } from "@opencode/client/promise"

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion -- fixtures use the generated string aliases; assertions, not brand identity, are under test */

const event = (overrides: Partial<SessionTelemetry["data"]> = {}): SessionTelemetry["data"] => ({
  sessionID: "ses_1" as SessionTelemetry["data"]["sessionID"],
  assistantMessageID: "msg_1" as SessionTelemetry["data"]["assistantMessageID"],
  attemptID: "evt_attempt" as SessionTelemetry["data"]["attemptID"],
  attemptSequence: 1,
  phase: "decode",
  measurements: [
    {
      metric: "decode-rate",
      tokensPerSecond: 44.2,
      source: "estimated",
      approximate: true,
    },
  ],
  ...overrides,
})

test("accepts events only from the current physical attempt for a message", () => {
  const first = event({ phase: "start", measurements: [] })

  const second = event({
    attemptID: "evt_second" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 2,
    phase: "start",
    measurements: [],
  })

  const current = reduce(reduce({}, first), second)

  const stale = reduce(
    current,
    event({
      phase: "complete",
      measurements: [{ metric: "decode-rate", tokensPerSecond: 1, source: "provider-native", approximate: false }],
    }),
  )

  expect(stale).toBe(current)
  expect((stale as State)["msg_1"]?.attemptID).toBe("evt_second")
})

test("keeps the newest attempt when older start and terminal events arrive late", () => {
  const previous = event({
    attemptID: "evt_previous" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 8,
    phase: "start",
    measurements: [],
  })

  const current = event({
    attemptID: "evt_current" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 9,
    phase: "start",
    measurements: [],
  })

  const started = reduce({}, current)
  const delayedPrevious = reduce(started, previous)

  const staleDecode = reduce(
    delayedPrevious,
    event({ attemptID: previous.attemptID, attemptSequence: previous.attemptSequence, phase: "decode" }),
  )

  const staleComplete = reduce(
    staleDecode,
    event({ attemptID: previous.attemptID, attemptSequence: previous.attemptSequence, phase: "complete" }),
  )

  const decoded = reduce(
    staleComplete,
    event({ attemptID: current.attemptID, attemptSequence: current.attemptSequence, phase: "decode" }),
  )

  const completed = reduce(
    decoded,
    event({ attemptID: current.attemptID, attemptSequence: current.attemptSequence, phase: "complete" }),
  )

  expect(delayedPrevious).toBe(started)
  expect(staleDecode).toBe(started)
  expect(staleComplete).toBe(started)
  expect(completed["msg_1"]).toMatchObject({ attemptID: current.attemptID, phase: "complete" })
})

test("a new connection epoch permits a lower sequence while same-epoch stale starts remain rejected", () => {
  const previousEpoch = event({ attemptSequence: 100, phase: "start", measurements: [] })
  let state = reduce({}, previousEpoch)

  const delayedOlder = event({
    attemptID: "evt_stale" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 99,
    phase: "start",
    measurements: [],
  })

  expect(reduce(state, delayedOlder)).toBe(state)
  state = resetForConnectionEpoch()

  const resumed = event({
    attemptID: "evt_resumed" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 1,
    phase: "start",
    measurements: [],
  })

  state = reduce(state, resumed)

  expect(state["msg_1"]).toMatchObject({ attemptID: resumed.attemptID, attemptSequence: 1, phase: "start" })
})

test("keeps completed measurements and an ordering tombstone for discarded attempts", () => {
  const started = reduce({}, event({ attemptSequence: 2, phase: "start", measurements: [] }))
  const completed = reduce(started, event({ attemptSequence: 2, phase: "complete" }))
  expect(completed["msg_1"]).toMatchObject({ phase: "complete", measurements: [{ tokensPerSecond: 44.2 }] })
  const discarded = reduce(completed, event({ attemptSequence: 2, phase: "discard", measurements: [] }))
  expect(discarded["msg_1"]).toMatchObject({ phase: "discard", attemptSequence: 2, measurements: [] })
  expect(
    reduce(
      discarded,
      event({
        attemptID: "evt_older" as SessionTelemetry["data"]["attemptID"],
        attemptSequence: 1,
        phase: "start",
        measurements: [],
      }),
    ),
  ).toBe(discarded)
})

const prefill = (processed: number, total = 100): SessionTelemetry["data"]["measurements"][number] => ({
  metric: "prefill-progress",
  processed,
  total,
  source: "provider-native",
  approximate: false,
})

const decode = (tokensPerSecond = 44.2): SessionTelemetry["data"]["measurements"][number] => ({
  metric: "decode-rate",
  tokensPerSecond,
  source: "provider-native",
  approximate: false,
})

test("preserves measurements buffered on a start snapshot", () => {
  const measurements = [prefill(37)]

  const started = reduce(
    {},
    event({
      phase: "start",
      generationState: "awaiting-output",
      measurements,
    }),
  )

  expect(started["msg_1"]).toMatchObject({
    attemptID: "evt_attempt",
    attemptSequence: 1,
    phase: "start",
    generationState: "awaiting-output",
    measurements,
  })
  expect(started["msg_1"]?.measurements).toBe(measurements)
})

test("a higher sequence replaces the entire prior attempt", () => {
  const previous = reduce(
    {},
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode()],
    }),
  )

  const next = reduce(
    previous,
    event({
      attemptID: "evt_next" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
      phase: "start",
      generationState: "awaiting-output",
      measurements: [prefill(5)],
    }),
  )

  expect(next["msg_1"]).toMatchObject({
    attemptID: "evt_next",
    attemptSequence: 2,
    phase: "start",
    generationState: "awaiting-output",
    measurements: [{ metric: "prefill-progress", processed: 5 }],
  })
  expect(next["msg_1"]?.measurements).toEqual([prefill(5)])
})

test("rejects duplicate and lower starts for the same message", () => {
  const started = reduce(
    {},
    event({ attemptSequence: 4, phase: "start", generationState: "awaiting-output", measurements: [] }),
  )

  const duplicate = event({
    attemptID: "evt_duplicate" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 4,
    phase: "start",
    generationState: "awaiting-output",
    measurements: [],
  })

  const lower = event({
    attemptID: "evt_lower" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 3,
    phase: "start",
    generationState: "awaiting-output",
    measurements: [],
  })

  expect(reduce(started, duplicate)).toBe(started)
  expect(reduce(started, lower)).toBe(started)
})

test("rejects events with a wrong attempt ID or sequence", () => {
  const started = reduce(
    {},
    event({ attemptSequence: 4, phase: "start", generationState: "awaiting-output", measurements: [] }),
  )

  const wrongID = event({
    attemptID: "evt_wrong" as SessionTelemetry["data"]["attemptID"],
    attemptSequence: 4,
    phase: "prefill",
    generationState: "awaiting-output",
    measurements: [prefill(10)],
  })

  const wrongSequence = event({
    attemptSequence: 5,
    phase: "prefill",
    generationState: "awaiting-output",
    measurements: [prefill(10)],
  })

  expect(reduce(started, wrongID)).toBe(started)
  expect(reduce(started, wrongSequence)).toBe(started)
})

test("rejects an explicit generation lifecycle regression", () => {
  const outputStarted = reduce(
    {},
    event({ phase: "decode", generationState: "output-started", measurements: [decode()] }),
  )

  const streamEnded = reduce(
    outputStarted,
    event({ phase: "decode", generationState: "stream-ended", measurements: [decode()] }),
  )

  expect(
    reduce(outputStarted, event({ phase: "prefill", generationState: "awaiting-output", measurements: [prefill(80)] })),
  ).toBe(outputStarted)
  expect(
    reduce(streamEnded, event({ phase: "decode", generationState: "output-started", measurements: [decode()] })),
  ).toBe(streamEnded)
})

test("retains the established lifecycle state when an event omits it", () => {
  const started = reduce({}, event({ phase: "start", generationState: "awaiting-output", measurements: [prefill(10)] }))
  const prefillEvent = reduce(started, event({ phase: "prefill", measurements: [prefill(50)] }))

  const outputStarted = reduce(
    prefillEvent,
    event({ phase: "decode", generationState: "output-started", measurements: [decode()] }),
  )

  const withoutState = reduce(outputStarted, event({ phase: "decode", measurements: [decode(50)] }))

  expect(prefillEvent["msg_1"]?.generationState).toBe("awaiting-output")
  expect(withoutState["msg_1"]?.generationState).toBe("output-started")
})

test("rejects nonterminal events after complete", () => {
  const completed = reduce(
    reduce({}, event({ phase: "start", generationState: "awaiting-output", measurements: [prefill(10)] })),
    event({ phase: "complete", generationState: "stream-ended", measurements: [decode()] }),
  )

  expect(
    reduce(completed, event({ phase: "prefill", generationState: "stream-ended", measurements: [prefill(90)] })),
  ).toBe(completed)
  expect(
    reduce(completed, event({ phase: "decode", generationState: "stream-ended", measurements: [decode(60)] })),
  ).toBe(completed)
})

test("does not resurrect a discarded attempt", () => {
  const discarded = reduce(
    reduce({}, event({ phase: "start", generationState: "awaiting-output", measurements: [prefill(10)] })),
    event({ phase: "discard", generationState: "awaiting-output", measurements: [decode()] }),
  )

  expect(discarded["msg_1"]).toMatchObject({
    phase: "discard",
    generationState: "awaiting-output",
    measurements: [],
  })
  expect(
    reduce(discarded, event({ phase: "complete", generationState: "stream-ended", measurements: [decode()] })),
  ).toBe(discarded)
  expect(
    reduce(discarded, event({ phase: "decode", generationState: "output-started", measurements: [decode()] })),
  ).toBe(discarded)
})

test("keeps a valid decode when a delayed prefill-only snapshot arrives", () => {
  const started = reduce({}, event({ phase: "start", generationState: "output-started", measurements: [] }))

  const accepted = reduce(
    started,
    event({ phase: "decode", generationState: "output-started", measurements: [decode(52.5)] }),
  )

  const delayed = reduce(
    accepted,
    event({ phase: "prefill", generationState: "output-started", measurements: [prefill(100)] }),
  )

  expect(delayed["msg_1"]?.phase).toBe("prefill")
  expect(delayed["msg_1"]?.measurements.findLast((value) => value.metric === "decode-rate")).toMatchObject({
    tokensPerSecond: 52.5,
  })
  expect(delayed["msg_1"]?.measurements.some((value) => value.metric === "prefill-progress")).toBe(true)
})

test("does not keep an invalid decode when a delayed prefill-only snapshot arrives", () => {
  const started = reduce({}, event({ phase: "start", generationState: "output-started", measurements: [] }))

  const accepted = reduce(
    started,
    event({ phase: "decode", generationState: "output-started", measurements: [decode(0)] }),
  )

  const delayed = reduce(
    accepted,
    event({ phase: "prefill", generationState: "output-started", measurements: [prefill(100)] }),
  )

  expect(delayed["msg_1"]?.measurements).toEqual([prefill(100)])
})
