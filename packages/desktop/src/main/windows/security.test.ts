import { expect, test } from "bun:test"
import { EventEmitter } from "node:events"
import type { BrowserWindow, Session, WebContents } from "electron"
import { fileStreamUrl, machineFileStreamUrl, serverRelativeUrl } from "../../../../app/src/runtime/server/api"
import { createServerTransport } from "../../../../app/src/runtime/server/transport"
import { headStreamedFile } from "../../../../app/src/workspaces/files/artifact"
import { DIRECT_GENERATION_PARAM, SidecarCredentials } from "../service/sidecar-credentials"
import { allowRendererPermissions, receivesPluginPort, wireRendererHeaders } from "./security"

type RequestHandler = NonNullable<Parameters<Session["setPermissionRequestHandler"]>[0]>

type CheckHandler = NonNullable<Parameters<Session["setPermissionCheckHandler"]>[0]>

type Permission = Parameters<RequestHandler>[1]

type RequestDetails = Parameters<RequestHandler>[3]

type CheckDetails = Parameters<CheckHandler>[3]

const url = "oc://renderer/index.html"

const origin = "oc://renderer"

function createSession() {
  let request: RequestHandler | null = null
  let checkHandler: CheckHandler | null = null

  // SAFETY: allowRendererPermissions touches only setPermissionRequestHandler and setPermissionCheckHandler.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  const session = {
    setPermissionRequestHandler(handler: RequestHandler | null) {
      request = handler
    },
    setPermissionCheckHandler(handler: CheckHandler | null) {
      checkHandler = handler
    },
  } as unknown as Session

  const sender = (id: number) => {
    // SAFETY: permission handlers read only `webContents.id`.
    return { id } as WebContents
  }

  const ask = (
    id: number,
    permission: Permission,
    details: RequestDetails = { requestingUrl: url, isMainFrame: true },
  ) =>
    new Promise<boolean>((resolve) => {
      if (!request) throw new Error("Missing permission request handler")
      request(sender(id), permission, resolve, details)
    })

  const check = (
    id: number | null,
    permission: Permission,
    details: CheckDetails = { requestingUrl: url, isMainFrame: true },
  ) => {
    if (!checkHandler) throw new Error("Missing permission check handler")

    return checkHandler(id === null ? null : sender(id), permission, origin, details)
  }

  return { session, ask, check }
}

function createWindow(id: number, session: Session) {
  let destroyed = false
  const winEvents = new EventEmitter()
  const contentsEvents = new EventEmitter()

  // SAFETY: allowRendererPermissions reads only `isDestroyed`, `once`, and `webContents` (`id`, `session`, `isDestroyed`, `once`).
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  const win = {
    isDestroyed: () => destroyed,
    once: winEvents.once.bind(winEvents),
    webContents: {
      id,
      session,
      isDestroyed: () => destroyed,
      once: contentsEvents.once.bind(contentsEvents),
    },
  } as unknown as BrowserWindow

  return {
    win,
    close() {
      destroyed = true
      contentsEvents.emit("destroyed")
      winEvents.emit("closed")
    },
  }
}

type BeforeRequest = (
  details: Electron.OnBeforeRequestListenerDetails,
  callback: (response: { cancel?: boolean }) => void,
) => void

type BeforeSendHeadersResponse = {
  cancel?: boolean
  requestHeaders?: Record<string, string>
}

type BeforeSendHeaders = (
  details: Electron.OnBeforeSendHeadersListenerDetails,
  callback: (response: BeforeSendHeadersResponse) => void,
) => void

