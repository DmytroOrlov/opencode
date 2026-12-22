import { afterEach, expect, jest, test } from "bun:test"
import { createRoot } from "solid-js"
import { createClientConnection } from "../src/solid"
import { OpenCode, type OpenCodeEvent } from "../src/promise"
import { turn, until } from "./fixture/turn"
import {
  createManagedClientAdmission,
  isManagedClientAuthorityRetiredError,
  isManagedTlsPolicyError,
  ManagedTlsPolicyError,
} from "../src/service"

const connected = { id: "evt_connected", created: 1, type: "server.connected", data: {} }

// One fake server whose event streams stay open until the test writes to them or the client aborts.
function server() {
  const encoder = new TextEncoder()
  const streams: {
    headers: Headers
    write: (text: string) => void
    close: () => void
    error: (reason: Error) => void
    aborted: boolean
  }[] = []
  const api = OpenCode.make({
    baseUrl: "http://opencode.local",
    fetch: async (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init)
      let controller!: ReadableStreamDefaultController<Uint8Array>
      const entry = {
        headers: request.headers,
        write: (text: string) => controller.enqueue(encoder.encode(text)),
        close: () => controller.close(),
        error: (reason: Error) => controller.error(reason),
        aborted: false,
      }
      const body = new ReadableStream<Uint8Array>({
        start(value) {
          controller = value
        },
        cancel() {
          entry.aborted = true
        },
      })
      request.signal.addEventListener("abort", () => {
        entry.aborted = true
        controller.error(request.signal.reason)
      })
      streams.push(entry)
      return new Response(body, { headers: { "content-type": "text/event-stream" } })
    },
  })
  return { api, streams }
}

function setup(input: ReturnType<typeof server>, idleTimeout: number) {
  const events: OpenCodeEvent[] = []
  return createRoot((dispose) => ({
    events,
    dispose,
    connection: createClientConnection(input.api, {
      idleTimeout,
      flushInterval: 0,
      reconnectDelay: 5,
      onEvent: (event) => events.push(event),
    }),
  }))
}

afterEach(() => {
  jest.useRealTimers()
})

// Recorded right before the client waits its reconnect delay.
const disconnects = (ctx: ReturnType<typeof setup>) =>
  ctx.connection.internal.history().filter((item) => item.data.status === "disconnected").length

test("a stream that goes silent past the idle timeout is replaced", async () => {
  jest.useFakeTimers()
  const fake = server()
  const ctx = setup(fake, 60)
  try {
    await until(() => fake.streams.length === 1)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")

    jest.advanceTimersByTime(59)
    await turn()
    expect(fake.streams[0].aborted).toBe(false)
    jest.advanceTimersByTime(1)
    await until(() => disconnects(ctx) === 1)
    jest.advanceTimersByTime(5)
    await until(() => fake.streams.length === 2)
    expect(fake.streams[0].aborted).toBe(true)
    expect(ctx.connection.internal.history().map((item) => item.data)).toContainEqual({
      status: "disconnected",
      attempt: 1,
      error: "Event stream stalled",
    })

    fake.streams[1].write(`data: ${JSON.stringify({ ...connected, id: "evt_connected_2" })}\n\n`)
    await until(() => ctx.connection.status() === "connected")
    // Events reach onEvent on the next flush, a zero-delay timer.
    jest.advanceTimersByTime(0)
    expect(ctx.events).toHaveLength(2)
    expect(ctx.connection.error()).toBeUndefined()
  } finally {
    ctx.dispose()
  }
})

test("keepalive comments hold a quiet stream open", async () => {
  jest.useFakeTimers()
  const fake = server()
  const ctx = setup(fake, 60)
  try {
    await until(() => fake.streams.length === 1)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")

    // 250ms of quiet stream, past the 60ms idle timeout, with a heartbeat every 50ms.
    for (let elapsed = 0; elapsed < 250; elapsed += 50) {
      jest.advanceTimersByTime(50)
      fake.streams[0].write(": heartbeat\n\n")
      await turn()
    }

    expect(fake.streams).toHaveLength(1)
    expect(fake.streams[0].aborted).toBe(false)
    expect(ctx.connection.status()).toBe("connected")
    expect(ctx.events).toHaveLength(1)
  } finally {
    ctx.dispose()
  }
})

