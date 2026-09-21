import { NodeFileSystem } from "@effect/platform-node"
import { expect, test } from "bun:test"
import { Effect, FileSystem } from "effect"
import { writeFile } from "node:fs/promises"
import { Service, isManagedTlsPolicyError, type EnsureReason } from "../src/effect/service"
import {
  catchesSigterm,
  expectNotListening,
  serviceFixture,
  stopSignal,
  stoppedExitCode,
} from "./fixture/service-fixture"
import { runPolicyMatrix } from "./fixture/service-policy"
import { runOwnerAbsenceMatrix } from "./fixture/service-owner-absence"
import { accelerate } from "./fixture/service-timing"

const ensure = accelerate(Service.ensure)
const stop = accelerate(Service.stop)
const discover = accelerate(Service.discover)

runPolicyMatrix({
  name: "Effect",
  ensure: (options) => run(ensure(options)),
  discover: (options) => run(discover(options)),
})

runOwnerAbsenceMatrix({
  name: "Effect",
  ensure: (options) => run(ensure(options)),
  discover: (options) => run(discover(options)),
})

test("incumbent evaluates the registered owner at its actual address before expected-address eligibility", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()

  expect(
    await run(
      Service.incumbent({
        file: fixture.registration,
        url: "http://127.0.0.1:1",
        version: "test",
        requiredTlsCaMode: "system",
      }),
    ),
  ).toBeUndefined()
  expect(owner.exitCode).toBe(null)

  const error = await run(
    Service.incumbent({
      file: fixture.registration,
      url: "http://127.0.0.1:1",
      version: "test",
      requiredTlsCaMode: "bundled",
    }),
  ).catch((cause: unknown) => cause)
  expect(isManagedTlsPolicyError(error)).toBe(true)
  expect(error).toMatchObject({ required: "bundled", observed: "system" })
  expect(owner.exitCode).toBe(null)
  expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
})

test("incumbent requires independent policy evidence at a different expected address", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  let requests = 0
  let authorized = 0
  let redirectTargets = 0
  let mode: "bundled" | "system" | undefined = "system"
  let pid = owner.pid
  let redirect = false
  let legacy404 = false
  const expected = Bun.serve({
    port: 0,
    fetch(request) {
      const pathname = new URL(request.url).pathname
      if (pathname === "/redirect-target") {
        redirectTargets++
        return Response.json({
          version: "test",
          pid,
          urls: [new URL(request.url).origin],
          paths: { tmp: "/tmp/opencode" },
          tlsCaMode: mode,
        })
      }
      requests++
      if (request.headers.get("authorization") !== "Basic " + btoa("opencode:private"))
        return new Response(null, { status: 401 })
      authorized++
      if (legacy404) return new Response(null, { status: 404 })
      if (redirect) return new Response(null, { status: 302, headers: { location: "/redirect-target" } })
      return Response.json({
        version: "test",
        pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
        ...(mode === undefined ? {} : { tlsCaMode: mode }),
      })
    },
  })

  const incumbent = (requiredTlsCaMode: "bundled" | "system") =>
    run(
      Service.incumbent({
        file: fixture.registration,
        url: expected.url.toString(),
        version: "test",
        requiredTlsCaMode,
      }),
    )

  try {
    expect(await incumbent("system")).toMatchObject({ endpoint: { url: expected.url.toString() }, state: "ready" })
    expect(requests).toBe(1)
    expect(authorized).toBe(1)
    expect(await fixture.policyRequests()).toBe(1)

    mode = "bundled"
    const opposite = await incumbent("system").catch((cause: unknown) => cause)
    expect(isManagedTlsPolicyError(opposite)).toBe(true)
    expect(opposite).toMatchObject({ required: "system", observed: "bundled" })
    expect(requests).toBe(2)
    expect(authorized).toBe(2)
    expect(await fixture.policyRequests()).toBe(2)

    mode = undefined
    const missing = await incumbent("system").catch((cause: unknown) => cause)
    expect(isManagedTlsPolicyError(missing)).toBe(true)
    expect(missing).toMatchObject({ required: "system", observed: "unknown" })
    expect(requests).toBe(3)
    expect(authorized).toBe(3)
    expect(await fixture.policyRequests()).toBe(3)

    mode = "system"
    redirect = true
    expect(await incumbent("system")).toBeUndefined()
    expect(requests).toBe(4)
    expect(authorized).toBe(4)
    expect(redirectTargets).toBe(0)
    expect(await fixture.policyRequests()).toBe(4)

    redirect = false
    pid = owner.pid + 1
    expect(await incumbent("system")).toBeUndefined()
    expect(requests).toBe(5)
    expect(authorized).toBe(5)
    expect(await fixture.policyRequests()).toBe(5)

    pid = owner.pid
    legacy404 = true
    expect(await incumbent("system")).toBeUndefined()
    expect(requests).toBe(6)
    expect(authorized).toBe(6)
    expect(await fixture.policyRequests()).toBe(6)

    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration).json()).toEqual(info)
  } finally {
    expected.stop(true)
  }
})

