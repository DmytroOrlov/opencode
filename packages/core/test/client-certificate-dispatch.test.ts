import { expect, mock } from "bun:test"
import { Effect, Layer } from "effect"
import { HttpClientRequest } from "effect/http"
import { CurrentGenerationDispatch, RequestExecutor } from "@opencode/ai/experimental"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { httpClientLayer } from "@opencode/util/effect/app-node-platform"
import { testEffect } from "./lib/effect"

const certificateFetch = Object.assign(
  async () => {
    certificateSends++
    return new Response("certificate")
  },
  { preconnect: globalThis.fetch.preconnect },
)
const baseFetch = Object.assign(
  async () => {
    baseSends++
    return new Response("base")
  },
  { preconnect: globalThis.fetch.preconnect },
)
let certificateSends = 0
let baseSends = 0

mock.module("#client-tls", () => ({
  ClientTls: {
    sender: () => ({ fetch: certificateFetch, init: { cert: "test-cert" } }),
  },
}))

const { AIHttpClient, aiClient, aiHttpClient } = await import("../src/effect/app-node-platform")
const { httpClient } = await import("@opencode/util/effect/app-node-platform")

const platform = (fetch: typeof globalThis.fetch) =>
  AppNodeBuilder.build(LayerNode.group([aiClient, aiHttpClient]), [httpClient.replace(httpClientLayer(fetch))])

const executorOf = Effect.gen(function* () {
  const http = yield* AIHttpClient
  return RequestExecutor.make(http)
})

const it = testEffect(Layer.empty)

it.effect("uses the actual certificate sender and rejects a stale generation before it", () => {
  certificateSends = 0
  baseSends = 0
  let accepts = 0
  return Effect.gen(function* () {
    const executor = yield* executorOf
    const error = yield* RequestExecutor.withTls((request, middleware) => executor.execute(request, middleware), {
      cert: "cert",
      key: "key",
    })(HttpClientRequest.get("https://provider.test/v1/chat")).pipe(
      Effect.provideService(CurrentGenerationDispatch, {
        accept: Effect.sync(() => {
          accepts++
          return false
        }),
      }),
      Effect.flip,
    )

    expect(certificateSends).toBe(0)
    expect(baseSends).toBe(0)
    expect(accepts).toBe(1)
    expect(error.reason).toMatchObject({ _tag: "Network", code: "generation-superseded", delivery: "not-sent" })
  }).pipe(Effect.provide(platform(baseFetch)))
})

it.effect("sends through the actual certificate sender when the generation is current", () => {
  certificateSends = 0
  baseSends = 0
  return Effect.gen(function* () {
    const executor = yield* executorOf
    const response = yield* RequestExecutor.withTls((request, middleware) => executor.execute(request, middleware), {
      cert: "cert",
      key: "key",
    })(HttpClientRequest.get("https://provider.test/v1/chat")).pipe(
      Effect.provideService(CurrentGenerationDispatch, { accept: Effect.succeed(true) }),
    )

    expect(yield* response.text).toBe("certificate")
    expect(certificateSends).toBe(1)
    expect(baseSends).toBe(0)
  }).pipe(Effect.provide(platform(baseFetch)))
})
