import { OpenCode, type OpenCodeClient, type OpenCodeEvent } from "@opencode/client"
import {
  Service,
  isManagedTlsPolicyError,
  type Endpoint,
  type ManagedClientAdmission,
  type ManagedTlsPolicyError,
} from "@opencode/client/effect/service"
import { createClientConnection, createPersistentPtyClient } from "@opencode/client/solid"
import { createGlobalEmitter } from "@solid-primitives/event-bus"
import { noTimeoutFetch } from "@opencode/util/no-timeout-fetch"
import { batch, createSignal, onCleanup } from "solid-js"
import { createSimpleContext } from "./helper"
import { createMediaCache } from "../util/media"
import { useLog } from "./log"

type ManagedReconnect =
  | Endpoint
  | { readonly api: OpenCodeClient; readonly url?: string; readonly headers?: Record<string, string> }

type ManagedService = {
  reconnect: (signal: AbortSignal) => Promise<ManagedReconnect>
  restart: () => Promise<void>
  admission?: ManagedClientAdmission
}

type ClientEventMap = { [Type in OpenCodeEvent["type"]]: Extract<OpenCodeEvent, { type: Type }> }

export const {
  use: useClient,
  provider: ClientProvider,
  context: ClientContext,
} = createSimpleContext({
  name: "Client",
  init: (props: {
    api: OpenCodeClient
    url?: string
    headers?: Record<string, string>
    service?: ManagedService
    reconnectDelay?: number
  }) => {
    const log = useLog({ component: "client" })
    const service = props.service
    const gate = service?.admission
    const events = createGlobalEmitter<ClientEventMap>()
    const [admissionDenied, setAdmissionDenied] = createSignal<string | undefined>()
    const [admissionRevision, setAdmissionRevision] = createSignal(0)
    let transition = 0
    let api = props.api
    let url = props.url
    let headers = props.headers
    const initialAdmission = gate ? { epoch: gate.epoch() } : undefined
    let persistentPty = url ? createPersistentPtyClient(api, { url, admission: initialAdmission }) : undefined
    const media = createMediaCache(() => api)

    const deny = (error: ManagedTlsPolicyError) => {
      gate?.deny(error)
      transition++
      batch(() => {
        setAdmissionDenied(error.message)
        setAdmissionRevision((value) => value + 1)
      })
    }

    const install = (endpoint: ManagedReconnect) => {
      // Every install follows an accepted resolution; the initial managed SDK already owns the
      // current epoch. Retire it before exposing the new generation so retained attachments and
      // queued work cannot dispatch through the old authority.
      if (gate) gate.retire()
      const admission = gate ? { epoch: gate.epoch() } : undefined
      const fetch = gate?.accept(noTimeoutFetch) ?? noTimeoutFetch
      const installedHeaders = "api" in endpoint ? endpoint.headers : Service.headers(endpoint)
      const installedUrl = "api" in endpoint ? endpoint.url : endpoint.url
      const installed =
        "api" in endpoint ? endpoint.api : OpenCode.make({ baseUrl: endpoint.url, headers: installedHeaders, fetch })
      const installedPersistentPty = installedUrl
        ? createPersistentPtyClient(installed, { url: installedUrl, admission })
        : undefined
      transition++
      batch(() => {
        api = installed
        url = installedUrl
        headers = installedHeaders
        persistentPty = installedPersistentPty
        if (gate) {
          setAdmissionDenied(undefined)
          setAdmissionRevision((value) => value + 1)
        }
      })
      return installed
    }

    const connection = createClientConnection(api, {
      reconnectDelay: props.reconnectDelay,
      reconnect: service
        ? async (signal) => {
            const startedAt = transition
            try {
              const endpoint = await service.reconnect(signal)
              if (signal.aborted)
                throw signal.reason instanceof Error ? signal.reason : new Error("Server resolution aborted")
              if (startedAt !== transition) throw new Error("Server resolution superseded")
              return install(endpoint)
            } catch (error) {
              if (gate && isManagedTlsPolicyError(error) && startedAt === transition) deny(error)
              throw error
            }
          }
        : undefined,
      denied: gate ? admissionDenied : undefined,
      onEvent(event) {
        events.emit(event.type, event)
      },
      log,
    })

    const restart = service
      ? async () => {
          try {
            await service.restart()
          } catch (error) {
            if (gate && isManagedTlsPolicyError(error)) deny(error)
            throw error
          }
        }
      : undefined

    onCleanup(() => {
      events.clear()
    })

    return {
      get api() {
        return api
      },
      get url() {
        return url
      },
      get headers() {
        return headers
      },
      get persistentPty() {
        if (!persistentPty) throw new Error("Persistent terminal server endpoint is unavailable")
        return persistentPty
      },
      event: {
        on: events.on,
        listen: events.listen,
      },
      connection,
      media,
      admission: gate
        ? {
            denied: admissionDenied,
            version: admissionRevision,
          }
        : undefined,
      restart,
    }
  },
})
