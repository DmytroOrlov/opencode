/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-known-value-widening, anti-slop-effect/no-manual-tagged-construction, anti-slop/require-safety-comment-for-type-assertion -- The fixture mirrors the server config document and constructs declared wire failures. */
import { afterEach, expect, mock, test } from "bun:test"
import { createRequire } from "node:module"
import { createComponent, createRoot } from "solid-js"
import { createStore } from "solid-js/store"
import type { Agent } from "@/runtime/server/types"
import type { ModelKey } from "@/providers/models/selection"
import { ServerScope } from "@/runtime/server/scope"

// Bun does not compile Solid JSX. Compile the real context provider with the
// same presets as Vite, along with every TSX module it loads, instead of
// replacing LocalProvider's implementation.
const require = createRequire(import.meta.url)

const solid = createRequire(require.resolve("vite-plugin-solid"))

const { transformSync } = solid("@babel/core")

Bun.plugin({
  name: "selection-solid-context",
  setup(build) {
    build.onLoad({ filter: /\.tsx$/ }, async (args) => ({
      contents: transformSync(await Bun.file(args.path).text(), {
        filename: args.path,
        presets: [solid.resolve("babel-preset-solid"), solid.resolve("@babel/preset-typescript")],
      }).code,
      loader: "js",
    }))
  },
})

type Commit = { agent?: string; model?: { providerID: string; id: string; variant?: string } }

type Event = { data: { sessionID: string } }

type ConfigModel = string | { providerID: string; model: string; variant?: string }

const key = (modelID: string): ModelKey => ({ providerID: "provider", modelID })

const durable = (modelID: string, variant?: string, agent = "build"): Commit => ({
  agent,
  model: { providerID: "provider", id: modelID, variant },
})

const agent = (name: string, model?: ModelKey, variant?: string): Agent => ({
  name,
  mode: "primary",
  permission: [],
  options: {},
  model,
  variant,
})

let active: ReturnType<typeof fixture>

mock.module("@solidjs/router", () => ({ useParams: () => active.state.route }))

mock.module("@/runtime/server/current", () => ({
  useData: () => active.data,
  // One `sync` per fixture: `createFallbackModelSelection` shares its config chain by `server.ctx.sync` identity, so
  // every owner in one test sees the same object, and each test gets its own chain.
  useServer: () => ({ ctx: { sync: active.sync } }),
}))

mock.module("@/runtime/server/client", () => ({ useServerSDK: () => active.sdk }))

mock.module("@/runtime/server/runtime", () => ({ useGlobal: () => ({ models: active.preferences }) }))

// Like the real provider, every read builds a new location object, and loading its info builds another.
mock.module("@/workspaces/location", () => ({
  useWorkspaceLocation: () => {
    const owner = active

    return () => ({ directory: owner.directory, loaded: owner.state.locationLoads })
  },
}))

mock.module("@/settings/model", () => ({
  useSettings: () => ({ visibility: { customAgents: () => active.state.visible } }),
}))

mock.module("@/composer/persistence", () => ({ useComposerState: () => active.prompt }))

mock.module("@/shell/state/layout", () => ({ useLayout: () => undefined }))

mock.module("@/runtime/i18n/language", () => ({
  useLanguage: () => ({ t: (key: string) => key, plural: (key: string) => key, locale: "en", direction: "ltr" }),
}))

mock.module("@/shell/notifications/toast", () => ({
  ToastRegion: () => null,
  showToast: (options: unknown) => {
    active.reports.push(options)
  },
}))

mock.module("@/runtime/platform/platform", () => ({
  usePlatform: () => ({
    platform: "web",
    openExternal() {},
    restart: async () => {},
    notify: async () => {},
  }),
}))

const { LocalProvider, useLocal, createFallbackModelSelection } = await import("@/providers/models/selection")

const { ModelsProvider } = await import("@/providers/models/models")

const { Persist } = await import("@/runtime/persistence/storage")

const { createMemoryComposerState } = await import("@/composer/state")

const { createComposerModelSelection, createComposerControls } = await import("@/composer/selection")

const cleanups: Array<() => void> = []

afterEach(() =>
  cleanups
    .splice(0)
    .reverse()
    .forEach((dispose) => dispose()),
)

