import { describe, expect, test } from "bun:test"
import { Deferred, Duration, Effect, Exit, Fiber, Layer, Redacted, Schema, Stream } from "effect"
import { HttpClientRequest, HttpClientResponse } from "effect/http"
import * as TestClock from "effect/testing/TestClock"
import { AI, ai, type AIError, Media, Message, StreamEvent, WebSocket } from "../src/effect.js"
import { Realtime } from "../src/experimental.js"
import { Auth } from "../src/route/auth.js"
import { Endpoint } from "../src/route/endpoint.js"
import { Framing } from "../src/route/framing.js"
import { HttpTransport } from "../src/route/transport/http.js"
import { Protocol } from "../src/route/protocol.js"
import { RequestExecutor } from "../src/route/executor.js"
import { mergeTransport } from "../src/schema/index.js"
import { Provider } from "../src/provider.js"
import { Api } from "../src/api.js"
import { adaptiveTimeout, CurrentSseDiagnosticSink, sameLoopbackOrigin, type SseTransportSummary } from "../src/route/transport/http.js"
import { CurrentSsePolicy, makeSsePolicy, senderOriginProven } from "../src/route/sse.js"
import { AssemblyAITranscription } from "../src/protocols/assemblyai-transcription.js"
import { OpenAIDecisions } from "../src/protocols/openai-decisions.js"
import { OpenAIEmbeddings } from "../src/protocols/openai-embeddings.js"
import { OpenAIImages } from "../src/protocols/openai-images.js"
import { OpenAISpeech } from "../src/protocols/openai-speech.js"
import { SeedanceVideo } from "../src/protocols/seedance-video.js"
import { BytePlus } from "../src/providers/byteplus.js"
import { OpenAI } from "../src/providers/openai.js"
import { dynamicResponse, handlerLayer, systemError, truncatedStream, type HandlerInput } from "./lib/http.js"
import { deltaChunk, finishChunk } from "./lib/openai-chunks.js"
import { sseEvents, sseRaw } from "./lib/sse.js"
import { it } from "./lib/effect.js"
import { bind, languageModel } from "./lib/model.js"

const openai = OpenAI.openai({ baseURL: "https://api.openai.test/v1/", apiKey: "test" })
const model = openai.model("gpt-4.1-mini", { api: "chat-completions" })
const video = BytePlus.byteplus({ baseURL: "https://api.byteplus.test/v3", apiKey: "test" }).video("seedance-1-5", {
  api: "seedance-video",
})
const SSE = { headers: { "content-type": "text/event-stream" } }

const silentServer = dynamicResponse(() => Effect.never)
const silentClients = AI.layerWith(handlerLayer(() => Effect.never))

const slowHeadersServer = dynamicResponse((input) =>
  Effect.sleep("10 minutes").pipe(
    Effect.as(input.respond(sseEvents(deltaChunk({ role: "assistant", content: "Hi" }), finishChunk("stop")), SSE)),
  ),
)

// Sends one chunk, then stalls until `resume` releases the rest of the body.
const stalledServer = Effect.gen(function* () {
  const stalled = yield* Deferred.make<void>()
  let resume = () => {}
  const released = new Promise<void>((resolve) => {
    resume = resolve
  })
  const encoder = new TextEncoder()
  const layer = dynamicResponse((input) =>
    Effect.sync(() =>
      resolvedResponse(
        input,
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hi" }))}`)))
          },
          async pull(controller) {
            Deferred.doneUnsafe(stalled, Effect.void)
            await released
            controller.enqueue(encoder.encode(sseEvents(finishChunk("stop"))))
            controller.close()
          },
        }),
      ),
    ),
  )
  return { layer, stalled, resume: () => resume() }
})

// Adaptive calibration only applies to same-origin loopback endpoints, so adaptive requests need one.
const loopbackModel = OpenAI.openai({ baseURL: "http://127.0.0.1:3000/v1/", apiKey: "test" }).model("gpt-4.1-mini", { api: "chat-completions" })
const adaptiveHttp = { splashAdaptiveSseTimeout: true, splashAdaptiveEndpoint: "http://127.0.0.1:3000/v1" }

const DocumentEvent = Schema.Struct({ text: Schema.String })
type DocumentEvent = Schema.Schema.Type<typeof DocumentEvent>

const documentFraming: Framing.Definition<DocumentEvent> = {
  id: "document-json",
  frame: (bytes) =>
    Stream.fromEffect(
      bytes.pipe(
        Stream.decodeText(),
        Stream.runFold(
          () => "",
          (text, chunk) => text + chunk,
        ),
        Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(DocumentEvent))),
        Effect.orDie,
      ),
    ),
}

const documentProtocol = Protocol.make<{ readonly body: string }, DocumentEvent, DocumentEvent, void>({
  id: "document-fake",
  body: {
    schema: Schema.Struct({ body: Schema.String }),
    from: () => Effect.succeed({ body: "document" }),
  },
  stream: {
    event: DocumentEvent,
    initial: () => undefined,
    step: (state, event) =>
      Effect.succeed([
        state,
        [
          { type: "text-delta", id: "text-0", text: event.text },
          { type: "finish", reason: "stop" },
        ],
      ] as const),
  },
})

const documentApi = Api.http({
  name: "document-fake",
  kind: "language",
  protocol: documentProtocol,
  path: "/document",
  framing: documentFraming,
}).with({ baseURL: "https://document.test" })

const documentModel = languageModel({
  id: "document-model",
  provider: "document-provider",
  api: documentApi,
})

const diagnosticRecorder = Effect.gen(function* () {
  const delivered = yield* Deferred.make<SseTransportSummary>()
  const summaries: SseTransportSummary[] = []
  const sink = (summary: SseTransportSummary) =>
    Effect.gen(function* () {
      summaries.push(summary)
      yield* Deferred.succeed(delivered, summary)
    })
  return { sink, summaries, delivered }
})

const respondSse = (body: ReadableStream<Uint8Array>) =>
  dynamicResponse((input) => Effect.succeed(input.respond(body, SSE)))

// Synthetic SSE responses used by positive adaptive fixtures must expose the URL their real sender would resolve.
// The negative fixtures keep the ordinary Response's genuinely empty URL.
const resolvedResponse = (input: HandlerInput, body: ConstructorParameters<typeof Response>[0]) => {
  const response = new Response(body, { headers: SSE.headers })
  Object.defineProperty(response, "url", { value: input.request.url })
  return HttpClientResponse.fromWeb(input.request, response)
}

const respondResolvedSse = (body: ReadableStream<Uint8Array>) =>
  dynamicResponse((input) => Effect.succeed(resolvedResponse(input, body)))

const oneChunkSse = (payload: string) => {
  const encoder = new TextEncoder()
  let pulled = 0
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (pulled++ === 0) {
          controller.enqueue(encoder.encode(payload))
          return
        }
        controller.close()
      },
    },
    { highWaterMark: 0 },
  )
}

const heldSseBody = (payload: string) =>
  Effect.gen(function* () {
    const readStarted = yield* Deferred.make<void>()
    const cancelled = yield* Deferred.make<void>()
    let releaseHeld = () => {}
    const held = new Promise<void>((resolve) => {
      releaseHeld = resolve
    })
    const encoder = new TextEncoder()
    let pulled = 0
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (pulled++ === 0) {
            controller.enqueue(encoder.encode(payload))
            return
          }
          Deferred.doneUnsafe(readStarted, Effect.void)
          return held
        },
        cancel() {
          releaseHeld()
          Deferred.doneUnsafe(cancelled, Effect.void)
        },
      },
      { highWaterMark: 0 },
    )
    return { body, readStarted, cancelled }
  })

