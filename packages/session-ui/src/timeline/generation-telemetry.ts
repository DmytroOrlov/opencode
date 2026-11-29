import type { SessionTelemetry } from "@opencode/client/promise"

export type Measurement = SessionTelemetry["data"]["measurements"][number]

const rateText = (value: Extract<Measurement, { metric: "decode-rate" }> | undefined, locale?: string) => {
  if (!value || !Number.isFinite(value.tokensPerSecond) || value.tokensPerSecond <= 0) return undefined

  const rate = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(
    value.tokensPerSecond,
  )

  return `${value.source === "estimated" || value.approximate ? "~" : ""}${rate} tok/s`
}

export function formatGenerationRate(measurement: Measurement | undefined, locale?: string) {
  return measurement?.metric === "decode-rate" ? rateText(measurement, locale) : undefined
}

export function formatLiveTelemetry(measurement: Measurement | undefined, locale?: string): string | undefined {
  if (!measurement) return undefined

  if (measurement.metric === "decode-rate") return formatGenerationRate(measurement, locale)

  if (
    !Number.isFinite(measurement.processed) ||
    !Number.isFinite(measurement.total) ||
    measurement.processed < 0 ||
    measurement.total <= 0 ||
    measurement.processed > measurement.total
  )
    return undefined

  const percent = Math.floor((measurement.processed / measurement.total) * 100)

  return `context ${percent}%`
}

export function formatThinkingTelemetry(base: string, measurement: Measurement | undefined, locale?: string) {
  const value = formatLiveTelemetry(measurement, locale)

  return value ? `${base} · ${value}` : base
}

export type DecodeMeasurement = Extract<Measurement, { metric: "decode-rate" }>

export type TimelineTelemetry = {
  attemptID: string
  attemptSequence: number
  phase: SessionTelemetry["data"]["phase"]
  measurements: readonly Measurement[]
}

type CompletedAttempt = {
  readonly id: string
  readonly error?: unknown
  readonly finish?: string
  readonly time: { readonly completed?: number }
}

/**
 * The latest successfully completed represented physical attempt. A retry reuses one AssistantMessage, so the
 * message's retained telemetry already belongs to its newest attempt. Once a newer attempt exists, an older measured
 * success is never used to fill its missing rate (FR-014/FR-015).
 */
export function latestCompletedAttempt<T extends CompletedAttempt>(messages: readonly T[]): T | undefined {
  return messages.findLast(
    (message) =>
      message.time.completed !== undefined &&
      !message.error &&
      message.finish !== "error" &&
      message.finish !== "content-filter",
  )
}

/** The final metadata rate for a turn: the latest completed attempt's own measurement, or nothing at all. */
export function selectTurnFinalGenerationRate(input: {
  messages: readonly CompletedAttempt[]
  telemetry: (assistantMessageID: string) => TimelineTelemetry | undefined
}): DecodeMeasurement | undefined {
  const attempt = latestCompletedAttempt(input.messages)

  if (!attempt) return undefined

  return selectFinalGenerationRate({
    error: false,
    completed: true,
    finish: attempt.finish,
    telemetry: input.telemetry(attempt.id),
  })
}

export function selectFinalGenerationRate(input: {
  error: boolean
  completed: boolean
  finish?: string
  telemetry?: Pick<TimelineTelemetry, "phase" | "measurements">
}): DecodeMeasurement | undefined {
  const { error, completed, finish, telemetry } = input

  if (error || !completed || finish === "error" || finish === "content-filter") return undefined

  if (telemetry?.phase !== "complete") return undefined

  return telemetry.measurements.findLast(
    (value): value is DecodeMeasurement =>
      value.metric === "decode-rate" && Number.isFinite(value.tokensPerSecond) && value.tokensPerSecond > 0,
  )
}
