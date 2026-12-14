import { NodeFileSystem, NodeServices } from "@effect/platform-node"
import { Global } from "@opencode/util/global"
import { verifyTlsCaMode } from "@opencode/util/tls-ca"
import { OPENCODE_VERSION } from "../src/version"
import { expect, test } from "bun:test"
import { Console, Effect, FileSystem, Option, Scope } from "effect"
import { Command } from "effect/cli"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Commands, PrintLogs, Server, Standalone, TlsCaSelectionRef } from "../src/commands/commands"
import { Spec } from "../src/framework/spec"
import { ServerConnection } from "../src/services/server-connection"
import { ServiceConfig } from "../src/services/service-config"
import { isManagedTlsPolicyError, type Info } from "@opencode/client/effect/service"
import { serviceFixture } from "../../client/test/fixture/service-fixture"
import { isolatedEnv } from "./fixture/environment"

verifyTlsCaMode("bundled")

test("resolution groups Effect-native lifecycle operations only for the managed service", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-server-resolution-"))
  const id = "server-resolution-test"
  const server = Bun.serve({
    port: 0,
    fetch() {
      return Response.json({
        version: OPENCODE_VERSION,
        pid: process.pid,
        urls: [],
        tlsCaMode: "bundled",
      })
    },
  })
  const registration = path.join(root, "state", ServiceConfig.filename())
  const layer = Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })
  const runPromise = <A, E>(effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem | Scope.Scope>) =>
    Effect.runPromise(effect.pipe(Effect.provide(layer), Effect.provide(NodeFileSystem.layer), Effect.scoped))

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(
      registration,
      JSON.stringify({
        id,
        version: OPENCODE_VERSION,
        url: server.url.toString(),
        pid: process.pid,
        password: "private",
      }),
    )
    const resolved = await runPromise(ServerConnection.resolve())

    expect(resolved.endpoint.url).toBe(server.url.toString())
    expect(resolved.service).toBeDefined()
    if (!resolved.service) throw new Error("Expected managed service capabilities")
    expect(Effect.isEffect(resolved.service.reconnect())).toBe(true)
    expect(Effect.isEffect(resolved.service.restart())).toBe(true)
    expect(await runPromise(resolved.service.reconnect())).toEqual(resolved.endpoint)

    const existing = await runPromise(ServerConnection.resolve({ autostart: false }))
    expect(existing.endpoint.url).toBe(server.url.toString())
    expect(existing.service).toBeDefined()

    const explicit = await runPromise(ServerConnection.resolve({ server: server.url.toString() }))
    expect(explicit.endpoint.url).toBe(server.url.toString())
    expect(explicit.service).toBeUndefined()
  } finally {
    await server.stop(true)
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("autostart false does not fall back to Standalone when required-policy ownership churns", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-server-churn-"))
  const layer = Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })
  const runPromise = <A, E>(effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem | Scope.Scope>) =>
    Effect.runPromise(effect.pipe(Effect.provide(layer), Effect.provide(NodeFileSystem.layer), Effect.scoped))
  const registration = path.join(root, "state", ServiceConfig.filename())

  await using fixture = await serviceFixture()
  const owners: Array<ReturnType<typeof fixture.spawn>> = []
  const infos: Info[] = []
  for (let index = 0; index < 5; index++) {
    const owner = fixture.spawn("tls-system-race-pid")
    owners.push(owner)
    infos.push(await fixture.waitForRegistration(owner.pid))
  }

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(registration, JSON.stringify(infos[0]))
    const pending = runPromise(ServerConnection.resolve({ autostart: false }))

    for (let index = 0; index < 4; index++) {
      await fixture.waitForFile(fixture.registration + `.probe-responded-${owners[index]!.pid}`)
      await fs.writeFile(registration, JSON.stringify(infos[index + 1]))
      await Bun.write(fixture.registration + `.probe-release-${owners[index]!.pid}`, "")
    }

    const error = await pending.catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(Error)
    if (!(error instanceof Error)) throw error
    expect(error.message).toBe("Could not establish a stable authenticated background service registration")
    expect(await Bun.file(registration).json()).toEqual(infos[4])
    expect(owners.every((owner) => owner.exitCode === null)).toBe(true)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("service options only require a matching version when requested", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-service-options-"))
  const layer = Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })
  const runPromise = <A, E>(effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem | Scope.Scope>) =>
    Effect.runPromise(effect.pipe(Effect.provide(layer), Effect.provide(NodeFileSystem.layer), Effect.scoped))

  try {
    expect((await runPromise(ServiceConfig.options())).version).toBeUndefined()
    expect((await runPromise(ServiceConfig.options({ checkVersion: true }))).version).toBe(OPENCODE_VERSION)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("implicit bundled managed children stay implicit while explicit selections keep their selector", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-service-origin-"))
  const layer = Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })
  const runPromise = <A, E>(
    effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem | Scope.Scope>,
    selection: { readonly mode: "bundled" | "system"; readonly origin: "default" | "explicit" } | undefined,
  ) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provideService(TlsCaSelectionRef, selection),
        Effect.provide(layer),
        Effect.provide(NodeFileSystem.layer),
        Effect.scoped,
      ),
    )

  try {
    const implicit = await runPromise(ServiceConfig.options(), { mode: "bundled", origin: "default" })
    expect(implicit.command).not.toContain("--tls-ca-mode=bundled")
    expect(implicit.command).toContain("--use-bundled-ca")

    const explicit = await runPromise(ServiceConfig.options(), { mode: "bundled", origin: "explicit" })
    expect(explicit.command).toContain("--tls-ca-mode=bundled")
    expect(explicit.command).toContain("--use-bundled-ca")
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("managed resolution enforces the verified bundled mode for implicit and explicit selection", async () => {
  await using systemFixture = await serviceFixture()
  await using bundledFixture = await serviceFixture()
  await using unknownFixture = await serviceFixture()
  await using remoteFixture = await serviceFixture()
  const systemOwner = systemFixture.spawn("tls-system")
  const bundledOwner = bundledFixture.spawn("tls-bundled")
  const unknownOwner = unknownFixture.spawn("tls-missing-system")
  const remoteOwner = remoteFixture.spawn("tls-no-auth")
  await Promise.all([
    systemFixture.waitForFile(),
    bundledFixture.waitForFile(),
    unknownFixture.waitForFile(),
    remoteFixture.waitForFile(),
  ])
  const system = await Bun.file(systemFixture.registration).json()
  const bundled = await Bun.file(bundledFixture.registration).json()
  const unknown = await Bun.file(unknownFixture.registration).json()
  const remoteInfo = await Bun.file(remoteFixture.registration).json()
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-managed-policy-"))
  const registration = path.join(root, "state", ServiceConfig.filename())
  const layer = Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })
  const runPromise = <A, E>(
    effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem | Scope.Scope>,
    selection: { readonly mode: "bundled" | "system"; readonly origin: "default" | "explicit" } | undefined,
  ) =>
    Effect.runPromise(
      effect.pipe(
        Effect.provideService(TlsCaSelectionRef, selection),
        Effect.provide(layer),
        Effect.provide(NodeFileSystem.layer),
        Effect.scoped,
      ),
    )

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })

    // An implicit default now requires bundled instead of reusing whatever the incumbent reports.
    await fs.writeFile(registration, JSON.stringify(system))
    const implicit = await runPromise(ServerConnection.resolve(), { mode: "bundled", origin: "default" }).catch(
      (error: unknown) => error,
    )
    expect(isManagedTlsPolicyError(implicit)).toBe(true)
    expect(implicit).toMatchObject({ required: "bundled", observed: "system" })
    expect(await systemFixture.policyRequests()).toBe(1)

    const explicitRefusal = await runPromise(ServerConnection.resolve(), {
      mode: "bundled",
      origin: "explicit",
    }).catch((error: unknown) => error)
    expect(isManagedTlsPolicyError(explicitRefusal)).toBe(true)
    expect(explicitRefusal).toMatchObject({ required: "bundled", observed: "system" })

    // A test-provided selection cannot override process verification evidence.
    const conflict = await runPromise(ServerConnection.resolve(), { mode: "system", origin: "explicit" }).catch(
      (error: unknown) => error,
    )
    expect(conflict).toBeInstanceOf(Error)
    expect(String(conflict)).toContain("CLI TLS CA selection does not match verified mode")

    // An observed response without usable evidence is unknown, not true absence.
    await fs.writeFile(registration, JSON.stringify(unknown))
    const unknownResult = await runPromise(ServerConnection.resolve(), undefined).catch((error: unknown) => error)
    expect(isManagedTlsPolicyError(unknownResult)).toBe(true)
    expect(unknownResult).toMatchObject({ required: "bundled", observed: "unknown" })

    await fs.writeFile(registration, JSON.stringify(bundled))
    const matchingImplicit = await runPromise(ServerConnection.resolve(), { mode: "bundled", origin: "default" })
    expect(matchingImplicit.endpoint.url).toBe(bundled.url)
    expect(matchingImplicit.requiredTlsCaMode).toBe("bundled")

    const matchingExplicit = await runPromise(ServerConnection.resolve(), {
      mode: "bundled",
      origin: "explicit",
    })
    expect(matchingExplicit.endpoint.url).toBe(bundled.url)
    expect(matchingExplicit.requiredTlsCaMode).toBe("bundled")

    // Missing selector provenance still uses the process's verified bundled mode.
    const noProvenance = await runPromise(ServerConnection.resolve(), undefined)
    expect(noProvenance.endpoint.url).toBe(bundled.url)
    expect(noProvenance.requiredTlsCaMode).toBe("bundled")

    const diagnostic = await runPromise(ServerConnection.resolve({ diagnostic: true }), {
      mode: "system",
      origin: "explicit",
    })
    expect(diagnostic.endpoint.url).toBe(bundled.url)
    expect(diagnostic.requiredTlsCaMode).toBeUndefined()

    const remote = await runPromise(ServerConnection.resolve({ server: remoteInfo.url }), {
      mode: "system",
      origin: "explicit",
    })
    expect(remote.endpoint.url).toBe(remoteInfo.url)
    expect(remote.service).toBeUndefined()
    expect(remote.requiredTlsCaMode).toBeUndefined()

    expect(systemOwner.exitCode).toBe(null)
    expect(bundledOwner.exitCode).toBe(null)
    expect(unknownOwner.exitCode).toBe(null)
    expect(remoteOwner.exitCode).toBe(null)
    expect(await Bun.file(systemFixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(bundledFixture.registration + ".signal").exists()).toBe(false)
    expect(await unknownFixture.starts()).toEqual([])
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("a genuinely verified system runtime can reuse a matching system incumbent", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-system-positive-"))
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(registration, JSON.stringify(info))
    const child = Bun.spawn(
      [
        process.execPath,
        "--use-system-ca",
        path.join(import.meta.dir, "../src/index.ts"),
        "--tls-ca-mode=system",
        "service",
        "start",
      ],
      {
        cwd: path.join(import.meta.dir, ".."),
        env: isolatedEnv(root),
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])

    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" })
    expect(stdout).toContain(info.url)
    expect(await fixture.policyRequests()).toBe(1)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await fixture.starts()).toEqual([])
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("protected managed work rejects when no verified mode exists", async () => {
  const child = Bun.spawn(
    [process.execPath, "run", path.join(import.meta.dir, "fixture/managed-tls-requirement-probe.ts")],
    {
      cwd: path.join(import.meta.dir, ".."),
      stdout: "pipe",
      stderr: "pipe",
    },
  )
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])

  expect(exitCode).not.toBe(0)
  expect(stderr).toBe("")
  expect(JSON.parse(stdout)).toMatchObject({
    ok: false,
    message: "TLS CA mode has not been verified",
  })
})