test("incumbent probes an identical address once", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  const found = await run(
    Service.incumbent({
      file: fixture.registration,
      url: info.url,
      version: "test",
      requiredTlsCaMode: "system",
    }),
  )

  expect(found?.endpoint.url).toBe(info.url)
  expect(await fixture.policyRequests()).toBe(1)
  expect(owner.exitCode).toBe(null)
})

test("incumbent accepts the expected-address bind race only from a compatible matching response", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("registered-only", "http://127.0.0.1:1")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  let pid = owner.pid
  let requests = 0
  const expected = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      requests++
      return Response.json({
        version: "test",
        pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
        tlsCaMode: "bundled",
      })
    },
  })

  const incumbent = () =>
    run(
      Service.incumbent({
        file: fixture.registration,
        url: expected.url.toString(),
        version: "test",
        requiredTlsCaMode: "bundled",
      }),
    )

  try {
    // The live registered owner did not answer at its old address; the expected responder is only
    // eligible because it satisfies the same registration identity and required policy.
    expect(await incumbent()).toMatchObject({ endpoint: { url: expected.url.toString() }, state: "ready" })
    expect(requests).toBe(1)
    expect(await fixture.policyRequests()).toBe(0)

    pid = owner.pid + 1
    expect(await incumbent()).toBeUndefined()
    expect(requests).toBe(2)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration).json()).toEqual(info)
  } finally {
    expected.stop(true)
  }
})

test("incumbent does not let an expected responder bypass a live registered-owner refusal", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system")
  await fixture.waitForFile()
  const info = await Bun.file(fixture.registration).json()
  let requests = 0
  const expected = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      requests++
      return Response.json({
        version: "test",
        pid: info.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
        tlsCaMode: "bundled",
      })
    },
  })

  try {
    const error = await run(
      Service.incumbent({
        file: fixture.registration,
        url: expected.url.toString(),
        version: "test",
        requiredTlsCaMode: "bundled",
      }),
    ).catch((cause: unknown) => cause)

    expect(isManagedTlsPolicyError(error)).toBe(true)
    expect(error).toMatchObject({ required: "bundled", observed: "system" })
    expect(requests).toBe(0)
    expect(owner.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  } finally {
    expected.stop(true)
  }
})

test("incumbent does not return authority for a registration replaced while its probe is pending", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system-race")
  const original = await fixture.waitForRegistration(owner.pid)
  const pending = run(
    Service.incumbent({
      file: fixture.registration,
      url: original.url,
      version: "test",
      requiredTlsCaMode: "system",
    }),
  )

  await fixture.waitForFile(fixture.registration + ".probe-responded")
  const successor = fixture.spawn("test-system")
  const replacement = await fixture.waitForRegistration(successor.pid)
  await Bun.write(fixture.registration + ".probe-release", "")
  const endpoint = await pending

  expect(endpoint).toBeUndefined()
  expect(await Bun.file(fixture.registration).json()).toEqual(replacement)
  expect(await fixture.ptyRequests()).toEqual([])
  expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  expect(owner.exitCode).toBe(null)
  expect(successor.exitCode).toBe(null)
})

