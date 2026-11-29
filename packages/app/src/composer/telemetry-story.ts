import type { SessionTelemetry } from "@opencode/client/promise"
import type { Accessor } from "solid-js"
import { selectLiveAttempt, type LiveTelemetry } from "@/session/telemetry"
import { reduce, type State } from "@/session/timeline/telemetry"

/**
 * Story-only deterministic snapshots for the live composer slot. These are
 * production-shaped session.telemetry data objects driven through the real
 * reducer and `selectLiveAttempt`. They deliberately do not model transport
 * subscription, reconnect, or publication cadence; those owners are covered by
 * `packages/app/src/session/telemetry-owner.test.ts` and the S2 evidence.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion -- story fixtures use the generated string aliases; assertions, not brand identity, are under test */

type StoryMeasurement = SessionTelemetry["data"]["measurements"][number]

const event = (overrides: Partial<SessionTelemetry["data"]> = {}): SessionTelemetry["data"] => ({
  sessionID: "ses_s3_story" as SessionTelemetry["data"]["sessionID"],
  assistantMessageID: "msg_s3_story" as SessionTelemetry["data"]["assistantMessageID"],
  attemptID: "evt_s3_story_attempt" as SessionTelemetry["data"]["attemptID"],
  attemptSequence: 1,
  phase: "prefill",
  generationState: "awaiting-output",
  measurements: [],
  ...overrides,
})

const prefill = (processed: number, total = 100): StoryMeasurement => ({
  metric: "prefill-progress",
  processed,
  total,
  source: "provider-native",
  approximate: false,
})

const decode = (
  tokensPerSecond: number,
  source: StoryMeasurement["source"] = "provider-native",
  approximate = false,
): StoryMeasurement => ({
  metric: "decode-rate",
  tokensPerSecond,
  source,
  approximate,
})

const output = (measurements: StoryMeasurement[] = []) =>
  event({
    phase: "decode",
    generationState: "output-started",
    measurements,
  })

const largeMeasurement = decode(1234.56, "estimated", true)

const checkpoints = [
  {
    id: "none",
    label: "No telemetry",
    events: [],
  },
  {
    id: "prefill-37",
    label: "Prefill 37%",
    events: [event({ phase: "start" }), event({ measurements: [prefill(37)] })],
  },
  {
    id: "prefill-100",
    label: "Prefill 100%",
    events: [event({ measurements: [prefill(100)] })],
  },
  {
    id: "output-gap",
    label: "Output-start gap",
    events: [output()],
  },
  {
    id: "estimate",
    label: "Estimated decode",
    events: [output([decode(46.9, "estimated", true)])],
  },
  {
    id: "native",
    label: "Native decode",
    events: [output([decode(46.9)])],
  },
  {
    id: "native-47-5",
    label: "Native 47.5",
    events: [output([decode(47.5)])],
  },
  {
    id: "native-48-0",
    label: "Native 48.0",
    events: [output([decode(48)])],
  },
  {
    id: "native-51-2",
    label: "Native 51.2",
    events: [output([decode(51.2)])],
  },
  {
    id: "native-unchanged",
    label: "Same formatted 46.9",
    events: [output([decode(46.94)])],
  },
  {
    id: "large",
    label: "Large localized estimate",
    events: [output([largeMeasurement])],
  },
  {
    id: "stream-ended",
    label: "Stream ended",
    events: [
      event({
        phase: "decode",
        generationState: "stream-ended",
        measurements: [largeMeasurement],
      }),
    ],
  },
  {
    id: "complete",
    label: "Complete",
    events: [
      event({
        phase: "complete",
        generationState: "stream-ended",
        measurements: [largeMeasurement],
      }),
    ],
  },
] as const

export type TelemetryStep = (typeof checkpoints)[number]["id"]

export const telemetrySteps: ReadonlyArray<{
  id: TelemetryStep
  label: string
}> = checkpoints.map(({ id, label }) => ({ id, label }))

export function telemetryStateForStep(step: TelemetryStep): State {
  const initial: State = {}

  const index = checkpoints.findIndex((checkpoint) => checkpoint.id === step)

  return checkpoints
    .slice(0, index < 0 ? checkpoints.length : index + 1)
    .flatMap((checkpoint) => [...checkpoint.events])
    .reduce(reduce, initial)
}

export function liveTelemetryForStep(step: TelemetryStep): LiveTelemetry | undefined {
  return selectLiveAttempt(telemetryStateForStep(step))
}

export type ComposerTelemetryStoryAccess = Accessor<LiveTelemetry | undefined>