const longHealthyServer = Effect.gen(function* () {
  const first = yield* Deferred.make<void>()
  const second = yield* Deferred.make<void>()
  let releaseFirst = () => {}
  let releaseSecond = () => {}
  const firstReleased = new Promise<void>((resolve) => (releaseFirst = resolve))
  const secondReleased = new Promise<void>((resolve) => (releaseSecond = resolve))
  let index = 0
  const encoder = new TextEncoder()
  const layer = dynamicResponse((input) =>
    Effect.sync(() =>
      resolvedResponse(
        input,
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            if (index === 0) {
              index++
              Deferred.doneUnsafe(first, Effect.void)
              await firstReleased
              controller.enqueue(encoder.encode(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`)))
              return
            }
            Deferred.doneUnsafe(second, Effect.void)
            await secondReleased
            controller.enqueue(encoder.encode(sseEvents(finishChunk("stop"))))
            controller.close()
          },
        }),
      ),
    ),
  )
  return { layer, first, second, releaseFirst: () => releaseFirst(), releaseSecond: () => releaseSecond() }
})

// Six stalls: five 200ms reads become qualifying samples, so the sixth read faces the calibrated
// 30 second deadline instead of the initial 300 second one.
const calibratingServer = Effect.gen(function* () {
  const reads = yield* Effect.all(Array.from({ length: 6 }, () => Deferred.make<void>()))
  const releases: Array<() => void> = []
  const released = Array.from(
    { length: 6 },
    () =>
      new Promise<void>((resolve) => {
        releases.push(() => resolve())
      }),
  )
  const encoder = new TextEncoder()
  let index = 0
  const layer = dynamicResponse((input) =>
    Effect.sync(() =>
      resolvedResponse(
        input,
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            const current = index
            index++
            Deferred.doneUnsafe(reads[current]!, Effect.void)
            await released[current]!
            if (current === 5) {
              controller.enqueue(encoder.encode(sseEvents(finishChunk("stop"))))
              controller.close()
              return
            }
            controller.enqueue(
              encoder.encode(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: `tick ${current}` }))}`)),
            )
          },
        }),
      ),
    ),
  )
  return { layer, reads, releases }
})