test("incumbent fails closed when required-policy ownership churn exhausts re-observation", async () => {
  await using fixture = await serviceFixture()
  const owners: Array<ReturnType<typeof fixture.spawn>> = []
  const registrations = []
  for (let index = 0; index < 5; index++) {
    const owner = fixture.spawn("tls-system-race-pid")
    owners.push(owner)
    registrations.push(await fixture.waitForRegistration(owner.pid))
  }
  await Bun.write(fixture.registration, JSON.stringify(registrations[0]))

  const pending = run(
    Service.incumbent({
      file: fixture.registration,
      url: registrations[0]!.url,
      version: "test",
      requiredTlsCaMode: "system",
    }),
  )

  // The first observation is at the expected address; later observations probe the registered owner
  // and the expected bind-race address. Release each held owner after moving the registration on.
  for (let index = 0; index < 4; index++) {
    await fixture.waitForFile(fixture.registration + `.probe-responded-${owners[index]!.pid}`)
    await Bun.write(fixture.registration, JSON.stringify(registrations[index + 1]))
    await Bun.write(fixture.registration + `.probe-release-${owners[index]!.pid}`, "")
  }

  const error = await pending.catch((cause: unknown) => cause)
  expect(error).toBeInstanceOf(Error)
  if (!(error instanceof Error)) throw error
  expect(error.message).toBe("Could not establish a stable authenticated background service registration")
  expect(await fixture.ptyRequests()).toEqual([])
  expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  expect(owners.every((owner) => owner.exitCode === null)).toBe(true)
})

test("incumbent re-observes a credential rotation before returning the matching owner", async () => {
  await using fixture = await serviceFixture()
  const owner = fixture.spawn("tls-system-race")
  const original = await fixture.waitForRegistration(owner.pid)
  const pending = run(
    Service.incumbent({
      file: fixture.registration,
      url: original.url,
      version: "test",
      requiredTlsCaMode: "system",
    }),
  )

  await fixture.waitForFile(fixture.registration + ".probe-responded")
  await Bun.write(fixture.registration, JSON.stringify({ ...original, password: "rotated" }))
  await Bun.write(fixture.registration + ".probe-release", "")
  const endpoint = await pending

  expect(endpoint).toMatchObject({ endpoint: { url: original.url }, state: "ready" })
  expect(await fixture.policyRequests()).toBe(2)
  expect(await Bun.file(fixture.registration).json()).toMatchObject({ pid: owner.pid, password: "rotated" })
  expect(await fixture.ptyRequests()).toEqual([])
  expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
  expect(owner.exitCode).toBe(null)
})

test("incumbent preserves distinct readiness for matching 200, 500 and 503 evidence", async () => {
  for (const [mode, state] of [
    ["tls-system", "ready"],
    ["tls-failed-system", "failed"],
    ["tls-starting-system", "waiting"],
  ] as const) {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn(mode)
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    const found = await run(
      Service.incumbent({
        file: fixture.registration,
        url: info.url,
        version: "test",
        requiredTlsCaMode: "system",
      }),
    )
    expect(found?.state).toBe(state)
    expect(found?.endpoint.url).toBe(info.url)
    expect(owner.exitCode).toBe(null)
  }
})

test("a concurrent same-version start cannot invalidate a resolved endpoint", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  fixture.spawn("modern")
  await fixture.waitForFile()
  const original = await Bun.file(registration).json()

  const starts: EnsureReason[] = []
  const first = run(
    ensure({
      file: registration,
      version: "test",
      command: [],
      onStart: (reason) => starts.push(reason),
    }),
  )
  await fixture.waitForFile(registration + ".first-request")

  const resolved = await run(ensure({ file: registration, version: "test" }))
  expect(resolved.url).toBe(original.url)

  await writeFile(registration + ".release", "")
  await first

  expect(starts).toEqual([])
  expect(await Bun.file(registration).json()).toEqual(original)
  expect(await status(resolved.url)).toMatchObject({ version: "test", pid: original.pid })
})

