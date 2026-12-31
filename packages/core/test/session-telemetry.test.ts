import { expect, test } from "bun:test"
import { ai, StreamEvent } from "@opencode/ai/effect"
import { languageModel } from "../../ai/test/lib/model"
import { ChatCompletions } from "@opencode/ai/apis"
import { attachMlxObserver, Auth, RequestExecutor } from "@opencode/ai/experimental"
import { createSplashObserver } from "@opencode/ai/telemetry/splash"
import { Effect } from "effect"
import { createFallback, closeTelemetry } from "../src/session/runner/telemetry.js"
import { selectTelemetryAdapter } from "../src/session/runner/step.js"

for (const characters of [400, 800]) {
  for (const wait of [0, 5000, 60_000]) {
    test(`corrects ${characters} characters to 120 tokens over two active seconds, excluding ${wait} ms of tool time`, () => {
      let time = 1000
      const observations: unknown[] = []
      const fallback = createFallback({
        observe: (value) => observations.push(value),
        suppressed: () => false,
        now: () => time,
      })
      fallback.push(StreamEvent.textStart({ id: "text" }))
      time = 2000
      fallback.push(StreamEvent.textDelta({ id: "text", text: "x".repeat(characters) }))
      expect(observations).toEqual([{ phase: "decode", tokensPerSecond: characters / 4 }])
      time = 3000
      fallback.push(StreamEvent.toolCall({ id: "tool", name: "shell", input: {} }))
      time += wait
      fallback.push(StreamEvent.finish({ reason: "stop", usage: { outputTokens: 120 } }))
      const measured = observations.at(-1)
      expect(measured).toEqual({ phase: "decode", tokensPerSecond: 60 })
      time += 1000
      fallback.finalize()
      expect(observations.at(-1)).toEqual(measured)
      expect(observations).toHaveLength(2)
    })
  }
}

test("keeps the estimate across output intervals without valid finish usage", () => {
  for (const outputTokens of [undefined, 0, NaN, Infinity, -1]) {
    let time = 1000
    const observations: unknown[] = []
    const fallback = createFallback({
      observe: (value) => observations.push(value),
      suppressed: () => false,
      now: () => time,
    })
    fallback.push(StreamEvent.textDelta({ id: "text", text: "a".repeat(200) }))
    time += 1000
    fallback.push(StreamEvent.toolCall({ id: "tool", name: "shell", input: {} }))
    time += 15_000
    fallback.push(StreamEvent.textStart({ id: "more" }))
    time += 500
    fallback.push(StreamEvent.textDelta({ id: "more", text: "b".repeat(200) }))
    time += 500
    fallback.push(StreamEvent.finish({ reason: "stop", usage: outputTokens === undefined ? undefined : { outputTokens } }))
    fallback.finalize()
    expect(observations.at(-1)).toEqual({ phase: "decode", tokensPerSecond: 50 })
  }
})

test("finalizes a stream without a finish event once and discards aborted output", () => {
  for (const abort of [true, false]) {
    let time = 0
    const observations: unknown[] = []
    const fallback = createFallback({
      observe: (value) => observations.push(value),
      suppressed: () => false,
      now: () => time,
    })
    fallback.push(StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }))
    time = 2000
    if (abort) fallback.discard()
    fallback.finalize()
    fallback.finalize()
    fallback.push(StreamEvent.finish({ reason: "stop", usage: { outputTokens: 120 } }))
    expect(observations).toEqual(abort ? [] : [{ phase: "decode", tokensPerSecond: 50 }])
  }
})

test("isolates estimator failures and respects native authority", () => {
  let time = 0
  let suppressed = false
  const observations: unknown[] = []
  const fallback = createFallback({
    observe: (value) => observations.push(value),
    suppressed: () => suppressed,
    now: () => time,
  })
  time = 1000
  fallback.push(StreamEvent.textStart({ id: "text" }))
  time = 2000
  fallback.push(StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }))
  suppressed = true
  time = 3000
  fallback.push(StreamEvent.textDelta({ id: "text", text: "more" }))
  fallback.finalize()
  expect(observations).toEqual([{ phase: "decode", tokensPerSecond: 100 }])

  const broken = createFallback({
    observe: () => {
      throw new Error("event publisher unavailable")
    },
    suppressed: () => false,
    now: () => {
      throw new Error("clock unavailable")
    },
  })
  expect(() => broken.push(StreamEvent.textDelta({ id: "text", text: "x" }))).not.toThrow()
  expect(() => broken.finalize()).not.toThrow()
})

test("prefers MLX telemetry over Splash when both provider observers are opted in", () => {
  expect(selectTelemetryAdapter({ mlxTelemetry: true, splashTelemetry: true })).toBe("mlx")
  expect(selectTelemetryAdapter({ mlxTelemetry: false, splashTelemetry: true })).toBe("splash")
  expect(selectTelemetryAdapter({ mlxTelemetry: false, splashTelemetry: false })).toBeUndefined()
})