function wireRequestSession() {
  let beforeRequest: BeforeRequest | undefined
  let beforeSendHeaders: BeforeSendHeaders | undefined
  const filters: Electron.WebRequestFilter[] = []

  // SAFETY: wireRendererHeaders only registers these webRequest listeners and reads the window's webContents.session.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  const session = {
    webRequest: {
      onBeforeRequest(filter: Electron.WebRequestFilter, handler: BeforeRequest) {
        filters.push(filter)
        beforeRequest = handler
      },
      onBeforeSendHeaders(filter: Electron.WebRequestFilter, handler: BeforeSendHeaders) {
        filters.push(filter)
        beforeSendHeaders = handler
      },
      onHeadersReceived() {},
    },
  } as unknown as Session

  // SAFETY: wireRendererHeaders reads only `webContents.session`.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- see SAFETY above
  const win = { webContents: { session } } as unknown as BrowserWindow

  wireRendererHeaders(win)

  // SAFETY: renderer details only read `url` and `parent` from this frame.
  const frame = (url: string, parent: string | null = null) => ({ url, parent }) as Electron.WebFrameMain

  const request = (url: string, frameUrl = "oc://renderer/index.html", parent: string | null = null) => {
    if (!beforeRequest) throw new Error("Missing before-request handler")
    let response: { cancel?: boolean } | undefined

    // SAFETY: the listener reads only the url and frame this fixture supplies.
    beforeRequest({ url, frame: frame(frameUrl, parent) } as Electron.OnBeforeRequestListenerDetails, (value) => {
      response = value
    })

    return response?.cancel === true
  }

  const headers = (url: string, frameUrl = "oc://renderer/index.html", requestHeaders: Record<string, string> = {}) => {
    if (!beforeSendHeaders) throw new Error("Missing before-send-headers handler")
    let response: BeforeSendHeadersResponse | undefined

    // SAFETY: the listener reads only the url, frame and request headers this fixture supplies.
    beforeSendHeaders(
      { url, frame: frame(frameUrl), requestHeaders } as Electron.OnBeforeSendHeadersListenerDetails,
      (value) => {
        response = value
      },
    )

    return response ?? {}
  }

  const send = (url: string, frameUrl = "oc://renderer/index.html") => {
    if (request(url, frameUrl)) return { sent: false, stage: "before-request" as const }

    const response = headers(url, frameUrl)

    if (response.cancel) return { sent: false, stage: "before-send-headers" as const }

    return { sent: true, headers: response.requestHeaders ?? {} }
  }

  return { request, headers, send, filters }
}

function header(headers: Record<string, string>, name: string) {
  const key = Object.keys(headers).find((header) => header.toLowerCase() === name)

  return key === undefined ? undefined : headers[key]
}

const basic = (password: string) => `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`

test("machine media HEAD and Range stay bound to the original sidecar across denial and recovery", async () => {
  const wiring = wireRequestSession()
  const server = { url: "http://127.0.0.1:4321" }
  const path = "gpu:/work/a #1+%.mp4"
  const first = SidecarCredentials.set({ ...server, password: "first" })
  const old = machineFileStreamUrl(server, path, first.admission)!
  const local = fileStreamUrl(server, { directory: "/work", path: "a.mp4" }, first.admission)!

  const head = (url: string) =>
    headStreamedFile(
      async (target, init) => {
        expect(init.method).toBe("HEAD")

        if (!wiring.send(target).sent) throw new TypeError("Retired media URL")

        return new Response(null, { status: 200 })
      },
      url,
      new AbortController().signal,
    )

  expect(new URL(old).searchParams.get("path")).toBe(path)
  expect((await head(old)).ok).toBe(true)
  expect(wiring.request(old)).toBe(false)
  const denied = SidecarCredentials.deny({ required: "bundled", observed: "system" })!
  // This request already passed the first hook. Denial must still stop the second hook.
  expect(wiring.headers(old)).toEqual({ cancel: true })
  expect(wiring.request(old)).toBe(true)
  await expect(head(old)).rejects.toThrow("Retired media URL")
  expect(machineFileStreamUrl(server, path, denied.admission)).toBeUndefined()

  const next = SidecarCredentials.set({ ...server, password: "next" })

  for (const retired of [old, local]) {
    expect(wiring.request(retired)).toBe(true)
    expect(wiring.headers(retired)).toEqual({ cancel: true })
    await expect(head(retired)).rejects.toThrow("Retired media URL")
  }

  const fresh = machineFileStreamUrl(server, path, next.admission)!
  expect((await head(fresh)).ok).toBe(true)
  expect(wiring.headers(fresh, undefined, { Range: "bytes=100-" }).requestHeaders).toEqual({
    Range: "bytes=100-",
    Authorization: basic("next"),
  })
  const remote = { url: "https://remote.example/base" }
  const independent = machineFileStreamUrl(remote, path, undefined)!
  expect(independent).toBe(
    "https://remote.example/base/api/experimental/machine/file/read?path=gpu%3A%2Fwork%2Fa+%231%2B%25.mp4",
  )
  expect(wiring.send(independent)).toEqual({ sent: true, headers: {} })
  const protectedServer = { ...remote, password: "remote" }
  expect(machineFileStreamUrl(protectedServer, path, undefined)).toBeUndefined()
  const ticket = serverRelativeUrl(protectedServer, "/api/experimental/machine/file/read?ticket=fixture")
  expect(ticket).toBe("https://remote.example/base/api/experimental/machine/file/read?ticket=fixture")
  expect(wiring.send(ticket)).toEqual({ sent: true, headers: {} })
})

