export * as SidecarCredentials from "./sidecar-credentials"

import type { ServerReadyData, SidecarAdmission, SidecarTlsCaMode } from "../../shared/ipc-contract"

export type Data = {
  url: string
  password: string | null
}

export type Denial = {
  readonly required: SidecarTlsCaMode
  readonly observed: SidecarTlsCaMode | "unknown"
}

type Accepted = {
  readonly data: Data
  readonly admission: SidecarAdmission
  readonly ready: ServerReadyData
}

type Denied = {
  readonly url: string
  readonly denial: Denial
  readonly admission: SidecarAdmission
  readonly ready: ServerReadyData
}

// The renderer talks to the sidecar without an Authorization header; the main process adds it from
// here so GET requests stay CORS-simple and skip the preflight round trip. Both the initial connection
// and every reconnect publish the current endpoint. An admission generation orders those publications
// so a delayed accepted reply cannot undo a newer denial.
let current: Accepted | undefined

let denied: Denied | undefined

let generation = 0

let lastUrl: string | undefined

const listeners = new Set<() => void>()

/** The non-secret ownership marker the renderer adds to managed sidecar direct work. */
export const DIRECT_GENERATION_PARAM = "__opencode_sidecar_generation"

/** Publish a freshly accepted local sidecar generation. */
export function set(data: Data) {
  lastUrl = data.url
  const next = ++generation
  const admission: SidecarAdmission = { status: "accepted", generation: next }
  current = { data, admission, ready: { url: data.url, admission } }
  denied = undefined

  // A newer accepted generation ends the active denial, whether or not its address is unchanged.
  listeners.forEach((listener) => listener())

  return current.ready
}

/** Revoke the accepted generation synchronously; `url` remains display identity only. */
export function deny(input: Denial) {
  const url = current?.data.url ?? lastUrl
  const next = ++generation

  const admission: SidecarAdmission = {
    status: "denied",
    generation: next,
    required: input.required,
    observed: input.observed,
  }

  current = undefined

  if (url === undefined) {
    denied = undefined
    listeners.forEach((listener) => listener())

    return undefined
  }

  denied = { url, denial: input, admission, ready: { url, admission } }
  listeners.forEach((listener) => listener())

  return denied.ready
}

/** The current accepted credentials, or undefined while denied. */
export function get() {
  return current?.data
}

/** The active denial, if any. Safe for main-process policy decisions and plugin endpoints. */
export function denial() {
  return denied?.denial
}

/** The publication the renderer should use; always current at the moment it is read. */
export function ready() {
  return current?.ready ?? denied?.ready
}

/**
 * Whether a renderer request may run as direct work. A request without the sidecar generation marker
 * belongs to an independent client and keeps its own loopback access. A marked request must name the
 * currently accepted generation at the currently accepted origin: an in-flight request issued before
 * main's denial, or a retained URL from an earlier generation, stays stopped even after a later recovery.
 */
export function directAllowed(url: string) {
  if (!URL.canParse(url)) return false
  const parsed = new URL(url)
  const value = parsed.searchParams.get(DIRECT_GENERATION_PARAM)

  if (value === null) return true

  if (!/^[1-9]\d*$/.test(value) || current === undefined) return false

  return admissionOrigin(parsed) === originOf(current.data.url) && Number(value) === current.admission.generation
}

/** Runs `listener` after each admission publication. Returns a function that stops it. */
export function onChange(listener: () => void) {
  listeners.add(listener)

  return () => void listeners.delete(listener)
}

/** The Basic credential for a request to the sidecar origin, or undefined for any other URL. */
export function authorization(sidecar: Data | undefined, url: string) {
  if (!sidecar?.password || !URL.canParse(url)) return

  if (new URL(url).origin !== sidecar.url) return

  return `Basic ${Buffer.from(`opencode:${sidecar.password}`).toString("base64")}`
}

function originOf(url: string) {
  if (!URL.canParse(url)) return

  return new URL(url).origin
}

// A WebSocket handshake is an HTTP(S) upgrade. Compare its origin as the HTTP(S) origin that
// authenticated the renderer, while keeping scheme, host and port exact.
function admissionOrigin(url: URL) {
  if (url.protocol === "ws:") return `http://${url.host}`

  if (url.protocol === "wss:") return `https://${url.host}`

  return url.origin
}
