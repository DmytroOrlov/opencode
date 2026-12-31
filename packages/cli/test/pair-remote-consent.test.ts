import { NodeFileSystem } from "@effect/platform-node"
import { isManagedTlsPolicyError, Service } from "@opencode/client/effect/service"
import { Global } from "@opencode/util/global"
import { verifyTlsCaMode } from "@opencode/util/tls-ca"
import { afterEach, beforeEach, expect, test } from "bun:test"
import { Effect, FileSystem } from "effect"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { remoteConsent, type RemoteConsentPrompt } from "../src/commands/handlers/pair"
import { ServiceConfig } from "../src/services/service-config"
import { serviceFixture } from "../../client/test/fixture/service-fixture"
import { isolatedEnv } from "./fixture/environment"
import { renderHelp } from "./fixture/help"

verifyTlsCaMode("bundled")

let root = ""
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "opencode-pair-remote-consent-"))
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
  process.exitCode = 0
})

const run = <A, E>(effect: Effect.Effect<A, E, Global.Service | FileSystem.FileSystem>) =>
  Effect.runPromise(
    effect.pipe(
      Effect.provide(Global.layerWith({ config: path.join(root, "config"), state: path.join(root, "state") })),
      Effect.provide(NodeFileSystem.layer),
    ),
  )

// Records whether the user was asked so tests can assert the prompt was skipped.
function terminal(input: { readonly interactive: boolean; readonly answer?: boolean | symbol }) {
  const asked: true[] = []
  const prompt: RemoteConsentPrompt = {
    interactive: () => input.interactive,
    confirm: async () => {
      asked.push(true)
      return input.answer ?? false
    },
  }
  return { prompt, asked }
}

const consent = (yes: boolean, prompt: RemoteConsentPrompt) =>
  run(ServiceConfig.read().pipe(Effect.flatMap((config) => remoteConsent(config, { yes }, prompt))))

test("first enable asks before remote access is enabled and remembers acceptance", async () => {
  const accepting = terminal({ interactive: true, answer: true })
  expect(await consent(false, accepting.prompt)).toBe(true)
  expect(accepting.asked).toHaveLength(1)
  expect(await run(ServiceConfig.read())).toEqual({ remoteAccepted: true })

  const again = terminal({ interactive: true, answer: false })
  expect(await consent(false, again.prompt)).toBe(true)
  expect(again.asked).toHaveLength(0)
})

test("declining enables nothing and asks again next time", async () => {
  const declining = terminal({ interactive: true, answer: false })
  expect(await consent(false, declining.prompt)).toBe(false)
  expect(declining.asked).toHaveLength(1)
  expect(await run(ServiceConfig.read())).toEqual({})

  const cancelling = terminal({ interactive: true, answer: Symbol("clack:cancel") })
  expect(await consent(false, cancelling.prompt)).toBe(false)
  expect(await run(ServiceConfig.read())).toEqual({})
})

test("already enabled or previously enabled remote access does not ask", async () => {
  await run(ServiceConfig.remote())
  const enabled = terminal({ interactive: false })
  expect(await consent(false, enabled.prompt)).toBe(true)
  expect(enabled.asked).toHaveLength(0)

  // Turning remote access off forgets the address but not that it was enabled.
  await run(ServiceConfig.set("remote", "false"))
  expect(await run(ServiceConfig.read())).toEqual({ remoteAccepted: true })
  const disabled = terminal({ interactive: false })
  expect(await consent(false, disabled.prompt)).toBe(true)
  expect(disabled.asked).toHaveLength(0)
})

test("without a terminal, first enable fails unless --yes accepts", async () => {
  const headless = terminal({ interactive: false })
  expect(await consent(false, headless.prompt)).toBe(false)
  expect(process.exitCode).toBe(1)
  expect(headless.asked).toHaveLength(0)
  expect(await run(ServiceConfig.read())).toEqual({})

  expect(await consent(true, headless.prompt)).toBe(true)
  expect(headless.asked).toHaveLength(0)
  expect(await run(ServiceConfig.read())).toEqual({ remoteAccepted: true })
})

test("first-time remote pairing refuses a policy mismatch before stopping or configuring the owner", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())
  await fs.mkdir(path.dirname(registration), { recursive: true })
  await fs.writeFile(registration, JSON.stringify(info))

  const child = Bun.spawn(
    [
      process.execPath,
      "run",
      path.join(import.meta.dir, "../src/index.ts"),
      "--tls-ca-mode=bundled",
      "pair",
      "--remote",
      "--yes",
    ],
    {
      cwd: path.join(import.meta.dir, ".."),
      env: isolatedEnv(root),
      stdin: "ignore",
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
  expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  expect(await fixture.starts()).toEqual([])
  if (await Bun.file(config).exists()) {
    const saved = await Bun.file(config).json()
    expect(saved.remote).toBeUndefined()
  }
})

