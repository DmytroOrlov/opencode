import { CurrentGenerationDispatch } from "@opencode/ai/experimental"
import { describe, expect, test } from "bun:test"
import { AI, ai, AIError, Message, WebSocket } from "@opencode/ai/effect"
import { model as openai } from "@opencode/ai/providers/openai"
import { SessionModelTransport } from "@opencode/core/session/model-transport"
import { WebSocketConstructor } from "@opencode/core/effect/websocket-constructor"
import { Session } from "@opencode/schema/session"
import { Context, Effect, Layer, Stream } from "effect"
import { HttpClient } from "effect/http"
import { httpClientLayer } from "@opencode/util/effect/app-node-platform"
import { makeWebSocketServer, type WebSocketServerFixture, type WebSocketServerOptions } from "./lib/websocket-server"

const sessionID = Session.ID.make("ses_live_websocket")

const withServer = <A>(
  options: WebSocketServerOptions,
  effect: (server: WebSocketServerFixture) => Effect.Effect<A, unknown, SessionModelTransport.Service>,
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const server = yield* makeWebSocketServer(options)
      return yield* effect(server).pipe(Effect.provide(SessionModelTransport.layer))
    }).pipe(Effect.scoped, Effect.provide(WebSocketConstructor.layer)),
  )

describe("SessionModelTransport local WebSocket server", () => {
  test("continues a real Responses connection with only the appended input", async () => {
    const requests: Array<Record<string, unknown>> = []
    await withServer(
      {
        message: (socket, message) => {
          const request = JSON.parse(message.toString())
          requests.push(request)
          const index = requests.length
          const id = `msg_${index}`
          const text = index === 1 ? "Hello" : "Brief"
          const reasoning = { type: "reasoning", id: `rs_${index}`, summary: [], encrypted_content: "stream-encrypted" }
          const item = {
            type: "message",
            id,
            status: "completed",
            role: "assistant",
            content: [{ type: "output_text", text, annotations: [], logprobs: [] }],
          }
          socket.send(JSON.stringify({ type: "response.created", response: { id: `resp_${index}` } }))
          socket.send(JSON.stringify({ type: "response.output_item.done", item: reasoning }))
          socket.send(JSON.stringify({ type: "response.output_item.added", item: { type: "message", id } }))
          socket.send(JSON.stringify({ type: "response.output_text.delta", item_id: id, delta: text }))
          socket.send(JSON.stringify({ type: "response.output_text.done", item_id: id, text }))
          socket.send(
            JSON.stringify({
              type: "response.output_item.done",
              item,
            }),
          )
          socket.send(
            JSON.stringify({
              type: "response.completed",
              response: {
                id: `resp_${index}`,
                output: [{ ...reasoning, encrypted_content: "terminal-encrypted" }, item],
              },
            }),
          )
        },
      },
      (server) =>
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const pooled = transport.context(undefined)
          const model = openai("gpt-5.2", {
            baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
            apiKey: "local",
          })
          const client = AI.Service
          const layer = AI.layer.pipe(
            Layer.provide(
              Layer.succeed(
                HttpClient.HttpClient,
                HttpClient.make(() => Effect.die("Unexpected HTTP request")),
              ),
            ),
          )

          const first = yield* client
            .use((llm) => llm.generate(ai.request({ model, prompt: "First" }), { webSocket: { session: sessionID } }))
            .pipe(Effect.provide(layer), Effect.provideContext(pooled))
          const second = yield* client
            .use((llm) =>
              llm.generate(
                ai.request({
                  model,
                  messages: [Message.user("First"), first.message, Message.user("Be brief")],
                }),
                { webSocket: { session: sessionID } },
              ),
            )
            .pipe(Effect.provide(layer), Effect.provideContext(pooled))

          expect(Message.text(first.message)).toBe("Hello")
          expect(Message.text(second.message)).toBe("Brief")
          expect(server.state.opens).toBe(1)
          expect(requests[1]).toMatchObject({
            previous_response_id: "resp_1",
            input: [{ role: "user", content: [{ type: "input_text", text: "Be brief" }] }],
          })
        }),
    )
  })

  test("production layer continues a real Responses connection over one socket", async () => {
    const requests: Array<Record<string, unknown>> = []
    await withServer(
      {
        message: (socket, message) => {
          const request = JSON.parse(message.toString())
          requests.push(request)
          const index = requests.length
          const id = `msg_${index}`
          const text = index === 1 ? "Hello" : "Brief"
          const reasoning = { type: "reasoning", id: `rs_${index}`, summary: [], encrypted_content: "stream-encrypted" }
          const item = {
            type: "message",
            id,
            status: "completed",
            role: "assistant",
            content: [{ type: "output_text", text, annotations: [], logprobs: [] }],
          }
          socket.send(JSON.stringify({ type: "response.created", response: { id: `resp_${index}` } }))
          socket.send(JSON.stringify({ type: "response.output_item.done", item: reasoning }))
          socket.send(JSON.stringify({ type: "response.output_item.added", item: { type: "message", id } }))
          socket.send(JSON.stringify({ type: "response.output_text.delta", item_id: id, delta: text }))
          socket.send(JSON.stringify({ type: "response.output_text.done", item_id: id, text }))
          socket.send(JSON.stringify({ type: "response.output_item.done", item }))
          socket.send(
            JSON.stringify({
              type: "response.completed",
              response: {
                id: `resp_${index}`,
                output: [{ ...reasoning, encrypted_content: "terminal-encrypted" }, item],
              },
            }),
          )
        },
      },
      (server) =>
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const pooled = transport.context(undefined)
          const model = openai("gpt-5.2", {
            baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
            apiKey: "local",
          })
          const layer = AI.layer.pipe(
            Layer.provide(
              Layer.succeed(
                HttpClient.HttpClient,
                HttpClient.make(() => Effect.die("Unexpected HTTP request")),
              ),
            ),
          )

          const first = yield* AI.Service.use((llm) =>
            llm.generate(ai.request({ model, prompt: "First" }), { webSocket: { session: sessionID } }),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled))
          const second = yield* AI.Service.use((llm) =>
            llm.generate(
              ai.request({
                model,
                messages: [Message.user("First"), first.message, Message.user("Be brief")],
              }),
              { webSocket: { session: sessionID } },
            ),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled))

          expect(Message.text(first.message)).toBe("Hello")
          expect(Message.text(second.message)).toBe("Brief")
          expect(server.state.opens).toBe(1)
          expect(server.state.upgrades).toBe(1)
          expect(requests[1]).toMatchObject({
            previous_response_id: "resp_1",
            input: [{ role: "user", content: [{ type: "input_text", text: "Be brief" }] }],
          })
        }),
    )
  })

  test("clears a rejected continuation and keeps one provider request per attempt", async () => {
    const requests: Array<Record<string, unknown>> = []
    await withServer(
      {
        message: (socket, message) => {
          requests.push(JSON.parse(message.toString()))
          const index = requests.length
          if (index === 2) {
            socket.send(
              JSON.stringify({
                type: "error",
                error: { code: "previous_response_not_found", message: "Missing response" },
              }),
            )
            return
          }
          const id = `msg_${index}`
          const text = index === 1 ? "Hello" : "Recovered"
          socket.send(JSON.stringify({ type: "response.created", response: { id: `resp_${index}` } }))
          socket.send(JSON.stringify({ type: "response.output_item.added", item: { type: "message", id } }))
          socket.send(JSON.stringify({ type: "response.output_text.delta", item_id: id, delta: text }))
          socket.send(JSON.stringify({ type: "response.output_text.done", item_id: id, text }))
          socket.send(
            JSON.stringify({
              type: "response.output_item.done",
              item: {
                type: "message",
                id,
                role: "assistant",
                content: [{ type: "output_text", text }],
              },
            }),
          )
          socket.send(JSON.stringify({ type: "response.completed", response: { id: `resp_${index}` } }))
        },
      },
      (server) =>
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const pooled = transport.context(undefined)
          const model = openai("gpt-5.2", {
            baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
            apiKey: "local",
          })
          const layer = AI.layer.pipe(
            Layer.provide(
              Layer.succeed(
                HttpClient.HttpClient,
                HttpClient.make(() => Effect.die("Unexpected HTTP request")),
              ),
            ),
          )
          const request = ai.request({
            model,
            messages: [Message.user("First"), Message.assistant("Hello"), Message.user("Continue")],
          })

          yield* AI.Service.use((llm) =>
            llm.generate(ai.request({ model, prompt: "First" }), { webSocket: { session: sessionID } }),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled))
          const rejected = yield* AI.Service.use((llm) =>
            llm.generate(request, { webSocket: { session: sessionID } }),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled), Effect.flip)
          const recovered = yield* AI.Service.use((llm) =>
            llm.generate(request, { webSocket: { session: sessionID } }),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled))

          expect(rejected.reason).toMatchObject({
            _tag: "Network",
            delivery: "rejected",
            recovery: "retry-full",
          })
          expect(Message.text(recovered.message)).toBe("Recovered")
          expect(requests).toHaveLength(3)
          expect(requests[1]).toHaveProperty("previous_response_id", "resp_1")
          expect(requests[2]).not.toHaveProperty("previous_response_id")
          expect(server.state.opens).toBe(2)
        }),
    )
  })

  test("an independent WebSocket call inside HTTP middleware cannot claim the outer generation", async () => {
    const events: string[] = []
    await withServer(
      {
        message(socket) {
          events.push("nested frame")
          const item = {
            type: "message",
            id: "msg_nested",
            role: "assistant",
            status: "completed",
            content: [{ type: "output_text", text: "Nested", annotations: [], logprobs: [] }],
          }
          socket.send(JSON.stringify({ type: "response.created", response: { id: "resp_nested" } }))
          socket.send(JSON.stringify({ type: "response.output_item.done", item }))
          socket.send(JSON.stringify({ type: "response.completed", response: { id: "resp_nested", output: [item] } }))
        },
      },
      (server) =>
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const model = openai("gpt-5.2", {
            baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
            apiKey: "local",
          })
          const layer = AI.layerWith(
            httpClientLayer(
              Object.assign(
                async () => {
                  events.push("outer fetch")
                  return new Response(null, { status: 500 })
                },
                { preconnect: fetch.preconnect },
              ),
            ),
          )
          const error = yield* AI.Service.use((llm) =>
            llm.generate(ai.request({ model, prompt: "Outer" }), {
              http: (request, forward) =>
                Effect.gen(function* () {
                  const nested = yield* llm.generate(ai.request({ model, prompt: "Inner" }), {
                    webSocket: { session: sessionID },
                  })
                  events.push(Message.text(nested.message))
                  return yield* forward(request)
                }),
            }),
          ).pipe(
            Effect.provideService(CurrentGenerationDispatch, {
              accept: Effect.sync(() => {
                events.push("outer claim")
                return false
              }),
            }),
            Effect.provide(layer),
            Effect.provideContext(transport.context(undefined)),
            Effect.flip,
          )
          expect(events).toEqual(["nested frame", "Nested", "outer claim"])
          expect(server.state.messages).toHaveLength(1)
          expect(error.reason).toMatchObject({ code: "generation-superseded", transport: "http", delivery: "not-sent" })
        }),
    )
  })

  test("an independent HTTP call inside the WebSocket send hook cannot claim the outer generation", async () => {
    const events: string[] = []
    await withServer(
      {
        http: async (request) => {
          events.push((await request.text()).includes("Inner") ? "inner HTTP" : "unexpected HTTP")
          const item = {
            type: "message",
            id: "msg_inner",
            role: "assistant",
            status: "completed",
            content: [{ type: "output_text", text: "Nested", annotations: [], logprobs: [] }],
          }
          const frames = [
            { type: "response.created", response: { id: "resp_inner" } },
            { type: "response.output_item.done", item },
            { type: "response.completed", response: { id: "resp_inner", output: [item] } },
          ]
          return new Response(
            frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join("") + "data: [DONE]\n\n",
            {
              headers: { "content-type": "text/event-stream" },
            },
          )
        },
      },
      (server) =>
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const model = openai("gpt-5.2", {
            baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
            apiKey: "local",
          })
          const llm = yield* AI.Service
          const pooled = transport.context({
            send: (frame) =>
              Effect.gen(function* () {
                events.push("send hook")
                const nested = yield* llm.generate(ai.request({ model, prompt: "Inner" })).pipe(Effect.result)
                events.push(nested._tag === "Success" ? Message.text(nested.success.message) : "nested failed")
                return frame
              }),
          })
          const error = yield* llm
            .generate(ai.request({ model, prompt: "Outer" }), {
              webSocket: { session: sessionID },
            })
            .pipe(
              Effect.provideService(CurrentGenerationDispatch, {
                accept: Effect.sync(() => {
                  events.push("outer claim")
                  return false
                }),
              }),
              Effect.provideContext(pooled),
              Effect.flip,
            )
          expect(events).toEqual(["send hook", "inner HTTP", "Nested", "outer claim"])
          expect(error.reason).toMatchObject({
            code: "generation-superseded",
            transport: "websocket",
            delivery: "not-sent",
          })
          expect(server.state.opens).toBe(1)
          expect(server.state.messages).toEqual([])
        }).pipe(Effect.provide(AI.layerWith(httpClientLayer(fetch)))),
    )
  })

  test("does not send a stale generation over a real connection", async () => {
    await withServer({ message: () => {} }, (server) =>
      Effect.gen(function* () {
        const transport = yield* SessionModelTransport.Service
        const pooled = transport.context(undefined)
        const model = openai("gpt-5.2", {
          baseURL: server.url.replace(/^ws/, "http").replace(/responses$/, ""),
          apiKey: "local",
        })
        const layer = AI.layer.pipe(
          Layer.provide(
            Layer.succeed(
              HttpClient.HttpClient,
              HttpClient.make(() => Effect.die("Unexpected HTTP request")),
            ),
          ),
        )
        let accepts = 0
        const error = yield* AI.Service.use((llm) =>
          llm.generate(ai.request({ model, prompt: "Hello" }), {
            webSocket: { session: sessionID },
          }),
        ).pipe(
          Effect.provideService(CurrentGenerationDispatch, {
            accept: Effect.sync(() => {
              accepts++
              return false
            }),
          }),
          Effect.provide(layer),
          Effect.provideContext(pooled),
          Effect.flip,
        )

        expect(error.reason).toMatchObject({
          _tag: "Network",
          code: "generation-superseded",
          delivery: "not-sent",
        })
        expect(accepts).toBe(1)
        expect(server.state.messages).toEqual([])
      }),
    )
  })

  test("revalidates one generation before a definitive not-sent HTTP replacement", async () => {
    let accepts = 0
    let httpSends = 0
    const frames = [
      { type: "response.created", response: { id: "resp_http" } },
      {
        type: "response.output_item.done",
        item: {
          type: "message",
          id: "msg_http",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: "Hi", annotations: [], logprobs: [] }],
        },
      },
      {
        type: "response.completed",
        response: {
          id: "resp_http",
          status: "completed",
          output: [
            {
              type: "message",
              id: "msg_http",
              role: "assistant",
              status: "completed",
              content: [{ type: "output_text", text: "Hi", annotations: [], logprobs: [] }],
            },
          ],
        },
      },
    ]
      .map((frame) => `data: ${JSON.stringify(frame)}\n\n`)
      .join("") + "data: [DONE]\n\n"
    await Effect.runPromise(
      Effect.gen(function* () {
        const pool = yield* WebSocket.pool({
          connector: {
            connect: () =>
              Effect.succeed({
                send: () =>
                  Effect.fail(
                    new AIError({
                      reason: new AIError.Network({
                        message: "WebSocket is not open",
                        transport: "websocket",
                        operation: "write",
                        phase: "send",
                        delivery: "not-sent",
                      }),
                    }),
                  ),
                receive: Stream.never,
                close: Effect.void,
              }),
          },
        })
        const model = openai("gpt-5.2", { baseURL: "https://provider.example/v1", apiKey: "local" })
        const layer = AI.layerWith(
          httpClientLayer(
            Object.assign(
              async () => {
                httpSends++
                return new Response(frames, { headers: { "content-type": "text/event-stream" } })
              },
              { preconnect: fetch.preconnect },
            ),
          ),
        )
        const pooled = Context.make(WebSocket.Service, pool)
        const dispatch = {
          accept: Effect.sync(() => {
            accepts++
            return true
          }),
        }
        const generate = (session: string) =>
          AI.Service.use((llm) =>
            llm.generate(ai.request({ model, prompt: "Hello" }), { webSocket: { session } }),
          ).pipe(Effect.provide(layer), Effect.provideContext(pooled))

        // The frame is fresh but definitely unsent. Supersede just before the HTTP replacement.
        let checks = 0
        const stale = yield* generate("stale").pipe(
          Effect.provideService(CurrentGenerationDispatch, { accept: Effect.sync(() => ++checks === 1) }),
          Effect.flip,
        )
        expect(stale.reason).toMatchObject({ code: "generation-superseded", transport: "http", delivery: "not-sent" })
        expect(checks).toBe(2)
        expect(httpSends).toBe(0)

        const response = yield* generate(sessionID).pipe(Effect.provideService(CurrentGenerationDispatch, dispatch))

        expect(Message.text(response.message)).toBe("Hi")
      }).pipe(Effect.scoped),
    )
    expect(httpSends).toBe(1)
    expect(accepts).toBe(2)
    console.log("WS not-sent to HTTP: stale checks=2 sends=0, fresh checks=2 sends=1")
  })
})