test("reuses a compatible registered service", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const existing = fixture.spawn("compatible")
  await fixture.waitForFile()

  const starts: EnsureReason[] = []
  const endpoint = await run(
    ensure({
      file: registration,
      version: (version) => version.startsWith("2."),
      command: [],
      onStart: (reason) => starts.push(reason),
    }),
  )

  expect(endpoint.url).toBe((await Bun.file(registration).json()).url)
  expect(starts).toEqual([])
  expect(existing.exitCode).toBe(null)
})

test("adds configured environment variables when starting a service", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("environment"),
      env: { OPENCODE_SERVICE_ENV_TEST: "configured" },
    }),
  )
  const info = await Bun.file(registration).json()
  fixture.track(info.pid)

  expect(endpoint.url).toBe(info.url)
  expect(await Bun.file(registration + ".environment").text()).toBe("configured")
})

test("replaces an incompatible registered service", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const existing = fixture.spawn("incompatible")
  await fixture.waitForFile()

  const starts: EnsureReason[] = []
  const endpoint = await run(
    ensure({
      file: registration,
      version: (version) => version.startsWith("2."),
      command: fixture.command("delayed-compatible", "10"),
      onStart: (reason) => starts.push(reason),
    }),
  )
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)

  expect(await existing.exited).toBe(stoppedExitCode)
  expect(replacement.version).toBe("2.1.0-next.1")
  expect(endpoint.url).toBe(replacement.url)
  expect(starts).toEqual(["version-mismatch"])
})

test("waits for a registered service to finish starting", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const process = fixture.spawn("starting")
  await fixture.waitForFile()
  const result = run(ensure({ file: registration, version: "test", command: [] }))

  await fixture.waitForFile(registration + ".status-request")
  expect(process.exitCode).toBe(null)
  await writeFile(registration + ".release", "")
  expect((await result).url).toBe((await Bun.file(registration).json()).url)
})

test("recovers when the starting service it waits for is stopped", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const starting = fixture.spawn("starting")
  await fixture.waitForFile()
  const result = run(ensure({ file: registration, version: "test", command: fixture.command("delayed", "10") }))

  await fixture.waitForFile(registration + ".status-request")
  await run(stop({ file: registration }))
  const endpoint = await result
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)

  expect(await starting.exited).toBe(stoppedExitCode)
  expect(replacement.pid).not.toBe(starting.pid)
  expect(endpoint.url).toBe(replacement.url)
})

test("replaces a crashed service whose registration names a dead process", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const crashed = fixture.spawn("graceful")
  await fixture.waitForFile()
  crashed.kill("SIGKILL")
  await crashed.exited

  const starts: EnsureReason[] = []
  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("delayed", "10"),
      onStart: (reason) => starts.push(reason),
    }),
  )
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)

  expect(replacement.pid).not.toBe(crashed.pid)
  expect(endpoint.url).toBe(replacement.url)
  expect(starts).toEqual(["missing"])
})

test("reports a failed registered service without spawning", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const process = fixture.spawn("failed-owner")
  await fixture.waitForFile()

  await expect(run(ensure({ file: registration, version: "test", command: [] }))).rejects.toThrow(
    "Background service failed to start",
  )
  expect(process.exitCode).toBe(null)
})

test("evicts an unresponsive registered service before starting its replacement", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const existing = fixture.spawn("hanging")
  await fixture.waitForFile()
  const original = await Bun.file(registration).json()

  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("delayed", "10"),
    }),
  )
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)

  expect((await Bun.file(registration + ".requests").text()).trim().split("\n")).toHaveLength(3)
  expect(await existing.exited).toBe(stoppedExitCode)
  expect(replacement.pid).not.toBe(original.pid)
  expect(endpoint.url).toBe(replacement.url)
  expect(await status(endpoint.url)).toMatchObject({ version: "test", pid: replacement.pid })
})