test("pairing binds its post-tunnel stop to a freshly checked owner", async () => {
  await using fixture = await serviceFixture()
  const first = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const firstInfo = await Bun.file(fixture.registration).json()
  const second = fixture.spawn("tls-bundled")
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())
  await fs.mkdir(path.dirname(registration), { recursive: true })
  await fs.writeFile(registration, JSON.stringify(firstInfo))

  try {
    const initial = await run(Service.discover({ file: registration, requiredTlsCaMode: "system", version: undefined }))
    expect(initial?.url).toBe(firstInfo.url)
    expect(first.exitCode).toBe(null)
    expect(await fixture.policyRequests()).toBe(1)

    const error = await run(
      ServiceConfig.remoteForPairing({ file: registration, requiredTlsCaMode: "system" }, () =>
        Effect.promise(async () => {
          await fixture.waitForRegistration(second.pid)
          await fs.copyFile(fixture.registration, registration)
        }),
      ),
    ).catch((cause: unknown) => cause)

    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(error).toMatchObject({ required: "system", observed: "bundled" })
    expect(await fixture.policyRequests()).toBe(2)
    expect(first.exitCode).toBe(null)
    expect(second.exitCode).toBe(null)
    expect(await Bun.file(registration).json()).toEqual(await Bun.file(fixture.registration).json())
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(await Bun.file(config).exists()).toBe(false)
  } finally {
    // Leave the fixture with one owned process for the matching positive control.
    second.kill("SIGTERM")
    await second.exited
  }
})

test("pairing does not commit remote configuration when the checked owner is unobserved", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawnCounted("hanging")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())
  await fs.mkdir(path.dirname(registration), { recursive: true })
  await fs.writeFile(registration, JSON.stringify(info))

  const error = await run(
    ServiceConfig.remoteForPairing({ file: registration, requiredTlsCaMode: "system" }, () => Effect.void),
  ).catch((cause: unknown) => cause)

  expect(error).toBeInstanceOf(Error)
  expect(isManagedTlsPolicyError(error)).toBe(false)
  if (!(error instanceof Error)) throw error
  expect(error.message).toContain("Could not verify the registered background service")
  expect(await fixture.policyRequests()).toBe(1)
  expect(await Bun.file(fixture.registration + ".requests").text()).toBe(`${owner.pid}\n`)
  expect(owner.exitCode).toBe(null)
  expect(await Bun.file(registration).json()).toEqual(info)
  expect(await fixture.ptyRequests()).toEqual([])
  expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  expect(await Bun.file(config).exists()).toBe(false)
})

test("exhausted checked-stop ownership rechecks do not report success", async () => {
  await using fixture = await serviceFixture()
  const owners: Bun.Subprocess[] = []
  for (let i = 0; i < 3; i++) {
    const owner = fixture.spawn("tls-system")
    owners.push(owner)
    await fixture.waitForRegistration(owner.pid)
  }
  const registration = path.join(root, "state", "opencode", "race-registration.json")
  let infos: Array<{
    id: string
    version: string
    url: string
    pid: number
    password: string
  }> = []
  let index = 0
  let requests = 0
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const owner = infos[index]
      if (owner === undefined) return new Response(null, { status: 500 })
      if (request.headers.get("authorization") !== "Basic " + btoa("opencode:private"))
        return new Response(null, { status: 401 })
      requests++
      index++
      const next = infos[index]
      if (next !== undefined) await fs.writeFile(registration, JSON.stringify(next))
      return Response.json({
        version: owner.version,
        pid: owner.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: root },
        tlsCaMode: "system",
      })
    },
  })
  infos = owners.map(({ pid }) => ({
    id: `race-${pid}`,
    version: "test",
    url: server.url.toString(),
    pid,
    password: "private",
  }))

  try {
    await fs.mkdir(path.dirname(registration), { recursive: true })
    await fs.writeFile(registration, JSON.stringify(infos[0]))
    const error = await run(Service.stopChecked({ file: registration, requiredTlsCaMode: "system" })).catch(
      (cause: unknown) => cause,
    )

    expect(error).toBeInstanceOf(Error)
    expect(isManagedTlsPolicyError(error)).toBe(false)
    if (!(error instanceof Error)) throw error
    expect(error.message).toContain("Could not verify the registered background service")
    expect(requests).toBe(2)
    expect(await Bun.file(registration).json()).toEqual(infos[2])
    expect(owners.every((owner) => owner.exitCode === null)).toBe(true)
    expect(await fixture.signal()).toBeUndefined()
  } finally {
    server.stop(true)
  }
})

