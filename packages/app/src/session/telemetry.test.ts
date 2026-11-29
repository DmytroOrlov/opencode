import { expect, test } from "bun:test"
import type { SessionTelemetry } from "@opencode/client/promise"
import { reduce, type State } from "./timeline/telemetry"
import { selectLiveAttempt } from "./telemetry"

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion -- fixtures use the generated string aliases; assertions, not brand identity, are under test */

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

const event = (overrides: Partial<SessionTelemetry["data"]> = {}): SessionTelemetry["data"] => ({
  sessionID: "ses_1" as SessionTelemetry["data"]["sessionID"],
  assistantMessageID: "msg_1" as SessionTelemetry["data"]["assistantMessageID"],
  attemptID: "evt_attempt" as SessionTelemetry["data"]["attemptID"],
  attemptSequence: 1,
  phase: "decode",
  measurements: [decode(44.2)],
  ...overrides,
})

const start = (overrides: Partial<SessionTelemetry["data"]> = {}) =>
  event({
    phase: "start",
    generationState: "awaiting-output",
    measurements: [],
    ...overrides,
  })

const apply = (state: State, ...events: SessionTelemetry["data"][]) => events.reduce(reduce, state)

test("selects a prefill snapshot before any AssistantMessage history exists", () => {
  const measurement = prefill(37)

  const state = apply(
    {},
    start(),
    event({
      phase: "prefill",
      generationState: "awaiting-output",
      measurements: [measurement],
    }),
  )

  expect(selectLiveAttempt(state)).toMatchObject({
    assistantMessageID: "msg_1",
    attemptID: "evt_attempt",
    attemptSequence: 1,
    phase: "prefill",
    generationState: "awaiting-output",
    measurement,
  })
})

test("honors measurements buffered on a start snapshot", () => {
  const measurement = prefill(37)
  const state = apply({}, start({ measurements: [measurement] }))

  expect(selectLiveAttempt(state)).toMatchObject({
    assistantMessageID: "msg_1",
    attemptID: "evt_attempt",
    attemptSequence: 1,
    phase: "start",
    generationState: "awaiting-output",
    measurement,
  })
})

test.each([
  { processed: 0, total: 100, percent: 0 },
  { processed: 37, total: 100, percent: 37 },
  { processed: 100, total: 100, percent: 100 },
])("keeps prefill progress at $percent% while awaiting output", ({ processed, total }) => {
  const measurement = prefill(processed, total)

  const state = apply(
    {},
    start(),
    event({
      phase: "prefill",
      generationState: "awaiting-output",
      measurements: [measurement],
    }),
  )

  expect(selectLiveAttempt(state)?.measurement).toBe(measurement)
})

test.each([
  { name: "negative processed", value: prefill(-1) },
  { name: "nonfinite processed", value: prefill(Number.NaN) },
  { name: "zero total", value: prefill(0, 0) },
  { name: "processed beyond total", value: prefill(101) },
])("omits an invalid prefill measurement: $name", ({ value }) => {
  const state = apply(
    {},
    start(),
    event({
      phase: "prefill",
      generationState: "awaiting-output",
      measurements: [value],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test.each([
  { name: "zero", tokensPerSecond: 0 },
  { name: "negative", tokensPerSecond: -1 },
  { name: "nonfinite", tokensPerSecond: Number.POSITIVE_INFINITY },
])("omits an invalid decode measurement: $name", ({ tokensPerSecond }) => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(tokensPerSecond)],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("prefers a valid decode when one snapshot carries both measurements", () => {
  const decodeMeasurement = decode(51.5)

  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [prefill(100), decodeMeasurement],
    }),
  )

  expect(selectLiveAttempt(state)?.measurement).toBe(decodeMeasurement)
})

test("a delayed prefill after an accepted decode keeps the decode authoritative", () => {
  const decodeMeasurement = decode(48.25)

  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decodeMeasurement],
    }),
    event({
      phase: "prefill",
      generationState: "output-started",
      measurements: [prefill(100)],
    }),
  )

  expect(selectLiveAttempt(state)?.measurement).toBe(decodeMeasurement)
})

test("never exposes prefill during the output-start gap", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [prefill(100)],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("a boundary-only decode snapshot without a valid rate is the output-start gap", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("a same-message retry switches to the newer attempt", () => {
  const state = apply(
    {},
    start({ measurements: [prefill(20)] }),
    start({
      attemptID: "evt_retry" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
    }),
    event({
      attemptID: "evt_retry" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(30)],
    }),
  )

  expect(selectLiveAttempt(state)).toMatchObject({
    attemptID: "evt_retry",
    attemptSequence: 2,
    measurement: { metric: "decode-rate", tokensPerSecond: 30 },
  })
})

test("a newer attempt elsewhere with no measurement blocks older fallback", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    start({
      assistantMessageID: "msg_2" as SessionTelemetry["data"]["assistantMessageID"],
      attemptID: "evt_new" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("stream end suppresses live telemetry before settlement", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    event({
      phase: "decode",
      generationState: "stream-ended",
      measurements: [decode(44.2)],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("a late native decode after stream end does not resurrect live telemetry", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "stream-ended",
      measurements: [decode(12)],
    }),
    event({
      phase: "decode",
      generationState: "stream-ended",
      measurements: [{ ...decode(46.9), source: "provider-native", approximate: false }],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("complete retains its measurement for lookup but has no live value", () => {
  const completedMeasurement = decode(46.9)

  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [completedMeasurement],
    }),
    event({
      phase: "complete",
      generationState: "stream-ended",
      measurements: [completedMeasurement],
    }),
  )

  expect(state["msg_1"]?.measurements).toEqual([completedMeasurement])
  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("discard clears measurements and has no live value", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    event({
      phase: "discard",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
  )

  expect(state["msg_1"]?.measurements).toEqual([])
  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("missing generation state fails closed", () => {
  const state = apply({}, start({ generationState: undefined, measurements: [prefill(37)] }))

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("a new attempt never inherits a previous attempt's lifecycle state", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    start({
      attemptID: "evt_next" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
      generationState: undefined,
      measurements: [prefill(10)],
    }),
  )

  expect(state["msg_1"]?.generationState).toBeUndefined()
  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("never falls back to an older attempt when the newest is terminal", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    start({
      assistantMessageID: "msg_2" as SessionTelemetry["data"]["assistantMessageID"],
      attemptID: "evt_newer" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
    }),
    event({
      assistantMessageID: "msg_2" as SessionTelemetry["data"]["assistantMessageID"],
      attemptID: "evt_newer" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
      phase: "complete",
      generationState: "stream-ended",
      measurements: [decode(50)],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})

test("never falls back to an older attempt when the newest lacks lifecycle state", () => {
  const state = apply(
    {},
    start({ generationState: "output-started" }),
    event({
      phase: "decode",
      generationState: "output-started",
      measurements: [decode(44.2)],
    }),
    start({
      assistantMessageID: "msg_2" as SessionTelemetry["data"]["assistantMessageID"],
      attemptID: "evt_newer" as SessionTelemetry["data"]["attemptID"],
      attemptSequence: 2,
      generationState: undefined,
      measurements: [prefill(50)],
    }),
  )

  expect(selectLiveAttempt(state)).toBeUndefined()
})
