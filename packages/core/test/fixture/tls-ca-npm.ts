import path from "node:path"
import { readFile } from "node:fs/promises"
import { Effect } from "effect"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { Npm } from "@opencode/util/npm"
import { NpmConfig } from "@opencode/util/npm-config"

export interface NpmProbeInput {
  readonly cache: string
  readonly spec: string
  readonly operation: "add" | "check"
}

export interface NpmProbeResult {
  readonly registry: string
  readonly operation: "add" | "check"
  readonly installed?: {
    readonly directory: string
    readonly name: string
    readonly version?: string
  }
  readonly package?: {
    readonly name: string
    readonly version: string
  }
  readonly index?: string
  readonly outdated?: boolean
}

const npmLayer = (cache: string) =>
  LayerNode.compile(Npm.node, {
    replacements: [Global.node.replace(Global.layerWith({ cache, state: path.join(cache, "state") }))],
  })

const rootFor = async (input: NpmProbeInput) => path.join(input.cache, "npm", await Npm.cacheKey(input.spec))

export async function configuredRegistry(input: NpmProbeInput) {
  return Effect.runPromise(NpmConfig.registry(await rootFor(input)))
}

/**
 * Runs the real Npm service. This module is imported only after the CLI fixture has verified the selected trust mode.
 */
export async function runNpmProbe(input: NpmProbeInput): Promise<NpmProbeResult> {
  const registry = await configuredRegistry(input)
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const npm = yield* Npm.Service
      if (input.operation === "check") {
        const outdated = yield* npm.check(input.spec)
        return { operation: "check" as const, outdated }
      }
      const entry = yield* npm.add(input.spec)
      const { pkg, index } = yield* Effect.promise(async () => {
        const pkg = JSON.parse(await readFile(path.join(entry.directory, "package.json"), "utf8")) as {
          name: string
          version: string
        }
        return { pkg, index: await readFile(path.join(entry.directory, "index.js"), "utf8") }
      })
      return {
        operation: "add" as const,
        installed: { directory: entry.directory, name: entry.name, version: entry.version },
        package: { name: pkg.name, version: pkg.version },
        index,
      }
    }).pipe(Effect.scoped, Effect.provide(npmLayer(input.cache))),
  )
  return { registry, ...result }
}
