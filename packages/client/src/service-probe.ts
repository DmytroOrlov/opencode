import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import {
  ManagedTlsPolicyError,
  type DiscoverOptions,
  type Endpoint,
  type Info,
  type ServiceTlsCaMode,
} from "./service.js"
import { defaultEnsureTiming } from "./service-timing.js"
import { matchesVersion } from "./service-version.js"

// Shared by the Effect and Promise clients. Keep this module free of Effect so the
// Promise client never loads the Effect runtime.

export type LocalService = {
  readonly info: Info
  readonly endpoint: Endpoint
  readonly version?: string
  readonly state: "ready" | "waiting" | "failed"
  readonly compatible: boolean
  /** Usable TLS CA evidence from a direct authenticated lifecycle response. */
  readonly tlsCaMode?: ServiceTlsCaMode
}

export type ProbeResult = {
  readonly service: LocalService | undefined
  readonly timedOut: boolean
  /** Whether an HTTP response arrived, independently of whether its body was usable. */
  readonly observed: boolean
  /** Policy evidence accepted from the registered owner. */
  readonly tlsCaMode?: ServiceTlsCaMode
}

/**
 * What `ensure()` does with a registered service that answered: return it, keep polling while
 * it starts, replace it because its version does not meet the requirement, or fail.
 */
export function decide(service: LocalService, options: DiscoverOptions) {
  const refused = policyRefusal({ observed: true, tlsCaMode: service.tlsCaMode }, options.requiredTlsCaMode)
  if (refused !== undefined) return { _tag: "fail" as const, error: refused }
  if (!matchesVersion(service.version, options))
    return { _tag: "replace", pty: service.state === "ready" ? "handoff" : "clear" } as const
  if (!service.compatible)
    return fail(
      "Background service uses an incompatible health protocol. Update this client or explicitly restart the service.",
    )
  if (service.state === "ready") return { _tag: "reuse" } as const
  if (service.state === "failed") return fail("Background service failed to start")
  return { _tag: "wait" } as const
}

/** A required-policy refusal only applies to an observed response, never to true absence. */
export function policyRefusal(
  evidence: { readonly observed: boolean; readonly tlsCaMode?: ServiceTlsCaMode },
  required: ServiceTlsCaMode | undefined,
) {
  if (required === undefined || !evidence.observed) return
  if (evidence.tlsCaMode === required) return
  return new ManagedTlsPolicyError(required, evidence.tlsCaMode ?? "unknown")
}

function fail(message: string) {
  return { _tag: "fail" as const, error: new Error(message) }
}

/**
 * The default registration file. An empty `XDG_STATE_HOME` means unset, matching the XDG
 * specification and `roots()` in `packages/util/src/global-roots.ts`, so the client and server
 * always resolve the same registration path.
 */
export function fallback() {
  return join(process.env["XDG_STATE_HOME"] || join(homedir(), ".local", "state"), "opencode", "service.json")
}

// A PID is a process, never a process group or an integer that wraps at the signal boundary.
function ownerPID(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 0x7fffffff
}

function hasPassword(info: Info) {
  return typeof info.password === "string" && info.password.length > 0
}

/** Keep lookup and every post-await reread on the same interpretation in both clients. */
export function decodeRegistration(text: string): Info | undefined {
  let info: Info | null
  try {
    info = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!info || !ownerPID(info.pid) || typeof info.url !== "string") return undefined
  if (info.id !== undefined && typeof info.id !== "string") return undefined
  if (info.version !== undefined && typeof info.version !== "string") return undefined
  if (info.password !== undefined && typeof info.password !== "string") return undefined
  return info
}

