import { describe, expect } from "bun:test"
import {
  AI,
  AssistantMessage,
  Message,
  ReasoningPart,
  SystemPart,
  TextPart,
  ToolDefinition,
  type LLMRequest,
} from "@opencode/ai/effect"
import { ChatCompletions } from "@opencode/ai/apis"
import { CurrentSseDiagnosticSink, RequestExecutor, type HttpMiddleware, type SseTransportSummary } from "@opencode/ai/experimental"
import { Agent } from "@opencode/schema/agent"
import { Money } from "@opencode/schema/money"
import { Session } from "@opencode/schema/session"
import type { SessionRequestKind, SessionRequestMessage } from "@opencode/plugin/effect/session"
import { Flag } from "@opencode/core/flag"
import { Location } from "@opencode/core/location"
import { PluginHooks } from "@opencode/core/plugin/hooks"
import { Project } from "@opencode/core/project"
import { AbsolutePath } from "@opencode/core/schema"
import { SessionModelRequest } from "@opencode/core/session/model-request"
import { SessionSystemPrompt } from "@opencode/core/session/system-prompt"
import { SessionModelTransport } from "@opencode/core/session/model-transport"
import { SessionRunnerModel } from "@opencode/core/session/runner/model"
import { Context, DateTime, Deferred, Effect, Exit } from "effect"
import PROMPT_ANTHROPIC from "../src/plugin/system-prompt/anthropic.txt"
import PROMPT_GPT from "../src/plugin/system-prompt/gpt.txt"
import PROMPT_GPT_6_2 from "../src/plugin/system-prompt/gpt-6.2.txt"
import PROMPT_ASTRA from "../src/plugin/system-prompt/gpt-astra.txt"
import PROMPT_META from "../src/plugin/system-prompt/meta.txt"
import PROMPT_KIMI from "../src/plugin/system-prompt/kimi.txt"
import { HttpClientRequest, HttpClientResponse } from "effect/http"
import { testEffect } from "./lib/effect"
import { PluginTestLayer } from "./plugin/fixture"
import { languageModel } from "../../ai/test/lib/model"

const it = testEffect(PluginTestLayer)

const KINDS: ReadonlyArray<SessionRequestKind> = ["primary", "compaction", "title", "generate"]

const session = Session.Info.make({
  id: Session.ID.make("ses_hook_kind"),
  projectID: Project.ID.global,
  cost: Money.USD.zero,
  tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
  location: Location.Ref.make({ directory: AbsolutePath.make("/project") }),
})
const model = SessionRunnerModel.resolved(
  languageModel({
    id: "gpt-5.5",
    provider: "test",
    api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1" }),
  }),
  {
    capabilities: { tools: true, input: ["text"], output: ["text"] },
    cost: [],
    limit: { context: 200_000, output: 32_000 },
  },
)
const transport = SessionModelTransport.Service.of({
  context: () => Context.empty(),
  close: () => Effect.void,
  closeAll: Effect.void,
})

