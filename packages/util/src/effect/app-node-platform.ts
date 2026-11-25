// Deep imports: the @effect/platform-node barrel eagerly pulls in undici,
// ioredis, and node:sqlite, which runtimes such as workerd cannot load.
import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem"
import * as NodePath from "@effect/platform-node/NodePath"
import { Effect, FileSystem, Layer, Path } from "effect"
import { FetchHttpClient, HttpClient } from "effect/http"
import { makeGlobalNode } from "./app-node.js"
import { CurrentFetchTransform } from "./fetch-transform.js"

import { localBackingNamespace, withNamespace } from "../filesystem-provenance.js"

/** The platform owner annotates the actual OS filesystem, not each wrapper. */
export const localFilesystemLayer = Layer.effect(
  FileSystem.FileSystem,
  Effect.map(FileSystem.FileSystem, (fs) => withNamespace(fs, localBackingNamespace)),
).pipe(Layer.provide(NodeFileSystem.layer))

export const filesystem = makeGlobalNode({ service: FileSystem.FileSystem, layer: localFilesystemLayer, deps: [] })
export const path = makeGlobalNode({ service: Path.Path, layer: NodePath.layer, deps: [] })
// `RequestInfo | URL`, spelled out because not every runtime declares `RequestInfo` globally.
export type Fetch = (input: Request | string | URL, init?: RequestInit) => Promise<Response>
/**
 * The fetch behind `httpClient`, AI SDK providers and remote MCP servers: `fetch` when given, so an embedder can route requests through
 * e.g. a Service Binding, otherwise the `FetchHttpClient.Fetch` in scope when the graph is built.
 */
export const fetchLayer = (fetch?: Fetch) =>
  Layer.effect(
    FetchHttpClient.Fetch,
    Effect.gen(function* () {
      // Bun's `typeof fetch` adds `preconnect`, which nothing here calls.
      return fetch ? (fetch as typeof globalThis.fetch) : yield* FetchHttpClient.Fetch
    }),
  )
export const httpFetch = makeGlobalNode({ service: FetchHttpClient.Fetch, layer: fetchLayer(), deps: [] })

/** The configured HTTP client over an already-selected fetch, applying the request-local transform at send time. */
export const httpClientLayer = (fetch: Fetch) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient.pipe(Effect.provide(FetchHttpClient.layer))
      return HttpClient.transformResponse(client, (effect) =>
        Effect.gen(function* () {
          const transform = yield* CurrentFetchTransform
          return yield* effect.pipe(Effect.provideService(FetchHttpClient.Fetch, transform(fetch)))
        }),
      )
    }),
  )

// Provided per request, so a caller's context can't swap `httpFetch` for another fetch.
export const httpClient = makeGlobalNode({
  service: HttpClient.HttpClient,
  layer: Layer.unwrap(Effect.map(FetchHttpClient.Fetch, (fetch) => httpClientLayer(fetch))),
  deps: [httpFetch],
})

export * as LayerNodePlatform from "./app-node-platform.js"
