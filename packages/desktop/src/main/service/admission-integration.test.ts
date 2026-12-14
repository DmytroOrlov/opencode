import { expect, test } from "bun:test"
import { ManagedTlsPolicyError } from "@opencode/client"
import { Deferred, Effect, Exit, Fiber } from "effect"
import { createServerTransport, type ServerTransport } from "../../../../app/src/runtime/server/transport"
import {
  createEndpointSyncState,
  transitionEndpointSync,
  type EndpointSyncState,
} from "../../../../app/src/runtime/server/server-sync/endpoint-machine"
import { createStartupState, selectSidecar, transitionStartup, type StartupState } from "../../renderer/startup/machine"
import { SidecarChanged } from "../../shared/ipc-rpc/events"
import { BackgroundServiceMachine } from "./background-service-machine"
import { ensurePromise } from "./ensure-promise"
import { SidecarCredentials } from "./sidecar-credentials"

test("a pending checked acquisition publishes no credentials or ready authority", async () => {
  const before = { credentials: SidecarCredentials.get(), ready: SidecarCredentials.ready() }

  const result = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const gate = yield* Deferred.make<void>()
        let published = 0

        const machine = yield* BackgroundServiceMachine.make({
          ensure: () => Deferred.await(gate).pipe(Effect.as({ url: "http://127.0.0.1:4999", password: "secret" })),
          publish: () => {
            published++
          },
        })

        const waiting = yield* Effect.forkChild(machine.connection, { startImmediately: true })
        yield* Effect.yieldNow

        return {
          published,
          credentials: SidecarCredentials.get(),
          ready: SidecarCredentials.ready(),
          waiting,
        }
      }),
    ),
  )

  expect(result.published).toBe(0)
  expect(result.credentials).toBe(before.credentials)
  expect(result.ready).toBe(before.ready)
})

test("main publication denial retires App work and a fresh accepted publication enables only the new endpoint", async () => {
  let requestsA = 0
  let requestsB = 0

  const server = (mutations: () => void) =>
    Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname

        if (path === "/api/info") {
          return Response.json({
            version: "2.0.0-test",
            pid: process.pid,
            urls: [new URL(request.url).origin],
            paths: { tmp: "/tmp/opencode" },
          })
        }

        if (path === "/api/location/reload" && request.method === "POST") {
          mutations()

          return new Response(null, { status: 204 })
        }

        return new Response(null, { status: 404 })
      },
    })

  const serverA = server(() => requestsA++)
  const serverB = server(() => requestsB++)
  const A = { url: serverA.url.toString(), password: "secret-a" }
  const B = { url: serverB.url.toString(), password: "secret-b" }

  let startup: StartupState = createStartupState({
    initialUrl: "/",
    route: { type: "home" },
    firstLaunch: false,
    preview: false,
    reducedMotion: false,
  }).state

  try {
    const outcome = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          let phase = 0
          const denialGate = Promise.withResolvers<void>()
          let transport: ServerTransport | undefined
          let endpoint: EndpointSyncState | undefined

          const install = (ready: ReturnType<typeof SidecarCredentials.ready>) => {
            if (!ready) return

            const data = { url: ready.url, admission: ready.admission }
            startup = transitionStartup(startup, { type: "sidecar.changed", data }).state
            const sidecar = selectSidecar(startup)

            if (!sidecar) return

            if (!transport) {
              transport = createServerTransport({
                http: { url: sidecar.url },
                fetch: globalThis.fetch,
                admission: sidecar.admission,
              })
              endpoint = createEndpointSyncState(transport.http, sidecar.admission)

              return
            }

            const next = transitionEndpointSync(endpoint!, {
              type: "publication.reported",
              http: { url: sidecar.url },
              admission: sidecar.admission,
            })

            endpoint = next.state
            next.effects.forEach((effect) => {
              if (effect.type === "transport.install") transport!.install(effect.http, effect.admission)

              if (effect.type === "transport.update") transport!.update(effect.http)
            })
          }

          const machine = yield* BackgroundServiceMachine.make({
            probe: Effect.succeed(undefined),
            ensure: () =>
              Effect.suspend(() => {
                phase++

                if (phase === 2)
                  return Effect.promise(() => denialGate.promise).pipe(
                    Effect.andThen(ensurePromise(() => Promise.reject(new ManagedTlsPolicyError("bundled", "system")))),
                  )

                return Effect.succeed(phase === 1 ? A : B)
              }),
            publish: (next) => install(SidecarCredentials.set(next)),
            deny: (denial) => install(SidecarCredentials.deny(denial)),
          })

          const first = yield* machine.connection

          if (!transport) return { error: "missing accepted publication" as const }

          yield* Effect.promise(() => transport!.api.location.reload())
          const acceptedGeneration = transport!.admission?.generation
          const retained = transport!.api

          const reconnecting = yield* Effect.forkChild(machine.reconnect.pipe(Effect.exit), { startImmediately: true })
          yield* Effect.yieldNow
          const joining = yield* Effect.forkChild(machine.connection.pipe(Effect.exit), { startImmediately: true })
          yield* Effect.yieldNow
          denialGate.resolve()
          const [reconnectExit, joinExit] = yield* Fiber.joinAll([reconnecting, joining])

          const denied = SidecarCredentials.ready()
          const retired = yield* Effect.promise(() => retained.location.reload().catch((cause: unknown) => cause))

          // An obsolete accepted publication cannot reopen the denied generation.
          transport!.install({ url: A.url }, { status: "accepted", generation: acceptedGeneration ?? 1 })
          const stillDenied = transport!.admission

          const recovered = yield* machine.connection
          yield* Effect.promise(() => transport!.api.location.reload())
          const stillRetired = yield* Effect.promise(() => retained.location.reload().catch((cause: unknown) => cause))

          return {
            first,
            reconnectFailed: Exit.isFailure(reconnectExit),
            joinFailed: Exit.isFailure(joinExit),
            denied,
            retired,
            stillDenied,
            recovered,
            stillRetired,
            http: transport!.http,
            admission: transport!.admission,
          }
        }),
      ),
    )

    if ("error" in outcome) throw new Error(outcome.error)
    expect(outcome.first).toEqual(A)
    expect(outcome.reconnectFailed).toBe(true)
    expect(outcome.joinFailed).toBe(true)
    expect(outcome.denied).toMatchObject({
      url: A.url,
      admission: { status: "denied", required: "bundled", observed: "system" },
    })
    expect(String(outcome.retired)).toContain("requires TLS CA mode bundled but reports system")
    expect(outcome.stillDenied).toMatchObject({ status: "denied" })
    expect(outcome.recovered).toEqual(B)
    expect(outcome.http).toEqual({ url: B.url })
    expect(outcome.admission).toMatchObject({ status: "accepted" })
    expect(String(outcome.stillRetired)).toContain("requires TLS CA mode bundled but reports system")
    expect(requestsA).toBe(1)
    expect(requestsB).toBe(1)
  } finally {
    serverA.stop(true)
    serverB.stop(true)
  }
})