export function usableRegistration(info: Info | undefined): info is Info {
  if (!info || (info.password !== undefined && !hasPassword(info))) return false
  const url = URL.parse(info.url)
  return !!url && (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password
}

export async function readRegistration(file?: string, required?: ServiceTlsCaMode) {
  const text = await readFile(file ?? fallback(), "utf8").catch((error: NodeJS.ErrnoException) => {
    if (required !== undefined && error.code !== "ENOENT") throw new ManagedTlsPolicyError(required, "unknown")
    return undefined
  })
  if (text === undefined) return undefined
  const info = decodeRegistration(text)
  if (required !== undefined && !usableRegistration(info)) throw new ManagedTlsPolicyError(required, "unknown")
  return info
}

/** Whether two registrations describe the same service instance. */
export function same(left: Info, right: Info) {
  return left.id === right.id && left.version === right.version && left.url === right.url && left.pid === right.pid
}

/**
 * Whether two registrations still describe the owner the authenticated probe accepted. A changed
 * password is different authentication evidence even when the process identity is unchanged.
 */
export function sameOwner(left: Info, right: Info) {
  return same(left, right) && left.password === right.password
}

/**
 * Whether a fresh registration observation still belongs to the observation that made a decision.
 * Absence only matches absence; a present registration must still carry the authenticated owner.
 */
export function sameObservedRegistration(current: Info | undefined, observed: Info | undefined) {
  if (observed === undefined) return current === undefined
  return current !== undefined && sameOwner(current, observed)
}

/** Interpret completed probe evidence only against a fresh registration observation. */
export function interpretCompletedProbe(
  registration: ProbeResult & { readonly info: Info | undefined },
  current: Info | undefined,
  required: ServiceTlsCaMode | undefined,
) {
  if (!sameObservedRegistration(current, registration.info))
    return { _tag: "stale" as const }

  const error = policyRefusal(registration, required)
  if (error !== undefined)
    return { _tag: "refused" as const, error }

  return { _tag: "current" as const, registration }
}

/** Ask a registered owner for its health and classify the answer. */
export async function probeResult(
  info: Info,
  timeout = defaultEnsureTiming.requestTimeout,
  requiredTlsCaMode?: ServiceTlsCaMode,
): Promise<ProbeResult> {
  const endpoint = {
    url: info.url,
    auth: info.password === undefined ? undefined : { type: "basic", username: "opencode", password: info.password },
  } satisfies Endpoint
  const signal = AbortSignal.timeout(timeout)
  let response: Response
  try {
    response = await fetch(new URL("/api/info", info.url), {
      headers: headers(endpoint),
      signal,
      // Policy evidence must come from the registered owner, not a redirect target.
      redirect: requiredTlsCaMode === undefined ? "follow" : "manual",
    })
  } catch {
    return { service: undefined, timedOut: signal.aborted, observed: false }
  }

  // A health endpoint missing from an otherwise answering owner identifies protocol
  // incompatibility, not an older version. Only an unmet version requirement lets
  // ensure replace this owner.
  if (response.status === 404) {
    return {
      service: {
        info,
        endpoint,
        version: info.version,
        state: "ready",
        compatible: false,
      } satisfies LocalService,
      timedOut: false,
      observed: true,
    }
  }

  let body: unknown
  try {
    body = await response.json()
  } catch {
    // The response arrived even though its body did not. This is observed evidence,
    // not the genuine no-response recovery lane.
    return { service: undefined, timedOut: signal.aborted, observed: true }
  }

  const serverInfo = decodeInfo(body)
  if (serverInfo === undefined) return { service: undefined, timedOut: false, observed: true }
  if (serverInfo.pid !== info.pid) return { service: undefined, timedOut: false, observed: true }
  if (info.version !== undefined && serverInfo.version !== info.version)
    return { service: undefined, timedOut: false, observed: true }

  const lifecycle = response.status === 200 || response.status === 500 || response.status === 503
  const tlsCaMode = lifecycle && hasPassword(info) && !response.redirected ? serverInfo.tlsCaMode : undefined
  return {
    service: {
      info,
      endpoint,
      version: serverInfo.version,
      state: response.ok ? "ready" : response.status === 500 ? "failed" : "waiting",
      compatible: true,
      ...(tlsCaMode === undefined ? {} : { tlsCaMode }),
    } satisfies LocalService,
    timedOut: false,
    observed: true,
    ...(tlsCaMode === undefined ? {} : { tlsCaMode }),
  }
}

/** Create HTTP authentication headers for a service endpoint. */
export function headers(endpoint: Endpoint) {
  if (endpoint.auth === undefined) return undefined
  return {
    authorization: "Basic " + Buffer.from(endpoint.auth.username + ":" + endpoint.auth.password).toString("base64"),
  }
}

/**
 * Confirmed owner absence, not a generic probe failure. Only ESRCH proves the registered process is
 * gone; EPERM means it exists, and any other error keeps the existing owner-probe path.
 */
export function ownerAbsent(pid: number) {
  if (!ownerPID(pid)) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    return typeof error === "object" && error !== null && "code" in error && error.code === "ESRCH"
  }
}

function decodeInfo(input: unknown): { version: string; pid: number; tlsCaMode?: ServiceTlsCaMode } | undefined {
  if (typeof input !== "object" || input === null) return
  if (!("version" in input) || typeof input.version !== "string") return
  if (!("pid" in input) || !ownerPID(input.pid)) return
  const tlsCaMode: ServiceTlsCaMode | undefined =
    "tlsCaMode" in input && (input.tlsCaMode === "bundled" || input.tlsCaMode === "system")
      ? input.tlsCaMode
      : undefined
  return { version: input.version, pid: input.pid, tlsCaMode }
}
