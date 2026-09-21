import type { ServerInfo } from "@opencode/protocol/groups/server"

/** A TLS CA mode understood by a V2 server's server-info response. */
export type ServiceTlsCaMode = NonNullable<ServerInfo["tlsCaMode"]>

/** Connection details for a local OpenCode service. */
export type Endpoint = {
  /** Base URL of the service. */
  readonly url: string
  /** Authentication required by the service, when configured. */
  readonly auth?: {
    /** HTTP authentication scheme. */
    readonly type: "basic"
    /** Basic authentication username. */
    readonly username: string
    /** Basic authentication password. */
    readonly password: string
  }
}

/** Options used to discover the local OpenCode service. */
export type DiscoverOptions = {
  /** Absolute registration file path. Defaults to the XDG state directory. */
  readonly file?: string
  /** Required exact service version or compatibility predicate. */
  readonly version?: string | ((version: string) => boolean)
  /** Require a managed service to attest this TLS CA mode. */
  readonly requiredTlsCaMode?: ServiceTlsCaMode
}

/** Reason ensuring the service requires a new process. */
export type EnsureReason = "missing" | "version-mismatch"

/** Options used to ensure the local OpenCode service is running. */
export type EnsureOptions = DiscoverOptions & {
  /** Service command and arguments. Defaults to `opencode serve --service`. */
  readonly command?: ReadonlyArray<string>
  /** Environment overlay added to the inherited service process environment; undefined removes a key. */
  readonly env?: Readonly<Record<string, string | undefined>>
  /** Called once before spawning a new service process. */
  readonly onStart?: (reason: EnsureReason, previousVersion?: string) => void
}

/** After SIGTERM, a service has this many milliseconds to tear down before it reports what is stuck and exits. */
export const shutdownDeadline = 10_000

/** Milliseconds a service then takes to flush its logs before it exits. */
export const shutdownLogFlush = 1_500

/** Options used to stop the local OpenCode service. */
export type StopOptions = {
  /** Absolute registration file path. Defaults to the XDG state directory. */
  readonly file?: string
  /** How to handle persistent terminals before stopping the service. */
  readonly pty?: "clear" | "handoff"
}

/** Contents of the local service registration file. */
export type Info = {
  /** Unique service instance identifier. */
  readonly id?: string
  /** OpenCode version served by the process. */
  readonly version?: string
  /** Base URL advertised by the service. */
  readonly url: string
  /** Operating system process identifier. */
  readonly pid: number
  /** Private service password, when authentication is enabled. */
  readonly password?: string
}

/** A managed incumbent did not provide the TLS CA mode required by explicit selection. */
export class ManagedTlsPolicyError extends Error {
  readonly code = "MANAGED_TLS_CA_MODE_MISMATCH"
  readonly required: ServiceTlsCaMode
  readonly observed: ServiceTlsCaMode | "unknown"

  constructor(required: ServiceTlsCaMode, observed: ServiceTlsCaMode | "unknown") {
    super(
      `Managed service requires TLS CA mode ${required} but reports ${observed}.\n` +
        `Run opencode service status to inspect it, or explicitly run\n` +
        `opencode --tls-ca-mode=${required} service restart to replace it.`,
    )
    this.name = "ManagedTlsPolicyError"
    this.required = required
    this.observed = observed
  }
}

/** Classify across both the Promise and Effect failure boundaries without relying on `instanceof`. */
export function isManagedTlsPolicyError(error: unknown): error is ManagedTlsPolicyError {
  return typeof error === "object" && error !== null && "code" in error && error.code === "MANAGED_TLS_CA_MODE_MISMATCH"
}

/** A retained SDK generation was replaced by a newer accepted generation without a TLS refusal. */
export class ManagedClientAuthorityRetiredError extends Error {
  readonly code = "MANAGED_CLIENT_AUTHORITY_RETIRED"

  constructor(message = "Managed client authority was retired by a newer accepted generation") {
    super(message)
    this.name = "ManagedClientAuthorityRetiredError"
  }
}

/** Classify across both Promise and Effect failure boundaries without relying on `instanceof`. */
export function isManagedClientAuthorityRetiredError(error: unknown): error is ManagedClientAuthorityRetiredError {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === "MANAGED_CLIENT_AUTHORITY_RETIRED"
  )
}

type ManagedClientGeneration = {
  retired?: Error
}

/** One bounded generation. Queue work carries this exact token to actual dispatch. */
export type ManagedClientEpoch = {
  /** The permanent retirement for this generation, if it has been replaced or denied. */
  readonly denial: () => Error | undefined
}

/** Command-local admission for SDK generations that belong to one managed connection. */
export type ManagedClientAdmission = {
  /** Install an accepted generation. Calls through earlier fetches stay retired after a denial. */
  readonly accept: (fetch: typeof globalThis.fetch) => typeof globalThis.fetch
  /**
   * The generation new work belongs to. A fresh generation begins only after the previous one was
   * retired; every SDK and queued request accepted before the retirement keeps its earlier token.
   */
  readonly epoch: () => ManagedClientEpoch
  /** Permanently retire the current generation with an observed TLS-policy refusal. */
  readonly deny: (error: ManagedTlsPolicyError) => void
  /**
   * Permanently retire the current generation because a newer accepted generation replaced it.
   * The message does not claim a TLS mismatch.
   */
  readonly retire: (error?: Error) => void
  /** The retirement applied to the current generation, if any. */
  readonly denied: () => Error | undefined
}

/**
 * A refusal retires the SDK generation that observed it. A later accepted generation gets its own
 * bounded epoch, so recovering never reactivates an older retired SDK or its queued work.
 */
export function createManagedClientAdmission(): ManagedClientAdmission {
  let epoch: ManagedClientGeneration = {}

  const current = () => {
    // A new epoch begins only after the previous epoch has been retired.
    if (epoch.retired !== undefined) epoch = {}
    return epoch
  }

  return {
    accept(fetch) {
      const accepted = current()
      return ((input, init) => {
        if (accepted.retired !== undefined) return Promise.reject(accepted.retired)
        return fetch(input, init)
      }) as typeof globalThis.fetch
    },
    epoch() {
      const accepted = current()
      return { denial: () => accepted.retired }
    },
    deny(error) {
      epoch.retired ??= error
    },
    retire(error = new ManagedClientAuthorityRetiredError()) {
      epoch.retired ??= error
    },
    denied() {
      return epoch.retired
    },
  }
}