describe("SessionModelRequest HTTP hooks", () => {
  it.effect("passes declared freeform formats through for the AI package to match against the model", () =>
    Effect.gen(function* () {
      const inputSchema = { type: "object", properties: { value: { type: "string" } }, required: ["value"] }
      const formats = [
        { type: "text" },
        { type: "regex", pattern: "[0-9]+" },
        { type: "lark", grammar: 'start: "x"' },
      ] as const
      const tools = {
        definitions: formats.map(
          (freeform) => new ToolDefinition({ name: freeform.type, description: "", inputSchema, freeform }),
        ),
        execute: () => Effect.die("unused tool execution"),
      }
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const cases: Array<typeof model.capabilities.freeform> = [undefined, [], ["text", "lark"], ["regex"]]
      for (const supported of cases) {
        const prepared = yield* requests.primary({
          session,
          agent: Agent.ID.make("build"),
          model: { ...model, capabilities: { ...model.capabilities, freeform: supported } },
          system: [],
          messages: [],
          tools,
        })
        expect(
          prepared.request.tools.map((tool) => tool.type === "tool" && [tool.name, tool.inputSchema, tool.freeform]),
        ).toEqual(formats.map((format) => [format.type, inputSchema, format]))
      }
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("tags every Session request kind on http.request and http.response", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const seen: Array<{ hook: string; kind: SessionRequestKind; agent: Agent.ID }> = []
      yield* hooks.register("session", "http.request", (event) =>
        Effect.sync(() => {
          seen.push({ hook: "request", kind: event.kind, agent: event.agent })
        }),
      )
      yield* hooks.register("session", "http.response", (event) =>
        Effect.sync(() => {
          seen.push({ hook: "response", kind: event.kind, agent: event.agent })
        }),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))

      for (const kind of KINDS) {
        const prepared = yield* requests[kind]({
          session,
          agent: Agent.ID.make("build"),
          model,
          system: [],
          messages: [],
        })
        const http = prepared.options.http
        if (!http) throw new Error(`Expected HTTP middleware for ${kind}`)
        yield* http(HttpClientRequest.post("https://example.test/v1/chat/completions"), (request) =>
          Effect.succeed(HttpClientResponse.fromWeb(request, new Response("{}", { status: 200 }))),
        )
      }

      expect(seen).toEqual(
        KINDS.flatMap((kind) => [
          { hook: "request", kind, agent: Agent.ID.make("build") },
          { hook: "response", kind, agent: Agent.ID.make("build") },
        ]),
      )
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("propagates fresh adaptive SSE policy to primary and compaction after the endpoint hook", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      let hookedBaseURL = "http://127.0.0.1:4000/v1"
      yield* hooks.register("session", "model.request", (event) =>
        Effect.sync(() => {
          event.baseURL = hookedBaseURL
        }),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const adaptive = {
        ...SessionRunnerModel.resolved(
          languageModel({
            id: "gpt-5.5",
            provider: "test",
            api: ChatCompletions.with({ baseURL: "https://original.example/v1" }),
          }),
          {
            capabilities: { tools: true, input: ["text"], output: ["text"] },
            cost: [],
            limit: { context: 200_000, output: 32_000 },
          },
        ),
        splashAdaptiveSseTimeout: true,
      }
      const prepare = (kind: SessionRequestKind) =>
        requests[kind]({
          session,
          agent: Agent.ID.make("build"),
          model: adaptive,
          system: [],
          messages: [],
        })

      const primary = yield* prepare("primary")
      expect(primary.request.http).toMatchObject({
        splashAdaptiveSseTimeout: true,
        splashAdaptiveEndpoint: "http://127.0.0.1:4000/v1",
      })

      const compaction = yield* prepare("compaction")
      expect(compaction.request.http).toMatchObject({
        splashAdaptiveSseTimeout: true,
        splashAdaptiveEndpoint: "http://127.0.0.1:4000/v1",
      })

      for (const kind of ["title", "generate"] as const) {
        const prepared = yield* prepare(kind)
        expect(prepared.request.http).not.toHaveProperty("splashAdaptiveSseTimeout")
        expect(prepared.request.http).not.toHaveProperty("splashAdaptiveEndpoint")
      }

      // Every eligible request reads the endpoint hook's current value, so a later attempt never reuses a prior origin.
      hookedBaseURL = "http://127.0.0.1:4001/v1"
      const fresh = yield* prepare("compaction")
      expect(fresh.request.http).toMatchObject({
        splashAdaptiveSseTimeout: true,
        splashAdaptiveEndpoint: "http://127.0.0.1:4001/v1",
      })
      expect(compaction.request.http).not.toBe(fresh.request.http)
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("sends a kept request's original body and a replaced request's new body", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      let replace = false
      yield* hooks.register("session", "http.request", (event) =>
        Effect.sync(() => {
          if (replace) {
            event.request = new Request(event.request.url, { method: "POST", body: '{"replaced":true}' })
            return
          }
          event.request.headers.set("x-plugin", "kept")
        }),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: [],
        messages: [],
      })
      const http = prepared.options.http
      if (!http) throw new Error("Expected HTTP middleware")
      const original = HttpClientRequest.post("https://example.test/v1/chat/completions").pipe(
        HttpClientRequest.bodyText('{"messages":[]}', "application/json"),
      )
      const send = () => {
        const sent: HttpClientRequest.HttpClientRequest[] = []
        return http(original, (request) =>
          Effect.sync(() => {
            sent.push(request)
            return HttpClientResponse.fromWeb(request, new Response("{}", { status: 200 }))
          }),
        ).pipe(Effect.map(() => sent[0]!))
      }

      const kept = yield* send()
      expect(kept.body).toBe(original.body)
      expect(kept.headers["x-plugin"]).toBe("kept")

      replace = true
      const replaced = yield* send()
      expect(replaced.body._tag).toBe("Uint8Array")
      if (replaced.body._tag !== "Uint8Array") return
      expect(new TextDecoder().decode(replaced.body.body)).toBe('{"replaced":true}')
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("answers a request with a response an http.request hook supplies, without sending it", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const seen: string[] = []
      yield* hooks.register("session", "http.request", (event) =>
        Effect.sync(() => {
          seen.push(`request:${"response" in event}`)
          event.response = Response.json({ error: { message: "answered by plugin" } }, { status: 403 })
        }),
      )
      yield* hooks.register("session", "http.response", (event) =>
        Effect.sync(() => void seen.push(`response:${event.response.status}`)),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: [],
        messages: [],
      })
      const http = prepared.options.http
      if (!http) throw new Error("Expected HTTP middleware")
      let sent = 0
      const response = yield* http(HttpClientRequest.post("https://example.test/v1/chat/completions"), (request) =>
        Effect.sync(() => {
          sent += 1
          return HttpClientResponse.fromWeb(request, new Response("{}", { status: 200 }))
        }),
      )

      expect(sent).toBe(0)
      expect(response.status).toBe(403)
      expect(yield* response.json).toEqual({ error: { message: "answered by plugin" } })
      expect(seen).toEqual(["request:true", "response:403"])
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("keeps hook edits to a tool schema out of later requests", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      yield* hooks.register("session", "context", (event) =>
        Effect.sync(() => {
          const input = event.tools.lookup!.input as { required: string[] }
          input.required.push("extra")
        }),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const inputSchema = { type: "object", properties: { id: { type: "string" } }, required: ["id"] }
      const tools = {
        definitions: [new ToolDefinition({ name: "lookup", description: "Lookup", inputSchema })],
        execute: () => Effect.die("unused tool execution"),
      }

      const required = yield* Effect.forEach([1, 2], () =>
        requests.primary({ session, agent: Agent.ID.make("build"), model, system: [], messages: [], tools }).pipe(
          Effect.map((prepared) => {
            const tool = prepared.request.tools[0]
            return tool?.type === "tool" ? tool.inputSchema.required : undefined
          }),
        ),
      )

      expect(required).toEqual([
        ["id", "extra"],
        ["id", "extra"],
      ])
      expect(inputSchema.required).toEqual(["id"])
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  const signed = (signature: string) => ({ test: { signature } })
  const transcript = [
    Message.assistant([ReasoningPart.make("Think", { native: signed("stored") }), TextPart.make("Answer")]),
  ]
  const sent = (signature: string) => [
    ReasoningPart.make("Think", { native: signed(signature) }),
    TextPart.make("Answer"),
  ]
  const editReasoning = (
    messages: Array<SessionRequestMessage>,
    edit: (part: Extract<SessionRequestMessage["content"][number], { type: "reasoning" }>) => object,
  ) =>
    messages.map((message) =>
      message.role === "assistant"
        ? { ...message, content: message.content.map((part) => (part.type === "reasoning" ? edit(part) : part)) }
        : message,
    ) as Array<SessionRequestMessage>

  it.effect("lets message hooks read and edit providerMetadata as before", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const seen: unknown[] = []
      const hook = (event: { messages: Array<SessionRequestMessage> }) =>
        Effect.sync(() => {
          const [reasoning] = event.messages[0]?.content ?? []
          seen.push(reasoning?.type === "reasoning" ? reasoning.providerMetadata : undefined)
          event.messages = editReasoning(event.messages, (part) => ({ ...part, providerMetadata: signed("edited") }))
        })
      yield* hooks.register("session", "context", hook)
      yield* hooks.register("session", "compaction", hook)
      yield* hooks.register("session", "generate", hook)
      yield* hooks.register("session", "title", hook)
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))

      for (const kind of KINDS) {
        const prepared = yield* requests[kind]({
          session,
          agent: Agent.ID.make("build"),
          model,
          system: [],
          messages: transcript,
        })
        expect(prepared.request.messages[0]?.content).toEqual(sent("edited"))
      }
      expect(seen).toEqual(KINDS.map(() => signed("stored")))
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("lets message hooks set native and rebuild messages with AI constructors", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const edits = [
        (messages: Array<SessionRequestMessage>) =>
          editReasoning(messages, (part) => ({ ...part, native: signed("edited") })),
        (messages: Array<SessionRequestMessage>) =>
          messages.map((message) =>
            message.role === "assistant"
              ? new AssistantMessage({ ...message, content: [...message.content] })
              : message,
          ),
      ]
      let edit = edits[0]!
      const seen: unknown[] = []
      yield* hooks.register("session", "context", (event) =>
        Effect.sync(() => {
          event.messages = edit(event.messages)
        }),
      )
      // A later plugin still reads `providerMetadata`, whatever the earlier one did.
      yield* hooks.register("session", "context", (event) =>
        Effect.sync(() => {
          const [reasoning] = event.messages[0]?.content ?? []
          seen.push(reasoning?.type === "reasoning" ? reasoning.providerMetadata : undefined)
        }),
      )
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const content = yield* Effect.forEach(edits, (next) => {
        edit = next
        return requests
          .primary({ session, agent: Agent.ID.make("build"), model, system: [], messages: transcript })
          .pipe(Effect.map((prepared) => prepared.request.messages[0]?.content))
      })

      expect(content).toEqual([sent("edited"), sent("stored")])
      expect(seen).toEqual([signed("edited"), signed("stored")])
    }).pipe(Effect.provideService(SessionModelTransport.Service, transport)),
  )

  it.effect("offers WebSocket alongside HTTP hooks and routes the WebSocket hooks", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const seen: string[] = []
      yield* hooks.register("session", "http.request", () => Effect.sync(() => void seen.push("http.request")))
      yield* hooks.register("session", "experimental.ws.handshake", (event) =>
        Effect.sync(() => {
          seen.push(`handshake:${event.kind}:${event.url}`)
          event.headers.authorization = "Bearer minted"
          delete event.headers["api-key"]
        }),
      )
      yield* hooks.register("session", "experimental.ws.send", (event) =>
        Effect.sync(() => {
          seen.push(`send:${event.kind}:${event.frame}`)
          event.frame = `${event.frame}+plugin`
        }),
      )
      yield* hooks.register("session", "experimental.ws.receive", (event) =>
        Effect.sync(() => {
          seen.push(`receive:${event.kind}:${event.frame}`)
          event.frame = event.frame.toUpperCase()
        }),
      )
      let interceptor: SessionModelTransport.Interceptor | undefined
      const websocketTransport = SessionModelTransport.Service.of({
        context: (given) => {
          interceptor = given
          return Context.empty()
        },
        close: () => Effect.void,
        closeAll: Effect.void,
      })
      const requests = yield* SessionModelRequest.Service.pipe(
        Effect.provide(SessionModelRequest.layer),
        Effect.provideService(SessionModelTransport.Service, websocketTransport),
      )
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model: SessionRunnerModel.resolved(
          languageModel({
            id: "gpt-5.5",
            provider: "test",
            api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1" }),
          }),
          {
            capabilities: { tools: true, input: ["text"], output: ["text"] },
            cost: [],
            limit: { context: 200_000, output: 32_000 },
            transport: "websocket",
          },
        ),
        system: [],
        messages: [],
        webSocket: "session",
      })

      expect(prepared.options.http).toBeDefined()
      expect(prepared.options.webSocket).toBeDefined()
      if (!interceptor?.handshake || !interceptor.send || !interceptor.receive)
        throw new Error("Expected a full WebSocket interceptor")
      const bound = [
        yield* interceptor.handshake({ url: "wss://example.test/v1/responses", headers: { "api-key": "k" } }),
      ]
      const frames = [yield* interceptor.send("create"), yield* interceptor.receive("created")]
      expect(bound).toEqual([{ url: "wss://example.test/v1/responses", headers: { authorization: "Bearer minted" } }])
      expect(frames).toEqual(["create+plugin", "CREATED"])
      expect(seen).toEqual([
        "handshake:primary:wss://example.test/v1/responses",
        "send:primary:create",
        "receive:primary:created",
      ])
    }),
  )
})

