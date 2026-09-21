import { expect, mock, test } from "bun:test"
import { isManagedTlsPolicyError } from "@opencode/client/promise"
import { createPersistentPtyClient } from "@opencode/client/solid"
import { batch, createRoot, createSignal } from "solid-js"
import { SIDECAR_DIRECT_GENERATION_PARAM } from "./api"
import type { ServerSDK } from "./client"
import { createServerTransport } from "./transport"
import type { ServerConnection } from "./registry"
import { ServerScope } from "./scope"

test("the production sidecar publication subscription retires actual SDK work and installs recovery", async () => {
  const A = { url: "http://127.0.0.1:4500" }
  const B = { url: "http://127.0.0.1:4501" }
  const mutations = new Map<string, number>()
  const streams = new Map<string, { count: number; aborted: boolean }>()
  const encoder = new TextEncoder()
  let holdLocation: Promise<void> | undefined
  const ticketRequested = Promise.withResolvers<void>()
  const ticket = Promise.withResolvers<Response>()
  let ticketRequests = 0

  // SAFETY: the SDK only calls fetch with a request and init; the event stream stays open until its signal aborts.
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init)
    const url = new URL(request.url)

    if (url.pathname === "/api/event") {
      const prior = streams.get(url.origin)
      const stream = { count: (prior?.count ?? 0) + 1, aborted: false }
      streams.set(url.origin, stream)

      const connected = `data: ${JSON.stringify({
        id: "evt_connected",
        created: 1,
        type: "server.connected",
        data: {},
      })}\n\n`

      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(connected))
          request.signal.addEventListener("abort", () => {
            stream.aborted = true
            controller.error(request.signal.reason)
          })
        },
      })

      return new Response(body, { headers: { "content-type": "text/event-stream" } })
    }

    if (url.pathname === "/api/info") {
      return Response.json({
        version: "2.0.0-test",
        pid: process.pid,
        urls: [url.origin],
        paths: { tmp: "/tmp/opencode" },
      })
    }

    if (url.pathname === "/api/location/reload" && request.method === "POST") {
      mutations.set(url.origin, (mutations.get(url.origin) ?? 0) + 1)

      return new Response(null, { status: 204 })
    }

    if (url.pathname === "/api/experimental/persistent-pty/pty_1/connect-token") {
      ticketRequests++

      if (ticketRequests === 1) {
        ticketRequested.resolve()

        return ticket.promise
      }

      return Response.json({ data: { ticket: "recovered-ticket", expires_in: 60 } })
    }

    if (url.pathname === "/api/location") {
      if (holdLocation)
        await Promise.race([
          holdLocation,
          new Promise((_, reject) =>
            request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true }),
          ),
        ])

      return Response.json({ data: { directory: "/" } })
    }

    return new Response(null, { status: 404 })
  }) as typeof globalThis.fetch

  // The sidecar connection Desktop supplies: one reactive endpoint and admission publication pair.
  const [http, setHttp] = createSignal<ServerConnection.HttpBase>(A)

  const [admission, setAdmission] = createSignal<ServerConnection.SidecarAdmission>({
    status: "accepted",
    generation: 1,
  })

  const server: ServerConnection.Sidecar = {
    type: "sidecar",
    variant: "base",
    get http() {
      return http()
    },
    admission,
    reconnect: async () => http(),
  }

  const platform = {
    platform: "web" as const,
    fetch,
    openExternal: () => {},
    restart: async () => {},
    notify: async () => {},
  }

  // The SDK reads only `fetch` from the platform; spreading the real module keeps every other export.
  const real = await import("@/runtime/platform/platform")
  mock.module("@/runtime/platform/platform", () => ({ ...real, usePlatform: () => platform }))
  const { createServerSdkContext } = await import("./client")

  const root = createRoot((disposeRoot) => {
    // The actual constructor owns the real sidecar publication effect and its transport.
    const sdk: ServerSDK = createServerSdkContext(server, ServerScope.local)

    return { sdk: () => sdk, dispose: disposeRoot }
  })

  const sdk = root.sdk()
  let disposed = false

  const dispose = () => {
    if (disposed) return
    disposed = true
    root.dispose()
  }

  try {
    // Accepted A allows an actual SDK mutation.
    await sdk.api.location.reload()
    expect(mutations.get(A.url)).toBe(1)
    expect(sdk.http).toEqual(A)
    expect(sdk.admission).toEqual({ status: "accepted", generation: 1 })
    const retained = sdk.api

    // The SDK object ServerRef.client returns is the same object bound by the transport.
    let opened = 0
    let socketURL: URL | undefined

    const pty = createPersistentPtyClient(sdk.api, {
      url: A.url,
      openSocket(url) {
        opened++
        socketURL = url

        // SAFETY: the PTY client sets binaryType and never calls another WebSocket member here.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    const connecting = pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    await ticketRequested.promise

    // A reactive denial retires A through the production publication subscription.
    setAdmission({ status: "denied", generation: 2, required: "bundled", observed: "system" })
    await until(() => sdk.admission?.status === "denied")
    expect(sdk.http).toEqual(A)

    const retired = await retained.location.reload().catch((cause: unknown) => cause)
    expect(String(retired)).toContain("requires TLS CA mode bundled but reports system")
    expect(mutations.get(A.url)).toBe(1)

    // An obsolete accepted publication cannot reopen the denied generation.
    setAdmission({ status: "accepted", generation: 1 })
    await settle()
    expect(sdk.admission).toMatchObject({ status: "denied", generation: 2 })

    // Accepted B installs the coherent endpoint and allows new work.
    batch(() => {
      setHttp(B)
      setAdmission({ status: "accepted", generation: 3 })
    })
    await until(() => sdk.http.url === B.url && sdk.admission?.status === "accepted")
    await sdk.api.location.reload()
    expect(mutations.get(B.url)).toBe(1)
    expect(sdk.http).toEqual(B)
    expect(sdk.admission).toEqual({ status: "accepted", generation: 3 })

    // Resolving the old ticket after recovery still rejects before any socket or recovered ticket.
    ticket.resolve(Response.json({ data: { ticket: "old-ticket", expires_in: 60 } }))
    expect(isManagedTlsPolicyError(await connecting.catch((cause: unknown) => cause))).toBe(true)
    expect(opened).toBe(0)

    const recoveredPty = createPersistentPtyClient(sdk.api, {
      url: B.url,
      openSocket(url) {
        opened++
        socketURL = url

        // SAFETY: the PTY client sets binaryType and never calls another WebSocket member here.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    await recoveredPty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_2" })

    expect(opened).toBe(1)
    expect(socketURL?.host).toBe(new URL(B.url).host)
    expect(socketURL?.searchParams.get(SIDECAR_DIRECT_GENERATION_PARAM)).toBe("3")
    expect(
      isManagedTlsPolicyError(
        await pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" }).catch((cause: unknown) => cause),
      ),
    ).toBe(true)
    expect(opened).toBe(1)

    // Retained A stays retired after recovery.
    const stillRetired = await retained.location.reload().catch((cause: unknown) => cause)
    expect(String(stillRetired)).toContain("requires TLS CA mode bundled but reports system")
    expect(mutations.get(A.url)).toBe(1)

    // The stream follows the actually installed client.
    await until(() => sdk.connection.status() === "connected" && streams.get(B.url)?.count === 1)
    expect(streams.get(A.url)?.aborted).toBe(true)

    // Cancellation still reaches the request that is already in flight.
    const release = Promise.withResolvers<void>()
    holdLocation = release.promise
    const controller = new AbortController()
    const canceled = sdk.api.location.get(undefined, { signal: controller.signal }).catch((cause: unknown) => cause)
    await settle()
    controller.abort()
    const canceledResult = await canceled
    expect(String(canceledResult)).toContain("aborted")
    release.resolve()
    holdLocation = undefined

    // Disposal keeps its existing behavior.
    const api = sdk.api
    dispose()
    const afterDispose = await api.location.reload().catch((cause: unknown) => cause)
    expect(String(afterDispose)).toContain("The operation was aborted")
  } finally {
    dispose()
    mock.restore()
  }
})

test("an accepted App transport replacement retires retained SDK and queued work without aborting dispatched requests", async () => {
  const A = "http://127.0.0.1:4600"
  const B = "http://127.0.0.1:4601"
  let dispatched = 0
  let replacement = 0
  const held: Array<PromiseWithResolvers<Response>> = []

  // SAFETY: the SDK and request queue only call fetch with a request and init.
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init)
    const url = new URL(request.url)

    if (url.pathname === "/api/location/reload") {
      if (url.origin === B) {
        replacement++

        return new Response(null, { status: 204 })
      }

      dispatched++

      if (held.length < 4) {
        const response = Promise.withResolvers<Response>()
        held.push(response)

        return response.promise
      }

      return new Response(null, { status: 204 })
    }

    return new Response(null, { status: 404 })
  }) as typeof globalThis.fetch

  const transport = createServerTransport({
    http: { url: A },
    fetch,
    admission: { status: "accepted", generation: 1 },
  })

  const retained = transport.api
  const dispatchedWork = Array.from({ length: 4 }, () => retained.location.reload())
  await until(() => held.length === 4)
  const queued = retained.location.reload().catch((cause: unknown) => cause)

  // Accepted B is an ordinary replacement, not a TLS denial. The old epoch retires at install.
  transport.install({ url: B }, { status: "accepted", generation: 2 })

  // Already-dispatched requests keep their lifecycle; the fifth queued request rejects before dispatch.
  held.forEach((response) => response.resolve(new Response(null, { status: 204 })))
  await Promise.all(dispatchedWork)
  const queuedError = await queued
  expect(String(queuedError)).toContain("retired by a newer accepted generation")
  expect(dispatched).toBe(4)

  // Retained API cannot dispatch after replacement, while the current accepted generation works.
  const retainedError = await retained.location.reload().catch((cause: unknown) => cause)
  expect(String(retainedError)).toContain("retired by a newer accepted generation")
  expect(dispatched).toBe(4)
  await transport.api.location.reload()
  expect(replacement).toBe(1)
})

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

async function until(check: () => boolean, timeout = 2_000) {
  const deadline = Date.now() + timeout

  while (!check()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for condition")

    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
