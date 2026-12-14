import type { ServerConnection } from "../registry"

/**
 * The endpoint and, for a managed sidecar, its ordered admission. A publication installs both
 * together: an accepted generation never authorizes the endpoint installed before it, and a
 * resolution older than the installed publication cannot move the transport back.
 */
export type EndpointSyncState =
  | {
      readonly type: "idle"
      readonly http: ServerConnection.HttpBase
      readonly admission?: ServerConnection.SidecarAdmission
      readonly attempt: number
    }
  | {
      readonly type: "resolving"
      readonly http: ServerConnection.HttpBase
      readonly admission?: ServerConnection.SidecarAdmission
      readonly attempt: number
    }
  | { readonly type: "disposed" }

export type EndpointSyncEvent =
  | { readonly type: "endpoint.reported"; readonly http: ServerConnection.HttpBase }
  | {
      readonly type: "publication.reported"
      readonly http: ServerConnection.HttpBase
      readonly admission: ServerConnection.SidecarAdmission
    }
  | { readonly type: "resolve.started" }
  | {
      readonly type: "resolve.succeeded"
      readonly attempt: number
      readonly http: ServerConnection.HttpBase
      readonly admission?: ServerConnection.SidecarAdmission
    }
  | { readonly type: "resolve.failed"; readonly attempt: number }
  | { readonly type: "disposed" }

export type EndpointSyncEffect =
  | { readonly type: "transport.update"; readonly http: ServerConnection.HttpBase }
  | {
      readonly type: "transport.install"
      readonly http: ServerConnection.HttpBase
      readonly admission: ServerConnection.SidecarAdmission
    }
  | { readonly type: "stream.resync" }

export type EndpointSyncTransition = {
  readonly state: EndpointSyncState
  readonly effects: readonly EndpointSyncEffect[]
}

export function createEndpointSyncState(
  http: ServerConnection.HttpBase,
  admission?: ServerConnection.SidecarAdmission,
): EndpointSyncState {
  return {
    type: "idle",
    http: { url: http.url, password: http.password },
    admission,
    attempt: 0,
  }
}

export function transitionEndpointSync(state: EndpointSyncState, event: EndpointSyncEvent): EndpointSyncTransition {
  if (state.type === "disposed") return { state, effects: [] }

  if (event.type === "disposed") return { state: { type: "disposed" }, effects: [] }

  if (event.type === "resolve.started")
    return {
      state: { type: "resolving", http: state.http, admission: state.admission, attempt: state.attempt + 1 },
      effects: [],
    }

  if (event.type === "endpoint.reported") {
    // A managed sidecar installs its endpoint only with the admission that published it.
    if (state.admission !== undefined) return { state, effects: [] }

    if (sameEndpoint(state.http, event.http)) return { state, effects: [] }

    const http = copy(event.http)

    // A resolution still running is now stale: its result arrives in `idle` and is ignored.
    return {
      state: { type: "idle", http, attempt: state.attempt },
      effects: [{ type: "transport.update", http }, { type: "stream.resync" }],
    }
  }

  if (event.type === "publication.reported") {
    if (event.admission.generation < (state.admission?.generation ?? 0)) return { state, effects: [] }

    if (sameEndpoint(state.http, event.http) && sameAdmission(state.admission, event.admission))
      return { state, effects: [] }

    const http = copy(event.http)

    // Installing the newer publication also supersedes any resolution still running.
    return {
      state: { type: "idle", http, admission: event.admission, attempt: state.attempt },
      effects: [{ type: "transport.install", http, admission: event.admission }, { type: "stream.resync" }],
    }
  }

  if (state.type !== "resolving" || event.attempt !== state.attempt) return { state, effects: [] }

  if (event.type === "resolve.failed")
    return {
      state: { type: "idle", http: state.http, admission: state.admission, attempt: state.attempt },
      effects: [],
    }

  if (event.admission !== undefined && event.admission.generation < (state.admission?.generation ?? 0))
    return {
      state: { type: "idle", http: state.http, admission: state.admission, attempt: state.attempt },
      effects: [],
    }

  if (event.admission === undefined) {
    // A managed sidecar resolution arrives with its publication; without one it cannot move an
    // admission-bearing endpoint. Independent servers have no admission and keep the old path.
    if (state.admission !== undefined)
      return {
        state: { type: "idle", http: state.http, admission: state.admission, attempt: state.attempt },
        effects: [],
      }

    if (sameEndpoint(state.http, event.http))
      return { state: { type: "idle", http: state.http, attempt: state.attempt }, effects: [] }

    const http = copy(event.http)

    return {
      state: { type: "idle", http, attempt: state.attempt },
      effects: [{ type: "transport.update", http }],
    }
  }

  if (sameEndpoint(state.http, event.http) && sameAdmission(state.admission, event.admission))
    return {
      state: { type: "idle", http: state.http, admission: state.admission, attempt: state.attempt },
      effects: [],
    }
  const http = copy(event.http)

  return {
    state: { type: "idle", http, admission: event.admission, attempt: state.attempt },
    effects: [{ type: "transport.install", http, admission: event.admission }, { type: "stream.resync" }],
  }
}

function copy(http: ServerConnection.HttpBase): ServerConnection.HttpBase {
  return { url: http.url, password: http.password }
}

function sameEndpoint(a: ServerConnection.HttpBase, b: ServerConnection.HttpBase) {
  return a.url === b.url && a.password === b.password
}

function sameAdmission(
  a: ServerConnection.SidecarAdmission | undefined,
  b: ServerConnection.SidecarAdmission | undefined,
) {
  return a?.generation === b?.generation && a?.status === b?.status
}