describe("SessionModelRequest Code Mode parallel guidance", () => {
  const makeTools = (names: ReadonlyArray<string>) => ({
    definitions: names.map(
      (name) =>
        new ToolDefinition({
          name,
          description: name,
          inputSchema: { type: "object", properties: {} },
        }),
    ),
    execute: () => Effect.die("unused tool execution"),
  })

  it.effect("replaces only the parallel line when full_codemode is on and execute is offered", () =>
    Effect.gen(function* () {
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const base = SessionSystemPrompt.make(["execute", "subagent"])
      const instructions = SystemPart.make(`Instructions note: ${SessionSystemPrompt.PARALLEL_TOOLS_LINE}`)
      const inputSystem = [SystemPart.make(base), instructions]

      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: inputSystem,
        messages: [],
        tools: makeTools(["execute", "subagent"]),
      })

      const text = prepared.request.system[0]?.text ?? ""
      expect(text).toContain(SessionSystemPrompt.CODEMODE_PARALLEL_LINE)
      expect(text).not.toContain(SessionSystemPrompt.PARALLEL_TOOLS_LINE)
      expect(text.replace(SessionSystemPrompt.CODEMODE_PARALLEL_LINE, SessionSystemPrompt.PARALLEL_TOOLS_LINE)).toBe(
        base,
      )
      // Later system parts (e.g. instructions) and the caller's input array are untouched.
      expect(prepared.request.system[1]?.text).toBe(instructions.text)
      expect(inputSystem[0]?.text).toBe(base)
    }).pipe(
      Effect.provideService(SessionModelTransport.Service, transport),
      Effect.provide(Flag.testLayer([], { overrides: "full_codemode" })),
    ),
  )

  for (const [name, mode, template] of [
    ["gpt", "override", PROMPT_GPT],
    ["gpt-6.2", "override", PROMPT_GPT_6_2],
    ["gpt-astra", "override", PROMPT_ASTRA],
    ["anthropic", "append", PROMPT_ANTHROPIC],
    ["meta", "append", PROMPT_META],
    ["kimi", "append", PROMPT_KIMI],
  ] as const) {
    it.effect(`applies the replacement after ${name} (${mode}) prompt hook rewrites system[0]`, () =>
      Effect.gen(function* () {
        const hooks = yield* PluginHooks.Service
        yield* hooks.register("session", "context", (event) =>
          Effect.sync(() => {
            const first = event.system[0]
            if (!first) return
            const rendered = SessionSystemPrompt.render(template, Object.keys(event.tools))
            event.system[0] = {
              ...first,
              text: mode === "append" ? `${first.text}\n\n${rendered}` : rendered,
            }
          }),
        )
        const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
        const defaultBase = SessionSystemPrompt.make(["execute"])
        const rendered = SessionSystemPrompt.render(template, ["execute"])
        const familyBase = mode === "append" ? `${defaultBase}\n\n${rendered}` : rendered

        const prepared = yield* requests.primary({
          session,
          agent: Agent.ID.make("build"),
          model,
          system: [SystemPart.make(defaultBase)],
          messages: [],
          tools: makeTools(["execute"]),
        })

        const text = prepared.request.system[0]?.text ?? ""
        expect(text).toContain(SessionSystemPrompt.CODEMODE_PARALLEL_LINE)
        expect(text).not.toContain(SessionSystemPrompt.PARALLEL_TOOLS_LINE)
        expect(text.replace(SessionSystemPrompt.CODEMODE_PARALLEL_LINE, SessionSystemPrompt.PARALLEL_TOOLS_LINE)).toBe(
          familyBase,
        )
      }).pipe(
        Effect.provideService(SessionModelTransport.Service, transport),
        Effect.provide(Flag.testLayer([], { overrides: "full_codemode" })),
      ),
    )
  }

  it.effect("keeps the original line when full_codemode is off", () =>
    Effect.gen(function* () {
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))
      const base = SessionSystemPrompt.make(["execute", "subagent"])

      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: [SystemPart.make(base)],
        messages: [],
        tools: makeTools(["execute", "subagent"]),
      })

      expect(prepared.request.system[0]?.text).toBe(base)
      expect(prepared.request.system[0]?.text).toContain(SessionSystemPrompt.PARALLEL_TOOLS_LINE)
      expect(prepared.request.system[0]?.text).not.toContain(SessionSystemPrompt.CODEMODE_PARALLEL_LINE)
    }).pipe(
      Effect.provideService(SessionModelTransport.Service, transport),
      Effect.provide(Flag.testLayer([], { overrides: "-full_codemode" })),
    ),
  )

  it.effect("keeps the original line when execute is not offered or removed by a hook", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      const requests = yield* SessionModelRequest.Service.pipe(Effect.provide(SessionModelRequest.layer))

      const directBase = SessionSystemPrompt.make(["read", "shell"])
      const withoutExecute = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: [SystemPart.make(directBase)],
        messages: [],
        tools: makeTools(["read", "shell"]),
      })
      expect(withoutExecute.request.system[0]?.text).toBe(directBase)

      yield* hooks.register("session", "context", (event) =>
        Effect.sync(() => {
          delete event.tools.execute
        }),
      )
      const hookRemovedBase = SessionSystemPrompt.make(["execute", "subagent"])
      const hookRemoved = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model,
        system: [SystemPart.make(hookRemovedBase)],
        messages: [],
        tools: makeTools(["execute", "subagent"]),
      })
      expect(hookRemoved.request.system[0]?.text).toBe(hookRemovedBase)
    }).pipe(
      Effect.provideService(SessionModelTransport.Service, transport),
      Effect.provide(Flag.testLayer([], { overrides: "full_codemode" })),
    ),
  )
})