test("an actual SDK mutation carries its generation and cannot use the later hook after denial", async () => {
  const wiring = wireRequestSession()
  const origin = "http://127.0.0.1:4400"
  const other = "http://127.0.0.1:4401"
  const sent: Array<{ url: string; authorization: string | undefined }> = []

  // SAFETY: the transport only calls fetch with a request and init; `preconnect` and other statics are never read.
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init)
    const result = wiring.send(request.url)

    if (!result.sent) throw new TypeError(`Blocked at ${result.stage}`)
    sent.push({ url: request.url, authorization: header(result.headers, "authorization") })

    return new Response(null, { status: 204 })
  }) as typeof globalThis.fetch

  const accepted = SidecarCredentials.set({ url: origin, password: "secret" })

  const retainedTransport = createServerTransport({
    http: { url: origin },
    fetch,
    admission: accepted.admission,
  })

  // An actual SDK mutation reaches the controlled sender with its originating generation.
  await retainedTransport.api.location.reload()
  const firstUrl = sent[0]!.url
  expect(new URL(firstUrl).searchParams.get(DIRECT_GENERATION_PARAM)).toBe(String(accepted.admission.generation))
  expect(sent[0]!.authorization).toBe(basic("secret"))

  // The same request passed the earlier hook while its generation was accepted.
  expect(wiring.request(firstUrl)).toBe(false)

  // Main denies while the renderer deliberately keeps its accepted publication.
  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  const deniedByGuard = await retainedTransport.api.location.reload().catch((cause: unknown) => cause)
  expect(String(deniedByGuard)).toContain("Blocked at before-request")
  expect(sent).toHaveLength(1)

  // A request that already passed onBeforeRequest cannot proceed or acquire credentials later.
  const afterDenial = wiring.headers(firstUrl)
  expect(afterDenial.cancel).toBe(true)
  expect(header(afterDenial.requestHeaders ?? {}, "authorization")).toBeUndefined()

  // Same-address recovery does not reauthorize the earlier marked request.
  const recovered = SidecarCredentials.set({ url: origin, password: "fresh" })
  expect(wiring.request(firstUrl)).toBe(true)
  expect(wiring.headers(firstUrl).cancel).toBe(true)
  const afterSameRecovery = await retainedTransport.api.location.reload().catch((cause: unknown) => cause)
  expect(String(afterSameRecovery)).toContain("Blocked at before-request")
  expect(sent).toHaveLength(1)

  // A fresh SDK works at the recovered address.
  const fresh = createServerTransport({ http: { url: origin }, fetch, admission: recovered.admission })
  await fresh.api.location.reload()
  expect(sent).toHaveLength(2)
  expect(new URL(sent[1]!.url).searchParams.get(DIRECT_GENERATION_PARAM)).toBe(String(recovered.admission.generation))
  expect(sent[1]!.authorization).toBe(basic("fresh"))

  // A different-address recovery does not reauthorize it either.
  const moved = SidecarCredentials.set({ url: other, password: "other" })
  expect(wiring.request(firstUrl)).toBe(true)
  expect(wiring.headers(firstUrl).cancel).toBe(true)
  const afterMovedRecovery = await retainedTransport.api.location.reload().catch((cause: unknown) => cause)
  expect(String(afterMovedRecovery)).toContain("Blocked at before-request")
  expect(sent).toHaveLength(2)

  const movedSdk = createServerTransport({ http: { url: other }, fetch, admission: moved.admission })
  await movedSdk.api.location.reload()
  expect(sent).toHaveLength(3)
  expect(sent[2]!.url.startsWith(`${other}/api/location/reload?`)).toBe(true)
  expect(sent[2]!.authorization).toBe(basic("other"))

  // An independent SDK at the current sidecar origin stays unmarked and is not blocked.
  const independent = createServerTransport({ http: { url: other }, fetch })
  await independent.api.location.reload()
  expect(sent).toHaveLength(4)
  expect(new URL(sent[3]!.url).searchParams.has(DIRECT_GENERATION_PARAM)).toBe(false)
  expect(sent[3]!.authorization).toBe(basic("other"))
})

