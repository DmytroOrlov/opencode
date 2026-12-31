export * as OpenCode from "./client.js"

import { isManagedClientAuthorityRetiredError, isManagedTlsPolicyError } from "../service.js"
import { ClientError } from "./generated/client-error.js"
import { SharedEvents } from "../shared-events.js"
import { OpenCode } from "./generated/index.js"
import type { ClientOptions } from "./generated/client.js"
import { makeRpc } from "./rpc.js"

export type { ClientOptions, RequestOptions } from "./generated/client.js"

export function make(options: ClientOptions) {
  const raw = OpenCode.make(options)
  const events = SharedEvents.make((signal, onActivity) => raw.event.subscribe(undefined, { signal, onActivity }))
  return {
    ...raw,
    rpc: Object.assign(makeRpc(raw, events), raw.rpc),
    event: events,
  }
}

// The generated client reports every rejected fetch as Transport. Recover
// the admission decision before a caller considers replaying a request.
export function unwrapManagedError(error: unknown) {
  if (error instanceof ClientError && error.reason === "Transport") {
    if (isManagedTlsPolicyError(error.cause) || isManagedClientAuthorityRetiredError(error.cause)) return error.cause
  }
  return error
}