const chatSse = [
  `data: ${JSON.stringify({
    id: "response-1",
    object: "chat.completion.chunk",
    created: 0,
    model: "gpt-5.5",
    choices: [{ index: 0, delta: { content: "Hello" }, finish_reason: null }],
  })}\n\n`,
  `data: ${JSON.stringify({
    id: "response-1",
    object: "chat.completion.chunk",
    created: 0,
    model: "gpt-5.5",
    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
  })}\n\n`,
  "data: [DONE]\n\n",
].join("")

const provenanceServer = Effect.acquireRelease(
  Effect.sync(() =>
    Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch() {
        return new Response(chatSse, { headers: { "content-type": "text/event-stream" } })
      },
    }),
  ),
  (server) => Effect.sync(() => void server.stop(true)),
)

const adaptiveModel = (baseURL: string) => ({
  ...SessionRunnerModel.resolved(
    languageModel({ id: "gpt-5.5", provider: "test", api: ChatCompletions.with({ baseURL }) }),
    {
      capabilities: { tools: true, input: ["text"], output: ["text"] },
      cost: [],
      limit: { context: 200_000, output: 32_000 },
    },
  ),
  splashAdaptiveSseTimeout: true,
})

const runPrepared = (prepared: {
  readonly request: LLMRequest
  readonly options: { readonly http?: HttpMiddleware }
}) =>
  Effect.gen(function* () {
    if (!prepared.options.http) throw new Error("Expected HTTP middleware")
    const delivered = yield* Deferred.make<SseTransportSummary>()
    const summaries: SseTransportSummary[] = []
    const response = yield* AI.Service.use((llm) => llm.generate(prepared.request, { http: prepared.options.http })).pipe(
      Effect.provide(AI.layerWith(RequestExecutor.fetchHttp)),
      Effect.provideService(CurrentSseDiagnosticSink, (summary: SseTransportSummary) =>
        Effect.sync(() => {
          summaries.push(summary)
          Deferred.doneUnsafe(delivered, Effect.succeed(summary))
        }),
      ),
    )
    return { response, summary: yield* Deferred.await(delivered), summaries }
  })