function fixture(
  input: {
    session?: Commit
    agents?: Agent[]
    config?: ConfigModel
    fallback?: ConfigModel | null
    preferred?: string
  } = {},
) {
  const directory = `/selection-test/${crypto.randomUUID()}`

  // SAFETY: fixture transitions clear the route as well as selecting session IDs.
  const [state, set] = createStore({
    visible: true,
    configLoaded: true,
    connection: "connected",
    configWriteFailures: 0,
    locationLoads: 0,
    route: { id: "ses_a" as string | undefined },
    agents: input.agents ?? [agent("build"), agent("plan")],
    config: input.config,
    sessions: Object.fromEntries([["ses_a", input.session]]),
    providers: [{ id: "provider", name: "Provider", package: "@ai-sdk/test", activation: "enabled" }],
    models: ["a", "b", "c"].map((id) => ({
      id,
      modelID: id,
      providerID: "provider",
      name: `Model ${id}`,
      settings: {},
      headers: {},
      capabilities: { tools: true, input: ["text"], output: ["text"] },
      variants: ["low", "high"].map((id) => ({ id, settings: {} })),
      time: { released: 1 },
      cost: [],
      status: "active",
      enabled: true,
      limit: { context: 128_000, output: 8192 },
    })),
  })

  // SAFETY: empty collections are valid preferences; tests later populate them with the declared model keys and variants.
  const [preferences, setPreferences] = createStore({
    user: [] as Array<ModelKey & { visibility: "show" | "hide" }>,
    recent: [] as ModelKey[],
    favorite: [] as ModelKey[],
    variant: (input.preferred ? { "provider/a": input.preferred } : {}) as Record<string, string>,
    speed: {} as Record<string, string>,
  })

  const events = new Map<string, Set<(event: Event) => void>>()
  const configLoads: string[] = []

  const configDocument: { fallback: ConfigModel | null | undefined } = {
    fallback: Object.hasOwn(input, "fallback") ? input.fallback : undefined,
  }

  const configPatches: { fallback?: unknown }[] = []
  const configChain: { patch: { fallback?: unknown }; promise: Promise<unknown> }[] = []
  let configWaiters: Array<(write: { patch: { fallback?: unknown }; promise: Promise<unknown> }) => void> = []
  let settledWrites = 0
  const reports: unknown[] = []

  const sync = {
    data: { config: configDocument },
    updateConfig: (patch: { fallback?: unknown }) => {
      configPatches.push(patch)

      const promise = Promise.resolve().then(() => {
        if (state.configWriteFailures > 0) {
          set("configWriteFailures", state.configWriteFailures - 1)

          throw { _tag: "InvalidRequestError", message: "config write rejected before commit" }
        }

        if (Object.hasOwn(patch, "fallback")) configDocument.fallback = patch.fallback as ConfigModel | null
      })

      const write = { patch, promise }
      configChain.push(write)

      const waiting = configWaiters
      configWaiters = []
      waiting.forEach((resolve) => resolve(write))

      return promise
    },
    refreshConfig: () => Promise.resolve(),
  }

  const result = {
    prompt: createMemoryComposerState(),
    directory,
    state,
    set,
    setPreferences,
    sync,
    reports,
    configFallback: () => configDocument.fallback,
    configWrites: () => configPatches,
    async settleConfigWrites(count = 1) {
      for (let index = 0; index < count; index += 1) {
        const write = await new Promise<{ patch: { fallback?: unknown }; promise: Promise<unknown> }>((resolve) => {
          if (configChain.length > settledWrites) resolve(configChain[settledWrites]!)
          else configWaiters.push(resolve)
        })

        settledWrites += 1
        await write.promise.catch(() => {})
      }
    },
    preferences: {
      store: preferences,
      set: setPreferences,
      ready: () => true,
      recent: () => preferences.recent,
      favorite: () => preferences.favorite,
    },
    data: {
      on: () => () => undefined,
      session: { get: (id: string) => state.sessions[id] },
      location: {
        agent: { list: () => state.agents, sync: async () => undefined },
        config: {
          list: () => (state.configLoaded ? [{ type: "document", info: { model: state.config } }] : undefined),
          sync: async () => {
            configLoads.push(state.connection)
          },
        },
        provider: { list: () => state.providers },
        model: { list: () => state.models },
        integration: { list: () => [] },
        usage: {
          limits: () => undefined,
          sync: async () => undefined,
          invalidate() {},
        },
      },
    },
    sdk: {
      scope: ServerScope.local,
      connection: { status: () => state.connection },
      event: {
        on(type: string, handler: (event: Event) => void) {
          const handlers = events.get(type) ?? new Set()
          events.set(type, handlers)
          handlers.add(handler)

          return () => handlers.delete(handler)
        },
      },
    },
    emit(type: string, sessionID = "ses_a") {
      events.get(type)?.forEach((handler) => handler({ data: { sessionID } }))
    },
    configLoads,
    mount(draft = false) {
      active = result
      let local!: ReturnType<typeof useLocal>
      let composer: ReturnType<typeof createComposerModelSelection> | undefined
      let controls!: ReturnType<typeof createComposerControls>

      const dispose = createRoot((dispose) => {
        createComponent(ModelsProvider, {
          directory,
          get children() {
            return createComponent(LocalProvider, {
              get children() {
                local = useLocal()

                if (draft) composer = createComposerModelSelection({ agent: local.agent.current })
                controls = createComposerControls(draft ? { model: composer, sessionID: () => undefined } : {})

                return null
              },
            })
          },
        })

        return dispose
      })

      cleanups.push(dispose)

      return { local, composer, controls, dispose }
    },
  }

  const target = Persist.serverWorkspace(ServerScope.local, directory, "model-selection")
  cleanups.push(() => localStorage.removeItem(`${target.storage}:${target.key}`))

  return result
}