test("denied sidecar direct work is cancelled by generation while independent clients keep their access", () => {
  const wiring = wireRequestSession()
  const origin = "http://127.0.0.1:4321"
  const direct = (generation: number) => `${origin}/api/fs/read/a.mp4?${DIRECT_GENERATION_PARAM}=${generation}`

  const accepted = SidecarCredentials.set({ url: origin, password: "secret" })
  const first = accepted.admission.generation
  expect(wiring.request(direct(first))).toBe(false)
  expect(wiring.request(direct(first + 1))).toBe(true)
  expect(wiring.headers(direct(first))).toMatchObject({
    requestHeaders: {
      Authorization: `Basic ${Buffer.from("opencode:secret").toString("base64")}`,
    },
  })

  // Main denied before this renderer heard about it: the generation the renderer still holds is
  // stopped, while a tokenless request from an independent client in the same frame is not.
  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  expect(wiring.request(direct(first))).toBe(true)
  expect(wiring.request(`${origin}/api/session`)).toBe(false)
  expect(wiring.headers(`${origin}/api/session`)).toEqual({ requestHeaders: {} })
  expect(wiring.headers(direct(first))).toEqual({ cancel: true })
  expect(wiring.request(direct(first), "oc://renderer/index.html", "oc://embed")).toBe(false)

  // A later accepted generation does not reauthorize the retired URL.
  const recovered = SidecarCredentials.set({ url: origin, password: "fresh" })
  const second = recovered.admission.generation
  expect(wiring.request(direct(first))).toBe(true)
  expect(wiring.request(direct(second))).toBe(false)
  expect(wiring.request(`${origin}/api/session`)).toBe(false)
  expect(wiring.headers(direct(first))).toEqual({ cancel: true })

  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  SidecarCredentials.set({ url: "http://127.0.0.1:4322", password: "other" })
  expect(wiring.request(direct(second))).toBe(true)
  expect(wiring.request(`http://127.0.0.1:4322/api/session`)).toBe(false)
  expect(wiring.headers(direct(second))).toEqual({ cancel: true })
})