describe("HTTP transport timeouts", () => {
  it.effect("fails when response headers take longer than five minutes", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello" }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("5 minutes")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "request", scope: "headers", timeoutMs: 300_000 })
    }),
  )

  it.effect("fails when the response body stalls for fifteen minutes", () =>
    Effect.gen(function* () {
      const server = yield* stalledServer
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello" }))
        .pipe(Effect.provide(server.layer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("15 minutes")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read" })
      expect(error.reason.http).toMatchObject({ status: 200 })
      expect(error.reason).toMatchObject({ _tag: "Timeout", scope: "chunk", timeoutMs: 900_000 })
    }),
  )

  it.effect("applies a configured header timeout", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { headers: 1_000 } } }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "request", scope: "headers", timeoutMs: 1_000 })
    }),
  )

  it.effect("applies a Duration timeout", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { headers: Duration.seconds(30) } } }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("29 seconds")
      expect(fiber.pollUnsafe()).toBeUndefined()
      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", scope: "headers" })
    }),
  )

  it.effect("reads a duration object as the whole-request timeout", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { seconds: 30 } } }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("30 seconds")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", scope: "total" })
    }),
  )

  it.effect("treats a zero whole-request timeout as no limit", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: 0 } }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("5 minutes")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", scope: "headers" })
    }),
  )

  it.effect("keeps all documented and core no-timeout and large finite timeout forms working", () =>
    Effect.gen(function* () {
      const embeddingModel = openai.embedding("text-embedding-3-small")
      const okEmbedding = dynamicResponse((input) =>
        Effect.sleep("10 minutes").pipe(
          Effect.as(
            input.respond(JSON.stringify({ data: [{ embedding: [0.1], index: 0 }] }), {
              headers: { "content-type": "application/json" },
            }),
          ),
        ),
      )

      // Whole-request false and zero keep default header/chunk limits without adding a total limit.
      for (const timeout of [false, 0, { total: false }, { total: 0 }, Duration.infinity, "Infinity"] as const) {
        const fiber = yield* ai
          .generate(ai.request({ model, prompt: "Hello", http: { timeout } }))
          .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
        yield* TestClock.adjust("5 minutes")
        expect((yield* Fiber.join(fiber)).reason).toMatchObject({
          _tag: "Timeout",
          scope: "headers",
          timeoutMs: 300_000,
        })
      }

      // Disabling all phases (as core Provider.timeouts produces for false settings) or using huge finite ms succeeds past defaults.
      for (const timeout of [
        { total: false, headers: false, chunk: false },
        { total: Number.MAX_SAFE_INTEGER, headers: Number.MAX_SAFE_INTEGER, chunk: Number.MAX_SAFE_INTEGER },
        { total: Duration.infinity, headers: Duration.infinity, chunk: Duration.infinity },
      ] as const) {
        const textFiber = yield* ai
          .generate(ai.request({ model, prompt: "Hello", http: { timeout } }))
          .pipe(Effect.provide(slowHeadersServer), Effect.forkChild({ startImmediately: true }))
        yield* TestClock.adjust("10 minutes")
        expect(Message.text((yield* Fiber.join(textFiber)).message)).toBe("Hi")

        const embedFiber = yield* ai.embedding
          .generate({ model: embeddingModel, values: ["hi"], http: { timeout } })
          .pipe(Effect.provide(okEmbedding), Effect.forkChild({ startImmediately: true }))
        yield* TestClock.adjust("10 minutes")
        expect((yield* Fiber.join(embedFiber)).embeddings).toHaveLength(1)
      }
    }),
  )

  it.effect("disables the header timeout with false", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { headers: false } } }))
        .pipe(Effect.provide(slowHeadersServer), Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("10 minutes")
      const response = yield* Fiber.join(fiber)

      expect(Message.text(response.message)).toBe("Hi")
    }),
  )

  it.effect("disables the chunk timeout with false", () =>
    Effect.gen(function* () {
      const server = yield* stalledServer
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { chunk: false } } }))
        .pipe(Effect.provide(server.layer), Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("10 minutes")
      server.resume()
      const response = yield* Fiber.join(fiber)

      expect(Message.text(response.message)).toBe("Hi")
    }),
  )

  it.effect("applies a whole-request timeout while the body is still streaming", () =>
    Effect.gen(function* () {
      const server = yield* stalledServer
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { total: 60_000, chunk: false } } }))
        .pipe(Effect.provide(server.layer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("1 minute")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read", scope: "total", timeoutMs: 60_000 })
    }),
  )

  it.effect("bounds the header wait by a shorter whole-request timeout", () =>
    Effect.gen(function* () {
      const fiber = yield* ai
        .generate(ai.request({ model, prompt: "Hello", http: { timeout: { total: 1_000, headers: false } } }))
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "request", scope: "total", timeoutMs: 1_000 })
    }),
  )

  it.effect("applies Effect Duration.Input and zero timeouts on media, decision, and embedding calls", () =>
    Effect.gen(function* () {
      const embeddingModel = openai.embedding("text-embedding-3-small")

      const stringFiber = yield* ai.embedding
        .generate({ model: embeddingModel, values: ["hi"], http: { timeout: "30 seconds" } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("30 seconds")
      expect((yield* Fiber.join(stringFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "total",
        timeoutMs: 30_000,
      })

      const durationFiber = yield* ai.embedding
        .generate({ model: embeddingModel, values: ["hi"], http: { timeout: Duration.millis(20) } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("20 millis")
      expect((yield* Fiber.join(durationFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "total",
        timeoutMs: 20,
      })

      const objectFiber = yield* ai.embedding
        .generate({ model: embeddingModel, values: ["hi"], http: { timeout: { seconds: 10 } } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("10 seconds")
      expect((yield* Fiber.join(objectFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "total",
        timeoutMs: 10_000,
      })

      const configFiber = yield* ai.embedding
        .generate({ model: embeddingModel, values: ["hi"], http: { timeout: { headers: Duration.seconds(5) } } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("5 seconds")
      expect((yield* Fiber.join(configFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "headers",
        timeoutMs: 5_000,
      })

      const imageFiber = yield* ai.image
        .generate({ model: openai.image("gpt-image-2"), prompt: "cat", http: { timeout: "30 seconds" } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("30 seconds")
      expect((yield* Fiber.join(imageFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "total",
        timeoutMs: 30_000,
      })

      const zeroFiber = yield* ai.embedding
        .generate({ model: embeddingModel, values: ["hi"], http: { timeout: 0 } })
        .pipe(Effect.provide(silentServer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* TestClock.adjust("5 minutes")
      expect((yield* Fiber.join(zeroFiber)).reason).toMatchObject({
        _tag: "Timeout",
        operation: "request",
        scope: "headers",
        timeoutMs: 300_000,
      })
    }),
  )

  it.effect("rejects invalid, negative, and non-finite http.timeout values as InvalidRequest", () =>
    Effect.gen(function* () {
      const invalid: ReadonlyArray<unknown> = [
        "not-a-duration",
        "-Infinity",
        "-5 seconds",
        -100,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        { headers: -1 },
        { chunk: Number.NaN },
        { total: "bad" },
        { unknown: 100 },
        null,
      ]
      for (const timeout of invalid) {
        const textError = yield* ai
          .generate(ai.request({ model, prompt: "Hello", http: { timeout: timeout as never } }))
          .pipe(Effect.provide(silentServer), Effect.flip)
        expect(textError.reason._tag).toBe("InvalidRequest")

        const mediaError = yield* ai.embedding
          .generate({
            model: openai.embedding("text-embedding-3-small"),
            values: ["hi"],
            http: { timeout: timeout as never },
          })
          .pipe(Effect.provide(silentServer), Effect.flip)
        expect(mediaError.reason._tag).toBe("InvalidRequest")
      }

      const wsError = yield* ai
        .generate(
          ai.request({
            model: openai.model("gpt-5"),
            prompt: "Hello",
            http: { timeout: { chunk: "nope" } as never },
          }),
          { webSocket: { session: "ws-invalid-timeout" } },
        )
        .pipe(
          Effect.provide(Layer.mergeAll(silentServer, WebSocket.layer({ connector: () => Effect.never }))),
          Effect.flip,
        )
      expect(wsError.reason._tag).toBe("InvalidRequest")
    }),
  )

  it.effect("merges timeouts with later values winning", () =>
    Effect.sync(() => {
      const merged = mergeTransport(
        { http: { timeout: { total: 5_000, headers: 1_000, chunk: 2_000 } } },
        { http: { headers: { a: "b" } } },
        { http: { timeout: { chunk: false } } },
        { http: { timeout: 3_000 } },
      )

      expect(merged).toMatchObject({
        http: { headers: { a: "b" }, timeout: { total: 3_000, headers: 1_000, chunk: false } },
      })
      expect(mergeTransport({}, undefined)).toEqual({})
    }),
  )

  it.effect("applies provider-configured timeouts to every API method", () =>
    Effect.gen(function* () {
      const timeout = { headers: 1_000 }
      const options = { http: { timeout } }
      const timedOpenAI = OpenAI.openai({ baseURL: "https://api.openai.test/v1/", apiKey: "test" })
      const openaiConnection = {
        baseURL: "https://api.openai.test/v1/",
        auth: Auth.fromAuthentication(Provider.apiKey("OPENAI_API_KEY"), "test"),
      }
      const timedVideo = bind(
        SeedanceVideo.api.with({
          baseURL: "https://api.byteplus.test/v3",
          auth: Auth.fromAuthentication(Provider.apiKey("BYTEPLUS_API_KEY"), "test"),
        }),
        "byteplus",
        { id: "seedance-1-5", options },
      )
      const timedTranscription = bind(
        AssemblyAITranscription.api.with({
          baseURL: "https://assemblyai.test",
          auth: Auth.fromAuthentication(Provider.apiKey("ASSEMBLYAI_API_KEY", { prefix: "" }), "test"),
        }),
        "assemblyai",
        { id: "universal-2", options },
      )
      const timedSpeech = bind(OpenAISpeech.api.with(openaiConnection), "openai", {
        id: "gpt-4o-mini-tts",
        options,
      })
      const audio = Media.bytes(Uint8Array.from([0x49, 0x44, 0x33, 1, 2, 3]), "audio/mpeg")
      const image = bind(OpenAIImages.api.with(openaiConnection), "openai", { id: "gpt-image-2", options })
      const chat = {
        model: languageModel({
          ...timedOpenAI.model("gpt-4.1-mini", { api: "chat-completions" }),
          options: { http: { timeout } },
        }),
        prompt: "Hello",
      }
      const drain = <A, E, R>(stream: Stream.Stream<A, E, R>) => Stream.runDrain(stream)

      // Every callable method on `ai` must be listed here (as a provider call or a local helper), so a new method
      // cannot ship without timeout coverage.
      const calls: Record<string, Effect.Effect<unknown, AIError, AI.Services>> = {
        generate: ai.generate(chat),
        text: ai.text(chat),
        stream: drain(ai.stream(chat)),
        loop: drain(ai.loop(chat)),
        compact: ai.compact(
          ai.request({
            model: languageModel({ ...timedOpenAI.model("gpt-5"), options: { http: { timeout } } }),
            prompt: "Hello",
          }),
        ),
        "image.generate": ai.image.generate({ model: image, prompt: "A kite" }),
        "image.stream": drain(ai.image.stream({ model: image, prompt: "A kite" })),
        "image.start": ai.image.start({ model: image, prompt: "A kite" }),
        "image.status": ai.image.status(image, "job"),
        "image.result": ai.image.result(image, "job"),
        "image.cancel": ai.image.cancel(image, "job"),
        "decision.generate": ai.decision.generate({
          model: bind(OpenAIDecisions.api.with(openaiConnection), "openai", { id: "gpt-6-luna", options }),
          input: "hello",
          questions: [{ name: "greeting", type: "choice", instructions: "Greeting?", choices: [{ value: true }] }],
        }),
        "embedding.generate": ai.embedding.generate({
          model: bind(OpenAIEmbeddings.api.with(openaiConnection), "openai", {
            id: "text-embedding-3-small",
            options,
          }),
          values: ["hello"],
        }),
        "video.generate": ai.video.generate({ model: timedVideo, prompt: "A kite" }),
        "video.stream": drain(ai.video.stream({ model: timedVideo, prompt: "A kite" })),
        "video.start": ai.video.start({ model: timedVideo, prompt: "A kite" }),
        "video.status": ai.video.status(timedVideo, "job"),
        "video.result": ai.video.result(timedVideo, "job"),
        "video.cancel": ai.video.cancel(timedVideo, "job"),
        "speech.generate": ai.speech.generate({
          model: timedSpeech,
          text: "Hello",
        }),
        "speech.stream": drain(ai.speech.stream({ model: timedSpeech, text: "Hello" })),
        "transcription.generate": ai.transcription.generate({
          model: timedTranscription,
          audio,
        }),
        "transcription.stream": drain(ai.transcription.stream({ model: timedTranscription, audio })),
        "transcription.start": ai.transcription.start({ model: timedTranscription, audio }),
        "transcription.status": ai.transcription.status(timedTranscription, "tr_1"),
        "transcription.result": ai.transcription.result(timedTranscription, "tr_1"),
        "transcription.cancel": ai.transcription.cancel(timedTranscription, "tr_1"),
      }
      // Asset reads download with the asset's own options, not a model's.
      const local = [
        "bytes",
        "base64",
        "dataUrl",
        "chunks",
        "materialize",
        "file",
        "write",
        "request",
        "collect",
        "canCompact",
        "image.request",
        "decision.request",
        "embedding.request",
        "video.request",
        "speech.request",
        "transcription.request",
      ]
      const listMethods = (value: object, prefix = ""): Array<string> =>
        Object.entries(value).flatMap(([key, entry]) => {
          if (typeof entry === "function") return [`${prefix}${key}`]
          if (typeof entry === "object" && entry !== null) return listMethods(entry, `${prefix}${key}.`)
          return []
        })
      expect(listMethods(ai).toSorted()).toEqual([...Object.keys(calls), ...local].toSorted())

      const check = (effect: Effect.Effect<unknown, AIError, AI.Services>) =>
        Effect.gen(function* () {
          const fiber = yield* effect.pipe(
            Effect.provide(silentClients),
            Effect.flip,
            Effect.forkChild({ startImmediately: true }),
          )
          // Retried status/result reads make up to 9 attempts with exponential backoff (< 4 min total, still under
          // the 5 min default header timeout), so finishing here proves the 1 s configured timeout applied.
          for (let i = 0; i < 240 && fiber.pollUnsafe() === undefined; i++) yield* TestClock.adjust("1 second")
          const error = yield* Fiber.join(fiber)
          if (error.reason._tag === "Unsupported") return
          expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "request" })
        })

      for (const effect of Object.values(calls)) yield* check(effect)
      yield* check(
        Realtime.connect({
          engine: Realtime.engines[1],
          model: "gpt-realtime",
          apiKey: "test",
          transport: { type: "websocket" },
          timeout,
        }),
      )
    }),
  )
})

describe("SSE adaptive timeout and diagnostics", () => {
  test("uses the Splash 30–300 second policy after excluding the slowest qualifying read", () => {
    expect(adaptiveTimeout([1_000, 2_000, 3_000, 4_200, 30_000])).toBe(42_000)
    expect(adaptiveTimeout([100, 200, 300, 400, 500])).toBe(30_000)
    expect(adaptiveTimeout([40_000, 41_000, 42_000, 50_000, 90_000])).toBe(300_000)
  })

  test("rejects empty resolved sender origin evidence", () => {
    expect(
      senderOriginProven({
        endpoint: "http://127.0.0.1:3000/v1",
        evidence: [{ requestUrl: "http://127.0.0.1:3000/v1/chat/completions", responseUrl: "" }],
        responseUrl: "",
        responseRequestUrl: "http://127.0.0.1:3000/v1/chat/completions",
      }),
    ).toBe(false)
    expect(
      senderOriginProven({
        endpoint: "http://127.0.0.1:3000/v1",
        evidence: [
          { requestUrl: "http://127.0.0.1:3000/v1/chat/completions", responseUrl: "http://127.0.0.1:4000/v1" },
        ],
        responseUrl: "",
        responseRequestUrl: "http://127.0.0.1:3000/v1/chat/completions",
      }),
    ).toBe(false)
  })

  test("requires the same HTTP(S) loopback origin for Splash calibration", () => {
    expect(sameLoopbackOrigin("http://127.0.0.1:3000/v1", "http://127.0.0.1:3000/chat/completions")).toBe(true)
    expect(sameLoopbackOrigin("http://localhost:3000/v1", "http://localhost:3001/chat/completions")).toBe(false)
    expect(sameLoopbackOrigin("http://127.0.0.1:3000/v1", "https://127.0.0.1:3000/chat/completions")).toBe(false)
    expect(sameLoopbackOrigin("https://api.example.test/v1", "https://api.example.test/v1/chat/completions")).toBe(
      false,
    )
    expect(sameLoopbackOrigin("http://127.999.0.1/v1", "http://127.999.0.1/v1/chat/completions")).toBe(false)
  })

  it.effect("lets an adaptive generation outlive the initial idle budget when each read stays timely", () =>
    Effect.gen(function* () {
      const server = yield* longHealthyServer
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
      ).pipe(Effect.provide(server.layer), Effect.forkChild({ startImmediately: true }))
      // Each 3 minute stall is inside the 5 minute pending-read deadline, but the 6 minute total exceeds it.
      yield* Deferred.await(server.first)
      yield* Effect.yieldNow
      yield* TestClock.adjust("3 minutes")
      server.releaseFirst()
      yield* Deferred.await(server.second)
      yield* Effect.yieldNow
      yield* TestClock.adjust("3 minutes")
      server.releaseSecond()
      const response = yield* Fiber.join(fiber)

      expect(Message.text(response.message)).toBe("Hello")
    }),
  )

  it.effect("fails an adaptive stream once the pending-read deadline expires", () =>
    Effect.gen(function* () {
      const server = yield* stalledServer
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
      ).pipe(Effect.provide(server.layer), Effect.flip, Effect.forkChild({ startImmediately: true }))
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      // The adaptive initial deadline is 300 seconds, not the ordinary 900 second chunk default.
      yield* TestClock.adjust("5 minutes")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read", scope: "chunk" })
      expect(error.reason.http).toMatchObject({ status: 200 })
    }),
  )

  it.effect("calibrates per pending read and keeps samples isolated to each response", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* calibratingServer
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
      ).pipe(
        Effect.provide(server.layer),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      )
      for (let sample = 0; sample < 5; sample++) {
        yield* Deferred.await(server.reads[sample]!)
        yield* Effect.yieldNow
        yield* TestClock.adjust("200 millis")
        server.releases[sample]!()
      }
      // Five 200ms samples put the basis at 200ms, so the deadline floors at 30 seconds: a 1 minute stall fails
      // even though the initial 300 second deadline would have allowed it.
      yield* Deferred.await(server.reads[5]!)
      yield* Effect.yieldNow
      yield* TestClock.adjust("1 minute")
      const error = yield* Fiber.join(fiber)
      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read", scope: "chunk" })

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toEqual({
        terminalOutcome: "timeout",
        responseHeaderWaitMs: 0,
        sseStreamDurationMs: 31_000,
        firstReadWaitMs: 200,
        maxSuccessfulReadWaitMs: 200,
        successfulReadCount: 5,
        chunkCount: 5,
        splashAdaptiveSseTimeoutEligible: true,
        adaptiveSampleCount: 5,
        readDeadlineSource: "adaptive_calibrated",
        readDeadlineMs: 30_000,
        adaptiveBasisWaitMs: 200,
        timeoutReadWaitMs: 30_000,
        timeoutSource: "read_idle",
      })
      expect(Object.isFrozen(summary)).toBe(true)

      // A second response starts from the initial deadline again, so a 4 minute stall survives.
      const retryRecorder = yield* diagnosticRecorder
      const second = yield* stalledServer
      const retry = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
      ).pipe(
        Effect.provide(second.layer),
        Effect.provideService(CurrentSseDiagnosticSink, retryRecorder.sink),
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(second.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("4 minutes")
      second.resume()
      const response = yield* Fiber.join(retry)
      expect(Message.text(response.message)).toBe("Hi")

      const retrySummary = yield* Deferred.await(retryRecorder.delivered)
      expect(retrySummary).toMatchObject({
        terminalOutcome: "completed",
        adaptiveSampleCount: 1,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
        successfulReadCount: 2,
        chunkCount: 2,
        firstReadWaitMs: 0,
        maxSuccessfulReadWaitMs: 240_000,
      })
      expect(retrySummary.readDeadlineMs).not.toBe(30_000)
    }),
  )

  it.effect("keeps the fifth qualifying read on the adaptive initial deadline when nothing else is pulled", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const reads = yield* Effect.all(Array.from({ length: 5 }, () => Deferred.make<void>()))
      const releases: Array<() => void> = []
      const released = Array.from(
        { length: 5 },
        () =>
          new Promise<void>((resolve) => {
            releases.push(() => resolve())
          }),
      )
      const encoder = new TextEncoder()
      let index = 0
      const body = new ReadableStream<Uint8Array>(
        {
          async pull(controller) {
            const current = index
            index++
            Deferred.doneUnsafe(reads[current]!, Effect.void)
            await released[current]!
            controller.enqueue(
              encoder.encode(
                current === 4
                  ? sseEvents(finishChunk("stop"))
                  : sseRaw(`data: ${JSON.stringify(deltaChunk({ content: `tick ${current}` }))}`),
              ),
            )
            if (current === 4) controller.close()
          },
        },
        { highWaterMark: 0 },
      )
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
      ).pipe(
        Effect.provide(respondResolvedSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.forkChild({ startImmediately: true }),
      )
      for (let sample = 0; sample < 5; sample++) {
        yield* Deferred.await(reads[sample]!)
        yield* Effect.yieldNow
        yield* TestClock.adjust("200 millis")
        releases[sample]!()
      }
      const response = yield* Fiber.join(fiber)
      expect(Message.text(response.message)).toBe("tick 0tick 1tick 2tick 3")
      expect(body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        successfulReadCount: 5,
        chunkCount: 5,
        firstReadWaitMs: 200,
        maxSuccessfulReadWaitMs: 200,
        splashAdaptiveSseTimeoutEligible: true,
        adaptiveSampleCount: 5,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("an explicit chunk timeout overrides adaptive calibration", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* stalledServer
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: { ...adaptiveHttp, timeout: { chunk: 1_000 } } }),
      ).pipe(
        Effect.provide(server.layer),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read", scope: "chunk" })

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toEqual({
        terminalOutcome: "timeout",
        responseHeaderWaitMs: 0,
        sseStreamDurationMs: 1_000,
        firstReadWaitMs: 0,
        maxSuccessfulReadWaitMs: 0,
        successfulReadCount: 1,
        chunkCount: 1,
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "explicit",
        readDeadlineMs: 1_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: 1_000,
        timeoutSource: "read_idle",
      })
    }),
  )

  it.effect("chunk timeout false disables the idle limit even with adaptive enabled", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* stalledServer
      const fiber = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: { ...adaptiveHttp, timeout: { chunk: false } } }),
      ).pipe(
        Effect.provide(server.layer),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      // Past the 300 second adaptive initial deadline; only an explicit false keeps the read alive.
      yield* TestClock.adjust("10 minutes")
      server.resume()
      const response = yield* Fiber.join(fiber)

      expect(Message.text(response.message)).toBe("Hi")

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        successfulReadCount: 2,
        chunkCount: 2,
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "disabled",
        readDeadlineMs: undefined,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
      expect(summary.readDeadlineMs).toBeUndefined()
    }),
  )

  it.effect("a disabled adaptive flag keeps the ordinary 900 second chunk default", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* stalledServer
      const fiber = yield* ai.generate(
        ai.request({
          model: loopbackModel,
          prompt: "Hello",
          http: { splashAdaptiveSseTimeout: false, splashAdaptiveEndpoint: "http://127.0.0.1:3000/v1" },
        }),
      ).pipe(
        Effect.provide(server.layer),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      // 14 minutes passes; the loopback origin must not enable calibration on its own.
      yield* TestClock.adjust("14 minutes")
      server.resume()
      const response = yield* Fiber.join(fiber)

      expect(Message.text(response.message)).toBe("Hi")

      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("completes after natural byte EOF and counts EOF as a successful read without a chunk", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const body = oneChunkSse(
        sseRaw(
          `data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`,
          `data: ${JSON.stringify(finishChunk("stop"))}`,
        ),
      )
      const response = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      expect(body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toEqual({
        terminalOutcome: "completed",
        responseHeaderWaitMs: 0,
        sseStreamDurationMs: 0,
        firstReadWaitMs: 0,
        maxSuccessfulReadWaitMs: 0,
        successfulReadCount: 2,
        chunkCount: 1,
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
      expect(Object.isFrozen(summary)).toBe(true)
    }),
  )

  it.effect("acknowledges protocol completion before byte EOF", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const held = yield* heldSseBody(sseEvents(deltaChunk({ content: "Hello" }), finishChunk("stop")))
      const response = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(held.body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      expect(held.body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        successfulReadCount: 1,
        chunkCount: 1,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("classifies owning Effect interruption as abort rather than a cancelled pull", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const held = yield* heldSseBody(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`))
      const fiber = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(held.body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.forkChild({ startImmediately: true }),
      )

      yield* Deferred.await(held.readStarted)
      yield* Effect.yieldNow
      yield* Fiber.interrupt(fiber)
      const exit = yield* Fiber.await(fiber)

      expect(Exit.hasInterrupts(exit)).toBe(true)
      expect(held.body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "abort",
        successfulReadCount: 1,
        chunkCount: 1,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("classifies an unfinished downstream short-circuit as consumer cancellation", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const held = yield* heldSseBody(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`))
      const events = yield* ai.stream(ai.request({ model, prompt: "Hello" })).pipe(
        Stream.filter((event): event is Extract<StreamEvent, { readonly type: "text-delta" }> => event.type === "text-delta"),
        Stream.take(1),
        Stream.runCollect,
        Effect.provide(respondSse(held.body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Array.from(events).map((event) => event.text)).toEqual(["Hello"])
      expect(held.body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "consumer_cancel",
        successfulReadCount: 1,
        chunkCount: 1,
        timeoutReadWaitMs: undefined,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("classifies a response body failure as other_error and preserves the transport error", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const error = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(truncatedStream([sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`)])),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
      )

      expect(error.reason).toMatchObject({ _tag: "Network", transport: "http", operation: "read" })

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "other_error",
        successfulReadCount: 1,
        chunkCount: 1,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("does not infer local timeout provenance from a native Timeout code", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const error = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(
          truncatedStream(
            [sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`)],
            systemError("Timeout", "Upstream read failed"),
          ),
        ),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
      )

      expect(error.reason).toMatchObject({
        _tag: "Network",
        transport: "http",
        operation: "read",
        code: "Timeout",
        message: expect.stringContaining("Upstream read failed"),
      })

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "other_error",
        timeoutSource: undefined,
        timeoutReadWaitMs: undefined,
      })
    }),
  )

  it.effect("classifies protocol failure after raw EOF as other_error, not completed", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const body = oneChunkSse(sseRaw(`data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`))
      const error = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
      )

      expect(error.reason).toMatchObject({
        _tag: "Provider",
        problem: "incomplete-stream",
        message: expect.stringContaining("without finish_reason"),
      })
      expect(body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "other_error",
        successfulReadCount: 2,
        chunkCount: 1,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("classifies malformed protocol decoding as other_error after SSE establishment", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const body = oneChunkSse(sseRaw("data: {not-json"))
      const error = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
      )

      expect(error.reason).toBeDefined()
      expect(body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "other_error",
        successfulReadCount: 1,
        chunkCount: 1,
        timeoutSource: undefined,
      })
    }),
  )

  it.effect("does not invoke the SSE sink before establishment or for non-SSE framing", () =>
    Effect.gen(function* () {
      const headersRecorder = yield* diagnosticRecorder
      const headerFiber = yield* ai.generate(
        ai.request({ model, prompt: "Hello", http: { timeout: { headers: 1_000 } } }),
      ).pipe(
        Effect.provide(silentServer),
        Effect.provideService(CurrentSseDiagnosticSink, headersRecorder.sink),
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      )
      yield* TestClock.adjust("1 second")
      const headerError = yield* Fiber.join(headerFiber)
      expect(headerError.reason).toMatchObject({ _tag: "Timeout", operation: "request", scope: "headers" })
      yield* Effect.yieldNow
      expect(headersRecorder.summaries).toHaveLength(0)

      const rejectedRecorder = yield* diagnosticRecorder
      const rejectedError = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(
          dynamicResponse((input) =>
            Effect.succeed(
              input.respond(sseEvents(deltaChunk({ content: "Hello" }), finishChunk("stop")), {
                status: 500,
                headers: SSE.headers,
              }),
            ),
          ),
        ),
        Effect.provideService(CurrentSseDiagnosticSink, rejectedRecorder.sink),
        Effect.flip,
      )
      expect(rejectedError.reason.http?.status).toBe(500)
      yield* Effect.yieldNow
      expect(rejectedRecorder.summaries).toHaveLength(0)

      const documentRecorder = yield* diagnosticRecorder
      const response = yield* ai.generate(ai.request({ model: documentModel, prompt: "Hello" })).pipe(
        Effect.provide(
          dynamicResponse((input) =>
            Effect.succeed(
              input.respond(JSON.stringify({ text: "Document" }), {
                headers: { "content-type": "application/json" },
              }),
            ),
          ),
        ),
        Effect.provideService(CurrentSseDiagnosticSink, documentRecorder.sink),
      )
      expect(Message.text(response.message)).toBe("Document")
      yield* Effect.yieldNow
      expect(documentRecorder.summaries).toHaveLength(0)
    }),
  )

  it.effect("isolates a sink that throws while constructing its Effect", () =>
    Effect.gen(function* () {
      const attempted = yield* Deferred.make<void>()
      let attempts = 0
      const sink = (_summary: SseTransportSummary) => {
        attempts++
        Deferred.doneUnsafe(attempted, Effect.void)
        throw new Error("diagnostic sync failure")
      }
      const body = oneChunkSse(
        sseRaw(
          `data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`,
          `data: ${JSON.stringify(finishChunk("stop"))}`,
        ),
      )
      const response = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, sink),
      )

      yield* Deferred.await(attempted)
      yield* Effect.yieldNow
      expect(Message.text(response.message)).toBe("Hello")
      expect(attempts).toBe(1)
      expect(body.locked).toBe(false)
    }),
  )

  it.effect("isolates a sink Effect that fails or defects after invocation", () =>
    Effect.gen(function* () {
      const failed = yield* Deferred.make<void>()
      const defected = yield* Deferred.make<void>()
      let failAttempts = 0
      let defectAttempts = 0

      const failing = () => {
        failAttempts++
        Deferred.doneUnsafe(failed, Effect.void)
        return Effect.fail(new Error("diagnostic effect failure"))
      }
      const defecting = () => {
        defectAttempts++
        Deferred.doneUnsafe(defected, Effect.void)
        return Effect.die(new Error("diagnostic defect"))
      }

      const firstBody = oneChunkSse(
        sseRaw(
          `data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`,
          `data: ${JSON.stringify(finishChunk("stop"))}`,
        ),
      )
      const first = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(firstBody)),
        Effect.provideService(CurrentSseDiagnosticSink, failing),
      )
      yield* Deferred.await(failed)
      yield* Effect.yieldNow
      expect(Message.text(first.message)).toBe("Hello")
      expect(failAttempts).toBe(1)
      expect(firstBody.locked).toBe(false)

      const secondBody = oneChunkSse(
        sseRaw(
          `data: ${JSON.stringify(deltaChunk({ content: "Bye" }))}`,
          `data: ${JSON.stringify(finishChunk("stop"))}`,
        ),
      )
      const second = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(secondBody)),
        Effect.provideService(CurrentSseDiagnosticSink, defecting),
      )
      yield* Deferred.await(defected)
      yield* Effect.yieldNow
      expect(Message.text(second.message)).toBe("Bye")
      expect(defectAttempts).toBe(1)
      expect(secondBody.locked).toBe(false)
    }),
  )

  it.effect("does not delay transport teardown behind a held sink", () =>
    Effect.gen(function* () {
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      let attempts = 0
      const sink = (_summary: SseTransportSummary) =>
        Effect.gen(function* () {
          attempts++
          yield* Deferred.succeed(entered, undefined)
          yield* Deferred.await(release)
        })
      const body = oneChunkSse(
        sseRaw(
          `data: ${JSON.stringify(deltaChunk({ content: "Hello" }))}`,
          `data: ${JSON.stringify(finishChunk("stop"))}`,
        ),
      )
      const response = yield* ai.generate(ai.request({ model, prompt: "Hello" })).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, sink),
      )

      yield* Deferred.await(entered)
      expect(Message.text(response.message)).toBe("Hello")
      expect(body.locked).toBe(false)
      expect(attempts).toBe(1)

      yield* Deferred.succeed(release, undefined)
      yield* Effect.yieldNow
      expect(attempts).toBe(1)
    }),
  )

  it.effect("reports a winning whole-request timer separately from a larger selected idle threshold", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* stalledServer
      const fiber = yield* ai.generate(
        ai.request({ model, prompt: "Hello", http: { timeout: { total: 60_000, chunk: 300_000 } } }),
      ).pipe(
        Effect.provide(server.layer),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(server.stalled)
      yield* Effect.yieldNow
      yield* TestClock.adjust("1 minute")
      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({ _tag: "Timeout", operation: "read", scope: "total" })

      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "timeout",
        readDeadlineSource: "explicit",
        readDeadlineMs: 300_000,
        adaptiveBasisWaitMs: undefined,
        timeoutSource: "whole_request",
      })
      expect(summary.timeoutReadWaitMs).toBe(60_000)
    }),
  )

  it.effect("excludes delayed reader cleanup from fixed idle timeout timing", () => {
    let releaseRead = () => {}
    let releaseCleanup = () => {}

    return Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const readStarted = yield* Deferred.make<void>()
      const cancelStarted = yield* Deferred.make<void>()

      const readHeld = new Promise<void>((resolve) => {
        releaseRead = resolve
      })

      const cleanupHeld = new Promise<void>((resolve) => {
        releaseCleanup = resolve
      })

      const body = new ReadableStream<Uint8Array>(
        {
          pull() {
            Deferred.doneUnsafe(readStarted, Effect.void)
            return readHeld
          },
          cancel() {
            releaseRead()
            Deferred.doneUnsafe(cancelStarted, Effect.void)
            return cleanupHeld
          },
        },
        { highWaterMark: 0 },
      )

      const fiber = yield* ai.generate(
        ai.request({ model, prompt: "Hello", http: { timeout: { chunk: 1_000 } } }),
      ).pipe(
        Effect.provide(respondSse(body)),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
        Effect.flip,
        Effect.forkChild({ startImmediately: true }),
      )

      yield* Deferred.await(readStarted)
      yield* Effect.yieldNow
      yield* TestClock.adjust("1 second")
      yield* Deferred.await(cancelStarted)

      // The read deadline has expired, but reader cleanup has not completed.
      expect(body.locked).toBe(true)

      yield* TestClock.adjust("5 seconds")

      releaseCleanup()

      const error = yield* Fiber.join(fiber)

      expect(error.reason).toMatchObject({
        _tag: "Timeout",
        operation: "read",
        scope: "chunk",
      })

      expect(body.locked).toBe(false)

      const summary = yield* Deferred.await(recorder.delivered)

      expect(recorder.summaries).toHaveLength(1)

      expect(summary).toEqual({
        terminalOutcome: "timeout",
        responseHeaderWaitMs: 0,
        sseStreamDurationMs: 1_000,
        firstReadWaitMs: 1_000,
        maxSuccessfulReadWaitMs: undefined,
        successfulReadCount: 0,
        chunkCount: 0,
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "explicit",
        readDeadlineMs: 1_000,
        adaptiveBasisWaitMs: undefined,
        timeoutReadWaitMs: 1_000,
        timeoutSource: "read_idle",
      })
    }).pipe(
      Effect.ensuring(
        Effect.sync(() => {
          releaseRead()
          releaseCleanup()
        }),
      ),
    )
  })

  it.effect("keeps adaptive controls and other HTTP options through transport merges", () =>
    Effect.sync(() => {
      const merged = mergeTransport(
        {
          http: {
            query: { q: "1" },
            body: { x: 1 },
            encoding: "gzip",
            tls: { cert: "c", key: "k" },
            splashAdaptiveSseTimeout: false,
            splashAdaptiveEndpoint: "http://127.0.0.1:3000/v1",
          },
        },
        { http: { splashAdaptiveSseTimeout: true } },
      )

      expect(merged).toMatchObject({
        http: {
          query: { q: "1" },
          body: { x: 1 },
          encoding: "gzip",
          tls: { cert: "c", key: "k" },
          splashAdaptiveSseTimeout: true,
          splashAdaptiveEndpoint: "http://127.0.0.1:3000/v1",
        },
      })
      expect(mergeTransport({}, undefined)).toEqual({})
    }),
  )
})

