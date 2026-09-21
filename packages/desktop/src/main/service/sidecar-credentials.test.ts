import { describe, expect, test } from "bun:test"
import { DIRECT_GENERATION_PARAM, SidecarCredentials } from "./sidecar-credentials"

const sidecar = { url: "http://127.0.0.1:4096", password: "secret" }

const expected = `Basic ${Buffer.from("opencode:secret").toString("base64")}`

const direct = (url: string, generation: number) => `${url}?${DIRECT_GENERATION_PARAM}=${generation}`

describe("sidecar authorization", () => {
  test("adds the Basic credential only for the sidecar origin", () => {
    expect(SidecarCredentials.authorization(sidecar, "http://127.0.0.1:4096/api/session?limit=1")).toBe(expected)
    expect(SidecarCredentials.authorization(sidecar, "http://127.0.0.1:4097/api/session")).toBeUndefined()
    expect(SidecarCredentials.authorization(sidecar, "http://localhost:4096/api/session")).toBeUndefined()
    expect(SidecarCredentials.authorization(sidecar, "https://127.0.0.1:4096/api/session")).toBeUndefined()
    expect(SidecarCredentials.authorization(sidecar, "not a url")).toBeUndefined()
    expect(SidecarCredentials.authorization(undefined, "http://127.0.0.1:4096/api/session")).toBeUndefined()
    expect(
      SidecarCredentials.authorization({ url: sidecar.url, password: null }, "http://127.0.0.1:4096/api/session"),
    ).toBeUndefined()
  })

  test("publishes ordered accepted and denied generations without a renderer credential", () => {
    const accepted = SidecarCredentials.set(sidecar)
    expect(accepted).toMatchObject({
      url: sidecar.url,
      admission: { status: "accepted" },
    })
    expect(SidecarCredentials.ready()).toEqual(accepted)
    expect(SidecarCredentials.get()).toEqual(sidecar)
    expect(SidecarCredentials.denial()).toBeUndefined()

    const denied = SidecarCredentials.deny({ required: "bundled", observed: "system" })
    expect(denied).toEqual({
      url: sidecar.url,
      admission: {
        status: "denied",
        generation: accepted.admission.generation + 1,
        required: "bundled",
        observed: "system",
      },
    })
    expect(SidecarCredentials.ready()).toEqual(denied)
    expect(SidecarCredentials.get()).toBeUndefined()
    expect(SidecarCredentials.denial()).toEqual({ required: "bundled", observed: "system" })
    expect(SidecarCredentials.authorization(SidecarCredentials.get(), sidecar.url)).toBeUndefined()
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4096/api/session", accepted.admission.generation)),
    ).toBe(false)
    // A tokenless request belongs to an independent client, not the denied sidecar generation.
    expect(SidecarCredentials.directAllowed("http://127.0.0.1:4096/api/session")).toBe(true)

    const recovered = SidecarCredentials.set({ ...sidecar, password: "fresh" })
    expect(recovered).toEqual({
      url: sidecar.url,
      admission: { status: "accepted", generation: accepted.admission.generation + 2 },
    })
    expect(SidecarCredentials.denial()).toBeUndefined()
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4096/api/session", accepted.admission.generation)),
    ).toBe(false)
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4096/api/session", recovered.admission.generation)),
    ).toBe(true)
  })

  test("a WebSocket handshake is owned by its exact HTTP(S) origin and generation", () => {
    const first = SidecarCredentials.set({ url: "http://127.0.0.1:4110", password: "first" })
    const socket = (url: string, generation: number) => `${url}/socket?${DIRECT_GENERATION_PARAM}=${generation}`

    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4110", first.admission.generation))).toBe(true)
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4110", first.admission.generation + 1))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4111", first.admission.generation))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket("wss://127.0.0.1:4110", first.admission.generation))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket("ws://localhost:4110", first.admission.generation))).toBe(false)

    // An unmarked WebSocket belongs to an independent client.
    expect(SidecarCredentials.directAllowed("ws://127.0.0.1:4110/socket?ticket=independent")).toBe(true)

    SidecarCredentials.deny({ required: "bundled", observed: "system" })
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4110", first.admission.generation))).toBe(false)

    // Same-address recovery does not reauthorize the earlier handshake; a moved origin does not either.
    const second = SidecarCredentials.set({ url: "http://127.0.0.1:4111", password: "second" })
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4110", first.admission.generation))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4111", second.admission.generation))).toBe(true)
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4110", second.admission.generation))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket("ws://127.0.0.1:4111", second.admission.generation - 1))).toBe(false)
  })

  test("an accepted-to-accepted same-address replacement retires the earlier socket generation", () => {
    const origin = "http://127.0.0.1:4110"

    const socket = (generation: number) =>
      `ws://127.0.0.1:4110/api/experimental/persistent-pty/pty_1/connect?${DIRECT_GENERATION_PARAM}=${generation}`

    const first = SidecarCredentials.set({ url: origin, password: "first" })
    expect(SidecarCredentials.directAllowed(socket(first.admission.generation))).toBe(true)

    const second = SidecarCredentials.set({ url: origin, password: "second" })
    expect(SidecarCredentials.directAllowed(socket(first.admission.generation))).toBe(false)
    expect(SidecarCredentials.directAllowed(socket(second.admission.generation))).toBe(true)
  })

  test("a direct URL is owned by its exact generation, not by a matching origin", () => {
    const first = SidecarCredentials.set({ url: "http://127.0.0.1:4110", password: "first" })
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4110/api/session", first.admission.generation)),
    ).toBe(true)
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4111/api/session", first.admission.generation)),
    ).toBe(false)

    SidecarCredentials.deny({ required: "bundled", observed: "unknown" })
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4110/api/session", first.admission.generation)),
    ).toBe(false)
    expect(SidecarCredentials.directAllowed("http://127.0.0.1:4110/api/session")).toBe(true)

    const second = SidecarCredentials.set({ url: "http://127.0.0.1:4111", password: "second" })
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4110/api/session", first.admission.generation)),
    ).toBe(false)
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4111/api/session", second.admission.generation)),
    ).toBe(true)
    expect(
      SidecarCredentials.directAllowed(direct("http://127.0.0.1:4111/api/session", second.admission.generation - 1)),
    ).toBe(false)
    expect(SidecarCredentials.directAllowed(`http://127.0.0.1:4111/api/session?${DIRECT_GENERATION_PARAM}=nope`)).toBe(
      false,
    )
  })
})