function stored(directory: string) {
  const target = Persist.serverWorkspace(ServerScope.local, directory, "model-selection")
  const raw = localStorage.getItem(`${target.storage}:${target.key}`)

  return raw === null ? undefined : JSON.parse(raw)
}

function selection(local: ReturnType<typeof useLocal>) {
  return {
    agent: local.agent.current()?.name,
    model: local.model.current()?.id,
    variant: local.model.variant.current(),
  }
}

test("restores durable agents even when the agent selector is hidden", () => {
  const f = fixture({ session: durable("b", "high", "plan") })
  f.set("visible", false)
  const { local } = f.mount()
  expect(local.agent.visible()).toBe(false)
  expect(selection(local)).toEqual({ agent: "plan", model: "b", variant: "high" })
})

test("waits for initial configuration and reloads it after reconnecting", () => {
  const f = fixture({ config: "provider/b" })
  f.set("configLoaded", false)
  const { local } = f.mount()
  expect(local.model.ready()).toBe(false)
  expect(local.model.current()).toBeUndefined()
  f.set("connection", "reconnecting")
  f.set("connection", "connected")
  expect(f.configLoads).toEqual(["connected", "reconnecting", "connected"])
  f.set("configLoaded", true)
  expect(local.model.ready()).toBe(true)
  expect(local.model.current()?.id).toBe("b")
})

test("new-session promotion does not mask a command's durable overrides", () => {
  const f = fixture({ session: durable("a", "low") })
  const { local } = f.mount()
  local.session.promote(f.directory, "ses_a", { agent: "build", model: key("a"), variant: "low", choices: {} })
  f.set("sessions", "ses_a", durable("b", "high", "plan"))
  expect(selection(local)).toEqual({ agent: "plan", model: "b", variant: "high" })
})

test("new-session drafts remember each agent's model and hand off inactive choices", () => {
  const f = fixture({ agents: [agent("build", key("a")), agent("plan", key("b"))] })
  f.set("route", "id", undefined)
  const { local, composer } = f.mount(true)

  if (!composer) throw new Error("missing draft composer")
  composer.set(key("c"))
  composer.variant.set("high")
  local.agent.set("plan")
  expect(composer.current()?.id).toBe("b")
  expect(composer.variant.current()).toBeUndefined()
  local.agent.set("build")
  expect(composer.current()?.id).toBe("c")
  expect(composer.variant.current()).toBe("high")
  local.agent.set("plan")
  const choices = composer.remembered()
  f.set("sessions", "ses_a", durable("b", undefined, "plan"))
  local.session.promote(f.directory, "ses_a", { agent: "plan", model: key("b"), variant: undefined, choices })
  f.set("route", "id", "ses_a")
  local.agent.set("build")
  expect(local.model.current()?.id).toBe("c")
})

test("a draft speed switch uses the target's legacy variant instead of its sibling's", () => {
  const f = fixture()
  f.set("route", "id", undefined)
  f.set("models", (models) => [
    ...models,
    { ...models[0], id: "a-fast", modelID: "a-fast", experimental: { speed: { base: "a", id: "fast", faster: true } } },
    {
      ...models[0],
      id: "a-ultrafast",
      modelID: "a-ultrafast",
      experimental: { speed: { base: "a", id: "ultrafast", faster: true } },
    },
  ])
  f.setPreferences("variant", "provider/a-fast", "low")
  f.setPreferences("variant", "provider/a-ultrafast", "high")
  const { composer } = f.mount(true)

  if (!composer) throw new Error("missing draft composer")
  expect(composer.current()?.id).toBe("a")
  expect(composer.variant.current()).toBe("low")
  composer.speed.set("ultrafast")
  expect(composer.current()?.id).toBe("a-ultrafast")
  expect(composer.variant.current()).toBe("high")

  composer.variant.set(undefined)
  f.setPreferences("variant", "provider/a", "high")
  composer.speed.set("fast")
  expect(composer.variant.current()).toBeUndefined()
})