test("a forced resync replaces the stream immediately and only while connected", async () => {
  const fake = server()
  const ctx = setup(fake, 10_000)
  try {
    ctx.connection.internal.resync("too early")
    await until(() => fake.streams.length === 1)
    expect(fake.streams[0].aborted).toBe(false)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")

    // Fake timers never move here, so the new stream can't come from the reconnect delay.
    jest.useFakeTimers()
    ctx.connection.internal.resync("Network connection restored")
    await until(() => fake.streams.length === 2)
    expect(fake.streams[0].aborted).toBe(true)
    expect(ctx.connection.internal.history().map((item) => item.data)).toContainEqual({
      status: "disconnected",
      attempt: 1,
      error: "Network connection restored",
    })
    fake.streams[1].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")
  } finally {
    ctx.dispose()
  }
})

test.each([
  ["closes", (stream: ReturnType<typeof server>["streams"][number]) => stream.close(), "Event stream disconnected"],
  [
    "fails",
    (stream: ReturnType<typeof server>["streams"][number]) => stream.error(new Error("contract failure")),
    "Transport: contract failure",
  ],
])("a stream the server %s reconnects and reports the disconnect", async (_name, end, message) => {
  const fake = server()
  const ctx = setup(fake, 10_000)
  try {
    await until(() => fake.streams.length === 1)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")

    jest.useFakeTimers()
    end(fake.streams[0])
    await until(() => disconnects(ctx) === 1)
    expect(ctx.connection.status()).toBe("reconnecting")
    expect(ctx.connection.error()).toBe(message)
    jest.advanceTimersByTime(5)
    await until(() => fake.streams.length === 2)
  } finally {
    ctx.dispose()
  }
})

test("a bounded admission epoch retires every accepted closure and separates recoveries", async () => {
  const calls: string[] = []
  const base = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return Response.json({})
  }) as typeof fetch
  const admission = createManagedClientAdmission()
  const first = admission.accept(base)
  const second = admission.accept(base)
  const third = admission.accept(base)
  const firstDenial = new ManagedTlsPolicyError("system", "bundled")
  admission.deny(firstDenial)

  for (const accepted of [first, second, third]) {
    const denied = await accepted("http://old.opencode.test").catch((error: unknown) => error)
    expect(isManagedTlsPolicyError(denied)).toBe(true)
    expect(denied).toMatchObject({ code: "MANAGED_TLS_CA_MODE_MISMATCH", required: "system", observed: "bundled" })
  }
  expect(calls).toEqual([])

  const recovered = admission.accept(base)
  expect((await recovered("http://new.opencode.test")).ok).toBe(true)
  expect(calls).toEqual(["http://new.opencode.test"])
  for (const accepted of [first, second, third]) {
    await expect(accepted("http://old.opencode.test")).rejects.toMatchObject({
      code: "MANAGED_TLS_CA_MODE_MISMATCH",
    })
  }
  expect(calls).toEqual(["http://new.opencode.test"])

  const sameEpoch = admission.accept(base)
  admission.deny(new ManagedTlsPolicyError("bundled", "unknown"))
  for (const accepted of [recovered, sameEpoch]) {
    await expect(accepted("http://denied-again.opencode.test")).rejects.toMatchObject({
      required: "bundled",
      observed: "unknown",
    })
  }
  const final = admission.accept(base)
  expect((await final("http://final.opencode.test")).ok).toBe(true)
  expect(calls).toEqual(["http://new.opencode.test", "http://final.opencode.test"])
  await expect(recovered("http://new.opencode.test")).rejects.toMatchObject({
    required: "bundled",
    observed: "unknown",
  })
})

