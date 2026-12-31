import { describe, expect, test } from "bun:test"
import { OpenCode } from "../src/promise"
import {
  createManagedClientAdmission,
  isManagedClientAuthorityRetiredError,
  isManagedTlsPolicyError,
  ManagedTlsPolicyError,
} from "../src/service"
import { createPersistentPtyClient } from "../src/solid"

function expectSocketURL(socketURL: URL | undefined, pathname: string, entries: Array<[string, string]>) {
  expect(socketURL?.protocol).toBe("wss:")
  expect(socketURL?.origin).toBe("wss://server.example")
  expect(socketURL?.pathname).toBe(pathname)
  expect(socketURL?.username).toBe("")
  expect(socketURL?.password).toBe("")
  expect(socketURL?.hash).toBe("")
  expect(Array.from(socketURL!.searchParams.entries()).sort()).toEqual(entries)
}

describe("createPersistentPtyClient", () => {
  test("mints an authenticated ticket before opening the persistent terminal socket", async () => {
    let request: Request | undefined
    let socketURL: URL | undefined
    const socket = { binaryType: "blob" } as unknown as WebSocket
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      headers: { Authorization: "Basic credential" },
      fetch: async (input, init) => {
        request = input instanceof Request ? input : new Request(input, init)
        return Response.json({ data: { ticket: "persistent-ticket", expires_in: 60 } })
      },
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      openSocket(url) {
        socketURL = url
        return socket
      },
    })

    expect(await pty.connect({ ptyID: "pty_1", cursor: 42, attachmentID: "attachment_1", takeover: true })).toBe(socket)
    expect(request?.method).toBe("POST")
    expect(request?.url).toBe("https://server.example/api/experimental/persistent-pty/pty_1/connect-token")
    expect(request?.headers.get("authorization")).toBe("Basic credential")
    expect(request?.headers.get("x-opencode-ticket")).toBe("1")
    expect(socketURL?.toString()).toBe(
      "wss://server.example/api/experimental/persistent-pty/pty_1/connect?ticket=persistent-ticket&cursor=42&attachment_id=attachment_1&takeover=true&input_protocol=1",
    )
    expectSocketURL(socketURL, "/api/experimental/persistent-pty/pty_1/connect", [
      ["attachment_id", "attachment_1"],
      ["cursor", "42"],
      ["input_protocol", "1"],
      ["takeover", "true"],
      ["ticket", "persistent-ticket"],
    ])
    expect(socket.binaryType).toBe("arraybuffer")
  })

  test("does not open a socket when ticket minting fails", async () => {
    let opened = false
    const api = OpenCode.make({
      baseUrl: "http://localhost:4096",
      fetch: async () => new Response(null, { status: 401 }),
    })
    const pty = createPersistentPtyClient(api, {
      url: "http://localhost:4096",
      openSocket() {
        opened = true
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    await expect(pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })).rejects.toThrow()
    expect(opened).toBe(false)
  })

  test("keeps the server path prefix when opening the persistent terminal socket", async () => {
    let socketURL: URL | undefined
    const api = OpenCode.make({
      baseUrl: "https://server.example/base",
      fetch: async () => Response.json({ data: { ticket: "ticket-1", expires_in: 60 } }),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example/base",
      openSocket(url) {
        socketURL = url
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    await pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    expect(socketURL?.toString()).toBe(
      "wss://server.example/base/api/experimental/persistent-pty/pty_1/connect?ticket=ticket-1&cursor=0&attachment_id=attachment_1&takeover=false&input_protocol=1",
    )
    expectSocketURL(socketURL, "/base/api/experimental/persistent-pty/pty_1/connect", [
      ["attachment_id", "attachment_1"],
      ["cursor", "0"],
      ["input_protocol", "1"],
      ["takeover", "false"],
      ["ticket", "ticket-1"],
    ])
  })

  test("rechecks the originating admission after a deferred ticket and opens no socket", async () => {
    const admission = createManagedClientAdmission()
    const epoch = admission.epoch()
    const requested = Promise.withResolvers<void>()
    const ticket = Promise.withResolvers<Response>()
    let opened = 0
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => {
        requested.resolve()

        return ticket.promise
      }),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: { epoch },
      openSocket() {
        opened++

        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    const connecting = pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    await requested.promise
    admission.deny(new ManagedTlsPolicyError("bundled", "system"))
    ticket.resolve(Response.json({ data: { ticket: "persistent-ticket", expires_in: 60 } }))

    const error = await connecting.catch((cause: unknown) => cause)
    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(opened).toBe(0)
  })

  test("a retained admission stays retired after recovery installs a fresh generation", async () => {
    const admission = createManagedClientAdmission()
    const epoch = admission.epoch()
    const requested = Promise.withResolvers<void>()
    const ticket = Promise.withResolvers<Response>()
    let opened = 0
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => {
        requested.resolve()

        return ticket.promise
      }),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: { epoch },
      openSocket() {
        opened++

        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    const connecting = pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    await requested.promise
    admission.deny(new ManagedTlsPolicyError("bundled", "system"))
    expect(admission.epoch().denial()).toBeInstanceOf(Error)
    admission.accept(async () => Response.json({ data: { ticket: "fresh-ticket", expires_in: 60 } }))
    const recovered = admission.epoch()
    ticket.resolve(Response.json({ data: { ticket: "persistent-ticket", expires_in: 60 } }))

    const error = await connecting.catch((cause: unknown) => cause)
    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(recovered.denial()).toBeUndefined()
    expect(epoch.denial()).toBeInstanceOf(ManagedTlsPolicyError)
    expect(opened).toBe(0)
  })

  test("carries the originating sidecar generation on the socket URL", async () => {
    const admission = createManagedClientAdmission()
    let socketURL: URL | undefined
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => Response.json({ data: { ticket: "ticket-1", expires_in: 60 } })),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: {
        epoch: admission.epoch(),
        marker: { name: "__opencode_sidecar_generation", value: "7" },
      },
      openSocket(url) {
        socketURL = url
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    await pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    expect(socketURL?.searchParams.get("__opencode_sidecar_generation")).toBe("7")
    expect(socketURL?.searchParams.get("ticket")).toBe("ticket-1")
  })

  test("an accepted replacement during ticket preparation opens no socket and requests no new ticket", async () => {
    const admission = createManagedClientAdmission()
    const epoch = admission.epoch()
    const requested = Promise.withResolvers<void>()
    const ticket = Promise.withResolvers<Response>()
    let tickets = 0
    let opened = 0
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => {
        tickets++
        requested.resolve()
        return ticket.promise
      }),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: { epoch },
      openSocket() {
        opened++
        return { binaryType: "blob" } as unknown as WebSocket
      },
    })

    const connecting = pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    await requested.promise
    admission.retire()
    expect(admission.epoch().denial()).toBeInstanceOf(Error)
    admission.accept(async () => Response.json({ data: { ticket: "replacement-ticket", expires_in: 60 } }))
    const replacement = admission.epoch()
    ticket.resolve(Response.json({ data: { ticket: "old-ticket", expires_in: 60 } }))

    const error = await connecting.catch((cause: unknown) => cause)
    expect(isManagedClientAuthorityRetiredError(error)).toBe(true)
    expect(tickets).toBe(1)
    expect(opened).toBe(0)
    expect(replacement.denial()).toBeUndefined()
  })

  test("stops frames from a retained socket after an ordinary accepted replacement", async () => {
    const admission = createManagedClientAdmission()
    const epoch = admission.epoch()
    const sent: Uint8Array[] = []
    const socket = {
      binaryType: "blob",
      readyState: WebSocket.OPEN,
      send(frame: Uint8Array) {
        sent.push(frame)
      },
    } as unknown as WebSocket
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => Response.json({ data: { ticket: "ticket-1", expires_in: 60 } })),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: { epoch },
      openSocket() {
        return socket
      },
    })
    const opening = await pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    const frame = new Uint8Array([1])
    expect(pty.send(opening, frame)).toBe(true)

    admission.retire()
    expect(() => pty.send(opening, frame)).toThrow("retired by a newer accepted generation")
    expect(admission.epoch().denial()).toBeInstanceOf(Error)
    admission.accept(async () => Response.json({ data: { ticket: "replacement-ticket", expires_in: 60 } }))
    const replacement = admission.epoch()
    expect(replacement.denial()).toBeUndefined()
    expect(() => pty.send(opening, frame)).toThrow("retired by a newer accepted generation")
    expect(sent).toEqual([frame])
  })

  test("stops frames from a retained socket after its authority is retired, even after recovery", async () => {
    const admission = createManagedClientAdmission()
    const epoch = admission.epoch()
    const sent: Uint8Array[] = []
    const socket = {
      binaryType: "blob",
      readyState: WebSocket.OPEN,
      send(frame: Uint8Array) {
        sent.push(frame)
      },
    } as unknown as WebSocket
    const api = OpenCode.make({
      baseUrl: "https://server.example",
      fetch: admission.accept(async () => Response.json({ data: { ticket: "ticket-1", expires_in: 60 } })),
    })
    const pty = createPersistentPtyClient(api, {
      url: "https://server.example",
      admission: { epoch },
      openSocket() {
        return socket
      },
    })
    const opening = await pty.connect({ ptyID: "pty_1", cursor: 0, attachmentID: "attachment_1" })
    const frame = new Uint8Array([1])

    expect(pty.send(opening, frame)).toBe(true)
    admission.deny(new ManagedTlsPolicyError("bundled", "system"))

    expect(() => pty.send(opening, frame)).toThrow(ManagedTlsPolicyError)
    expect(admission.epoch().denial()).toBeInstanceOf(Error)
    admission.accept(async () => Response.json({ data: { ticket: "fresh-ticket", expires_in: 60 } }))
    const recovered = admission.epoch()
    expect(recovered.denial()).toBeUndefined()
    expect(() => pty.send(opening, frame)).toThrow(ManagedTlsPolicyError)
    expect(sent).toEqual([frame])
  })
})