test.each([
  { source: "agent", input: { agents: [agent("build", key("a"), "high")] } },
  { source: "global", input: { config: { providerID: "provider", model: "a", variant: "high" } } },
])("a draft speed switch falls back to the $source-configured variant", ({ input }) => {
  const f = fixture(input)
  f.set("route", "id", undefined)
  f.set("models", (models) => [
    ...models,
    ...["fast", "ultrafast"].map((id) => ({
      ...models[0],
      id: `a-${id}`,
      modelID: `a-${id}`,
      experimental: { speed: { base: "a", id, faster: true } },
    })),
  ])
  const { composer } = f.mount(true)

  if (!composer) throw new Error("missing draft composer")
  expect(composer.current()?.id).toBe("a")
  expect(composer.variant.current()).toBe("high")
  composer.speed.set("fast")
  expect(composer.current()?.id).toBe("a-fast")
  expect(composer.variant.current()).toBe("high")

  f.setPreferences("variant", "provider/a-ultrafast", "low")
  expect(composer.variant.current()).toBe("high")
  f.setPreferences("variant", "provider/a-fast", "low")
  expect(composer.variant.current()).toBe("low")
})

test("a promoted draft leaves the next draft empty even when its Session is never opened", () => {
  const f = fixture()
  f.set("route", "id", undefined)
  const { local } = f.mount()
  local.agent.set("plan")
  local.model.set(key("b"))
  local.model.variant.set("high")
  local.session.promote(f.directory, "ses_a", { agent: "plan", model: key("b"), variant: "high", choices: {} })
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: undefined })
  f.set("route", "id", "ses_a")
  expect(selection(local)).toEqual({ agent: "plan", model: "b", variant: "high" })
})

test("promoting into a workspace no provider shows writes it there and only there", () => {
  const draft = fixture()
  const worktree = fixture()
  draft.set("route", "id", undefined)
  const { local } = draft.mount()
  const choices = { plan: { providerID: "provider", modelID: "c", variant: { type: "named", value: "low" } } } as const
  local.session.promote(worktree.directory, "ses_wt", { agent: "build", model: key("b"), variant: "high", choices })
  local.session.promote(worktree.directory, "ses_other", {
    agent: "build",
    model: key("a"),
    variant: undefined,
    choices,
  })
  expect(stored(worktree.directory).session).toEqual({
    ses_wt: {
      agent: "build",
      choice: { providerID: "provider", modelID: "b", variant: { type: "named", value: "high" } },
      choices,
    },
    ses_other: {
      agent: "build",
      choice: { providerID: "provider", modelID: "a", variant: { type: "default" } },
      choices,
    },
  })
  expect(stored(draft.directory)).toBeUndefined()

  worktree.set("route", "id", "ses_wt")
  const opened = worktree.mount().local
  expect(selection(opened)).toEqual({ agent: "build", model: "b", variant: "high" })
  opened.agent.set("plan")
  expect(selection(opened)).toEqual({ agent: "plan", model: "c", variant: "low" })
  worktree.set("route", "id", "ses_other")
  expect(selection(opened)).toEqual({ agent: "build", model: "a", variant: undefined })
  opened.agent.set("plan")
  expect(selection(opened)).toEqual({ agent: "plan", model: "c", variant: "low" })
})

test("session model picks snapshot the variant rather than following another session's preferences", () => {
  const f = fixture({ session: durable("a") })
  const { local } = f.mount()
  f.setPreferences("variant", "provider/b", "low")
  local.model.set(key("b"))
  f.setPreferences("variant", "provider/b", "high")
  expect(local.model.variant.current()).toBe("low")
})

test("remembers distinct variants for agents using the same model, scoped to the session", () => {
  const f = fixture({ session: durable("a", "low"), agents: [agent("build", key("a")), agent("plan", key("a"))] })
  const { local } = f.mount()
  local.model.variant.set("high")
  local.agent.set("plan")
  local.model.variant.set("low")
  local.agent.set("build")
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: "high" })
  local.agent.set("plan")
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "low" })

  f.set("sessions", "ses_b", durable("b", "high"))
  f.set("route", "id", "ses_b")
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: "high" })
  f.set("route", "id", "ses_a")
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "low" })
})

test("restores each agent's model and variant after provider remount", () => {
  const f = fixture({ agents: [agent("build", key("a")), agent("plan", key("b"))] })
  const first = f.mount()
  first.local.model.variant.set("high")
  first.local.agent.set("plan")
  first.local.model.set(key("c"))
  first.local.model.variant.set("low")
  first.dispose()
  const { local } = f.mount()
  expect(selection(local)).toEqual({ agent: "plan", model: "c", variant: "low" })
  local.agent.set("build")
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: "high" })
  local.agent.set("plan")
  expect(selection(local)).toEqual({ agent: "plan", model: "c", variant: "low" })
})