describe("SSE adaptive origin evidence", () => {
  const oneShotSse = () => sseEvents(deltaChunk({ content: "Hello" }), finishChunk("stop"))

  const injected =
    (responseUrl: (requestUrl: string) => string) => async (input: string | URL | Request, init?: RequestInit) => {
      const requestUrl = String(input)
      const response = new Response(oneShotSse(), SSE)
      Object.defineProperty(response, "url", { value: responseUrl(requestUrl) })
      return response
    }

  const withSink = <A, E>(
    effect: Effect.Effect<A, E, AI.Services>,
    sink: (summary: SseTransportSummary) => Effect.Effect<unknown>,
  ) =>
    effect.pipe(
      Effect.provide(Layer.mergeAll(AI.layerWith(RequestExecutor.fetchHttp), RequestExecutor.fetchLayer)),
      Effect.provideService(CurrentSseDiagnosticSink, sink),
    )

  it.effect("keeps an attributable injected sender eligible when its resolved URL is the same loopback origin", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const seen: Array<string> = []
      const fetch = Object.assign(
        injected((url) => {
          seen.push(url)
          return url
        }),
        { preconnect: globalThis.fetch.preconnect },
      )
      const response = yield* withSink(
        ai.generate(
          ai.request({
            model: loopbackModel,
            prompt: "Hello",
            http: { ...adaptiveHttp, fetch },
          }),
        ),
        recorder.sink,
      )

      expect(Message.text(response.message)).toBe("Hello")
      expect(seen).toEqual(["http://127.0.0.1:3000/v1/chat/completions"])
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: true,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when the actual injected Web response has no URL", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const fetch = Object.assign(async () => new Response(oneShotSse(), SSE), {
        preconnect: globalThis.fetch.preconnect,
      })
      const response = yield* withSink(
        ai.generate(ai.request({ model: loopbackModel, prompt: "Hello", http: { ...adaptiveHttp, fetch } })),
        recorder.sink,
      )
      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(recorder.summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when an injected sender resolves to another origin", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const fetch = Object.assign(
        injected(() => "http://127.0.0.1:4000/v1/chat/completions"),
        {
          preconnect: globalThis.fetch.preconnect,
        },
      )
      const response = yield* withSink(
        ai.generate(
          ai.request({
            model: loopbackModel,
            prompt: "Hello",
            http: { ...adaptiveHttp, fetch },
          }),
        ),
        recorder.sink,
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        adaptiveSampleCount: 0,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("keeps an attributable same-origin hook eligible", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const hooked = (
        request: HttpClientRequest.HttpClientRequest,
        handler: (
          request: HttpClientRequest.HttpClientRequest,
        ) => Effect.Effect<HttpClientResponse.HttpClientResponse, Error>,
      ) => handler(request)
      const response = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
        { http: hooked },
      ).pipe(
        Effect.provide(respondResolvedSse(oneChunkSse(oneShotSse()))),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: true,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when a hook rewrites the request to another origin", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const rewrite = (
        request: HttpClientRequest.HttpClientRequest,
        handler: (
          request: HttpClientRequest.HttpClientRequest,
        ) => Effect.Effect<HttpClientResponse.HttpClientResponse, Error>,
      ) => handler(HttpClientRequest.setUrl(request, "https://remote.example/v1/chat/completions"))
      const response = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
        { http: rewrite },
      ).pipe(
        Effect.provide(respondSse(oneChunkSse(oneShotSse()))),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when middleware has no attributable sender", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const synthetic = (request: HttpClientRequest.HttpClientRequest) =>
        Effect.succeed(HttpClientResponse.fromWeb(request, new Response(oneShotSse(), SSE)))
      const response = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
        { http: synthetic },
      ).pipe(
        Effect.provide(respondSse(oneChunkSse(oneShotSse()))),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when middleware produces ambiguous multiple sender evidence", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const twice = (
        request: HttpClientRequest.HttpClientRequest,
        handler: (
          request: HttpClientRequest.HttpClientRequest,
        ) => Effect.Effect<HttpClientResponse.HttpClientResponse, Error>,
      ) =>
        Effect.gen(function* () {
          yield* handler(request)
          return yield* handler(request)
        })
      const response = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
        { http: twice },
      ).pipe(
        Effect.provide(respondSse(oneChunkSse(oneShotSse()))),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("keeps a same-origin native loopback response adaptive", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            fetch() {
              return new Response(oneShotSse(), SSE)
            },
          }),
        ),
        (server) => Effect.sync(() => void server.stop(true)),
      )
      const model = OpenAI.openai({ baseURL: `${server.url}v1`, apiKey: "test" }).model("gpt-4.1-mini", { api: "chat-completions" })
      const response = yield* withSink(
        ai.generate(
          ai.request({
            model,
            prompt: "Hello",
            http: {
              splashAdaptiveSseTimeout: true,
              splashAdaptiveEndpoint: `${server.url}v1`,
            },
          }),
        ),
        recorder.sink,
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: true,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when middleware discards the sender response", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const discard = (
        request: HttpClientRequest.HttpClientRequest,
        handler: (
          request: HttpClientRequest.HttpClientRequest,
        ) => Effect.Effect<HttpClientResponse.HttpClientResponse, Error>,
      ) =>
        Effect.gen(function* () {
          yield* handler(request)
          const response = new Response(oneShotSse(), SSE)
          Object.defineProperty(response, "url", { value: request.url })
          return HttpClientResponse.fromWeb(request, response)
        })
      const response = yield* ai.generate(
        ai.request({ model: loopbackModel, prompt: "Hello", http: adaptiveHttp }),
        { http: discard },
      ).pipe(
        Effect.provide(respondResolvedSse(oneChunkSse(oneShotSse()))),
        Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("does not let recursive executor requests contribute provenance", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            fetch() {
              return new Response(oneShotSse(), SSE)
            },
          }),
        ),
        (server) => Effect.sync(() => void server.stop(true)),
      )
      const model = OpenAI.openai({ baseURL: `${server.url}v1`, apiKey: "test" }).model("gpt-4.1-mini", { api: "chat-completions" })
      const recursive = (
        request: HttpClientRequest.HttpClientRequest,
        handler: (
          request: HttpClientRequest.HttpClientRequest,
        ) => Effect.Effect<HttpClientResponse.HttpClientResponse, Error>,
      ) =>
        Effect.gen(function* () {
          const executor = yield* RequestExecutor.Service
          const nested = yield* executor.execute(HttpClientRequest.post(`${server.url}v1/nested`))
          yield* Stream.runDrain(RequestExecutor.responseStream(nested))
          return yield* handler(request)
        })
      const response = yield* withSink(
        ai.generate(
          ai.request({
            model,
            prompt: "Hello",
            http: {
              splashAdaptiveSseTimeout: true,
              splashAdaptiveEndpoint: `${server.url}v1`,
            },
          }),
          { http: recursive },
        ),
        recorder.sink,
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: true,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
      })
    }),
  )

  it.effect("falls back to fixed timing after a real redirect resolves to another origin", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const destination = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            fetch() {
              return new Response(oneShotSse(), SSE)
            },
          }),
        ),
        (server) => Effect.sync(() => void server.stop(true)),
      )
      const origin = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            fetch() {
              return Response.redirect(`${destination.url}v1/chat/completions`, 302)
            },
          }),
        ),
        (server) => Effect.sync(() => void server.stop(true)),
      )
      const model = OpenAI.openai({ baseURL: `${origin.url}v1`, apiKey: "test" }).model("gpt-4.1-mini", { api: "chat-completions" })
      const response = yield* withSink(
        ai.generate(
          ai.request({
            model,
            prompt: "Hello",
            http: {
              splashAdaptiveSseTimeout: true,
              splashAdaptiveEndpoint: `${origin.url}v1`,
            },
          }),
        ),
        recorder.sink,
      )

      expect(Message.text(response.message)).toBe("Hello")
      const summary = yield* Deferred.await(recorder.delivered)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )
})