describe("SessionModelRequest HTTP response provenance", () => {
  it.effect("keeps an adaptive response whose hook preserves the body and edits headers", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      yield* hooks.register("session", "http.response", (event) =>
        Effect.sync(() => {
          event.response.headers.set("x-hooked", "preserved")
        }),
      )
      const server = yield* provenanceServer
      const requests = yield* SessionModelRequest.Service.pipe(
        Effect.provide(SessionModelRequest.layer),
        Effect.provideService(SessionModelTransport.Service, transport),
      )
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model: adaptiveModel(`${server.url}v1`),
        system: [],
        messages: [],
      })

      expect(prepared.request.http).toMatchObject({
        splashAdaptiveSseTimeout: true,
        splashAdaptiveEndpoint: `${server.url}v1`,
      })
      const { response, summary, summaries } = yield* runPrepared(prepared)

      expect(Message.text(response.message)).toBe("Hello")
      expect(summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: true,
        readDeadlineSource: "adaptive_initial",
        readDeadlineMs: 300_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when a response hook replaces the body", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      yield* hooks.register("session", "http.response", (event) =>
        Effect.sync(() => {
          event.response = new Response(chatSse, {
            status: event.response.status,
            headers: event.response.headers,
          })
        }),
      )
      const server = yield* provenanceServer
      const requests = yield* SessionModelRequest.Service.pipe(
        Effect.provide(SessionModelRequest.layer),
        Effect.provideService(SessionModelTransport.Service, transport),
      )
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model: adaptiveModel(`${server.url}v1`),
        system: [],
        messages: [],
      })

      const { response, summary, summaries } = yield* runPrepared(prepared)

      expect(Message.text(response.message)).toBe("Hello")
      expect(summaries).toHaveLength(1)
      expect(summary).toMatchObject({
        terminalOutcome: "completed",
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )

  it.effect("falls back to fixed timing when a response hook abandons the body", () =>
    Effect.gen(function* () {
      const hooks = yield* PluginHooks.Service
      yield* hooks.register("session", "http.response", (event) =>
        Effect.sync(() => {
          event.response = new Response(null, {
            status: event.response.status,
            headers: event.response.headers,
          })
        }),
      )
      const server = yield* provenanceServer
      const requests = yield* SessionModelRequest.Service.pipe(
        Effect.provide(SessionModelRequest.layer),
        Effect.provideService(SessionModelTransport.Service, transport),
      )
      const prepared = yield* requests.primary({
        session,
        agent: Agent.ID.make("build"),
        model: adaptiveModel(`${server.url}v1`),
        system: [],
        messages: [],
      })
      if (!prepared.options.http) throw new Error("Expected HTTP middleware")
      const delivered = yield* Deferred.make<SseTransportSummary>()
      const exit = yield* AI.Service.use((llm) => llm.generate(prepared.request, { http: prepared.options.http })).pipe(
        Effect.provide(AI.layerWith(RequestExecutor.fetchHttp)),
        Effect.provideService(CurrentSseDiagnosticSink, (summary: SseTransportSummary) =>
          Deferred.succeed(delivered, summary),
        ),
        Effect.exit,
      )

      expect(Exit.isFailure(exit)).toBe(true)
      const summary = yield* Deferred.await(delivered)
      expect(summary).toMatchObject({
        splashAdaptiveSseTimeoutEligible: false,
        readDeadlineSource: "fixed_default",
        readDeadlineMs: 900_000,
      })
    }),
  )
})