test("changing models drops the old variant even when both models support it", () => {
  const f = fixture({ session: durable("a", "high") })
  const { local } = f.mount()
  local.model.set(key("b"))
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: undefined })
  f.setPreferences("variant", "provider/c", "low")
  local.model.set(key("c"))
  expect(local.model.variant.current()).toBe("low")
})

test("restores durable selection ahead of agent, global, and saved variant defaults", () => {
  const f = fixture({
    session: durable("a", "low", "plan"),
    agents: [agent("build"), agent("plan", key("b"), "high")],
    config: { providerID: "provider", model: "c", variant: "high" },
    preferred: "high",
  })

  const { local } = f.mount()
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "low" })
  local.session.restore({ sessionID: "ses_a", agent: "build", model: key("c") })
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "low" })
})

test("uses historical message selection only when durable and local selection are absent", () => {
  const f = fixture()
  const { local } = f.mount()
  local.session.restore({ sessionID: "ses_b", agent: "plan", model: key("b") })
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: undefined })
  local.session.restore({ sessionID: "ses_a", agent: "plan", model: { ...key("b"), variant: "low" } })
  expect(selection(local)).toEqual({ agent: "plan", model: "b", variant: "low" })
  local.model.variant.set("high")
  local.session.restore({ sessionID: "ses_a", agent: "build", model: key("c") })
  expect(selection(local)).toEqual({ agent: "plan", model: "b", variant: "high" })
})

test("sessions without a selection fall through agent, global, recent, and connected defaults", () => {
  const f = fixture({
    agents: [agent("build", key("b"), "low")],
    config: "provider/c",
  })

  const { local } = f.mount()
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: "low" })
  f.set("agents", [agent("build", key("removed"))])
  expect(local.model.current()?.id).toBe("c")
  f.setPreferences("recent", [key("removed"), key("b")])
  f.set("config", "provider/removed")
  expect(local.model.current()?.id).toBe("b")
  f.setPreferences("recent", [key("removed")])
  expect(local.model.current()?.id).toBe("a")
  f.set("providers", [])
  expect(local.model.current()).toBeUndefined()
})

test("global and agent model/variant defaults react to configuration replacement", () => {
  const f = fixture({ config: { providerID: "provider", model: "a", variant: "low" } })
  const { local } = f.mount()
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: "low" })
  f.set("config", { providerID: "provider", model: "b", variant: "high" })
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: "high" })
  f.set("agents", [agent("build", key("a"), "low")])
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: "low" })
  f.set("agents", [agent("build", key("c"), "high")])
  expect(selection(local)).toEqual({ agent: "build", model: "c", variant: "high" })
  f.set("agents", [agent("build")])
  f.set("config", "provider/b")
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: undefined })
})

test("durable and explicitly selected Default override a saved variant preference", () => {
  const f = fixture({
    session: durable("a"),
    preferred: "high",
    config: { providerID: "provider", model: "a", variant: "low" },
  })

  const { local } = f.mount()
  expect(local.model.variant.current()).toBeUndefined()
  local.model.variant.set(undefined)
  expect(f.preferences.store.variant["provider/a"]).toBe("default")
  f.set("route", "id", "ses_b")
  expect(local.model.variant.current()).toBeUndefined()
  f.set("route", "id", "ses_a")
  f.setPreferences("variant", "provider/a", "high")
  expect(local.model.variant.current()).toBeUndefined()
  f.set("route", "id", "ses_b")
  expect(local.model.variant.current()).toBe("high")
  f.set("route", "id", "ses_a")
  expect(local.model.variant.current()).toBeUndefined()
})

test("waits for both commit acknowledgments, then releases only the matching draft", () => {
  const f = fixture({ session: durable("b", "low") })
  const { local } = f.mount()
  local.agent.set("plan")
  local.model.set(key("a"))
  local.model.variant.set("high")
  local.model.trackSessionCommit("ses_a", { agent: "plan", model: key("a"), variant: "high" })
  f.set("sessions", "ses_a", durable("b", "low", "plan"))
  f.emit("session.agent.selected")
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "high" })
  f.set("sessions", "ses_a", durable("a", "high", "plan"))
  f.emit("session.model.selected")
  f.set("sessions", "ses_a", durable("c", "low", "plan"))
  expect(selection(local)).toEqual({ agent: "plan", model: "c", variant: "low" })
})

