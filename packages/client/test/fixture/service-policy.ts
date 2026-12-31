import { expect, test } from "bun:test"
import { mkdir, stat } from "node:fs/promises"
import type { DiscoverOptions, EnsureOptions } from "../../src/service"
import { isManagedTlsPolicyError } from "../../src/service"
import { serviceFixture } from "./service-fixture"
import { runOwnerAbsenceMatrix } from "./service-owner-absence"
import { accelerate } from "./service-timing"

export type Client = {
  readonly name: string
  readonly ensure: (options: EnsureOptions) => Promise<{ readonly url: string }>
  readonly discover: (options: DiscoverOptions) => Promise<{ readonly url: string } | undefined>
}

// Keep the longer two-contender checks independent of the upstream
// 50 ms spawn and 500 ms deadline scenarios.
export function forPolicy<A extends object, B>(fn: (options?: A) => B) {
  const run = accelerate(fn)
  return (options: A) => run(options, { promiseTimeout: 3_000 })
}

export function checkManagedService(client: Client) {
  runRegistrationMatrix(client)
  runPolicyMatrix(client)
  runOwnerAbsenceMatrix(client)
  runContenders(client)
}

// Even an answering service that echoes the registered PID and TLS mode needs a valid owner.
function runRegistrationMatrix(client: Client) {
  test(`${client.name} managed registration with a corrupt reread never authorizes work`, async () => {
    await using fixture = await serviceFixture()
    const file = fixture.registration
    const starts: string[] = []
    let probes = 0
    using server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      async fetch(request) {
        if (request.headers.get("authorization") === "Basic " + btoa("opencode:fixture")) probes++
        await Bun.write(file, "{")
        return Response.json({ version: "test", pid: process.pid, tlsCaMode: "bundled" })
      },
    })
    const options = { file, version: "test", requiredTlsCaMode: "bundled" as const }
    for (const check of [
      () => client.discover(options),
      () => client.ensure({ ...options, command: fixture.command("record-start"), onStart: (reason) => starts.push(reason) }),
    ]) {
      await Bun.write(file, JSON.stringify({ url: server.url.origin, pid: process.pid, password: "fixture" }))
      const error = await check().catch((cause: unknown) => cause)
      expect(isManagedTlsPolicyError(error)).toBe(true)
      expect(await Bun.file(file).text()).toBe("{")
    }
    expect(probes).toBe(2)
    expect(starts).toEqual([])
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(file + ".started").exists()).toBe(false)
  })

  for (const [name, pid, password] of [
    ["healthy", process.pid, "fixture"],
    ["empty password", process.pid, ""],
    ["non-string password", process.pid, false],
    ["null password", process.pid, null],
    ["zero PID", 0, "fixture"],
    ["oversized PID", 2 ** 31, "fixture"],
    ["corrupt JSON", process.pid, "fixture"],
    ["unreadable record", process.pid, "fixture"],
  ] as const) {
    test(`${client.name} managed registration with ${name}`, async () => {
      await using fixture = await serviceFixture()
      const requests: Array<string | null> = []
      const starts: string[] = []
      using server = Bun.serve({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request) {
          requests.push(request.headers.get("authorization"))
          return Response.json({ version: "test", pid, tlsCaMode: "bundled" })
        },
      })
      const url = server.url.origin
      const file = fixture.registration
      const text = name === "corrupt JSON" ? "{" : JSON.stringify({ url, version: "test", pid, password })
      if (name === "unreadable record") await mkdir(file)
      else await Bun.write(file, text)
      const options = { file, version: "test", requiredTlsCaMode: "bundled" as const }
      const discover = () => client.discover(options)
      const ensure = () =>
        client.ensure({ ...options, command: fixture.command("record-start"), onStart: (reason) => starts.push(reason) })
      if (name === "healthy") {
        expect(await discover()).toMatchObject({ url })
        expect(await ensure()).toMatchObject({ url })
        const auth = "Basic " + btoa("opencode:fixture")
        expect(requests).toEqual([auth, auth])
      } else {
        for (const check of [discover, ensure]) {
          const error = await check().catch((cause: unknown) => cause)
          expect(isManagedTlsPolicyError(error)).toBe(true)
          expect(error).toMatchObject({ required: "bundled", observed: "unknown" })
        }
        expect(requests).toEqual([])
      }
      expect(starts).toEqual([])
      if (name === "unreadable record") expect((await stat(file)).isDirectory()).toBe(true)
      else expect(await Bun.file(file).text()).toBe(text)
      expect(await fixture.ptyRequests()).toEqual([])
      expect(await Bun.file(file + ".started").exists()).toBe(false)
    })
  }
}

