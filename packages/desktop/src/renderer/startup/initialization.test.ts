import { describe, expect, test } from "bun:test"
import { createSidecarResolver, localServerStartupError } from "./initialization"

describe("desktop renderer initialization", () => {
  test("keeps the original initialization error, marked as a local server startup", () => {
    const error = new Error("Cannot migrate session_message projections")
    expect(localServerStartupError(error)).toBe(error)
    expect(error).toHaveProperty("localServerStartup", true)
    // The RPC error text reaches the error screen unchanged.
    expect(error.message).toBe("Cannot migrate session_message projections")
    // A falsy error is still an error.
    const empty = localServerStartupError("")
    expect(empty).toBeInstanceOf(Error)
    expect(empty).toHaveProperty("message", "")
    expect(empty).toHaveProperty("localServerStartup", true)
  })

  const sidecar = (generation: number, status: "accepted" | "denied" = "accepted") => ({
    url: "http://127.0.0.1:4321",
    admission:
      status === "accepted"
        ? ({ status, generation } as const)
        : ({ status, generation, required: "bundled", observed: "system" } as const),
  })

  test("refreshes the managed sidecar endpoint", async () => {
    const next = sidecar(1)
    const updates: (typeof next)[] = []

    const resolve = createSidecarResolver({
      api: { reconnectService: async () => next },
      current: () => undefined,
      update: (value) => updates.push(value),
    })

    expect(await resolve(new AbortController().signal)).toEqual({ url: next.url })
    expect(updates).toEqual([next])
  })

  test("keeps the current sidecar for the same generation", async () => {
    const current = sidecar(1)
    const updates: (typeof current)[] = []

    const resolve = createSidecarResolver({
      api: { reconnectService: async () => ({ ...current }) },
      current: () => current,
      update: (value) => updates.push(value),
    })

    expect(await resolve(new AbortController().signal)).toEqual({ url: current.url })
    expect(updates).toEqual([])
  })

  test("a delayed accepted reply cannot undo a newer denial, and a same-address recovery is applied", async () => {
    const denied = sidecar(2, "denied")
    const accepted = sidecar(3)
    const updates: (typeof denied)[] = []
    let current = denied

    const stale = createSidecarResolver({
      api: { reconnectService: async () => sidecar(1) },
      current: () => current,
      update: (value) => updates.push(value),
    })

    expect(await stale(new AbortController().signal)).toEqual({ url: denied.url })
    expect(updates).toEqual([])

    const recovered = createSidecarResolver({
      api: { reconnectService: async () => accepted },
      current: () => current,
      update: (value) => {
        current = value
        updates.push(value)
      },
    })

    expect(await recovered(new AbortController().signal)).toEqual({ url: accepted.url })
    expect(updates).toEqual([accepted])
  })

  test("does not publish a sidecar resolved after cancellation, and cancels the wait in main", async () => {
    const next = sidecar(1)
    const pending = Promise.withResolvers<typeof next>()
    const updates: (typeof next)[] = []
    const signals: (AbortSignal | undefined)[] = []

    const resolve = createSidecarResolver({
      api: {
        reconnectService: (signal) => {
          signals.push(signal)

          return pending.promise
        },
      },
      current: () => undefined,
      update: (value) => updates.push(value),
    })

    const abort = new AbortController()
    const result = resolve(abort.signal)
    abort.abort()
    pending.resolve(next)

    await expect(result).rejects.toBe(abort.signal.reason)
    expect(updates).toEqual([])
    expect(signals).toEqual([abort.signal])
  })
})
