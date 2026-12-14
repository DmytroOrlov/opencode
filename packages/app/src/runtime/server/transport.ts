import { createManagedClientAdmission, ManagedTlsPolicyError } from "@opencode/client/promise"
import { bindPersistentPtyAdmission, type PersistentPtyAdmission } from "@opencode/client/solid"
import type { ServerApi } from "./api"
import { createApiForServer, SIDECAR_DIRECT_GENERATION_PARAM, withSidecarGeneration } from "./api"
import { createRequestQueue } from "./request-queue"
import type { ServerConnection } from "./registry"

/** A server's HTTP client, rebuilt when its endpoint changes. */
export interface ServerTransport {
  /** Rebuilds the client for a new endpoint and returns it. */
  update(http: ServerConnection.HttpBase): ServerApi
  /**
   * Installs an ordered admission generation with the endpoint it published. An accepted generation
   * never builds against the previous endpoint, and an older generation cannot reopen retired work.
   */
  install(http: ServerConnection.HttpBase, admission: ServerConnection.SidecarAdmission): ServerApi
  /** The current base URL. */
  readonly url: string
  /** The current endpoint. */
  readonly http: ServerConnection.HttpBase
  /** The admission installed with the current endpoint, if any. */
  readonly admission: ServerConnection.SidecarAdmission | undefined
  /** The current API client. */
  readonly api: ServerApi
  /** Cancels every queued and in-flight request; later requests reject at once. */
  dispose(): void
}

export function createServerTransport(input: {
  http: ServerConnection.HttpBase
  fetch?: typeof globalThis.fetch
  admission?: ServerConnection.SidecarAdmission
  /** The server URL's path, such as `/opencode`, when the server sits under a prefix. */
  prefix?: () => string
}): ServerTransport {
  type Current = {
    readonly http: ServerConnection.HttpBase
    readonly api: ServerApi
    readonly admission: ServerConnection.SidecarAdmission | undefined
    readonly authority?: PersistentPtyAdmission
    readonly denied?: ManagedTlsPolicyError
  }

  const endpoint = (value: ServerConnection.HttpBase) => ({ url: value.url, password: value.password })
  const queue = createRequestQueue({ fetch: input.fetch ?? globalThis.fetch, prefix: input.prefix })
  // One bounded admission epoch is shared by every local SDK accepted until a denial. A denial
  // retires all of them together; recovery starts a fresh epoch and leaves the old work retired.
  const managed = createManagedClientAdmission()
  let applied = 0
  let current: Current

  // SAFETY: the SDK calls fetch as a plain function and never reads `preconnect`, so this shape is
  // a complete fetch for a generation that must reject before any request leaves the renderer.
  const rejecting = (denied: ManagedTlsPolicyError) =>
    Object.assign(() => Promise.reject(denied), { preconnect: () => {} }) as typeof globalThis.fetch

  const build = (http: ServerConnection.HttpBase, admission: ServerConnection.SidecarAdmission | undefined) => {
    const value = endpoint(http)

    if (admission?.status === "denied") {
      const epoch = managed.epoch()
      const denied = new ManagedTlsPolicyError(admission.required, admission.observed)
      applied = Math.max(applied, admission.generation)
      managed.deny(denied)
      const api = createApiForServer({ server: value, fetch: rejecting(denied) })
      const authority = { epoch }

      bindPersistentPtyAdmission(api, authority)
      current = {
        http: value,
        admission,
        api,
        authority,
        denied,
      }

      return current
    }

    // `epoch()` starts a fresh generation only after the previous one was denied. The SDK fetch and
    // the queue therefore carry that exact epoch to actual dispatch, while an accepted publication
    // also marks each request with the generation main must still accept when it arrives.
    const epoch = managed.epoch()
    const queued = managed.accept(queue.fetchFor(epoch))
    const fetch = admission?.status === "accepted" ? withSidecarGeneration(queued, admission.generation) : queued
    const api = createApiForServer({ server: value, fetch })

    const authority =
      admission?.status === "accepted"
        ? {
            epoch,
            marker: { name: SIDECAR_DIRECT_GENERATION_PARAM, value: String(admission.generation) },
          }
        : undefined

    if (authority) bindPersistentPtyAdmission(api, authority)
    current = {
      http: value,
      admission,
      api,
      authority,
    }

    if (admission?.status === "accepted") applied = Math.max(applied, admission.generation)

    return current
  }

  current = build(input.http, input.admission)

  return {
    update(http: ServerConnection.HttpBase) {
      if (sameEndpoint(http, current.http)) return current.api
      const denied = current.denied

      if (denied) {
        const value = endpoint(http)
        const api = createApiForServer({ server: value, fetch: rejecting(denied) })

        if (current.authority) bindPersistentPtyAdmission(api, current.authority)
        current = {
          http: value,
          admission: current.admission,
          api,
          authority: current.authority,
          denied,
        }

        return current.api
      }

      current = build(http, undefined)

      return current.api
    },
    install(http: ServerConnection.HttpBase, admission: ServerConnection.SidecarAdmission) {
      // Ordered admission: a delayed accepted generation cannot reopen a newer denial, and a retired
      // direct work generation cannot be reactivated by a later recovery.
      if (admission.generation <= applied) return current.api

      // An accepted replacement retires the prior accepted authority before the new SDK is exposed.
      // Retained fetch, queued dispatch and PTY work carry the old epoch and reject from here.
      if (admission.status === "accepted" && current.admission?.status === "accepted") managed.retire()
      current = build(http, admission)

      return current.api
    },
    get url() {
      return current.http.url
    },
    get http() {
      return current.http
    },
    get admission() {
      return current.admission
    },
    get api() {
      return current.api
    },
    dispose: queue.dispose,
  }
}

function sameEndpoint(a: ServerConnection.HttpBase, b: ServerConnection.HttpBase) {
  return a.url === b.url && a.password === b.password
}