test("Splash finalizes one selected native terminal frame and invalidates repeated terminal timing", () => {
  const chunks = (rate: number) => ({
    object: "chat.completion.chunk",
    choices: [{ index: 0, finish_reason: "stop" }],
    timings: { predicted_per_second: rate },
  })
  const one: unknown[] = []
  const single = createSplashObserver({ observe: (value) => one.push(value) })
  single.observeFrame("openai-chat", chunks(42))
  single.finalize()
  expect(one).toEqual([{ phase: "decode", tokensPerSecond: 42 }])

  const repeated: unknown[] = []
  const duplicate = createSplashObserver({ observe: (value) => repeated.push(value) })
  duplicate.observeFrame("openai-chat", chunks(42))
  duplicate.observeFrame("openai-chat", chunks(41))
  duplicate.finalize()
  expect(repeated).toEqual([])

  const discarded: unknown[] = []
  const failed = createSplashObserver({ observe: (value) => discarded.push(value) })
  failed.observeFrame("openai-chat", chunks(42))
  failed.discard()
  expect(discarded).toEqual([])
})

test("finalizes the newest pending MLX sample before aborting a successful attempt", async () => {
  const encoder = new TextEncoder()
  const controller = new AbortController()
  let feed: ReadableStreamDefaultController<Uint8Array> | undefined
  const observations: unknown[] = []
  let terminalRate: number | undefined
  const request = ai.request({
    model: languageModel({ id: "mlx-test", provider: "mlx", api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }) }),
    prompt: "hello",
  })
  const fetch: typeof globalThis.fetch = Object.assign(
    async (_input: string | URL | Request, init?: RequestInit) => {
      const body = new ReadableStream<Uint8Array>({
        start(stream) {
          feed = stream
          stream.enqueue(encoder.encode("event: stats\ndata: {}\n\n"))
        },
        cancel() {},
      })
      init?.signal?.addEventListener("abort", () => {
        try {
          feed?.error(new Error("feed aborted"))
        } catch {}
      })
      return new Response(body)
    },
    { preconnect: globalThis.fetch.preconnect },
  )
  const observer = await Effect.runPromise(
    attachMlxObserver({
      endpoint: "http://127.0.0.1:43132/v1",
      auth: Auth.none,
      request,
      signal: controller.signal,
      fetch,
      observe: (value) => {
        observations.push(value)
        if (value.phase === "decode") terminalRate = value.tokensPerSecond
      },
    }).pipe(Effect.provide(RequestExecutor.fetchLayer)),
  )
  feed?.enqueue(encoder.encode('data: {"req":"attempt-1","i":1,"committed":2,"ms":100}\n\n'))
  feed?.enqueue(encoder.encode('data: {"req":"attempt-1","i":2,"committed":8,"ms":100}\n\n'))
  await new Promise<void>((resolve) => setTimeout(resolve, 10))

  closeTelemetry({
    completed: true,
    finalize: () => observer?.finalize(),
    discard: () => observer?.discard(),
    abort: () => controller.abort(),
  })

  expect(observations.at(-1)).toEqual({ phase: "decode", tokensPerSecond: 50 })
  expect(terminalRate).toBe(50)
})

test("observer cleanup still aborts exactly once after failed finalization or discard", () => {
  for (const completed of [true, false]) {
    const calls: string[] = []
    const fail = (name: string) => {
      calls.push(name)
      throw new Error(name)
    }
    expect(() =>
      closeTelemetry({
        completed,
        finalize: () => fail("finalize"),
        discard: () => fail("discard"),
        abort: () => fail("abort"),
      }),
    ).not.toThrow()
    expect(calls).toEqual([completed ? "finalize" : "discard", "abort"])
  }
})

test("a late-armed MLX attachment cannot claim a missed dispatch", async () => {
  const encoder = new TextEncoder()
  const controller = new AbortController()
  const request = ai.request({
    model: languageModel({ id: "mlx-test", provider: "mlx", api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }) }),
    prompt: "hello",
  })
  const fetch: typeof globalThis.fetch = Object.assign(
    async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(encoder.encode("event: stats\ndata: {}\n\n"))
          },
          cancel() {},
        }),
      ),
    { preconnect: globalThis.fetch.preconnect },
  )
  let armed = 0
  const observer = await Effect.runPromise(
    attachMlxObserver({
      endpoint: "http://127.0.0.1:43133/v1",
      auth: Auth.none,
      request,
      signal: controller.signal,
      fetch,
      arm: () => {
        armed++
        return false
      },
      observe: () => {},
    }).pipe(Effect.provide(RequestExecutor.fetchLayer)),
  )
  expect(armed).toBe(1)
  expect(observer).toBeUndefined()
})
