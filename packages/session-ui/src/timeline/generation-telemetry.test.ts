import { expect, test } from "bun:test"
import {
  formatGenerationRate,
  formatLiveTelemetry,
  formatThinkingTelemetry,
  selectFinalGenerationRate,
  type DecodeMeasurement,
  type Measurement,
  type TimelineTelemetry,
} from "./generation-telemetry"

const prefill = (processed: number, total = 100): Measurement => ({
  metric: "prefill-progress",
  processed,
  total,
  source: "provider-native",
  approximate: false,
})

const decode = (
  tokensPerSecond: number,
  source: "provider-native" | "estimated" = "provider-native",
  approximate = false,
): DecodeMeasurement => ({
  metric: "decode-rate",
  tokensPerSecond,
  source,
  approximate,
})

test("shows active prefill and decode progress while preserving estimated provenance", () => {
  const prefill: Measurement = {
    metric: "prefill-progress",
    processed: 379,
    total: 1000,
    source: "provider-native",
    approximate: false,
  }

  const estimate: Measurement = {
    metric: "decode-rate",
    tokensPerSecond: 21.84,
    source: "estimated",
    approximate: true,
  }

  const native: Measurement = {
    metric: "decode-rate",
    tokensPerSecond: 21.84,
    source: "provider-native",
    approximate: false,
  }

  expect(formatThinkingTelemetry("Working", prefill)).toBe("Working · context 37%")
  expect(formatThinkingTelemetry("Working", estimate)).toBe("Working · ~21.8 tok/s")
  expect(formatThinkingTelemetry("Working", native)).toBe("Working · 21.8 tok/s")
})

test("formats live prefill progress and omits invalid observations", () => {
  expect(formatLiveTelemetry(prefill(0))).toBe("context 0%")
  expect(formatLiveTelemetry(prefill(37))).toBe("context 37%")
  expect(formatLiveTelemetry(prefill(100))).toBe("context 100%")
  expect(formatLiveTelemetry(undefined)).toBeUndefined()
  expect(formatThinkingTelemetry("Working", undefined)).toBe("Working")

  for (const value of [
    prefill(-1),
    prefill(Number.NaN),
    prefill(Number.NEGATIVE_INFINITY),
    prefill(0, 0),
    prefill(101),
  ]) {
    expect(formatLiveTelemetry(value)).toBeUndefined()
    expect(formatThinkingTelemetry("Working", value)).toBe("Working")
  }
})

test("formats live decode provenance and rejects invalid rates", () => {
  expect(formatLiveTelemetry(decode(46.9))).toBe("46.9 tok/s")
  expect(formatLiveTelemetry(decode(46.9, "estimated", true))).toBe("~46.9 tok/s")
  expect(formatLiveTelemetry(decode(46.9, "provider-native", true))).toBe("~46.9 tok/s")
  expect(formatLiveTelemetry(decode(1234.56, "estimated", true), "de-DE")).toBe("~1.234,6 tok/s")

  for (const value of [decode(0), decode(-1), decode(Number.NaN), decode(Number.POSITIVE_INFINITY)]) {
    expect(formatLiveTelemetry(value)).toBeUndefined()
  }
})

test("keeps working and standalone live values in agreement", () => {
  for (const measurement of [
    prefill(0),
    prefill(37),
    prefill(100),
    decode(46.9),
    decode(46.9, "estimated", true),
    decode(46.9, "provider-native", true),
    decode(1234.56, "estimated", true),
  ]) {
    const standalone = formatLiveTelemetry(measurement, "de-DE")

    expect(standalone).toBeDefined()
    expect(formatThinkingTelemetry("Working", measurement, "de-DE")).toBe(`Working · ${standalone}`)
  }
})