test("HTTPS direct work uses the shared generation guard while independent loopback hosts stay independent", () => {
  const wiring = wireRequestSession()
  const origin = "https://127.0.0.1:4443"
  const independent = "https://localhost:4443"

  const direct = (url: string, generation: number) =>
    `${url}/api/fs/read/a.mp4?${DIRECT_GENERATION_PARAM}=${generation}`

  for (const filter of wiring.filters) {
    expect(filter.urls).toContain("https://127.0.0.1/*")
    expect(filter.urls).toContain("https://localhost/*")
  }

  const accepted = SidecarCredentials.set({ url: origin, password: "secret" })
  const first = accepted.admission.generation
  const firstURL = direct(origin, first)

  // The accepted marked HTTPS request passes both hooks and receives the current Basic credential.
  expect(wiring.request(firstURL)).toBe(false)
  expect(header(wiring.headers(firstURL).requestHeaders ?? {}, "authorization")).toBe(basic("secret"))

  // Wrong generation and wrong exact origin are refused before any credential leaves.
  expect(wiring.request(direct(origin, first + 1))).toBe(true)
  expect(wiring.request(direct("https://127.0.0.1:4444", first))).toBe(true)
  expect(wiring.headers(direct(origin, first + 1))).toEqual({ cancel: true })

  // An independent unmarked client on another loopback host is not managed and gets no borrowed credential.
  const independentURL = `${independent}/api/session`
  expect(wiring.request(independentURL)).toBe(false)
  expect(wiring.headers(independentURL)).toEqual({ requestHeaders: {} })

  // Main can deny between the two hooks: the request that passed onBeforeRequest is cancelled at headers.
  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  expect(wiring.headers(firstURL)).toEqual({ cancel: true })
  expect(wiring.request(firstURL)).toBe(true)

  // Same-address recovery installs a fresh generation but never reauthorizes the retired URL.
  const recovered = SidecarCredentials.set({ url: origin, password: "fresh" })
  const second = recovered.admission.generation
  expect(wiring.request(firstURL)).toBe(true)
  expect(wiring.headers(firstURL)).toEqual({ cancel: true })
  expect(wiring.request(direct(origin, second))).toBe(false)
  expect(header(wiring.headers(direct(origin, second)).requestHeaders ?? {}, "authorization")).toBe(basic("fresh"))
})

test("a marked WebSocket handshake is admitted only by its exact current generation and is not credentialed", () => {
  const wiring = wireRequestSession()
  const origin = "http://127.0.0.1:4550"
  const moved = "http://127.0.0.1:4551"

  const handshake = (url: string, generation: number) =>
    `${url}/api/experimental/persistent-pty/pty_1/connect?${DIRECT_GENERATION_PARAM}=${generation}`

  for (const filter of wiring.filters) {
    expect(filter.urls).toContain("ws://127.0.0.1/*")
    expect(filter.urls).toContain("wss://127.0.0.1/*")
  }

  const accepted = SidecarCredentials.set({ url: origin, password: "secret" })
  const first = accepted.admission.generation
  const firstURL = handshake("ws://127.0.0.1:4550", first)

  // The accepted marked handshake passes both hooks without Basic credentials.
  expect(wiring.request(firstURL)).toBe(false)
  const firstHeaders = wiring.headers(firstURL)
  expect(firstHeaders.cancel).toBeUndefined()
  expect(header(firstHeaders.requestHeaders ?? {}, "authorization")).toBeUndefined()

  // A WebSocket origin compares as the HTTP(S) origin that authenticated it, but scheme stays exact.
  expect(wiring.request(handshake("wss://127.0.0.1:4550", first))).toBe(true)
  expect(wiring.request(handshake("ws://127.0.0.1:4551", first))).toBe(true)

  // Main refuses before the renderer can start another marked handshake.
  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  expect(wiring.request(handshake("ws://127.0.0.1:4550", first))).toBe(true)
  expect(wiring.request(handshake("ws://127.0.0.1:4550", first + 1))).toBe(true)

  // The held request passed onBeforeRequest while accepted, then main refused before headers.
  expect(wiring.headers(firstURL)).toEqual({ cancel: true })

  // Same-address recovery does not reauthorize the earlier handshake.
  const recovered = SidecarCredentials.set({ url: origin, password: "fresh" })
  const second = recovered.admission.generation
  expect(wiring.request(firstURL)).toBe(true)
  expect(wiring.headers(firstURL)).toEqual({ cancel: true })
  expect(wiring.request(handshake("ws://127.0.0.1:4550", second))).toBe(false)
  expect(header(wiring.headers(handshake("ws://127.0.0.1:4550", second)).requestHeaders ?? {}, "authorization")).toBe(
    undefined,
  )

  // A moved-address recovery keeps the retired handshake blocked at both hooks.
  SidecarCredentials.deny({ required: "bundled", observed: "system" })
  const relocated = SidecarCredentials.set({ url: moved, password: "other" })
  const third = relocated.admission.generation
  expect(wiring.request(handshake("ws://127.0.0.1:4550", second))).toBe(true)
  expect(wiring.headers(handshake("ws://127.0.0.1:4550", second))).toEqual({ cancel: true })
  expect(wiring.request(handshake("ws://127.0.0.1:4551", third))).toBe(false)

  // An independent unmarked WebSocket keeps its own ticket/authentication semantics.
  const independent = "ws://127.0.0.1:4551/api/experimental/persistent-pty/pty_1/connect?ticket=independent"
  expect(wiring.request(independent)).toBe(false)
  expect(wiring.headers(independent)).toEqual({ requestHeaders: {} })
})

