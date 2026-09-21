import { createManagedClientAdmission, ManagedTlsPolicyError, type OpenCodeClient } from "@opencode/client"
import { bindPersistentPtyAdmission } from "@opencode/client/solid"
import { DIRECT_GENERATION_PARAM } from "../service/sidecar-credentials"
import { sameHostEndpoint, type HostEndpoint } from "./host-machine"

type Module = {
  readonly OpenCode: {
    make(options: {
      readonly baseUrl: string
      readonly headers: Readonly<Record<string, string>>
      readonly fetch: typeof globalThis.fetch
    }): OpenCodeClient
  }
}

export type SidecarSdkDenial = {
  readonly required: "bundled" | "system"
  readonly observed: "bundled" | "system" | "unknown"
}

/**
 * The main-process SDK generations that follow the app's own server. A denial retires every
 * retained generation; a newer accepted endpoint gets a fresh bounded epoch. No historical
 * client map survives, and a client retained from an earlier endpoint cannot dispatch.
 */
export function createSidecarSdkAccess(fetch: typeof globalThis.fetch = globalThis.fetch) {
  const admission = createManagedClientAdmission()
  let active: { readonly endpoint: HostEndpoint; readonly client: OpenCodeClient } | undefined

  return {
    clientFor(module: Module, endpoint: HostEndpoint, current: HostEndpoint | undefined) {
      if (!sameHostEndpoint(current, endpoint)) throw new Error("The app's own server is no longer available")

      if (active && sameHostEndpoint(active.endpoint, endpoint)) return active.client

      // Accepted generation replacement retires the prior main-process authority before the new
      // SDK exists, so a retained plugin client cannot dispatch between publication and re-use.
      if (active) {
        active = undefined
        admission.retire()
      }

      const headers: Record<string, string> = endpoint.authorization ? { authorization: endpoint.authorization } : {}
      const epoch = admission.epoch()

      const client = module.OpenCode.make({
        baseUrl: endpoint.url,
        headers,
        fetch: admission.accept(fetch),
      })

      bindPersistentPtyAdmission(client, {
        epoch,
        marker: { name: DIRECT_GENERATION_PARAM, value: String(endpoint.generation) },
      })
      active = { endpoint, client }

      return client
    },
    deny(denial: SidecarSdkDenial) {
      active = undefined
      admission.deny(new ManagedTlsPolicyError(denial.required, denial.observed))
    },
    retire() {
      active = undefined
      admission.retire()
    },
  }
}