test("an ordinary accepted replacement retires the prior generation without fabricating a TLS denial", async () => {
  const calls: string[] = []
  const base = (async (input: RequestInfo | URL) => {
    calls.push(String(input))
    return Response.json({})
  }) as typeof fetch
  const admission = createManagedClientAdmission()
  const retained = admission.accept(base)
  const retainedEpoch = admission.epoch()
  expect((await retained("http://first.opencode.test")).ok).toBe(true)

  admission.retire()
  const retired = await retained("http://old.opencode.test").catch((error: unknown) => error)
  expect(isManagedClientAuthorityRetiredError(retired)).toBe(true)
  expect(isManagedTlsPolicyError(retired)).toBe(false)
  expect(retainedEpoch.denial()).toBeInstanceOf(Error)
  expect(String(retainedEpoch.denial())).toContain("retired by a newer accepted generation")
  expect(calls).toEqual(["http://first.opencode.test"])

  const replacement = admission.accept(base)
  expect(admission.epoch().denial()).toBeUndefined()
  expect((await replacement("http://second.opencode.test")).ok).toBe(true)
  await expect(retained("http://old.opencode.test")).rejects.toMatchObject({
    code: "MANAGED_CLIENT_AUTHORITY_RETIRED",
  })
  expect(calls).toEqual(["http://first.opencode.test", "http://second.opencode.test"])
})

test("a classified denial skips connecting until a later accepted generation", async () => {
  const fake = server()
  let denied = false
  let reconnects = 0
  const ctx = createRoot((dispose) => ({
    events: [] as OpenCodeEvent[],
    dispose,
    connection: createClientConnection(fake.api, {
      idleTimeout: 10_000,
      flushInterval: 0,
      onEvent: (event) => ctx.events.push(event),
      denied: () => (denied ? "Managed service TLS CA policy denied" : undefined),
      reconnect: async () => {
        reconnects++
        if (reconnects === 1) {
          denied = true
          throw new ManagedTlsPolicyError("system", "bundled")
        }
        if (reconnects === 2) throw new Error("service still moving")
        denied = false
        return fake.api
      },
    }),
  }))

  try {
    await until(() => fake.streams.length === 1)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    await until(() => ctx.connection.status() === "connected")

    fake.streams[0].close()
    await until(() => reconnects === 1)
    // The retired API is not subscribed again while denial is effective.
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fake.streams).toHaveLength(1)

    await until(() => reconnects === 2, 2_000)
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fake.streams).toHaveLength(1)

    await until(() => fake.streams.length === 2, 2_500)
    fake.streams[1].write(`data: ${JSON.stringify({ ...connected, id: "evt_connected_2" })}\n\n`)
    await until(() => ctx.connection.status() === "connected" && ctx.events.length === 2)
    expect(reconnects).toBe(3)
  } finally {
    ctx.dispose()
  }
}, 10_000)

test("an accepted resolution completing after teardown is not installed", async () => {
  const fake = server()
  let resolveReconnect: ((api: ReturnType<typeof server>["api"]) => void) | undefined
  let requested = false
  const ctx = createRoot((dispose) => ({
    dispose,
    connection: createClientConnection(fake.api, {
      idleTimeout: 10_000,
      flushInterval: 0,
      onEvent: () => {},
      reconnect: () => {
        requested = true
        return new Promise((resolve) => {
          resolveReconnect = resolve
        })
      },
    }),
  }))

  await until(() => fake.streams.length === 1)
  fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
  await until(() => ctx.connection.status() === "connected")
  fake.streams[0].close()
  await until(() => requested)
  ctx.dispose()
  resolveReconnect?.(fake.api)
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(fake.streams).toHaveLength(1)
})

test("a reconnect does not ask the volatile event stream to replay", async () => {
  const fake = server()
  const ctx = setup(fake, 10_000)
  try {
    await until(() => fake.streams.length === 1)
    fake.streams[0].write(`data: ${JSON.stringify(connected)}\n\n`)
    fake.streams[0].write(`id: timeline-event-7\ndata: ${JSON.stringify({ ...connected, id: "evt_2" })}\n\n`)
    await until(() => ctx.events.length === 2)

    jest.useFakeTimers()
    fake.streams[0].error(new Error("retry with event id"))
    await until(() => disconnects(ctx) === 1)
    jest.advanceTimersByTime(5)
    await until(() => fake.streams.length === 2)
    expect(fake.streams[1].headers.get("last-event-id")).toBeNull()
  } finally {
    ctx.dispose()
  }
})