function runPolicyMatrix(client: Client) {
  const rejection = (
    mode: string,
    observed: "bundled" | "system" | "unknown",
    required: "bundled" | "system" = "system",
  ) =>
    test(`${client.name} refuses ${mode} with ${required} required`, async () => {
      await using fixture = await serviceFixture()
      const owner = fixture.spawn(mode)
      await fixture.waitForFile()
      const before = await Bun.file(fixture.registration).json()
      const starts: string[] = []
      const error = await client
        .ensure({
          file: fixture.registration,
          version: "test",
          requiredTlsCaMode: required,
          command: fixture.command("record-start"),
          onStart: (reason) => starts.push(reason),
        })
        .catch((cause: unknown) => cause)

      expect(isManagedTlsPolicyError(error)).toBe(true)
      expect(error).toMatchObject({
        code: "MANAGED_TLS_CA_MODE_MISMATCH",
        required,
        observed,
      })
      if (!(error instanceof Error)) throw error
      expect(error.message).toContain(`requires TLS CA mode ${required}`)
      expect(error.message).not.toContain("127.0.0.1")
      expect(error.message).not.toContain("http://")

      expect(await fixture.policyRequests()).toBe(1)
      expect(await fixture.redirectTargetRequests()).toBe(0)
      expect(await Bun.file(fixture.registration).json()).toEqual(before)
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(fixture.registration + ".handoff-request").exists()).toBe(false)
      expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
      expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
      expect(starts).toEqual([])
    })

  rejection("tls-bundled", "bundled", "system")
  rejection("tls-system", "system", "bundled")
  rejection("tls-missing-system", "unknown")
  rejection("tls-unsupported-system", "unknown")
  rejection("tls-no-auth", "unknown")
  rejection("tls-unauthorized-system", "unknown")
  rejection("tls-forbidden-system", "unknown")
  rejection("tls-malformed-system", "unknown")
  rejection("tls-wrong-pid-system", "unknown")
  rejection("tls-wrong-version-system", "unknown")
  rejection("tls-unsupported-status-system", "unknown")
  rejection("tls-body-fail-system", "unknown")
  rejection("tls-body-hang-system", "unknown")

  test(`${client.name} does not follow a redirect to obtain policy evidence`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("tls-redirect-system")
    await fixture.waitForFile()
    const error = await client
      .ensure({
        file: fixture.registration,
        version: "test",
        requiredTlsCaMode: "system",
        command: fixture.command("record-start"),
      })
      .catch((cause: unknown) => cause)

    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(error).toMatchObject({ required: "system", observed: "unknown" })
    expect(await fixture.policyRequests()).toBe(1)
    expect(await fixture.redirectTargetRequests()).toBe(0)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  })

  test(`${client.name} classifies a legacy health response as unusable policy evidence`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawnCounted("protocol")
    await fixture.waitForFile()
    await Bun.write(fixture.registration + ".missing-health", "")
    const error = await client
      .ensure({
        file: fixture.registration,
        version: "test",
        requiredTlsCaMode: "system",
        command: fixture.command("record-start"),
      })
      .catch((cause: unknown) => cause)

    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(error).toMatchObject({ required: "system", observed: "unknown" })
    expect(await fixture.policyRequests()).toBeGreaterThanOrEqual(1)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".handoff-request").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
  })

  test(`${client.name} refuses an opposite-mode incumbent that appears during contender startup`, async () => {
    await using fixture = await serviceFixture()
    const starts: string[] = []
    const pending = client
      .ensure({
        file: fixture.registration,
        version: "test",
        requiredTlsCaMode: "system",
        command: fixture.command("controlled"),
        onStart: (reason) => starts.push(reason),
      })
      .catch((cause: unknown) => cause)

    await fixture.waitForStarts(1)
    const incumbent = fixture.spawn("tls-bundled")
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    const error = await pending

    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(error).toMatchObject({ required: "system", observed: "bundled" })
    expect(starts).toEqual(["missing"])
    expect(await Bun.file(fixture.registration).json()).toEqual(info)
    expect(incumbent.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  })

  test(`${client.name} keeps a true no-response owner in the absence lane`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawnCounted("hanging")
    await fixture.waitForFile()
    const endpoint = await client.discover({
      file: fixture.registration,
      requiredTlsCaMode: "system",
    })

    expect(endpoint).toBeUndefined()
    expect(await fixture.policyRequests()).toBe(1)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  })

  test(`${client.name} reuses both matching modes`, async () => {
    for (const [mode, required] of [
      ["tls-bundled", "bundled"],
      ["tls-system", "system"],
    ] as const) {
      await using fixture = await serviceFixture()
      const owner = fixture.spawn(mode)
      await fixture.waitForFile()
      const starts: string[] = []
      const endpoint = await client.ensure({
        file: fixture.registration,
        version: "test",
        requiredTlsCaMode: required,
        command: fixture.command("record-start"),
        onStart: (reason) => starts.push(reason),
      })

      expect(endpoint.url).toBe((await Bun.file(fixture.registration).json()).url)
      expect(starts).toEqual([])
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    }
  })

  test(`${client.name} preserves no-requirement parity for recognized responses`, async () => {
    for (const mode of ["tls-bundled", "tls-missing-system"]) {
      await using fixture = await serviceFixture()
      const owner = fixture.spawn(mode)
      await fixture.waitForFile()
      const endpoint = await client.ensure({
        file: fixture.registration,
        version: "test",
        command: fixture.command("record-start"),
      })

      expect(endpoint.url).toBe((await Bun.file(fixture.registration).json()).url)
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    }
  })

  test(`${client.name} projects 200, 500 and 503 lifecycle evidence distinctly`, async () => {
    for (const [mode, state] of [
      ["tls-system", "ready"],
      ["tls-failed-system", "failed"],
      ["tls-starting-system", "waiting"],
    ] as const) {
      await using fixture = await serviceFixture()
      const owner = fixture.spawn(mode)
      await fixture.waitForFile()
      const endpoint = await client.discover({ file: fixture.registration, requiredTlsCaMode: "system" })
      expect(endpoint === undefined).toBe(state !== "ready")
      expect(owner.exitCode).toBe(null)
    }
  })
}

