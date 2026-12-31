import { expect, test } from "bun:test"
import { createManagedClientAdmission, ManagedClientAuthorityRetiredError, ManagedTlsPolicyError } from "../src/service"

const address = "http://127.0.0.1/managed"
const ok: typeof fetch = async () => new Response("fresh")

test("reading a token after refusal cannot admit queued work or revive a denied epoch", async () => {
  const gate = createManagedClientAdmission()
  const retired = gate.accept(ok)
  const reason = new ManagedTlsPolicyError("system", "bundled")
  gate.deny(reason)
  const queued = gate.epoch()
  expect(queued.denial()).toBe(reason)
  expect(gate.denied()).toBe(reason)
  const next = gate.accept(ok)
  expect(gate.epoch().denial()).toBeUndefined()
  expect(queued.denial()).toBe(reason)
  await expect(retired(address)).rejects.toBe(reason)
  expect(await (await next(address)).text()).toBe("fresh")
})

for (const outcome of ["headers", "error"]) {
  test("retirement wins over late " + outcome + " even when the transport ignores cancellation", async () => {
    const gate = createManagedClientAdmission()
    const reply = Promise.withResolvers<Response>()
    let cancelled = 0
    const fetch = gate.accept(() => reply.promise)
    const pending = fetch(address).catch((error: unknown) => error)
    gate.retire()
    const accepted = gate.accept(ok)
    if (outcome === "headers") {
      reply.resolve(new Response(new ReadableStream({ cancel() { cancelled++ } })))
    } else {
      reply.reject(new Error("connection ended"))
    }
    expect(await pending).toBeInstanceOf(ManagedClientAuthorityRetiredError)
    expect(cancelled).toBe(outcome === "headers" ? 1 : 0)
    expect(await (await accepted(address)).text()).toBe("fresh")
  })
}

test("a buffered body and a retained clone cannot publish bytes after replacement", async () => {
  const gate = createManagedClientAdmission()
  const fetch = gate.accept(async () => Response.json({ value: "old" }))
  const response = await fetch(address)
  const copy = response.clone()
  const other = await fetch(address)
  expect(await other.json()).toEqual({ value: "old" })
  gate.retire()
  const next = gate.accept(ok)
  await expect(response.json()).rejects.toBeInstanceOf(ManagedClientAuthorityRetiredError)
  await expect(copy.text()).rejects.toBeInstanceOf(ManagedClientAuthorityRetiredError)
  expect(await (await next(address)).text()).toBe("fresh")
})

test("deny an outstanding Range read and reuse the same URL only through a fresh generation", async () => {
  const seen: string[] = []
  const held = Promise.withResolvers<void>()
  const encoder = new TextEncoder()
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      seen.push(req.method + " " + req.headers.get("range"))
      if (seen.length > 1) return new Response("fresh")
      const body = new ReadableStream({
        async start(controller) {
          controller.enqueue(encoder.encode("one"))
          await held.promise
          if (controller.desiredSize === null) return
          controller.enqueue(encoder.encode("two"))
          controller.close()
        },
      })
      return new Response(body, { status: 206, headers: { "content-range": "bytes 0-5/8" } })
    },
  })
  try {
    const gate = createManagedClientAdmission()
    const first = gate.accept(fetch)
    const response = await first(server.url, { headers: { Range: "bytes=0-5" } })
    expect(response.status).toBe(206)
    expect(response.headers.get("content-range")).toBe("bytes 0-5/8")
    expect(response.url).toBe(server.url.toString())
    const reader = response.body!.getReader()
    expect((await reader.read()).value).toEqual(encoder.encode("one"))
    const pending = reader.read().catch((cause: unknown) => cause)
    const reason = new ManagedTlsPolicyError("bundled", "system")
    gate.deny(reason)
    const fresh = gate.accept(fetch)
    expect(await (await fresh(server.url)).text()).toBe("fresh")
    held.resolve()
    expect(await pending).toBe(reason)
    await expect(reader.read()).rejects.toBe(reason)
    await expect(first(server.url)).rejects.toBe(reason)
    expect(await (await fetch(server.url)).text()).toBe("fresh")
    expect(seen).toEqual(["GET bytes=0-5", "GET null", "GET null"])
  } finally {
    held.resolve()
    server.stop(true)
  }
})

test("a wait already reading a non-cooperative stream is cancelled at denial", async () => {
  const gate = createManagedClientAdmission()
  const reading = Promise.withResolvers<void>()
  const cancelled = Promise.withResolvers<unknown>()
  const fetch = gate.accept(async () => new Response(new ReadableStream({
    pull() {
      reading.resolve()
    },
    cancel(reason) {
      cancelled.resolve(reason)
    },
  }, { highWaterMark: 0 })))
  const reader = (await fetch(address)).body!.getReader()
  const pending = reader.read().catch((cause: unknown) => cause)
  await reading.promise
  const denial = new ManagedTlsPolicyError("system", "unknown")
  gate.deny(denial)
  expect(await pending).toBe(denial)
  expect(await cancelled.promise).toBe(denial)
})

test("caller cancellation stays local and fresh clones have independent readers", async () => {
  const gate = createManagedClientAdmission()
  const cancelled = new AbortController()
  const reason = new Error("aborted by the caller")
  const read = gate.accept(async (_input, init) => {
    init?.signal?.throwIfAborted()
    return new Response("live", { status: 201, statusText: "Created" })
  })
  cancelled.abort(reason)
  await expect(read(new Request(address, { signal: cancelled.signal }))).rejects.toBe(reason)
  expect(gate.denied()).toBeUndefined()
  const value = await read(address)
  const copy = value.clone()
  expect(value.statusText).toBe("Created")
  expect(await copy.text()).toBe("live")
  expect(await value.text()).toBe("live")
  expect(() => value.clone()).toThrow(TypeError)
})
