import { expect, test } from "bun:test"
import { Effect, Stream } from "effect"
import { LLM } from "../src/llm.js"
import { LLMEvent } from "../src/index.js"
import { OpenAI } from "../src/providers.js"
import { fixedResponse } from "./lib/http.js"
import { sseEvents } from "./lib/sse.js"
import { createSplashObserver } from "../src/telemetry/splash.js"

const chunk = (value: Record<string, unknown>) => ({
  object: "chat.completion.chunk",
  choices: [{ index: 0, delta: {}, finish_reason: null }],
  ...value,
})

const progress = (processed: number, overrides: Record<string, unknown> = {}) =>
  chunk({
    prompt_progress: { total: 10, cache: 2, processed, time_ms: processed, ...overrides },
  })

const terminal = (rate: unknown = 1500) =>
  chunk({
    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    timings: { predicted_per_second: rate },
  })

test("observes valid Splash prompt progress and withholds terminal rates until success", () => {
  const observations: unknown[] = []
  const observer = createSplashObserver({ observe: (value) => observations.push(value) })

  observer.observeFrame("openai-chat", progress(3))
  observer.observeFrame("openai-chat", progress(3))
  observer.observeFrame("openai-chat", progress(2))
  observer.observeFrame("other", progress(4))
  observer.observeFrame("openai-chat", terminal(42.5))

  expect(observations).toEqual([{ phase: "prefill", processed: 3, total: 10 }])
  observer.finalize()
  expect(observations).toEqual([
    { phase: "prefill", processed: 3, total: 10 },
    { phase: "decode", tokensPerSecond: 42.5 },
  ])
  observer.observeFrame("openai-chat", terminal(80))
  expect(observations).toHaveLength(2)
})

test("rejects ambiguous, malformed, and nonpositive terminal rates", () => {
  for (const rates of [[0], [-1], [Number.NaN], ["42"], [42, 80]] as const) {
    const observations: unknown[] = []
    const observer = createSplashObserver({ observe: (value) => observations.push(value) })
    rates.forEach((rate) => observer.observeFrame("openai-chat", terminal(rate)))
    observer.finalize()
    expect(observations).toEqual([])
  }
})

test("observer failures and discard never escape into inference", () => {
  const observer = createSplashObserver({
    observe: () => {
      throw new Error("observer unavailable")
    },
  })

  expect(() => observer.observeFrame("openai-chat", progress(3))).not.toThrow()
  expect(() => observer.observeFrame("openai-chat", terminal())).not.toThrow()
  expect(() => observer.finalize()).not.toThrow()

  const observations: unknown[] = []
  const discarded = createSplashObserver({ observe: (value) => observations.push(value) })
  discarded.observeFrame("openai-chat", terminal())
  discarded.discard()
  discarded.finalize()
  expect(observations).toEqual([])
})

test("recovers from invalid progress before a valid frame", () => {
  const observations: unknown[] = []
  const observer = createSplashObserver({ observe: (value) => observations.push(value) })

  observer.observeFrame("openai-chat", progress(20))
  observer.observeFrame("openai-chat", chunk({ prompt_progress: { total: 0, cache: 0, processed: 1, time_ms: 1 } }))
  observer.observeFrame("openai-chat", chunk({ prompt_progress: { total: 10, cache: 2, processed: 4, time_ms: 1 } }))
  observer.observeFrame("openai-chat", terminal(9))
  observer.finalize()

  expect(observations).toEqual([
    { phase: "prefill", processed: 4, total: 10 },
    { phase: "decode", tokensPerSecond: 9 },
  ])
})

test("the selected OpenAI Chat route exposes raw Splash frames in generation order", async () => {
  const model = OpenAI.configure({ apiKey: "test", baseURL: "https://openai.test/v1" }).chat("gpt-4o-mini")
  const request = LLM.request({ model, prompt: "hello", includeRaw: true })
  const observations: unknown[] = []
  const splash = createSplashObserver({ observe: (value) => observations.push(value) })
  const frames: unknown[] = []
  const events = await Effect.runPromise(
    LLM.stream(request).pipe(
      Stream.tap((event) =>
        Effect.sync(() => {
          if (!LLMEvent.is.raw(event)) return
          frames.push(event.data)
          splash.observeFrame("openai-chat", event.data)
        }),
      ),
      Stream.runCollect,
      Effect.provide(
        fixedResponse(
          sseEvents(
            {
              id: "chatcmpl-test",
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: { content: "hello" }, finish_reason: null }],
              prompt_progress: { total: 10, cache: 2, processed: 5, time_ms: 1 },
            },
            {
              id: "chatcmpl-test",
              object: "chat.completion.chunk",
              choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
              timings: { predicted_per_second: 42.5 },
            },
          ),
        ),
      ),
    ),
  )

  splash.finalize()
  const exposed = frames.filter(
    (frame): frame is Record<string, unknown> =>
      typeof frame === "object" && frame !== null && "object" in frame && frame.object === "chat.completion.chunk",
  )
  expect(exposed).toHaveLength(2)
  expect(exposed[0]).toMatchObject({
    object: "chat.completion.chunk",
    prompt_progress: { total: 10, cache: 2, processed: 5, time_ms: 1 },
  })
  expect(exposed[0]).not.toHaveProperty("timings")
  expect(exposed[1]).toMatchObject({
    object: "chat.completion.chunk",
    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    timings: { predicted_per_second: 42.5 },
  })
  expect(exposed[1]).not.toHaveProperty("prompt_progress")
  expect(observations).toEqual([
    { phase: "prefill", processed: 5, total: 10 },
    { phase: "decode", tokensPerSecond: 42.5 },
  ])
  expect(Array.from(events).some(LLMEvent.is.finish)).toBe(true)
})
