import { expect } from "bun:test"
import path from "node:path"
import { Effect, Layer } from "effect"
import { Agent } from "@opencode/core/agent"
import { Bus } from "@opencode/core/bus"
import { Watcher } from "@opencode/core/filesystem/watcher"
import { Instance } from "@opencode/core/instance"
import { Location } from "@opencode/core/location"
import { LocationServiceMap } from "@opencode/core/location-service-map"
import { Plugin } from "@opencode/core/plugin"
import { AbsolutePath } from "@opencode/core/schema"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { Permission } from "@opencode/core/permission"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { tempGlobalLayer } from "./fixture/global"
import { offlineModels } from "./fixture/models"
import { tmpdirScoped } from "./fixture/tmpdir"
import { it as isolated, testEffect } from "./lib/effect"

const it = testEffect(AppNodeBuilder.build(Bus.node))

for (const host of [false, true]) {
  it.effect(`agent directory exceptions require a host binding (host=${host})`, () =>
    Effect.gen(function* () {
      const bus = yield* Bus.Service
      const roots = Global.make({ data: "/managed/data", config: "/managed/config", tmp: "/managed/canonical-tmp" })
      let acquired = 0
      const replacements = [
        Bus.node.replace(Layer.succeed(Bus.Service, bus)),
        Global.node.replace(
          Layer.effect(
            Global.Service,
            Effect.sync(() => {
              acquired++
              return roots
            }),
          ),
        ),
      ]
      const layer = host
        ? AppNodeBuilder.build(Agent.node, replacements)
        : LayerNode.compile(Agent.node, { replacements })
      const rules = yield* Effect.gen(function* () {
        const agents = yield* Agent.Service
        yield* agents.transform((editor) => editor.update(Agent.defaultID, () => {}))
        return (yield* agents.get(Agent.defaultID))?.permissions
      }).pipe(Effect.provide(layer))
      expect(rules).toBeDefined()
      expect(acquired).toBe(host ? 1 : 0)
      const access = (file: string) => Permission.evaluate("external_directory", file, rules ?? []).effect
      for (const file of [
        path.join(roots.data, "shell", "run", "log"),
        path.join(roots.data, "tool-output", "file"),
        path.join(roots.config, "file"),
        path.join(roots.tmp, "file"),
      ]) expect(access(file)).toBe(host ? "allow" : "ask")
      expect(access(path.join(roots.data, "file"))).toBe("ask")
      expect(access(path.join(roots.config + "-other", "file"))).toBe("ask")
    }),
  )
}

isolated.live("default and private locations use the host's managed roots after plugin activation", () =>
  Effect.gen(function* () {
    const dir = yield* tmpdirScoped()
    const ref = Location.Ref.make({ directory: AbsolutePath.make(dir.path) })
    const host = AppNodeBuilder.build(LayerNode.group([Global.node, LocationServiceMap.node]), [
      Global.node.replace(tempGlobalLayer),
      Watcher.node.replace(Watcher.configured({ enabled: false })),
      offlineModels,
    ])
    yield* Effect.gen(function* () {
      const roots = yield* Global.Service
      const locations = yield* LocationServiceMap.Service
      if (!locations.instances) throw new Error("Missing private location factory")
      const instances = yield* locations.instances((ref, _key, host) => Instance.layer(ref, { host }))
      for (const location of [locations.get(ref), instances.get(ref, "private")]) {
        const rules = yield* Effect.gen(function* () {
          yield* Plugin.awaitActivation
          const agents = yield* Agent.Service
          return (yield* agents.get(Agent.defaultID))?.permissions
        }).pipe(Effect.scoped, Effect.provide(location))
        expect(rules).toBeDefined()
        const access = (file: string) => Permission.evaluate("external_directory", file, rules ?? []).effect
        expect(access(path.join(roots.config, "local.json"))).toBe("allow")
        expect(access(path.join(roots.tmp, "file"))).toBe("allow")
        expect(access(path.join(roots.tmp + "-other", "file"))).toBe("ask")
      }
    }).pipe(Effect.provide(host))
  }),
)