function runContenders(client: Client) {
  test(`${client.name} reports both exits before the 3 s deadline without recruiting replacements`, async () => {
    await using fixture = await serviceFixture()
    const started = Date.now()
    const pending = client.ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }).catch(
      (error: unknown) => error,
    )
    const [first, second] = await fixture.waitForStarts(2)
    await fixture.release(first, "fail")
    // Let discovery observe the exit across two accelerated spawn windows before the survivor exits.
    await Bun.sleep(450)
    await fixture.release(second, "fail")
    const error = await pending

    expect(Date.now() - started).toBeLessThan(3_000)
    expect(error).toBeInstanceOf(Error)
    if (!(error instanceof Error)) throw error
    expect(error.message).toContain("Server process exited with code 23")
    expect(error.message).toContain("storage initialization denied")
    expect(await fixture.starts()).toHaveLength(2)
  })

  test(`${client.name} retains a contender failure until the 3 s deadline while its survivor stalls`, async () => {
    await using fixture = await serviceFixture()
    const started = Date.now()
    const pending = client.ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }).catch(
      (error: unknown) => error,
    )
    const [first, second] = await fixture.waitForStarts(2)
    await fixture.release(first, "fail")
    const error = await pending

    expect(Date.now() - started).toBeGreaterThanOrEqual(3_000)
    expect(error).toBeInstanceOf(Error)
    if (!(error instanceof Error)) throw error
    expect(error.message).toContain("Server process exited with code 23")
    expect(error.message).toContain("storage initialization denied")
    expect(await fixture.starts()).toHaveLength(2)
    expect(() => process.kill(second, 0)).not.toThrow()
  })

  test(`${client.name} accepts a delayed survivor without recruiting replacements`, async () => {
    await using fixture = await serviceFixture()
    const pending = client.ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") })
    const [first, second] = await fixture.waitForStarts(2)
    await fixture.release(first, "fail")
    await Bun.sleep(450)
    await fixture.release(second, "ready")
    const endpoint = await pending

    expect((await client.discover({ file: fixture.registration, version: "test" }))?.url).toBe(endpoint.url)
    expect((await Bun.file(fixture.registration).json()).pid).toBe(second)
    expect(await fixture.starts()).toHaveLength(2)
  })
}