describe("SSE transport scope lifetime", () => {
  const sseTransport = () => HttpTransport.httpJson<Record<string, unknown>, string>({ framing: Framing.sse })

  const preparedSse = (request: ReturnType<typeof ai.request>) =>
    Effect.gen(function* () {
      const transport = sseTransport()
      const prepared = yield* transport.prepare({
        body: {},
        request,
        endpoint: Endpoint.path<Record<string, unknown>>("/v1/chat/completions", {
          baseURL: "http://127.0.0.1:3000",
        }),
        auth: Auth.none,
        encodeBody: (body) => JSON.stringify(body),
      })
      return { transport, prepared }
    })

  const cancellableBody = Effect.gen(function* () {
    const cancelled = yield* Deferred.make<void>()
    let reads = 0
    let cancels = 0
    let readsAtCancel = 0
    const encoder = new TextEncoder()
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          reads++
          controller.enqueue(encoder.encode(oneChunkSsePayload))
        },
        cancel() {
          readsAtCancel = reads
          cancels++
          Deferred.doneUnsafe(cancelled, Effect.void)
        },
      },
      { highWaterMark: 0 },
    )
    return { body, cancelled, reads: () => reads, cancels: () => cancels, readsAtCancel: () => readsAtCancel }
  })

  const oneChunkSsePayload = sseEvents(deltaChunk({ content: "Hello" }), finishChunk("stop"))

  for (const consume of [false, true]) {
    it.effect(
      consume
        ? "interrupts a demanded SSE bridge during source reader acquisition"
        : "does not enter source acquisition for an unconsumed SSE bridge",
      () =>
        Effect.gen(function* () {
          const source = yield* cancellableBody
          const entered = yield* Deferred.make<void>()
          let started = false
          let released = false
          let bridge: ReadableStream<Uint8Array> | null = null
          const request = HttpClientRequest.get("http://127.0.0.1:3000/v1/chat/completions")
          const raw = HttpClientResponse.fromWeb(request, new Response(source.body, SSE))
          Object.defineProperty(raw, "stream", {
            value: Stream.transformPull(Stream.empty, (pull) =>
              Effect.gen(function* () {
                started = true
                Deferred.doneUnsafe(entered, Effect.void)
                yield* Effect.never
                return pull
              }).pipe(
                Effect.ensuring(
                  Effect.sync(() => {
                    released = true
                  }),
                ),
              ),
            ),
          })
          const layer = dynamicResponse(() => Effect.die("unexpected sender"))

          try {
            yield* Effect.scoped(
              Effect.gen(function* () {
                const executor = yield* RequestExecutor.Service
                const response = yield* RequestExecutor.withTimeout(executor.execute, { chunk: false })(request, () =>
                  Effect.succeed(raw),
                ).pipe(Effect.provideService(CurrentSsePolicy, makeSsePolicy({ adaptive: false })))
                const web = HttpClientResponse.toWeb(response)
                if (web._tag !== "Some" || web.value.body === null) throw new Error("missing timed SSE bridge")
                bridge = web.value.body
                if (consume) {
                  const reader = yield* Stream.runDrain(response.stream).pipe(
                    Effect.forkChild({ startImmediately: true }),
                  )
                  yield* Deferred.await(entered)
                  expect(source.body.locked).toBe(false)
                  expect(source.reads()).toBe(0)
                  yield* Fiber.interrupt(reader)
                }
              }),
            ).pipe(Effect.provide(layer))
            expect(started).toBe(consume)
            expect(released).toBe(consume)
            expect(source.cancels()).toBe(1)
            expect(source.reads()).toBe(0)
            expect(source.body.locked).toBe(false)
          } finally {
            yield* Effect.promise(async () => {
              await bridge?.cancel().catch(() => undefined)
            })
          }
        }),
    )
  }

  it.effect("releases an acquired but unconsumed SSE body without manufacturing a read", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const source = yield* cancellableBody
      const layer = dynamicResponse((input) => Effect.succeed(resolvedResponse(input, source.body)))

      yield* Effect.gen(function* () {
        const executor = yield* RequestExecutor.Service
        const request = ai.request({ model: loopbackModel, prompt: "Hello" })
        const { transport, prepared } = yield* preparedSse(request)

        yield* Effect.scoped(
          Effect.gen(function* () {
            const execution = yield* transport.execute(prepared, request, { http: executor })
            expect(execution.frames).toBeDefined()
            expect(source.reads()).toBe(0)
          }).pipe(Effect.provideService(CurrentSseDiagnosticSink, recorder.sink)),
        )

        yield* Deferred.await(source.cancelled)
        yield* Effect.yieldNow
        // Without downstream demand, neither acquisition nor cleanup may manufacture a read.
        expect(source.readsAtCancel()).toBe(0)
        expect(source.reads()).toBe(0)
        expect(source.cancels()).toBe(1)
        expect(source.body.locked).toBe(false)
        const summary = yield* Deferred.await(recorder.delivered)
        expect(recorder.summaries).toHaveLength(1)
        expect(summary).toMatchObject({
          terminalOutcome: "consumer_cancel",
          successfulReadCount: 0,
          chunkCount: 0,
          splashAdaptiveSseTimeoutEligible: false,
          readDeadlineSource: undefined,
          readDeadlineMs: undefined,
        })
      }).pipe(Effect.provide(layer))
    }),
  )

  it.effect("classifies interruption before the first frame as abort after establishment", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const source = yield* cancellableBody
      const layer = dynamicResponse((input) => Effect.succeed(resolvedResponse(input, source.body)))

      yield* Effect.gen(function* () {
        const executor = yield* RequestExecutor.Service
        const request = ai.request({ model: loopbackModel, prompt: "Hello" })
        const { transport, prepared } = yield* preparedSse(request)
        const established = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()

        const fiber = yield* Effect.scoped(
          Effect.gen(function* () {
            yield* transport.execute(prepared, request, { http: executor })
            Deferred.doneUnsafe(established, Effect.void)
            yield* Deferred.await(release)
          }).pipe(Effect.provideService(CurrentSseDiagnosticSink, recorder.sink)),
        ).pipe(Effect.forkChild({ startImmediately: true }))

        yield* Deferred.await(established)
        yield* Fiber.interrupt(fiber)

        const summary = yield* Deferred.await(recorder.delivered)
        expect(recorder.summaries).toHaveLength(1)
        expect(summary).toMatchObject({
          terminalOutcome: "abort",
          successfulReadCount: 0,
          chunkCount: 0,
          readDeadlineSource: undefined,
          readDeadlineMs: undefined,
        })
        expect(source.reads()).toBe(0)
        expect(source.cancels()).toBe(1)
        expect(source.body.locked).toBe(false)
      }).pipe(Effect.provide(layer))
    }),
  )

  it.effect("emits no summary when the response fails before establishment", () =>
    Effect.gen(function* () {
      const recorder = yield* diagnosticRecorder
      const layer = dynamicResponse((input) =>
        Effect.succeed(
          input.respond(oneChunkSse(oneChunkSsePayload), {
            status: 500,
            headers: SSE.headers,
          }),
        ),
      )

      yield* Effect.gen(function* () {
        const executor = yield* RequestExecutor.Service
        const request = ai.request({ model: loopbackModel, prompt: "Hello" })
        const { transport, prepared } = yield* preparedSse(request)

        const exit = yield* Effect.scoped(transport.execute(prepared, request, { http: executor })).pipe(
          Effect.provideService(CurrentSseDiagnosticSink, recorder.sink),
          Effect.exit,
        )

        expect(Exit.isFailure(exit)).toBe(true)
        yield* Effect.yieldNow
        expect(recorder.summaries).toHaveLength(0)
      }).pipe(Effect.provide(layer))
    }),
  )

  it.effect("bounds a stalled unsuccessful response body by the finite chunk deadline", () =>
    Effect.gen(function* () {
      const held = yield* heldSseBody(sseEvents(deltaChunk({ content: "Hello" }), finishChunk("stop")))
      const layer = dynamicResponse((input) =>
        Effect.succeed(input.respond(held.body, { status: 500, headers: SSE.headers })),
      )
      const fiber = yield* ai.generate(
        ai.request({
          model: loopbackModel,
          prompt: "Hello",
          http: { timeout: { headers: false, total: false, chunk: 1_000 } },
        }),
      ).pipe(Effect.provide(layer), Effect.flip, Effect.forkChild({ startImmediately: true }))

      // The executor has begun consuming the unsuccessful body and is parked on the held read.
      yield* Deferred.await(held.readStarted)
      yield* Effect.yieldNow
      expect(fiber.pollUnsafe()).toBeUndefined()

      yield* TestClock.adjust("1 second")
      const error = yield* Fiber.join(fiber)

      expect(error.reason.http?.status).toBe(500)
      expect(String((error.reason as { readonly cause?: unknown }).cause)).toContain(
        "Timed out waiting for response data",
      )
      yield* Deferred.await(held.cancelled)
      expect(held.body.locked).toBe(false)
    }),
  )
})