test("explicit selection does not block service status or deliberate stop", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-bundled")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-service-admin-"))
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())

  const cli = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, "run", path.join(import.meta.dir, "../src/index.ts"), ...args], {
      cwd: path.join(import.meta.dir, ".."),
      env: isolatedEnv(root),
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { stdout, stderr, exitCode }
  }

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(registration, JSON.stringify(info))

    const status = await cli("--tls-ca-mode=system", "service", "status")
    expect({ exitCode: status.exitCode, stderr: status.stderr }).toEqual({ exitCode: 0, stderr: "" })
    expect(status.stdout.trim()).toBe(info.url)
    expect(owner.exitCode).toBe(null)

    const stopping = await cli("--tls-ca-mode=system", "service", "stop")
    expect(stopping.exitCode).toBe(0)
    await owner.exited
    if (process.platform !== "win32") expect(await fixture.signal()).toBe("SIGTERM")
    expect(await Bun.file(registration).exists()).toBe(false)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test.each([
  ["explicit", ["--tls-ca-mode=bundled"]],
  ["selector-free", []],
] as const)(
  "direct managed startup (%s) refuses an opposite-mode incumbent registered at another address",
  async (_name, selector) => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("tls-system")
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-direct-incumbent-"))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const config = path.join(root, "config", ServiceConfig.filename())
    const selected = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() })
    const port = selected.port
    selected.stop(true)

    try {
      await fs.mkdir(path.dirname(registration), { recursive: true })
      await fs.mkdir(path.dirname(config), { recursive: true })
      await fs.writeFile(registration, JSON.stringify(info))
      await fs.writeFile(config, JSON.stringify({ port }))
      const child = Bun.spawn(
        [process.execPath, "run", path.join(import.meta.dir, "../src/index.ts"), ...selector, "serve", "--service"],
        {
          cwd: path.join(import.meta.dir, ".."),
          env: isolatedEnv(root),
          stdout: "pipe",
          stderr: "pipe",
        },
      )
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ])

      expect(exitCode).not.toBe(0)
      expect(stdout + stderr).toContain("Managed service requires TLS CA mode bundled but reports system")
      expect(await Bun.file(registration).json()).toEqual(info)
      expect(owner.exitCode).toBe(null)
      expect(await fixture.policyRequests()).toBe(1)
      expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  },
)

