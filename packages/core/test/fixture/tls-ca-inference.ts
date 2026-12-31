import { createOpenAICompatible } from "@ai-sdk/openai-compatible"
import { AI, ai, Message } from "@opencode/ai/effect"
import { OpenAI } from "@opencode/ai/providers/openai"
import { Effect, Layer } from "effect"
import { Headers, HttpClient } from "effect/http"
import { Socket } from "effect/socket"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Session } from "@opencode/schema/session"
import { AISDK } from "../../src/aisdk"
import { WebSocketConstructor } from "../../src/effect/websocket-constructor"
import { LayerNodePlatform } from "../../src/effect/app-node-platform"
import { Model } from "../../src/model"
import { Provider } from "../../src/provider"
import { SessionModelTransport } from "../../src/session/model-transport"

export type Sender = "native" | "aisdk" | "websocket"

export interface InferenceInput {
  readonly sender: Sender
  readonly baseURL: string
  readonly prompt: string
}

export interface InferenceResult {
  readonly text: string
  readonly texts?: readonly string[]
}

const runtimeModel = (baseURL: string): Model.RuntimeInfo => ({
  ...Model.Info.make({
    ...Model.Info.default(Provider.ID.make("test-provider"), Model.ID.make("catalog-model")),
    modelID: Model.ID.make("api-model"),
    package: Provider.aisdk("@ai-sdk/openai-compatible"),
    limit: { context: 100, output: 20 },
  }),
  settings: { apiKey: "test", baseURL, maxRetries: 0 },
})

/** Reports the selected production constructor's own TLS outcome after the WSS inference attempt failed. */
const probeWebSocket = (url: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const constructor = yield* Socket.WebSocketConstructor
      return yield* Effect.promise(
        () =>
          new Promise<Record<string, unknown>>((resolve) => {
            const socket = constructor(url, {
              headers: Headers.fromInput({ authorization: "Bearer local-secret" }),
            })
            let settled = false
            const finish = (value: Record<string, unknown>) => {
              if (settled) return
              settled = true
              clearTimeout(timer)
              resolve(value)
            }
            const timer = setTimeout(() => {
              finish({ type: "timeout" })
              try {
                socket.close()
              } catch {}
            }, 5_000)
            socket.addEventListener("open", () => {
              finish({ type: "open" })
              try {
                socket.close()
              } catch {}
            })
            socket.addEventListener("error", (event: unknown) => {
              const source = event as { error?: { code?: string; message?: string }; message?: string }
              finish({
                type: "error",
                message: source.message ?? source.error?.message ?? "websocket error",
                code: source.error?.code ?? null,
              })
            })
          }),
      )
    }).pipe(Effect.provide(WebSocketConstructor.layer)),
  )

/**
 * Runs one real inference through the production sender selected by the caller.
 * This module is imported only after the CLI fixture has verified the selected trust mode.
 */
export async function runInference(input: InferenceInput): Promise<InferenceResult> {
  if (input.sender === "websocket") {
    let httpFallbackAttempts = 0
    const runtime = Layer.merge(
      SessionModelTransport.layer.pipe(Layer.provide(WebSocketConstructor.layer)),
      AI.layerWith(
        Layer.succeed(
          HttpClient.HttpClient,
          HttpClient.make(() => {
            httpFallbackAttempts++
            return Effect.die("Unexpected HTTP fallback")
          }),
        ),
      ),
    )
    const websocketURL = new URL("/responses", input.baseURL)
    websocketURL.protocol = websocketURL.protocol === "https:" ? "wss:" : "ws:"
    try {
      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const transport = yield* SessionModelTransport.Service
          const pooled = transport.context(undefined)
          const llm = yield* AI.Service
          const model = OpenAI.openai({ baseURL: input.baseURL, apiKey: "local" }).model("gpt-5.2")
          const session = Session.ID.make("ses_tls_ca_websocket")
          const first = yield* llm
            .generate(ai.request({ model, prompt: "First" }), { webSocket: { session } })
            .pipe(Effect.provideContext(pooled))
          const second = yield* llm
            .generate(
              ai.request({
                model,
                messages: [Message.user("First"), first.message, Message.user("Be brief")],
              }),
              { webSocket: { session } },
            )
            .pipe(Effect.provideContext(pooled))
          return { first, second }
        }).pipe(Effect.provide(runtime)),
      )
      return { text: Message.text(result.first.message), texts: [Message.text(result.first.message), Message.text(result.second.message)] }
    } catch (error) {
      const tlsProbe = await probeWebSocket(websocketURL.href).catch((probeError) => ({
        type: "probe-error",
        message: String(probeError),
      }))
      throw Object.assign(new Error(error instanceof Error ? error.message : String(error)), {
        cause: error,
        httpFallbackAttempts,
        tlsProbe,
      })
    }
  }

  if (input.sender === "native") {
    const model = OpenAI.openai({ apiKey: "test", baseURL: input.baseURL }).model("api-model", { api: "chat-completions" })
    const response = await Effect.runPromise(
      ai.text({ model, prompt: input.prompt }).pipe(
        Effect.provide(LayerNode.compile(LayerNodePlatform.aiClient)),
      ),
    )
    return { text: response }
  }

  const layer = Layer.merge(LayerNode.compile(AISDK.node), LayerNode.compile(LayerNodePlatform.aiClient))
  const response = await Effect.runPromise(
    Effect.gen(function* () {
      const aisdk = yield* AISDK.Service
      yield* aisdk.hook.sdk((event) => {
        event.sdk = createOpenAICompatible({
          ...event.options,
          name: String(event.options.name),
          baseURL: String(event.options.baseURL),
        })
      })
      const resolved = yield* aisdk.model(runtimeModel(input.baseURL))
      return yield* ai.text({ model: resolved, prompt: input.prompt })
    }).pipe(Effect.scoped, Effect.provide(layer)),
  )
  return { text: response }
}
