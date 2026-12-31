import { expect } from "bun:test"
import { Plugin } from "@opencode/plugin/effect"
import { makeDurableObjectStorage } from "../../core/test/fixture/durable-object-storage"
import { AbsolutePath, Location } from "../src/effect"
import { OpenCodeWorkerd } from "../src/effect/workerd"
import { Layer, Deferred, Effect, Option, Stream } from "effect"
import { withEmbedded } from "./fixture/config-host"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(Layer.empty)

// A separate host exercises the provider route without changing upstream's
// cold-resolution test or connecting to an external service.
it.live(
  "Workerd sends an inference request through a cold, plugin-seeded provider",
  () =>
    withEmbedded("opencode-workerd-inference-", (fixture) =>
      Effect.gen(function* () {
        const answered = yield* Deferred.make<void>()
        const providerRequests: string[] = []
        const opencode = yield* OpenCodeWorkerd.create({
          storage: makeDurableObjectStorage(),
          models: { fetch: false },
          config: { model: "workerd-seeded/fictional-chat" },
          fetch: async (input, init) => {
            const request = new Request(input, init)
            expect(request.method).toBe("POST")
            expect(request.url).toBe("https://provider.example/v1/chat/completions")
            providerRequests.push(await request.text())
            const chunks = [
              { delta: { role: "assistant", content: "ready" }, finish_reason: null },
              { delta: {}, finish_reason: "stop" },
            ].map((choice) => ({
              id: "fixture",
              object: "chat.completion.chunk",
              created: 1,
              model: "fictional-chat",
              choices: [{ index: 0, ...choice }],
            }))
            return new Response(
              chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n",
              {
                headers: { "content-type": "text/event-stream" },
              },
            )
          },
          plugins: [
            Plugin.define({
              id: "workerd-seeded-models",
              effect: (ctx) =>
                Effect.gen(function* () {
                  yield* Deferred.await(answered)
                  yield* ctx.model.list()
                  yield* ctx.provider.transform((providers) => {
                    providers.update(fixture.sdk.Provider.ID.make("workerd-seeded"), (provider) => {
                      provider.name = "Workerd Seeded"
                      provider.activation = "enabled"
                      provider.package = "@opencode/ai/providers/openai-compatible"
                      provider.settings = { baseURL: "https://provider.example/v1", apiKey: "secret" }
                    })
                    providers.models.update(
                      fixture.sdk.Provider.ID.make("workerd-seeded"),
                      fixture.sdk.Model.ID.make("fictional-chat"),
                      () => {},
                    )
                  })
                }).pipe(Effect.orDie),
            }),
          ],
        })

        const location = Location.Ref.make({ directory: AbsolutePath.make("/workspace") })
        // The plugin callback can return before its new model is published.
        // Re-read on the host's own events, including the initial connection.
        const selected = yield* opencode.events.subscribe().pipe(
          Stream.mapEffect(() =>
            opencode.model.default({ location }).pipe(Effect.tap(() => Deferred.succeed(answered, undefined))),
          ),
          Stream.filter((model) => model.data?.providerID === "workerd-seeded"),
          Stream.runHead,
          Effect.map(Option.getOrThrow),
        )
        expect(selected.data).toMatchObject({
          providerID: "workerd-seeded",
          id: "fictional-chat",
        })
        const session = yield* opencode.sessions.create({ location })
        yield* opencode.sessions.prompt({ sessionID: session.id, text: "Workerd inference" })
        yield* opencode.experimental.session.wait({ sessionID: session.id })
        expect(providerRequests.some((request) => request.includes("Workerd inference"))).toBe(true)
        const output = yield* opencode.experimental.session.log({ sessionID: session.id }).pipe(
          Stream.filter((event) => event.type === "session.text.ended"),
          Stream.runCollect,
        )
        expect(JSON.stringify(output)).toContain("ready")
      }),
    ),
  30_000,
)