test("signals an unresponsive registered service process", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const process = fixture.spawn("hanging")
  await fixture.waitForFile()

  await run(Service.stop({ file: registration }))
  await process.exited
  expect(await fixture.signal()).toBe(stopSignal)
  expect(await Bun.file(registration).exists()).toBe(false)
})

test("stop escalates when the registration disappears before the process exits", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const existing = fixture.spawn("lingering", "5000")
  await fixture.waitForFile()
  const original = await Bun.file(registration).json()

  await run(stop({ file: registration }))

  expect(await fixture.signal()).toBe(stopSignal)
  expect(() => process.kill(original.pid, 0)).toThrow()
  await expectNotListening(original.url)
  expect(await Bun.file(registration).exists()).toBe(false)
  await existing.exited
}, 15_000)

test.skipIf(process.platform === "win32")(
  "stop fails when the process survives SIGKILL",
  async () => {
    await using fixture = await serviceFixture()
    const registration = fixture.registration
    fixture.spawnUnreaped("lingering", "60000")
    await fixture.waitForFile()
    const original = await Bun.file(registration).json()

    await expect(run(stop({ file: registration }))).rejects.toThrow(`Server process ${original.pid} is still running`)
    expect(await Bun.file(registration + ".signal").text()).toBe("SIGTERM")
  },
  15_000,
)

// On Windows the original process cannot outlive SIGTERM, so no successor can register before it exits.
test.skipIf(!catchesSigterm)(
  "stop waits for the original process while preserving a newly registered successor",
  async () => {
    await using fixture = await serviceFixture()
    const registration = fixture.registration
    const existing = fixture.spawn("lingering", "15000")
    await fixture.waitForFile()
    const original = await Bun.file(registration).json()
    // Default timing keeps the grace period open long enough for the successor to register first.
    const stopping = run(Service.stop({ file: registration }))

    try {
      await fixture.waitForFile(registration + ".unregistered")
      const successor = fixture.spawn("graceful")
      await fixture.waitForFile()
      const replacement = await Bun.file(registration).json()
      expect(existing.exitCode).toBe(null)
      expect(replacement.pid).toBe(successor.pid)

      await stopping

      expect(() => process.kill(original.pid, 0)).toThrow()
      await expectNotListening(original.url)
      expect(await Bun.file(registration).json()).toEqual(replacement)
      expect(await status(replacement.url)).toMatchObject({ pid: successor.pid })
      expect(successor.exitCode).toBe(null)
    } finally {
      existing.kill("SIGKILL")
      await stopping
    }
  },
  20_000,
)

test("signals an incompatible service before starting its replacement", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const existing = fixture.spawn("old")
  await fixture.waitForFile()
  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("delayed", "10"),
    }),
  )
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)

  expect(await existing.exited).toBe(stoppedExitCode)
  expect(endpoint.url).toBe(replacement.url)
})

test("waits for a slow winner while bounding lock probes", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("coordinated"),
    }),
  )
  const info = await Bun.file(registration).json()
  fixture.track(info.pid)

  expect(endpoint.url).toBe(info.url)
  expect(await status(endpoint.url)).toMatchObject({ version: "test", pid: info.pid })
  expect((await Bun.file(registration + ".starts").text()).trim().split("\n")).toHaveLength(2)
})

test("waits for a live contender when another contender fails", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const endpoint = await run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("coordinated-failed-loser", "300"),
    }),
  )
  const info = await Bun.file(registration).json()
  fixture.track(info.pid)

  expect(endpoint.url).toBe(info.url)
})

test("reports a contender that fails to start", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  await expect(
    run(
      ensure({
        file: registration,
        version: "test",
        command: fixture.command("failed"),
      }),
    ),
  ).rejects.toThrow("Server process exited with code 1")
})