test.each([
  ["explicit", ["--tls-ca-mode=bundled"]],
  ["selector-free", []],
] as const)(
  "direct managed startup (%s) refuses a mismatched incumbent that appears during a bind race",
  async (_name, selector) => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("tls-system")
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-bind-race-"))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const config = path.join(root, "config", ServiceConfig.filename())
    const occupied = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() })

    try {
      await fs.mkdir(path.dirname(config), { recursive: true })
      await fs.writeFile(config, JSON.stringify({ port: occupied.port }))
      const child = Bun.spawn(
        [process.execPath, "run", path.join(import.meta.dir, "../src/index.ts"), ...selector, "serve", "--service"],
        {
          cwd: path.join(import.meta.dir, ".."),
          env: isolatedEnv(root),
          stdout: "pipe",
          stderr: "pipe",
        },
      )

      // Let the process pass its initial incumbent check and enter the bind-retry loop
      // before the opposite-mode registration appears.
      await Bun.sleep(1_500)
      expect(await Bun.file(registration).exists()).toBe(false)
      await fs.mkdir(path.dirname(registration), { recursive: true })
      await fs.writeFile(registration, JSON.stringify(info))

      const outcome = await Promise.race([
        child.exited.then((exitCode) => ({ exitCode })),
        Bun.sleep(8_000).then(() => ({ timeout: true as const })),
      ])
      if ("timeout" in outcome) {
        child.kill("SIGKILL")
        throw new Error("Direct bind-race policy refusal did not escape within 8 seconds")
      }
      const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
      expect(outcome.exitCode).not.toBe(0)
      expect(stdout + stderr).toContain("Managed service requires TLS CA mode bundled but reports system")
      expect(await Bun.file(registration).json()).toEqual(info)
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    } finally {
      occupied.stop(true)
      await fs.rm(root, { recursive: true, force: true })
    }
  },
)