test.each(["a", "b"])("a delayed commit preserves the newer %s/low selection", (model) => {
  const f = fixture()
  const { local } = f.mount()
  local.model.set(key("a"))
  local.model.variant.set("high")
  local.model.trackSessionCommit("ses_a", { agent: "build", model: key("a"), variant: "high" })
  local.model.set(key(model))
  local.model.variant.set("low")
  f.set("sessions", "ses_a", durable("a", "high"))
  f.emit("session.model.selected")
  expect(selection(local)).toEqual({ agent: "build", model, variant: "low" })
})

test("a delayed commit preserves a newer agent even when model and variant match", () => {
  const f = fixture({ agents: [agent("build", key("a")), agent("plan", key("a"))] })
  const { local } = f.mount()
  local.model.variant.set("high")
  local.model.trackSessionCommit("ses_a", { agent: "build", model: key("a"), variant: "high" })
  local.agent.set("plan")
  f.set("sessions", "ses_a", durable("a", "high"))
  f.emit("session.model.selected")
  expect(selection(local)).toEqual({ agent: "plan", model: "a", variant: "high" })
})

test("a commit received while its session is inactive does not discard its local selection", () => {
  const f = fixture()
  const { local } = f.mount()
  local.model.set(key("a"))
  local.model.variant.set("high")
  local.model.trackSessionCommit("ses_a", { agent: "build", model: key("a"), variant: "high" })
  f.set("sessions", "ses_b", durable("b", "low"))
  f.set("route", "id", "ses_b")
  f.set("sessions", "ses_a", durable("a", "high"))
  f.emit("session.model.selected")
  expect(selection(local)).toEqual({ agent: "build", model: "b", variant: "low" })
  f.set("sessions", "ses_a", durable("c", "low"))
  f.set("route", "id", "ses_a")
  expect(selection(local)).toEqual({ agent: "build", model: "a", variant: "high" })
})

test("a commit keeps waiting for its echo when the same folder's location reloads", () => {
  const f = fixture()
  const { local } = f.mount()
  local.model.set(key("a"))
  local.model.variant.set("high")
  local.model.trackSessionCommit("ses_a", { agent: "build", model: key("a"), variant: "high" })
  f.set("locationLoads", 1)
  f.set("sessions", "ses_a", durable("a", "high"))
  f.emit("session.model.selected")
  f.set("sessions", "ses_a", durable("c", "low"))
  expect(selection(local)).toEqual({ agent: "build", model: "c", variant: "low" })
})

test("cancelling a failed commit retains the draft and does not cancel a newer commit", () => {
  const f = fixture()
  const { local } = f.mount()
  local.model.set(key("a"))
  local.model.variant.set("high")
  const cancel = local.model.trackSessionCommit("ses_a", { agent: "build", model: key("a"), variant: "high" })
  cancel()
  f.set("sessions", "ses_a", durable("a", "high"))
  f.emit("session.model.selected")
  f.set("sessions", "ses_a", durable("c", "low"))
  expect(local.model.current()?.id).toBe("a")

  local.model.set(key("b"))
  local.model.variant.set("low")
  local.model.trackSessionCommit("ses_a", { agent: "build", model: key("b"), variant: "low" })
  cancel()
  f.set("sessions", "ses_a", durable("b", "low"))
  f.emit("session.model.selected")
  f.set("sessions", "ses_a", durable("c", "high"))
  expect(selection(local)).toEqual({ agent: "build", model: "c", variant: "high" })
})

test.each([1, -1] as const)("cycles %p from outside recents to the correct end and wraps", (direction) => {
  const f = fixture({ session: durable("a") })
  f.setPreferences("recent", [key("removed"), key("b"), key("c")])
  const { local } = f.mount()
  local.model.cycle(direction)
  expect(local.model.current()?.id).toBe(direction === 1 ? "b" : "c")
  local.model.cycle(direction)
  expect(local.model.current()?.id).toBe(direction === 1 ? "c" : "b")
  local.model.cycle(direction)
  expect(local.model.current()?.id).toBe(direction === 1 ? "b" : "c")
})

const pairOf = (controls: ReturnType<typeof createComposerControls>) => ({
  primary: controls().model.selection.key()?.modelID,
  fallback: controls().model.fallback.key()?.modelID,
})

function withSpeeds(f: ReturnType<typeof fixture>, ids: Array<"a" | "b"> = ["a", "b"]) {
  f.set("models", (models) => [
    ...models,
    ...ids.flatMap((base) => {
      const model = models.find((item) => item.id === base)

      if (!model) return []

      return [
        {
          ...model,
          id: `${base}-fast`,
          modelID: `${base}-fast`,
          experimental: { speed: { base, id: "fast", faster: true } },
        },
        {
          ...model,
          id: `${base}-ultrafast`,
          modelID: `${base}-ultrafast`,
          experimental: { speed: { base, id: "ultrafast", faster: true } },
        },
      ]
    }),
  ])
}