test("pairing does not commit remote configuration after termination skips a changed owner", async () => {
  await using fixture = await serviceFixture()
  const first = fixture.spawn("tls-system")
  const firstInfo = await fixture.waitForRegistration(first.pid)
  const second = fixture.spawn("tls-bundled")
  const secondInfo = await fixture.waitForRegistration(second.pid)
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())
  const sidecar = registration + ".pty-handoff"
  await fs.mkdir(path.dirname(registration), { recursive: true })
  await fs.writeFile(registration, JSON.stringify(firstInfo))
  await fs.writeFile(sidecar, "{}")

  let reads = 0
  let cleared = false
  const error = await run(
    Effect.gen(function* () {
      const filesystem = yield* FileSystem.FileSystem
      const intercepted: typeof filesystem = {
        ...filesystem,
        readFileString: (...args) =>
          Effect.gen(function* () {
            // stopChecked reads, probes and rechecks A; terminate reads once more after PTY clear.
            if (args[0] === registration && ++reads === 3) {
              cleared = !(yield* filesystem.exists(sidecar))
              yield* filesystem.writeFileString(registration, JSON.stringify(secondInfo))
            }
            return yield* filesystem.readFileString(...args)
          }),
      }
      return yield* ServiceConfig.remoteForPairing(
        { file: registration, requiredTlsCaMode: "system" },
        () => Effect.void,
      ).pipe(Effect.provideService(FileSystem.FileSystem, intercepted))
    }),
  ).catch((cause: unknown) => cause)

  expect(reads).toBe(3)
  expect(cleared).toBe(true)
  expect(await fixture.policyRequests()).toBe(1)
  expect(first.exitCode).toBe(null)
  expect(second.exitCode).toBe(null)
  expect(await Bun.file(registration).json()).toEqual(secondInfo)
  expect(await fixture.ptyRequests()).toEqual([])
  expect(await fixture.signal()).toBeUndefined()
  if (await Bun.file(config).exists()) throw new Error("F4.2: skipped termination committed remote configuration")
  expect(error).toBeInstanceOf(Error)
  expect(isManagedTlsPolicyError(error)).toBe(false)
  if (!(error instanceof Error)) throw error
  expect(error.message).toContain("Could not verify the registered background service")
})

test("pairing stops a matching owner after the tunnel prerequisite", async () => {
  await using fixture = await serviceFixture()
  const first = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const firstInfo = await Bun.file(fixture.registration).json()
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())
  await fs.mkdir(path.dirname(registration), { recursive: true })
  await fs.writeFile(registration, JSON.stringify(firstInfo))

  await run(ServiceConfig.remoteForPairing({ file: registration, requiredTlsCaMode: "system" }, () => Effect.void))
  await first.exited
  expect(await fixture.signal()).toBe(process.platform === "win32" ? undefined : "SIGTERM")
  expect((await Bun.file(config).json()).remote).toBeDefined()
})

test("pairing checked stop treats genuine absence as a successful no-stop", async () => {
  const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
  const config = path.join(root, "config", ServiceConfig.filename())

  await run(ServiceConfig.remoteForPairing({ file: registration, requiredTlsCaMode: "system" }, () => Effect.void))

  expect(await Bun.file(registration).exists()).toBe(false)
  expect((await Bun.file(config).json()).remote).toBeDefined()
})

test("pair --remote without a terminal fails before enabling anything, and help documents --yes", async () => {
  const cli = async (args: string[]) => {
    const child = Bun.spawn([process.execPath, "run", path.join(import.meta.dir, "../src/index.ts"), ...args], {
      env: isolatedEnv(root),
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { output: stdout + stderr, exitCode }
  }
  const [pair, help] = await Promise.all([cli(["pair", "--remote"]), renderHelp(["pair", "--help"])])

  expect(pair.exitCode).toBe(1)
  expect(pair.output).toBe(
    [
      "This will expose your OpenCode server to the internet.",
      "Traffic is end-to-end encrypted, and access requires your server password.",
      "To pair locally instead, run `opencode pair` without the --remote flag.",
      "Run interactively or pass --yes to continue.",
      "",
    ].join(os.EOL),
  )
  expect(await Array.fromAsync(new Bun.Glob("**/service*.json").scan({ cwd: root, dot: true }))).toEqual([])
  expect(help.exitCode).toBe(0)
  expect(help.stdout).toContain("--yes")
})
