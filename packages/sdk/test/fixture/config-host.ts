import type { SdkInstances } from "../../src/internal/instances"
import type { LayerNode } from "@opencode/util/effect/layer-node"
import { ResourceCoordination } from "@opencode/core/effect/resource-coordination"
import { FSUtil } from "@opencode/util/fs-util"
import { Config } from "@opencode/schema/config"
import { TestAI, TestLLM } from "@opencode/ai/testing"
import { aiClient } from "@opencode/core/effect/app-node-platform"
import { Deferred, Effect, FileSystem, Layer, Stream } from "effect"
import { tmpdirScoped } from "../../../core/test/fixture/tmpdir"

type Sdk = typeof import("../../src/effect")
export type Fixture = { readonly directory: string; readonly sdk: Sdk }

export const withEmbedded = <A, E, R>(prefix: string, f: (fixture: Fixture) => Effect.Effect<A, E, R>) =>
  tmpdirScoped(prefix).pipe(
    Effect.flatMap(({ path }) =>
      Effect.promise(() => import("../../src/effect")).pipe(Effect.flatMap((sdk) => f({ directory: path, sdk }))),
    ),
  )

export const location = (fixture: Fixture) =>
  fixture.sdk.Location.Ref.make({ directory: fixture.sdk.AbsolutePath.make(fixture.directory) })

// The fallback a protected reader sees for the ONE durable document under test, taken from that host's own
// entries. Keyed by the document's path: a seeded `content` document is virtual and carries no fallback.
export const fileFallback = (entries: ReadonlyArray<Config.Entry>, document: string) =>
  entries
    .filter(
      (entry): entry is Config.Document =>
        entry.type === "document" && String((entry as { readonly path?: unknown }).path ?? "") === document,
    )
    .at(-1)?.info.fallback

/**
 * The borrowed pair the route graph holds for one config directory, taken back out of the production registry.
 *
 * Same identity inputs (the same recorded filesystem layer, the same spelled directory) must yield the SAME live pair
 * the hosts use, which is what makes `admission.observation` an authoritative read of production's queue rather than
 * of a fixture's bookkeeping. If either host had an unshared pair, this observation would stay empty forever.
 */
export const resourcePair = (configDirectory: string, filesystemLayer: Layer.Layer<FileSystem.FileSystem>) =>
  FSUtil.Service.pipe(
    Effect.flatMap((util) => FSUtil.identifyConfigResource(util, configDirectory)),
    Effect.flatMap((identity) => ResourceCoordination.borrow(identity.namespace, identity.directoryKey)),
    Effect.provide(FSUtil.layer),
    Effect.provide(filesystemLayer),
  )

/** Config content that selects a deterministic fictional model, so a session turn reaches the test provider. */
export const modelContent = JSON.stringify({
  model: "custom/fictional-chat",
  providers: {
    custom: {
      package: "aisdk:@ai-sdk/openai-compatible",
      settings: { baseURL: "https://provider.example/v1" },
      models: {
        "fictional-chat": {},
        "fallback-chat": { variants: [{ id: "high", settings: { temperature: 0.317 } }] },
      },
    },
  },
})

type HostScript = { respond: TestLLM.Responder; prompt?: string; foregroundFirst?: boolean }

const promptedHost = Effect.fnUntraced(function* (
  fixture: Fixture,
  configDirectory: string,
  overrides: LayerNode.Replacements,
  prompt: string,
  script?: HostScript,
  instances?: SdkInstances.Options,
) {
  const llm = yield* TestLLM.Test.pipe(Effect.provide(TestLLM.testLayer({ fallback: TestLLM.text("ready", "answer") })))
  if (script) yield* llm.serve(script.respond)
  // Both requests use the recorder. Invert their order without turning off
  // the title agent or issuing a second prompt.
  const ai = script?.foregroundFirst
    ? TestAI.layer({
        stream: (request) =>
          request.tools.length > 0
            ? llm.stream(request)
            : Stream.unwrap(llm.wait(1).pipe(Effect.as(llm.stream(request)))),
      })
    : TestAI.layer(llm)
  const gate = yield* llm.gate()
  const opencode = yield* fixture.sdk.OpenCode.create(
    {
      config: { directory: configDirectory, project: false, content: modelContent },
      models: { fetch: false },
      fs: { filewatcher: false },
      ...(instances === undefined ? {} : { instances }),
    },
    {
      overrides: [...overrides, aiClient.replace(ai)],
    },
  )
  const session = yield* opencode.sessions.create({ location: location(fixture) })
  yield* opencode.sessions.prompt({ sessionID: session.id, text: prompt })
  return { opencode, session, llm, gate }
})

// A request at the provider holds the runner's real shared lease until release.
export const parkedHost = Effect.fnUntraced(function* (
  fixture: Fixture,
  configDirectory: string,
  overrides: LayerNode.Replacements = [],
  script?: HostScript,
) {
  const host = yield* promptedHost(fixture, configDirectory, overrides, script?.prompt ?? "Hold the lease", script)
  yield* host.gate.started.pipe(
    Effect.timeoutOrElse({
      duration: "4 seconds",
      orElse: () => Effect.die("host never reached its provider request"),
    }),
  )
  return host
})

/** An ordinary host with no session, writing to one config directory through the recorded filesystem. */
export const writerHost = (fixture: Fixture, configDirectory: string, overrides: LayerNode.Replacements) =>
  fixture.sdk.OpenCode.create(
    {
      config: { directory: configDirectory, project: false, content: "{}" },
      models: { fetch: false },
      fs: { filewatcher: false },
    },
    { overrides },
  )

/**
 * A host whose session has been PROMPTED but which has not been observed reaching its provider request: the forked
 * arrival watcher is the observation, so a withheld generation is proven by that watcher never completing.
 * `instances` builds the host through the SDK's private selector, so its session operations run in the instance
 * `configure` reconstructs rather than in the host's own location graph.
 */
export const generationHost = Effect.fnUntraced(function* (
  fixture: Fixture,
  configDirectory: string,
  overrides: LayerNode.Replacements = [],
  instances?: SdkInstances.Options,
) {
  const host = yield* promptedHost(
    fixture,
    configDirectory,
    overrides,
    "Blocked by the held grant",
    undefined,
    instances,
  )
  const arrived = yield* Deferred.make<void>()
  const started = yield* Effect.forkScoped(
    host.gate.started.pipe(
      Effect.tap(() => Deferred.succeed(arrived, undefined)),
      Effect.asVoid,
    ),
  )
  const entered = Deferred.await(arrived)
  return { ...host, started, entered }
})
