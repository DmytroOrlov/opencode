import { OpenCode, withMediaRefs, type MediaRequestOptions } from "@opencode/client/promise"
import type { ServerConnection } from "@/runtime/server/registry"
import { decode64 } from "@/runtime/persistence/base64"
import { machineFileURL } from "@opencode/util/path"

export function authTokenFromCredentials(input: { password: string }) {
  return btoa(`opencode:${input.password}`)
}

export function authFromToken(token: string | null) {
  const decoded = decode64(token ?? undefined)

  if (!decoded) return
  const separator = decoded.indexOf(":")

  if (separator === -1) return

  return {
    password: decoded.slice(separator + 1),
  }
}

/** `mediaRefs: false` reads stored media as inline bytes, for callers such as export that need self-contained messages. */
export type ServerRequestOptions = MediaRequestOptions

export function createApiForServer(input: { server: ServerConnection.HttpBase; fetch?: typeof globalThis.fetch }) {
  return withMediaRefs(
    OpenCode.make({
      baseUrl: input.server.url,
      fetch: input.fetch,
      headers: input.server.password
        ? {
            Authorization: `Basic ${authTokenFromCredentials({
              password: input.server.password,
            })}`,
          }
        : undefined,
    }),
  )
}

/**
 * The server's ranged read of one file, for media elements. They cannot send the Authorization header, and a credential
 * never goes in a DOM URL, so a server that needs a password has none: its media downloads through the API instead.
 * A machine file has a ticketed URL for that (see `machineFileStreamUrl`).
 * A managed sidecar publication also tags the URL with its admission generation, which lets main stop direct work
 * issued by an older or denied generation without treating every client of the same origin as sidecar work.
 */
export function fileStreamUrl(
  server: ServerConnection.HttpBase,
  input: { path: string; directory: string },
  admission?: ServerConnection.SidecarAdmission,
) {
  if (server.password) return

  const url = new URL(
    `api/fs/read/${input.path.split("/").map(encodeURIComponent).join("/")}`,
    server.url.endsWith("/") ? server.url : `${server.url}/`,
  )

  url.searchParams.set("location[directory]", input.directory)

  return directMediaUrl(url, admission)
}

function directMediaUrl(url: URL, admission: ServerConnection.SidecarAdmission | undefined) {
  // Denied generations fall back to the rejecting SDK. Independent connections stay unmarked.
  if (admission?.status === "denied") return

  if (admission?.status === "accepted")
    url.searchParams.set(SIDECAR_DIRECT_GENERATION_PARAM, String(admission.generation))

  return url.href
}

/**
 * The ranged read of a file on a paired machine, for media elements; none with a password, as `fileStreamUrl`. A
 * server with a password issues a URL carrying a ticket for that one path instead (`machine.file.ticket`).
 */
export function machineFileStreamUrl(
  server: ServerConnection.HttpBase,
  path: string,
  admission: ServerConnection.SidecarAdmission | undefined,
) {
  if (server.password) return

  const url = machineFileURL(server.url, path)

  if (!url) return

  return directMediaUrl(new URL(url), admission)
}

/** A server-relative URL the server returned, such as a ticketed machine file read, under the server's base path. */
export function serverRelativeUrl(server: ServerConnection.HttpBase, path: string) {
  return new URL(path.replace(/^\/+/, ""), server.url.endsWith("/") ? server.url : `${server.url}/`).href
}

/** The non-secret ownership marker main checks on a managed sidecar's direct requests. */
export const SIDECAR_DIRECT_GENERATION_PARAM = "__opencode_sidecar_generation"

/**
 * Tags SDK work from one accepted sidecar generation with the non-secret ownership marker. The marker
 * travels in the URL so the request stays CORS-simple; callers' init, body, headers and signal pass
 * through untouched, and a Request input is copied without reading its body.
 */
export function withSidecarGeneration(fetch: typeof globalThis.fetch, generation: number): typeof globalThis.fetch {
  const tagged = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    url.searchParams.set(SIDECAR_DIRECT_GENERATION_PARAM, String(generation))

    return fetch(input instanceof Request ? new Request(url, input) : url, init)
  }

  // SAFETY: the SDK calls fetch as a plain function; the browser never reads `preconnect` from it.
  return Object.assign(tagged, { preconnect: () => {} }) as typeof globalThis.fetch
}

export type ServerApi = ReturnType<typeof createApiForServer>