test("renders only a finite positive completed decode rate", () => {
  expect(
    formatGenerationRate(
      {
        metric: "decode-rate",
        tokensPerSecond: 1234.56,
        source: "estimated",
        approximate: true,
      },
      "de-DE",
    ),
  ).toBe("~1.234,6 tok/s")
  expect(
    formatGenerationRate({
      metric: "decode-rate",
      tokensPerSecond: 38.5,
      source: "provider-native",
      approximate: false,
    }),
  ).toBe("38.5 tok/s")
  expect(
    formatGenerationRate({
      metric: "decode-rate",
      tokensPerSecond: Number.POSITIVE_INFINITY,
      source: "provider-native",
      approximate: false,
    }),
  ).toBeUndefined()
  expect(
    formatGenerationRate({
      metric: "prefill-progress",
      processed: 1,
      total: 10,
      source: "provider-native",
      approximate: false,
    }),
  ).toBeUndefined()
})

const completed = (
  options: {
    attemptID?: string
    attemptSequence?: number
    measurements?: Measurement[]
    phase?: TimelineTelemetry["phase"]
  } = {},
): TimelineTelemetry => ({
  attemptID: options.attemptID ?? "evt_attempt",
  attemptSequence: options.attemptSequence ?? 1,
  phase: options.phase ?? "complete",
  measurements: options.measurements ?? [decode(46.9)],
})

const finalRate = (
  options: {
    error?: boolean
    completed?: boolean
    finish?: string
    telemetry?: TimelineTelemetry
  } = {},
) =>
  selectFinalGenerationRate({
    error: options.error ?? false,
    completed: options.completed ?? true,
    finish: options.finish,
    telemetry: options.telemetry,
  })

test("selects a completed owning message's native final rate", () => {
  expect(finalRate({ telemetry: completed() })).toEqual(decode(46.9))
})

test("retains estimated and approximate-native provenance", () => {
  const estimate = decode(46.9, "estimated", true)
  const approximateNative = decode(46.9, "provider-native", true)

  expect(finalRate({ telemetry: completed({ measurements: [estimate] }) })).toBe(estimate)
  expect(finalRate({ telemetry: completed({ measurements: [approximateNative] }) })).toBe(approximateNative)
  expect(formatGenerationRate(estimate)).toBe("~46.9 tok/s")
  expect(formatGenerationRate(approximateNative)).toBe("~46.9 tok/s")
})

test("omits explicit failure, discard, missing completion, and non-complete telemetry", () => {
  const cases = [
    finalRate({ error: true, telemetry: completed() }),
    finalRate({ finish: "error", telemetry: completed() }),
    finalRate({ finish: "content-filter", telemetry: completed() }),
    finalRate({ telemetry: completed({ phase: "start" }) }),
    finalRate({ telemetry: completed({ phase: "prefill" }) }),
    finalRate({ telemetry: completed({ phase: "decode" }) }),
    finalRate({ telemetry: completed({ phase: "discard" }) }),
    finalRate({ completed: false, telemetry: completed() }),
    finalRate({ telemetry: undefined }),
  ]

  for (const value of cases) expect(value).toBeUndefined()
})

test("keeps legacy completed telemetry usable without generation state", () => {
  const legacy: TimelineTelemetry = {
    attemptID: "evt_legacy",
    attemptSequence: 1,
    phase: "complete",
    measurements: [decode(48)],
  }

  expect(finalRate({ telemetry: legacy })).toEqual(decode(48))
})

test("accepts missing finish when the other success requirements hold", () => {
  expect(finalRate({ finish: undefined, telemetry: completed() })).toEqual(decode(46.9))

  for (const finish of ["tool-calls", "length", "unknown"]) {
    expect(finalRate({ finish, telemetry: completed() })).toEqual(decode(46.9))
  }
})

test("omits missing, invalid, and prefill-only measurements but keeps the last valid decode", () => {
  for (const measurements of [
    [],
    [prefill(91)],
    [decode(0)],
    [decode(-1)],
    [decode(Number.NaN)],
    [decode(Number.POSITIVE_INFINITY)],
    [decode(0), prefill(100)],
  ]) {
    expect(finalRate({ telemetry: completed({ measurements }) })).toBeUndefined()
  }

  expect(
    finalRate({
      telemetry: completed({
        measurements: [decode(40), prefill(100), decode(47.5), decode(0)],
      }),
    }),
  ).toEqual(decode(47.5))
})