test("a model row click in either slot promotes the other slot's model and keeps each model's own variant", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  const { local, controls } = f.mount()
  const model = controls().model

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  model.selection.set(key("b"), { variant: "high" })
  await f.settleConfigWrites(1)

  expect(local.model.current()?.id).toBe("b")
  expect(local.model.variant.current()).toBe("high")
  expect(pairOf(controls)).toEqual({ primary: "b", fallback: "a" })
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })

  // The reverse direction is the same one click in the other picker: the fallback picker offers the primary model,
  // and clicking it exchanges again.
  model.fallback.set(key("b"), { variant: "high" })
  await f.settleConfigWrites(1)

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  expect(local.model.variant.current()).toBe("low")
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "b", variant: "high" })
})

test("an exchange whose config write is rejected restores the primary and reports once", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  f.set("configWriteFailures", 1)
  const { local, controls } = f.mount()

  controls().model.selection.set(key("b"), { variant: "high" })
  await f.settleConfigWrites(1)

  // The fallback owner reverts its own slot; the still-current exchange puts back only the primary it displaced, so
  // the pair reads A/B again and the stored config never moved.
  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  expect(local.model.current()?.id).toBe("a")
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "b", variant: "high" })
  expect(f.reports).toHaveLength(1)
})

test("a superseded exchange never compensates: A/B, exchange to B/A, select C, old write fails, settling C/B", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  f.set("configWriteFailures", 1)
  const { local, controls } = f.mount()
  const model = controls().model

  model.selection.set(key("b"), { variant: "high" })
  expect(pairOf(controls)).toMatchObject({ primary: "b", fallback: "a" })

  // The user selects C in the primary picker: a newer write, which drops the pending exchange.
  model.selection.set(key("c"))
  expect(model.selection.key()).toEqual(key("c"))

  await f.settleConfigWrites(1)

  // The rejected config write is reverted by the fallback owner's own chain, while the machine writes nothing: a
  // compensation here would resurrect A, which is no one's current intent.
  expect(pairOf(controls)).toEqual({ primary: "c", fallback: "b" })
  expect(local.model.current()?.id).toBe("c")
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "b", variant: "high" })
  expect(f.reports).toHaveLength(0)
})

test("an inherited pair that would repeat its own primary model is never exchanged, and neither owner is written", () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "a", variant: "high" },
  })

  const { local, controls } = f.mount()

  const status = controls().model.fallbackStatus
  expect(status).toBe("inactive")
  expect(f.configWrites()).toEqual([])

  controls().model.selection.set(key("a"), { variant: "high" })
  expect(local.model.current()?.id).toBe("a")
  expect(f.configWrites()).toEqual([])
})

test("the fallback picker's None row writes one explicit null and leaves every other value alone", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  const { local, controls } = f.mount()

  controls().model.fallback.set(undefined)
  await f.settleConfigWrites(1)

  expect(f.configWrites()).toEqual([{ fallback: null }])
  expect(f.configFallback()).toBeNull()
  expect(local.model.current()?.id).toBe("a")
  expect(local.model.variant.current()).toBe("low")
  expect(controls().model.fallback.enabled()).toBe(false)
  expect(controls().model.fallbackStatus).toBe("off")
})

test("draft pair exchange keeps the explicitly named variant and default", async () => {
  const f = fixture({
    agents: [agent("build", key("a"))],
    preferred: "low",
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  f.set("route", "id", undefined)
  f.setPreferences("variant", "provider/b", "low")
  const { composer, controls } = f.mount(true)

  if (!composer) throw new Error("missing draft composer")

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  controls().model.selection.set(key("b"), { variant: "high" })
  expect(composer.current()?.id).toBe("b")
  expect(composer.variant.current()).toBe("high")
  await f.settleConfigWrites(1)
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })
  expect(pairOf(controls)).toEqual({ primary: "b", fallback: "a" })

  controls().model.selection.set(key("b"), { variant: null })
  expect(composer.variant.current()).toBeUndefined()
  expect(f.configWrites()).toHaveLength(1)
})

test("an existing-session exchange resolves a remembered speed before matching the opposite slot", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b-fast", variant: "high" },
  })

  withSpeeds(f)
  f.setPreferences("speed", "provider/b", "fast")
  const { controls } = f.mount()

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b-fast" })
  controls().model.selection.set(key("b"))

  expect(pairOf(controls)).toEqual({ primary: "b-fast", fallback: "a" })
  await f.settleConfigWrites(1)
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })
})