test("reports overlapping contender failures without recruiting replacements", async () => {
  await using fixture = await serviceFixture()
  const started = Date.now()
  const pending = run(
    ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }),
  ).catch((error: unknown) => error)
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

test("retains a contender failure until the deadline while its survivor stalls", async () => {
  await using fixture = await serviceFixture()
  const started = Date.now()
  const pending = run(
    ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }),
  ).catch((error: unknown) => error)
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

test("accepts a surviving contender after a failure without recruiting replacements", async () => {
  await using fixture = await serviceFixture()
  const pending = run(ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }))
  const [first, second] = await fixture.waitForStarts(2)
  await fixture.release(first, "fail")
  await Bun.sleep(450)
  await fixture.release(second, "ready")
  const endpoint = await pending

  expect((await run(Service.discover({ file: fixture.registration, version: "test" })))?.url).toBe(endpoint.url)
  expect((await Bun.file(fixture.registration).json()).pid).toBe(second)
  expect(await fixture.starts()).toHaveLength(2)
})

test("recovers when an unresponsive contender is evicted after a prior failure", async () => {
  await using fixture = await serviceFixture()
  const pending = run(ensure({ file: fixture.registration, version: "test", command: fixture.command("controlled") }))
  const [first, second] = await fixture.waitForStarts(2)
  await fixture.release(second, "hang")
  await fixture.waitForFile()
  await fixture.release(first, "fail")
  const [, , third] = await fixture.waitForStarts(3)
  await fixture.release(third, "ready")
  const endpoint = await pending
  fixture.track(third)

  expect((await run(Service.discover({ file: fixture.registration, version: "test" })))?.url).toBe(endpoint.url)
  expect((await Bun.file(fixture.registration).json()).pid).toBe(third)
})

test("reports a bounded contender stderr tail", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const error = await run(
    Service.ensure({
      file: registration,
      version: "test",
      command: fixture.command("stderr-failed"),
    }),
  ).catch((error: unknown) => error)

  expect(error).toBeInstanceOf(Error)
  if (!(error instanceof Error)) throw error
  expect(error.message).toContain("actionable startup failure")
  expect(error.message.length).toBeLessThan(9_000)
}, 10_000)

test("reports a contender terminated by a signal", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  await expect(
    run(
      ensure({
        file: registration,
        version: "test",
        command: fixture.command("signal"),
      }),
    ),
  ).rejects.toThrow(/Server process (terminated by|exited with code)/)
})

test.skipIf(process.platform === "win32")("points an illegal instruction at the CPU requirements", async () => {
  await using fixture = await serviceFixture()
  await expect(
    // A shell, not the Bun fixture: Bun's crash handler intercepts SIGILL.
    run(ensure({ file: fixture.registration, version: "test", command: ["sh", "-c", "kill -ILL $$"] })),
  ).rejects.toThrow(/terminated by SIGILL\. .*#illegal-instruction-at-startup/)
})

test("reports a slow contender that eventually fails", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  await expect(
    run(
      ensure({
        file: registration,
        version: "test",
        command: fixture.command("delayed-failed", "500"),
      }),
    ),
  ).rejects.toThrow("Server process exited with code 1")
})

test("replaces an incompatible owner that appears during startup", async () => {
  await using fixture = await serviceFixture()
  const registration = fixture.registration
  const starting = run(
    ensure({
      file: registration,
      version: "test",
      command: fixture.command("delayed", "500"),
    }),
  )
  await fixture.waitForFile(registration + ".starts")
  const old = fixture.spawn("old")
  await fixture.waitForFile()
  const endpoint = await starting
  const info = await Bun.file(registration).json()
  fixture.track(info.pid)

  expect(endpoint.url).toBe(info.url)
  expect(info.version).toBe("test")
  await old.exited
})

function run<A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem>) {
  return Effect.runPromise(effect.pipe(Effect.provide(NodeFileSystem.layer)))
}

async function status(url: string) {
  return fetch(new URL("/api/info", url), { signal: AbortSignal.timeout(1_000) }).then((response) => response.json())
}
