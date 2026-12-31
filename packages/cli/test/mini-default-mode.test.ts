import { NodeFileSystem } from "@effect/platform-node"
import { Global } from "@opencode/util/global"
import { isManagedTlsPolicyError } from "@opencode/client/effect/service"
import {
  isManagedClientAuthorityRetiredError,
  isManagedTlsPolicyError as isPromiseTlsPolicyError,
} from "@opencode/client/promise"
import { verifyTlsCaMode } from "@opencode/util/tls-ca"
import { Effect, Option } from "effect"
import { expect, mock, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { Config } from "../src/config"
import type { MiniCommandInput } from "../src/mini"
import { ServiceConfig } from "../src/services/service-config"
import { OPENCODE_VERSION } from "../src/version"

verifyTlsCaMode("bundled")

function isRetiredCause(error: unknown): boolean {
  if (isManagedClientAuthorityRetiredError(error)) return true
  if (typeof error === "object" && error !== null && "cause" in error) return isRetiredCause(error.cause)
  return false
}

const server = (mode: "bundled" | "system") => {
  let reloads = 0
  const listener = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const pathname = new URL(request.url).pathname
      if (pathname === "/api/info")
        return Response.json({
          version: OPENCODE_VERSION,
          pid: process.pid,
          urls: [new URL(request.url).origin],
          paths: { tmp: "/tmp/opencode" },
          tlsCaMode: mode,
        })
      if (pathname === "/api/location/reload" && request.method === "POST") {
        reloads++
        return new Response(null, { status: 204 })
      }
      return new Response(null, { status: 404 })
    },
  })

  return { listener, reloads: () => reloads }
}

test("an ordinary matching-policy mini reconnect retires the original SDK before physical dispatch", async () => {
  const first = server("bundled")
  const second = server("bundled")
  const mini = await import("../src/mini")
  const connection = mini.createMiniConnection({
    endpoint: { url: first.listener.url.toString() },
    requiredTlsCaMode: "bundled",
    reconnect: async () => ({ url: second.listener.url.toString() }),
  })

  try {
    await connection.sdk.location.reload()
    expect(first.reloads()).toBe(1)

    const replacement = await connection.reconnect?.(new AbortController().signal)
    if (!replacement) throw new Error("Expected a replacement Mini SDK")
    expect(connection.admission?.denied()).toBeUndefined()

    const retired = await connection.sdk.location.reload().catch((error: unknown) => error)
    expect(isRetiredCause(retired)).toBe(true)
    expect(isPromiseTlsPolicyError(retired)).toBe(false)
    expect(first.reloads()).toBe(1)

    await replacement.location.reload()
    expect(second.reloads()).toBe(1)
    expect(connection.admission?.denied()).toBeUndefined()
  } finally {
    first.listener.stop(true)
    second.listener.stop(true)
  }
})

test("a selector-free mini command supplies verified bundled to the actual Mini connection", async () => {
  const root = await Bun.$`mktemp -d`.text().then((value) => value.trim())
  const configDirectory = path.join(root, "config")
  const stateDirectory = path.join(root, "state")
  const registration = path.join(stateDirectory, ServiceConfig.filename())
  await mkdir(path.dirname(registration), { recursive: true })
  const bundled = server("bundled")
  const system = server("system")
  await writeFile(
    registration,
    JSON.stringify({
      id: "mini-default-mode",
      version: OPENCODE_VERSION,
      url: bundled.listener.url.toString(),
      pid: process.pid,
      password: "private",
    }),
    { mode: 0o600 },
  )

  const mini = await import("../src/mini")
  let received: MiniCommandInput["server"] | undefined
  mock.module("../src/mini", () => ({
    ...mini,
    validateMiniTerminal() {},
    runMini(input: Pick<MiniCommandInput, "server">) {
      received = input.server
      return Promise.resolve()
    },
  }))

  try {
    const handler = (await import("../src/commands/handlers/mini")).default
    await Effect.runPromise(
      handler({
        continue: false,
        session: Option.none(),
        fork: false,
        replay: true as never,
        replayLimit: Option.none(),
        model: Option.none(),
        agent: Option.none(),
        prompt: Option.none(),
        demo: false,
      }).pipe(
        Effect.provide(Config.layer),
        Effect.provide(Global.layerWith({ config: configDirectory, state: stateDirectory })),
        Effect.provide(NodeFileSystem.layer),
        Effect.scoped,
      ),
    )

    if (!received) throw new Error("Expected the mini handler to call runMini")
    expect(received.endpoint.url).toBe(bundled.listener.url.toString())
    expect(received.requiredTlsCaMode).toBe("bundled")

    // The actual Mini connection built from that command input carries the gate.
    const connection = mini.createMiniConnection(received)
    await connection.sdk.location.reload()
    expect(bundled.reloads()).toBe(1)

    await writeFile(
      registration,
      JSON.stringify({
        id: "mini-default-mode-system",
        version: OPENCODE_VERSION,
        url: system.listener.url.toString(),
        pid: process.pid,
        password: "private",
      }),
      { mode: 0o600 },
    )
    const denial = await connection.reconnect?.(new AbortController().signal).catch((error: unknown) => error)
    expect(isManagedTlsPolicyError(denial)).toBe(true)
    expect(denial).toMatchObject({ required: "bundled", observed: "system" })

    const retired = await connection.sdk.location.reload().catch((error: unknown) => error)
    expect(String(retired)).toContain("requires TLS CA mode bundled but reports system")
    expect(bundled.reloads()).toBe(1)
    expect(system.reloads()).toBe(0)
  } finally {
    bundled.listener.stop(true)
    system.listener.stop(true)
    mock.restore()
    await rm(root, { recursive: true, force: true })
  }
})