test("a draft exchange resolves a remembered speed against the explicit draft owner", async () => {
  const f = fixture({
    agents: [agent("build", key("a"))],
    fallback: { providerID: "provider", model: "b-fast", variant: "high" },
    preferred: "low",
  })

  withSpeeds(f)
  f.setPreferences("speed", "provider/b", "fast")
  f.set("route", "id", undefined)
  const { composer, controls } = f.mount(true)

  if (!composer) throw new Error("missing draft composer")

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b-fast" })
  controls().model.selection.set(key("b"))

  expect(composer.current()?.id).toBe("b-fast")
  expect(pairOf(controls)).toEqual({ primary: "b-fast", fallback: "a" })
  await f.settleConfigWrites(1)
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })
})

test("a standard picker row that resolves into the fallback identity exchanges instead of making an identical pair", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "a-fast", variant: "high" },
  })

  withSpeeds(f)
  f.setPreferences("speed", "provider/a", "fast")
  const { controls } = f.mount()

  controls().model.selection.set(key("a"))

  expect(pairOf(controls)).toEqual({ primary: "a-fast", fallback: "a" })
  await f.settleConfigWrites(1)
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })
})

test("an explicitly chosen speed cannot bypass the pair identity rule", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "a-fast", variant: "high" },
  })

  withSpeeds(f)
  const { controls } = f.mount()

  controls().model.selection.speed?.set("fast")

  expect(pairOf(controls)).toEqual({ primary: "a-fast", fallback: "a" })
  await f.settleConfigWrites(1)
  expect(f.configFallback()).toEqual({ providerID: "provider", model: "a", variant: "low" })
})

test("a hidden opposite-slot speed identity previews its pair variant and is selectable through the primary owner", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "a-fast", variant: "high" },
  })

  withSpeeds(f)
  f.setPreferences("user", [{ ...key("a-fast"), visibility: "hide" }])
  const { controls } = f.mount()

  expect(controls().model.selection.visible(key("a-fast"))).toBe(false)
  // The preview resolves the explicit opposite identity through the same pair rule as the exchange write.
  expect(controls().model.selection.variant.current(key("a-fast"))).toBe("high")
  expect(controls().model.selection.variant.current(key("a"))).toBe("low")
  controls().model.selection.set(key("a-fast"))

  expect(pairOf(controls)).toEqual({ primary: "a-fast", fallback: "a" })
  expect(controls().model.selection.variant.current()).toBe("high")
  expect(controls().model.selection.variant.current(key("a"))).toBe("low")
  expect(controls().model.selection.visible(key("a-fast"))).toBe(false)
  await f.settleConfigWrites(1)
})

test("a draft owner resolves an unlisted opposite-slot speed identity for its picker", () => {
  const f = fixture({
    agents: [agent("build", key("a"))],
    fallback: { providerID: "provider", model: "a-fast", variant: "high" },
  })

  withSpeeds(f)
  f.set("route", "id", undefined)
  const { controls } = f.mount(true)

  // The draft selection is the actual primary owner under the real picker; it must carry the same catalog lookup the
  // session owner does, or the included speed sibling can never become a row.
  expect(controls().model.selection.find?.(key("a-fast"))?.id).toBe("a-fast")
  expect(controls().model.selection.variant.current(key("a-fast"))).toBe("high")
})

test("named, carried and explicit Default variants agree between preview and the actual exchange destination", async () => {
  const f = fixture({
    session: durable("a", "low"),
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  const { controls } = f.mount()

  expect(controls().model.selection.variant.current(key("b"))).toBe("high")
  controls().model.selection.set(key("b"), { variant: "high" })

  expect(controls().model.selection.variant.current()).toBe("high")
  expect(pairOf(controls)).toEqual({ primary: "b", fallback: "a" })
  await f.settleConfigWrites(1)

  expect(controls().model.selection.variant.current(key("a"))).toBe("low")
  controls().model.selection.set(key("a"), { variant: null })
  expect(controls().model.selection.variant.current()).toBeUndefined()
  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  await f.settleConfigWrites(1)
})

test("a refused unavailable draft target does not mutate the fallback", () => {
  const f = fixture({
    agents: [agent("build", key("a"))],
    fallback: { providerID: "provider", model: "b", variant: "high" },
  })

  f.set("route", "id", undefined)
  const { controls } = f.mount(true)

  controls().model.selection.set({ providerID: "provider", modelID: "missing" })

  expect(pairOf(controls)).toEqual({ primary: "a", fallback: "b" })
  expect(f.configWrites()).toEqual([])
})
