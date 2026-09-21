import { NodeFileSystem } from "@effect/platform-node"
import { Global } from "@opencode/util/global"
import { Npm } from "@opencode/util/npm"
import { verifyTlsCaMode } from "@opencode/util/tls-ca"
import type { TuiInput } from "@opencode/tui"
import { Effect, Option } from "effect"
import { expect, mock, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { Config } from "../src/config"
import { Updater } from "../src/services/updater"
import { ServiceConfig } from "../src/services/service-config"
import { OPENCODE_VERSION } from "../src/version"

verifyTlsCaMode("bundled")

test("a selector-free full TUI command supplies verified bundled to the actual TUI connection input", async () => {
  const root = await Bun.$`mktemp -d`.text().then((value) => value.trim())
  const configDirectory = path.join(root, "config")
  const stateDirectory = path.join(root, "state")
  const registration = path.join(stateDirectory, ServiceConfig.filename())
  await mkdir(path.dirname(registration), { recursive: true })
  const server = Bun.serve({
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
          tlsCaMode: "bundled",
        })
      return new Response(null, { status: 404 })
    },
  })
  await writeFile(
    registration,
    JSON.stringify({
      id: "tui-default-mode",
      version: OPENCODE_VERSION,
      url: server.url.toString(),
      pid: process.pid,
      password: "private",
    }),
    { mode: 0o600 },
  )

  let received: TuiInput | undefined
  mock.module("@opencode/tui", () => ({
    run(input: TuiInput) {
      received = input
      return Effect.void
    },
  }))

  const updater: Updater.Interface = {
    run: () => Effect.never,
    check: () => Effect.succeed(undefined),
    apply: () => Effect.void,
    method: () => Effect.succeed(undefined),
    managed: () => Effect.succeed(undefined),
    latest: () => Effect.succeed(OPENCODE_VERSION),
    upgrade: () => Effect.void,
    removal: () => undefined,
  }
  const npm: Npm.Interface = {
    add: () => Effect.die("unused"),
    resolve: () => Effect.die("unused"),
    check: () => Effect.succeed(false),
    update: () => Effect.die("unused"),
    which: () => Effect.succeed(undefined),
    follows: () => Effect.succeed(false),
    reject: () => Effect.succeed(false),
  }

  try {
    const handler = (await import("../src/commands/handlers/default")).default
    await Effect.runPromise(
      handler({
        directory: Option.none(),
        server: Option.none(),
        standalone: false,
        continue: false,
        session: Option.none(),
        prompt: Option.none(),
        auto: false,
        yolo: false,
        dangerouslySkipPermissions: false,
      }).pipe(
        Effect.provideService(Updater.Service, updater),
        Effect.provideService(Npm.Service, npm),
        Effect.provide(Config.layer),
        Effect.provide(Global.layerWith({ config: configDirectory, state: stateDirectory })),
        Effect.provide(NodeFileSystem.layer),
        Effect.scoped,
      ),
    )

    if (!received) throw new Error("Expected the default handler to call the TUI run function")
    expect(received.server.endpoint.url).toBe(server.url.toString())
    expect(received.server.requiredTlsCaMode).toBe("bundled")
  } finally {
    server.stop(true)
    mock.restore()
    await rm(root, { recursive: true, force: true })
  }
})
