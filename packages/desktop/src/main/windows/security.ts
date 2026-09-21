import type { BrowserWindow, Session } from "electron"
import { SidecarCredentials } from "../service/sidecar-credentials"
import { addRendererHeaders, hasHeader, upsertHeader } from "./headers"
import { isRendererUrl } from "./scheme"

const rendererPermissions = new Set(["clipboard-sanitized-write", "notifications"])

const allowedBySession = new WeakMap<Session, Set<number>>()

const wiredHeaderSessions = new WeakSet<Session>()

// Chromium reports a WebSocket handshake to these hooks as the WS(S) URL, so both schemes need
// their own filters alongside ordinary direct work.
const directRequestFilters = [
  "http://127.0.0.1/*",
  "http://localhost/*",
  "https://127.0.0.1/*",
  "https://localhost/*",
  "ws://127.0.0.1/*",
  "ws://localhost/*",
  "wss://127.0.0.1/*",
  "wss://localhost/*",
]

// App windows share Electron's default session, where setPermission*Handler replaces the previous
// handler. One pair of handlers per session evaluates against the live renderer WebContents set.
export function allowRendererPermissions(win: BrowserWindow) {
  if (win.isDestroyed() || win.webContents.isDestroyed()) return
  const webContents = win.webContents
  const session = webContents.session
  const allowed = allowedBySession.get(session) ?? registerPermissionHandlers(session)
  const id = webContents.id

  if (allowed.has(id)) return
  allowed.add(id)

  const remove = () => {
    allowed.delete(id)
  }

  webContents.once("destroyed", remove)
  win.once("closed", remove)
}

function registerPermissionHandlers(session: Session) {
  const allowed = new Set<number>()
  allowedBySession.set(session, allowed)

  session.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (permission === "media") {
      callback(
        allowed.has(webContents.id) &&
          isRendererUrl(details.requestingUrl) &&
          details.isMainFrame &&
          "mediaTypes" in details &&
          !!details.mediaTypes?.length &&
          details.mediaTypes.every((type) => type === "audio"),
      )

      return
    }

    callback(rendererPermissions.has(permission) && isRendererUrl(details.requestingUrl) && allowed.has(webContents.id))
  })

  session.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    if (permission === "media") {
      return (
        webContents !== null &&
        allowed.has(webContents.id) &&
        isRendererUrl(details.requestingUrl) &&
        details.isMainFrame &&
        details.mediaType === "audio"
      )
    }

    if (!rendererPermissions.has(permission)) return false

    if (webContents ? !allowed.has(webContents.id) : allowed.size === 0) return false

    return isRendererUrl(details.requestingUrl) || isRendererUrl(requestingOrigin)
  })

  return allowed
}

/**
 * Whether the window's document may receive the plugin port. A port carries no sender frame, so only the app's own
 * document may: a page the window was navigated to, or a document of another origin, gets none.
 */
export function receivesPluginPort(win: {
  isDestroyed(): boolean
  webContents: { isDestroyed(): boolean; mainFrame: { url: string } }
}) {
  return !win.isDestroyed() && !win.webContents.isDestroyed() && isRendererUrl(win.webContents.mainFrame.url)
}

export function wireNavigationPolicy(win: BrowserWindow, openExternalURL: (url: string) => void) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isRendererUrl(url)) openExternalURL(url)

    return { action: "deny" }
  })
  win.webContents.on("will-navigate", (event, url) => {
    if (isRendererUrl(url)) return
    event.preventDefault()
    openExternalURL(url)
  })
}

export function wireRendererHeaders(win: BrowserWindow) {
  const session = win.webContents.session

  if (wiredHeaderSessions.has(session)) return
  wiredHeaderSessions.add(session)

  // The renderer sends sidecar requests without credentials, so its GETs are CORS-simple and need no
  // preflight. Electron applies these listeners in Chromium's extraHeaders mode, after the CORS
  // decision, so adding Authorization here does not reintroduce one.
  //
  // The renderer learns about a denial asynchronously. A direct sidecar URL carries its own admission
  // generation, so cancel work from a denied or retired generation here before any credential or
  // request can leave. Independent clients carry no marker and keep their own loopback access.
  session.webRequest.onBeforeRequest({ urls: directRequestFilters }, (details, callback) => {
    const frame = details.frame
    const renderer = !!frame && frame.parent === null && isRendererUrl(frame.url)

    callback({ cancel: renderer && !SidecarCredentials.directAllowed(details.url) })
  })
  // Only the renderer's own top-level frame is credentialed. Other content in this session (web views,
  // embedded pages) can reach the same loopback origin and must not inherit its access. Requests with
  // no frame, such as from a service worker, are not credentialed either; the renderer registers none.
  session.webRequest.onBeforeSendHeaders({ urls: directRequestFilters }, (details, callback) => {
    const frame = details.frame
    const renderer = !!frame && frame.parent === null && isRendererUrl(frame.url)

    // Main can deny between the two hooks. Recheck the marker here so a request that passed
    // `onBeforeRequest` before the denial cannot proceed or pick up a recovered credential.
    if (renderer && !SidecarCredentials.directAllowed(details.url)) {
      callback({ cancel: true })

      return
    }

    const authorization = renderer && SidecarCredentials.authorization(SidecarCredentials.get(), details.url)

    if (authorization && !hasHeader(details.requestHeaders, "Authorization")) {
      upsertHeader(details.requestHeaders, "Authorization", authorization)
    }

    callback({ requestHeaders: details.requestHeaders })
  })
  session.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = details.responseHeaders ?? {}
    addRendererHeaders(responseHeaders, { document: isRendererUrl(details.url, true) })
    callback({ responseHeaders })
  })
}