test("canonical server.info is diagnostic while other API operations retain the managed requirement", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-api-diagnostic-"))
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())

  const cli = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, "run", path.join(import.meta.dir, "../src/index.ts"), ...args], {
      cwd: path.join(import.meta.dir, ".."),
      env: isolatedEnv(root),
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { stdout, stderr, exitCode }
  }

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(registration, JSON.stringify(info))

    const named = await cli("--tls-ca-mode=bundled", "api", "server.info")
    expect(named.exitCode).toBe(0)
    expect(JSON.parse(named.stdout)).toMatchObject({ pid: owner.pid, tlsCaMode: "system" })

    const raw = await cli("--tls-ca-mode=bundled", "api", "GET", "/api/info")
    expect(raw.exitCode).toBe(0)
    expect(JSON.parse(raw.stdout)).toMatchObject({ pid: owner.pid, tlsCaMode: "system" })

    const before = await fixture.policyRequests()
    const work = await cli("--tls-ca-mode=bundled", "api", "GET", "/api/config")
    expect(work.exitCode).not.toBe(0)
    expect(work.stderr).toContain("Managed service requires TLS CA mode bundled but reports system")
    expect(await fixture.policyRequests()).toBe(before + 1)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(registration).json()).toEqual(info)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test("global --server and --standalone flags parse in any position for server-connecting commands and reject on local-only commands", async () => {
  const captured: Array<{
    readonly path: string
    readonly server: string | undefined
    readonly standalone: boolean
  }> = []

  function bindTree(
    node: Spec.Any,
    prefix: ReadonlyArray<string> = [],
  ): Command.Command<string, unknown, unknown, unknown, never> {
    const currentPath = [...prefix, node.name].join(" ")
    const withHandler = node.spec.pipe(
      Command.withHandler((input: Record<string, unknown>) =>
        Effect.gen(function* () {
          const serverFlag = yield* Effect.serviceOption(Server).pipe(Effect.map(Option.flatten))
          const standaloneFlag = yield* Effect.serviceOption(Standalone)
          const inputServer = Option.isOption(input.server)
            ? Option.getOrUndefined(input.server as Option.Option<string>)
            : undefined
          const inputStandalone = typeof input.standalone === "boolean" ? input.standalone : undefined
          captured.push({
            path: currentPath,
            server: inputServer ?? Option.getOrUndefined(serverFlag),
            standalone: inputStandalone ?? Option.getOrElse(standaloneFlag, () => false),
          })
        }),
      ),
    ) as Command.Command<string, unknown, unknown, unknown, never>
    const children = Object.values(node.commands)
    if (children.length === 0) return withHandler
    return withHandler.pipe(
      Command.withSubcommands(children.map((child) => bindTree(child, [...prefix, node.name]))),
    ) as Command.Command<string, unknown, unknown, unknown, never>
  }

  const silentConsole: Console.Console = Object.assign(Object.create(console), {
    log: () => {},
    error: () => {},
  })

  const runArgs = (args: ReadonlyArray<string>) =>
    Effect.runPromise(
      Command.runWith(bindTree(Commands).pipe(Command.withGlobalFlags([PrintLogs])), {
        version: OPENCODE_VERSION,
        renderErrors: false,
      })(args).pipe(Effect.provideService(Console.Console, silentConsole), Effect.provide(NodeServices.layer)),
    )

  const url = "http://127.0.0.1:43210"
  const serverCases: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
    [["--server", url, "session", "list"], "opencode session list"],
    [["session", "--server", url, "list"], "opencode session list"],
    [["session", "list", "--server", url], "opencode session list"],
    [["session", "--server", url, "delete", "ses_123"], "opencode session delete"],
    [["--server", url, "plugin", "list"], "opencode plugin list"],
    [["plugin", "--server", url, "list"], "opencode plugin list"],
    [["plugin", "list", "--server", url], "opencode plugin list"],
    [["plugin", "--server", url, "check"], "opencode plugin check"],
    [["plugin", "--server", url, "update"], "opencode plugin update"],
    [["--server", url, "mcp", "list"], "opencode mcp list"],
    [["mcp", "--server", url, "list"], "opencode mcp list"],
    [["mcp", "list", "--server", url], "opencode mcp list"],
    [["mcp", "--server", url, "auth", "linear"], "opencode mcp auth"],
    [["mcp", "--server", url, "logout", "linear"], "opencode mcp logout"],
    [["auth", "--server", url, "list"], "opencode auth list"],
    [["debug", "--server", url, "config"], "opencode debug config"],
    [["debug", "--server", url, "agents"], "opencode debug agents"],
    [["debug", "--server", url, "heap-dump"], "opencode debug heap-dump"],
    [["--server", url, "models"], "opencode models"],
    [["models", "--server", url], "opencode models"],
    [["--server", url, "run", "hello"], "opencode run"],
    [["run", "hello", "--server", url], "opencode run"],
  ]

  for (const [args, expectedPath] of serverCases) {
    captured.length = 0
    await runArgs(args)
    expect(captured).toEqual([{ path: expectedPath, server: url, standalone: false }])
  }

  captured.length = 0
  await runArgs(["session", "--standalone", "list"])
  expect(captured).toEqual([{ path: "opencode session list", server: undefined, standalone: true }])

  const inferred = [
    ["example.com", "https://example.com"],
    ["example.com:8443/base", "https://example.com:8443/base"],
    ["localhost:4096", "http://localhost:4096"],
    ["127.0.0.1:4096", "http://127.0.0.1:4096"],
    ["[::1]:4096", "http://[::1]:4096"],
    ["http://example.com", "http://example.com"],
  ]
  for (const [server, expected] of inferred) {
    captured.length = 0
    await runArgs(["--server", server, "session", "list"])
    expect(captured).toEqual([{ path: "opencode session list", server: expected, standalone: false }])
  }

  for (const server of ["ftp://example.com", "exa mple.com"]) {
    captured.length = 0
    await expect(runArgs(["--server", server, "session", "list"])).rejects.toMatchObject({
      errors: [
        {
          message: `Invalid value for flag --server: "${server}". Expected an http(s) server URL or a host such as example.com`,
        },
      ],
    })
    expect(captured).toEqual([])
  }

  await expect(runArgs(["plugin", "add", "some-plugin", "--server", url])).rejects.toThrow()
  await expect(runArgs(["plugin", "remove", "some-plugin", "--server", url])).rejects.toThrow()
  await expect(runArgs(["mcp", "add", "my-mcp", "--url", "https://example.com/mcp", "--server", url])).rejects.toThrow()
  await expect(runArgs(["serve", "--server", url])).rejects.toThrow()
  await expect(runArgs(["--server", url, "serve"])).rejects.toThrow()
  await expect(runArgs(["service", "status", "--server", url])).rejects.toThrow()
  await expect(runArgs(["service", "--server", url, "start"])).rejects.toThrow()
})

test("local config commands do not start or require a server", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-local-config-cmd-"))
  try {
    const env = isolatedEnv(root)
    const child = Bun.spawn(
      [
        process.execPath,
        "run",
        path.join(import.meta.dir, "../src/index.ts"),
        "mcp",
        "add",
        "demo",
        "--global",
        "--url",
        "https://example.com/mcp",
      ],
      {
        cwd: path.join(import.meta.dir, ".."),
        env,
        stdout: "pipe",
        stderr: "pipe",
      },
    )
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" })
    expect(stdout).toContain('MCP server "demo" added')
    const config = await Bun.file(path.join(root, "config", "opencode.json")).json()
    expect(config).toMatchObject({
      mcp: {
        servers: {
          demo: { type: "remote", url: "https://example.com/mcp" },
        },
      },
    })
    expect(await Bun.file(path.join(root, "state", "opencode", ServiceConfig.filename())).exists()).toBe(false)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})
