import { expect, test } from "bun:test"
import type { DiscoverOptions, EnsureOptions } from "../../src/service"
import { isManagedTlsPolicyError } from "../../src/service"
import { serviceFixture } from "./service-fixture"

type Client = {
  readonly name: string
  readonly ensure: (options: EnsureOptions) => Promise<{ readonly url: string }>
  readonly discover: (options: DiscoverOptions) => Promise<{ readonly url: string } | undefined>
}

export function runPolicyMatrix(client: Client) {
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
    const owner = fixture.spawn("protocol")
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
    const owner = fixture.spawn("hanging")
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