test("an accepted-to-accepted replacement blocks the earlier marked WebSocket at both hooks", () => {
  const wiring = wireRequestSession()
  const origin = "http://127.0.0.1:4560"

  const handshake = (generation: number) =>
    `ws://127.0.0.1:4560/api/experimental/persistent-pty/pty_1/connect?${DIRECT_GENERATION_PARAM}=${generation}`

  const first = SidecarCredentials.set({ url: origin, password: "first" })
  const firstURL = handshake(first.admission.generation)
  expect(wiring.request(firstURL)).toBe(false)

  const second = SidecarCredentials.set({ url: origin, password: "second" })
  expect(wiring.request(firstURL)).toBe(true)
  expect(wiring.headers(firstURL)).toEqual({ cancel: true })
  expect(wiring.request(handshake(second.admission.generation))).toBe(false)
  expect(wiring.headers(handshake(second.admission.generation))).toEqual({ requestHeaders: {} })
})

test("retains permissions across all live windows on a shared session and revokes closed ones", async () => {
  const shared = createSession()
  const first = createWindow(1, shared.session)
  const second = createWindow(2, shared.session)

  allowRendererPermissions(first.win)
  allowRendererPermissions(second.win)

  const audioReq: RequestDetails = { requestingUrl: url, isMainFrame: true, mediaTypes: ["audio"] }
  const audioCheck: CheckDetails = { requestingUrl: url, isMainFrame: true, mediaType: "audio" }

  expect(await shared.ask(1, "notifications")).toBe(true)
  expect(await shared.ask(2, "notifications")).toBe(true)
  expect(await shared.ask(99, "notifications")).toBe(false)

  expect(shared.check(1, "clipboard-sanitized-write")).toBe(true)
  expect(shared.check(2, "clipboard-sanitized-write")).toBe(true)
  expect(shared.check(99, "clipboard-sanitized-write")).toBe(false)

  expect(await shared.ask(1, "media", audioReq)).toBe(true)
  expect(shared.check(1, "media", audioCheck)).toBe(true)

  second.close()
  expect(await shared.ask(2, "notifications")).toBe(false)
  expect(shared.check(2, "clipboard-sanitized-write")).toBe(false)
  expect(await shared.ask(1, "notifications")).toBe(true)
  expect(shared.check(1, "clipboard-sanitized-write")).toBe(true)
  expect(await shared.ask(1, "media", audioReq)).toBe(true)

  first.close()
  expect(await shared.ask(1, "notifications")).toBe(false)
  expect(shared.check(null, "notifications", { isMainFrame: false })).toBe(false)
})

test("hands the plugin port only to the app's own document, never to a page the window went to", () => {
  const window = (url: string, destroyed = false) => ({
    isDestroyed: () => destroyed,
    webContents: { isDestroyed: () => false, mainFrame: { url } },
  })

  expect(receivesPluginPort(window(url))).toBe(true)
  expect(receivesPluginPort(window("oc://renderer/settings.html#/browser"))).toBe(true)
  // A web page, a preview, another host on the app's scheme and an address that only looks like the app's.
  expect(receivesPluginPort(window("https://evil.test/"))).toBe(false)
  expect(receivesPluginPort(window("oc-preview://file/index.html"))).toBe(false)
  expect(receivesPluginPort(window("oc://evil/index.html"))).toBe(false)
  expect(receivesPluginPort(window("https://renderer.evil.test/oc://renderer/index.html"))).toBe(false)
  expect(receivesPluginPort(window(""))).toBe(false)
  expect(receivesPluginPort(window(url, true))).toBe(false)
})
