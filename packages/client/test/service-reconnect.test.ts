import { NodeFileSystem } from "@effect/platform-node"
import { expect, spyOn, test } from "bun:test"
import { Effect } from "effect"
import { renameSync } from "node:fs"
import { readdir, rename } from "node:fs/promises"
import { Service } from "../src/effect/service"
import { PtyHandoff } from "../src/pty-handoff"
import { discover as promiseDiscover, ensure, stop } from "../src/promise/service"
import type { EnsureOptions, EnsureReason, StopOptions } from "../src/service"
import { withEnsureTiming } from "../src/service-timing"
import { serviceFixture, stopSignal, stoppedExitCode } from "./fixture/service-fixture"
import { accelerate } from "./fixture/service-timing"

const effect = accelerate(Service.ensure)
const effectDiscover = accelerate(Service.discover)
const clients = [
  { name: "Promise", ensure: accelerate(ensure), discover: accelerate(promiseDiscover), stop },
  {
    name: "Effect",
    ensure: (options: EnsureOptions) => Effect.runPromise(effect(options).pipe(Effect.provide(NodeFileSystem.layer))),
    discover: (options: Parameters<typeof Service.discover>[0]) =>
      Effect.runPromise(effectDiscover(options).pipe(Effect.provide(NodeFileSystem.layer))),
    stop: (options: StopOptions) => Effect.runPromise(Service.stop(options).pipe(Effect.provide(NodeFileSystem.layer))),
  },
]

async function waitForProbeRequest(registration: string, pid: number) {
  for (let attempt = 0; attempt < 600; attempt++) {
    const requests = (
      await Bun.file(registration + ".requests")
        .text()
        .catch(() => "")
    )
      .trim()
      .split("\n")
      .filter(Boolean)
      .map(Number)
    if (requests.includes(pid)) return
    await Bun.sleep(5)
  }
  throw new Error(`Timed out waiting for probe request from ${pid}`)
}

async function waitForProbeCount(registration: string, count: number) {
  for (let attempt = 0; attempt < 600; attempt++) {
    const requests = (
      await Bun.file(registration + ".requests")
        .text()
        .catch(() => "")
    )
      .trim()
      .split("\n")
      .filter(Boolean)
    if (requests.length >= count) return
    await Bun.sleep(5)
  }
  throw new Error(`Timed out waiting for ${count} probe requests`)
}

const timeoutTiming = {
  pollInterval: 200,
  requestTimeout: 50,
  spawnDelay: 10_000,
  maxSpawnDelay: 10_000,
  promiseTimeout: 3_000,
  stopPollInterval: 5,
  stopPollAttempts: 30,
}

const timedClients = [
  {
    name: "Promise",
    ensure: (options: EnsureOptions) => ensure(withEnsureTiming(options, timeoutTiming)),
  },
  {
    name: "Effect",
    ensure: (options: EnsureOptions) =>
      Effect.runPromise(
        Service.ensure(withEnsureTiming(options, timeoutTiming)).pipe(Effect.provide(NodeFileSystem.layer)),
      ),
  },
]

// Starting a second process inside the held 100 ms probe can exercise no-response
// recovery instead of revalidation. Keep both services live and change only the
// registration after the authenticated request reaches its barrier.
async function replacementRace(
  fixture: Awaited<ReturnType<typeof serviceFixture>>,
  mode: "old-system-race" | "tls-system-race",
) {
  const successor = fixture.spawn("test-system")
  const replacement = await fixture.waitForRegistration(successor.pid)
  const staged = fixture.registration + ".successor"
  await rename(fixture.registration, staged)
  const owner = fixture.spawn(mode)
  await fixture.waitForRegistration(owner.pid)
  return {
    owner,
    successor,
    replacement,
    async replace() {
      await fixture.waitForFile(fixture.registration + ".probe-responded")
      await rename(staged, fixture.registration)
      await Bun.write(fixture.registration + ".probe-release", "")
    },
    async verifyRequests() {
      const requests = await Bun.file(fixture.registration + ".policy-requests").text()
      expect(requests.trim().split("\n").map(Number)).toEqual([owner.pid, successor.pid])
    },
  }
}

for (const client of clients) {
  for (const policy of [
    { name: "no version requirement", version: undefined },
    { name: "matching exact version", version: "test" },
    { name: "accepting version predicate", version: (version: string) => version === "test" },
  ]) {
    test(`${client.name} reconnect preserves a protocol-incompatible owner with ${policy.name}`, async () => {
      await using fixture = await serviceFixture()
      const owner = fixture.spawn("protocol")
      await fixture.waitForFile()
      const original = await Bun.file(fixture.registration).json()
      const starts: EnsureReason[] = []
      const options = {
        file: fixture.registration,
        version: policy.version,
        command: fixture.command("record-start"),
        onStart: (reason: EnsureReason) => starts.push(reason),
      }
      expect((await client.ensure(options)).url).toBe(original.url)

      // The same process remains alive. Only its health endpoint becomes unavailable.
      await Bun.write(fixture.registration + ".missing-health", "")
      const error = await client.ensure(options).catch((error: unknown) => error)
      expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(fixture.registration + ".handoff-request").exists()).toBe(false)
      expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
      expect(starts).toEqual([])
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(fixture.registration).json()).toEqual(original)
      expect(error).toBeInstanceOf(Error)
      if (!(error instanceof Error)) throw error
      expect(error.message).toContain("incompatible health protocol")

      await Bun.file(fixture.registration + ".missing-health").delete()
      expect((await client.ensure(options)).url).toBe(original.url)
      expect(owner.exitCode).toBe(null)
    })
  }

  test(`${client.name} can explicitly replace a protocol-incompatible owner with a nonmatching version`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("protocol")
    await fixture.waitForFile()
    await Bun.write(fixture.registration + ".missing-health", "")
    const starts: EnsureReason[] = []
    const endpoint = await client.ensure({
      file: fixture.registration,
      version: "2.1.0-next.1",
      command: fixture.command("compatible"),
      onStart: (reason) => starts.push(reason),
    })
    const replacement = await Bun.file(fixture.registration).json()
    fixture.track(replacement.pid)

    expect(await owner.exited).toBe(stoppedExitCode)
    expect(await fixture.signal()).toBe(stopSignal)
    expect(await Bun.file(fixture.registration + ".handoff-request").exists()).toBe(true)
    expect(starts).toEqual(["version-mismatch"])
    expect(replacement.pid).not.toBe(owner.pid)
    expect(replacement.version).toBe("2.1.0-next.1")
    expect(endpoint.url).toBe(replacement.url)
  })

  test(`${client.name} can explicitly stop a protocol-incompatible owner`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("protocol")
    await fixture.waitForFile()
    await Bun.write(fixture.registration + ".missing-health", "")

    await client.stop({ file: fixture.registration })
    expect(await owner.exited).toBe(stoppedExitCode)
    expect(await fixture.signal()).toBe(stopSignal)
    expect(await Bun.file(fixture.registration).exists()).toBe(false)
  })

  test(`${client.name} still replaces a matching-policy old-version owner`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("old-system")
    await fixture.waitForFile()
    const starts: EnsureReason[] = []
    const endpoint = await client.ensure({
      file: fixture.registration,
      version: "test",
      requiredTlsCaMode: "system",
      command: fixture.command("test-system"),
      onStart: (reason) => starts.push(reason),
    })
    const replacement = await Bun.file(fixture.registration).json()
    fixture.track(replacement.pid)

    expect(await owner.exited).toBe(stoppedExitCode)
    expect(await fixture.signal()).toBe(stopSignal)
    expect(starts).toEqual(["version-mismatch"])
    expect(replacement.pid).not.toBe(owner.pid)
    expect(replacement.version).toBe("test")
    expect(endpoint.url).toBe(replacement.url)
    expect((await fixture.ptyRequests()).some((line) => line.startsWith(`${owner.pid} `))).toBe(true)
    // The replacement is adopted and the stale handoff sidecar is cleaned up.
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  })

  for (const phase of ["dispatch", "reply", "error", "clear"]) {
    test(`${client.name} rechecks credentials at the PTY ${phase} boundary`, async () => {
      await using fixture = await serviceFixture()
      const file = fixture.registration
      const owner = fixture.spawn(phase === "clear" ? "tls-failed-system" : "old-system", phase)
      const info = await fixture.waitForRegistration(owner.pid)
      const rotated = { ...info, password: "rotated" }
      await Bun.write(file + ".rotated", JSON.stringify(rotated))
      const sidecar = file + ".pty-handoff"
      if (phase === "clear") await Bun.write(sidecar, "successor")
      const decisions: EnsureReason[] = []
      const error = await client.ensure({
        file,
        version: phase === "clear" ? "replacement" : "test",
        requiredTlsCaMode: "system",
        command: fixture.command("record-start"),
        onStart(reason) {
          decisions.push(reason)
          // A credential rotation can leave the URL, version, PID and ID untouched.
          // In the reply and error cases the owner rotates *during* the first POST.
          if (phase === "dispatch" || phase === "clear") renameSync(file + ".rotated", file)
        },
      }).catch((cause: unknown) => cause)
      expect(decisions).toEqual(["version-mismatch"])
      expect(error).toMatchObject({ code: "MANAGED_TLS_CA_MODE_MISMATCH", observed: "unknown" })
      expect(await fixture.policyRequests()).toBe(2)
      expect(await Bun.file(file).json()).toEqual(rotated)
      expect(owner.exitCode).toBe(null)
      expect(await Bun.file(file + ".signal").exists()).toBe(false)
      expect(await Bun.file(file + ".started").exists()).toBe(false)
      const sent = phase === "reply" || phase === "error"
      expect(await fixture.ptyRequests()).toEqual(sent ? [owner.pid + " /api/experimental/persistent-pty/handoff"] : [])
      if (phase === "clear") expect(await Bun.file(sidecar).text()).toBe("successor")
      else expect(await Bun.file(sidecar).exists()).toBe(false)
      expect((await readdir(fixture.directory)).filter((name) => name.endsWith(".tmp"))).toEqual([])
    })
  }

  test(`${client.name} still shuts down terminals after a real handoff failure from the same owner`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("old-system", "broken")
    await fixture.waitForRegistration(owner.pid)
    const endpoint = await client.ensure({
      file: fixture.registration,
      version: "test",
      requiredTlsCaMode: "system",
      command: fixture.command("test-system"),
    })
    const replacement = await Bun.file(fixture.registration).json()
    fixture.track(replacement.pid)
    expect(await fixture.ptyRequests()).toEqual([
      owner.pid + " /api/experimental/persistent-pty/handoff",
      owner.pid + " /api/experimental/persistent-pty/shutdown",
    ])
    expect(await owner.exited).toBe(stoppedExitCode)
    expect(replacement.pid).not.toBe(owner.pid)
    expect(endpoint.url).toBe(replacement.url)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
  })

  test(`${client.name} re-observes a registration changed before automatic replacement`, async () => {
    await using fixture = await serviceFixture()
    const { owner, successor, replacement, replace, verifyRequests } = await replacementRace(fixture, "old-system-race")
    const starts: EnsureReason[] = []
    const pending = client.ensure({
      file: fixture.registration,
      version: "test",
      requiredTlsCaMode: "system",
      command: fixture.command("record-start"),
      onStart: (reason) => starts.push(reason),
    })

    await replace()
    const endpoint = await pending

    // The old owner's version decision is discarded. The successor was observed normally,
    // then reused without announcement, handoff, signal or eviction of either process.
    expect(endpoint.url).toBe(replacement.url)
    expect(starts).toEqual([])
    expect(await fixture.policyRequests()).toBe(2)
    await verifyRequests()
    expect(await Bun.file(fixture.registration).json()).toEqual(replacement)
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    expect(owner.exitCode).toBe(null)
    expect(successor.exitCode).toBe(null)
    console.log(`managed ${client.name} revalidated owner then successor, starts=0 signals=0 PTY=0`)
  })

  test(`${client.name} re-observes a credential change during acquisition instead of stopping the new owner`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("tls-system-race")
    await fixture.waitForFile()
    const starts: EnsureReason[] = []
    const pending = client.ensure({
      file: fixture.registration,
      version: "test",
      requiredTlsCaMode: "system",
      command: fixture.command("record-start"),
      onStart: (reason) => starts.push(reason),
    })

    await fixture.waitForFile(fixture.registration + ".probe-responded")
    const original = await Bun.file(fixture.registration).json()
    await Bun.write(fixture.registration, JSON.stringify({ ...original, password: "rotated" }))
    await Bun.write(fixture.registration + ".probe-release", "")
    const endpoint = await pending

    // The first authenticated decision was keyed to the old credential. It is discarded; the
    // second observation reuses the same owner with the rotated credential and has no side effect.
    expect(endpoint.url).toBe(original.url)
    expect(starts).toEqual([])
    expect(await fixture.policyRequests()).toBe(2)
    expect(await Bun.file(fixture.registration).json()).toMatchObject({ pid: owner.pid, password: "rotated" })
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    expect(owner.exitCode).toBe(null)
  })

  test(`${client.name} discover re-observes a registration replaced while its authenticated probe is pending`, async () => {
    await using fixture = await serviceFixture()
    const { owner, successor, replacement, replace, verifyRequests } = await replacementRace(fixture, "tls-system-race")
    const pending = client.discover({
      file: fixture.registration,
      requiredTlsCaMode: "system",
    })

    await replace()
    const endpoint = await pending

    // The first authenticated answer belonged to the superseded owner; discovery re-observed the
    // replacement and returned only its endpoint without stopping, spawning or handing off either.
    expect(endpoint?.url).toBe(replacement.url)
    expect(await fixture.policyRequests()).toBe(2)
    await verifyRequests()
    expect(await Bun.file(fixture.registration).json()).toEqual(replacement)
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(owner.exitCode).toBe(null)
    expect(successor.exitCode).toBe(null)
  })

  test(`${client.name} discover fails closed when required-policy owner churn exhausts re-observation`, async () => {
    await using fixture = await serviceFixture()
    const owners: Array<ReturnType<typeof fixture.spawn>> = []
    const registrations = []
    for (let index = 0; index < 5; index++) {
      const owner = fixture.spawn("tls-system-race-pid")
      owners.push(owner)
      registrations.push(await fixture.waitForRegistration(owner.pid))
    }
    await Bun.write(fixture.registration, JSON.stringify(registrations[0]))

    const pending = client.discover({
      file: fixture.registration,
      requiredTlsCaMode: "system",
    })

    for (let index = 0; index < 4; index++) {
      await fixture.waitForFile(fixture.registration + `.probe-responded-${owners[index]!.pid}`)
      await Bun.write(fixture.registration, JSON.stringify(registrations[index + 1]))
      await Bun.write(fixture.registration + `.probe-release-${owners[index]!.pid}`, "")
    }

    const error = await pending.catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(Error)
    if (!(error instanceof Error)) throw error
    expect(error.message).toBe("Could not establish a stable authenticated background service registration")
    expect(await fixture.policyRequests()).toBe(4)
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(owners.every((owner) => owner.exitCode === null)).toBe(true)
  })

  test(`${client.name} ensure resets timeout accounting when the authenticated owner changes`, async () => {
    await using fixture = await serviceFixture()
    const stalled: Array<ReturnType<typeof fixture.spawn>> = []
    const stalledRegistrations = []
    for (let index = 0; index < 4; index++) {
      const owner = fixture.spawn("hanging")
      stalled.push(owner)
      stalledRegistrations.push(await fixture.waitForRegistration(owner.pid))
    }
    const successor = fixture.spawn("test-system")
    const replacement = await fixture.waitForRegistration(successor.pid)
    await Bun.write(fixture.registration, JSON.stringify(stalledRegistrations[0]))

    const starts: EnsureReason[] = []
    const pending = client.ensure({
      file: fixture.registration,
      version: "test",
      requiredTlsCaMode: "system",
      command: fixture.command("record-start"),
      onStart: (reason) => starts.push(reason),
    })

    for (let index = 0; index < stalled.length; index++) {
      await waitForProbeRequest(fixture.registration, stalled[index]!.pid)
      await Bun.write(fixture.registration, JSON.stringify(stalledRegistrations[index + 1] ?? replacement))
    }
    const endpoint = await pending

    expect(endpoint.url).toBe(replacement.url)
    expect(starts).toEqual([])
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    expect(stalled.every((owner) => owner.exitCode === null)).toBe(true)
    expect(successor.exitCode).toBe(null)
  })

  test(`${client.name} discover keeps policy-neutral churn as absence`, async () => {
    await using fixture = await serviceFixture()
    const owners: Array<ReturnType<typeof fixture.spawn>> = []
    const registrations = []
    for (let index = 0; index < 5; index++) {
      const owner = fixture.spawn("tls-system-race-pid")
      owners.push(owner)
      registrations.push(await fixture.waitForRegistration(owner.pid))
    }
    await Bun.write(fixture.registration, JSON.stringify(registrations[0]))

    const pending = client.discover({ file: fixture.registration })

    for (let index = 0; index < 4; index++) {
      await fixture.waitForFile(fixture.registration + `.probe-responded-${owners[index]!.pid}`)
      await Bun.write(fixture.registration, JSON.stringify(registrations[index + 1]))
      await Bun.write(fixture.registration + `.probe-release-${owners[index]!.pid}`, "")
    }

    expect(await pending).toBeUndefined()
    expect(owners.every((owner) => owner.exitCode === null)).toBe(true)
  })

  test(`${client.name} discover re-observes a credential rotation while its authenticated probe is pending`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("tls-system-race")
    const original = await fixture.waitForRegistration(owner.pid)
    const pending = client.discover({
      file: fixture.registration,
      requiredTlsCaMode: "system",
    })

    await fixture.waitForFile(fixture.registration + ".probe-responded")
    await Bun.write(fixture.registration, JSON.stringify({ ...original, password: "rotated" }))
    await Bun.write(fixture.registration + ".probe-release", "")
    const endpoint = await pending

    // The stale authenticated answer is discarded; the same owner is re-probed with the rotated
    // credential and the matching positive control still returns its endpoint.
    expect(endpoint?.url).toBe(original.url)
    expect(await fixture.policyRequests()).toBe(2)
    expect(await Bun.file(fixture.registration).json()).toMatchObject({ pid: owner.pid, password: "rotated" })
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".signal").exists()).toBe(false)
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(owner.exitCode).toBe(null)
  })
}

for (const client of timedClients) {
  test(`${client.name} completed timeout observations do not accumulate across credential rotations`, async () => {
    await using fixture = await serviceFixture()
    const owner = fixture.spawn("hanging")
    const original = await fixture.waitForRegistration(owner.pid)
    const rotated = (password: string) => ({ ...original, password })
    await Bun.write(fixture.registration, JSON.stringify(rotated("first")))

    const pending = client.ensure({
      file: fixture.registration,
      version: "test",
      command: fixture.command("record-start"),
    })

    // Rotate only after each completed timeout observation, in the poll window before the next
    // probe starts. A pending-probe change is already discarded by the post-probe freshness check.
    await waitForProbeCount(fixture.registration, 1)
    await Bun.sleep(80)
    await Bun.write(fixture.registration, JSON.stringify(rotated("second")))
    await waitForProbeCount(fixture.registration, 2)
    await Bun.sleep(80)
    await Bun.write(fixture.registration, JSON.stringify(rotated("third")))
    await waitForProbeCount(fixture.registration, 3)
    await Bun.sleep(80)

    const successor = fixture.spawn("test-system")
    const replacement = await fixture.waitForRegistration(successor.pid)
    fixture.track(replacement.pid)
    const endpoint = await pending

    // The third rotated credential has one timeout observation, not three inherited ones. It is
    // then superseded by a ready owner before recovery could be authorized.
    expect(endpoint.url).toBe(replacement.url)
    expect(await fixture.signal()).toBeUndefined()
    expect(await fixture.starts()).toEqual([])
    expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
    expect(await fixture.ptyRequests()).toEqual([])
    expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
    expect(owner.exitCode).toBe(null)
    expect(successor.exitCode).toBe(null)
    expect(await Bun.file(fixture.registration).json()).toEqual(replacement)
  })
}

for (const client of clients) {
  for (const stale of ["absent", "present"] as const) {
    test(`${client.name} does not recruit from an ${stale} observation when a successor appears during preparation`, async () => {
      await using fixture = await serviceFixture()
      const owner = stale === "present" ? fixture.spawn("hanging") : undefined
      if (owner) await fixture.waitForFile()

      const entered = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      const original = PtyHandoff.environment
      const spy = spyOn(PtyHandoff, "environment").mockImplementation(async (file, env) => {
        entered.resolve()
        await release.promise
        return original(file, env)
      })
      const pending = client.ensure({
        file: fixture.registration,
        version: "test",
        command: fixture.command("record-start"),
      })

      try {
        await entered.promise
        const successor = fixture.spawn("test-system")
        const replacement = await fixture.waitForRegistration(successor.pid)
        fixture.track(replacement.pid)
        release.resolve()
        spy.mockRestore()
        const endpoint = await pending

        expect(endpoint.url).toBe(replacement.url)
        if (stale === "present") {
          // Three unresponsive observations still authorize recovery of the old owner; only the
          // stale recruitment after that recovery must be discarded.
          expect(await fixture.signal()).toBe(stopSignal)
          expect(owner?.exitCode).toBe(stoppedExitCode)
        } else {
          expect(await fixture.signal()).toBeUndefined()
          expect(owner?.exitCode ?? null).toBe(null)
        }
        expect(await fixture.starts()).toEqual([])
        expect(await Bun.file(fixture.registration + ".started").exists()).toBe(false)
        expect(await fixture.ptyRequests()).toEqual([])
        expect(await Bun.file(fixture.registration + ".pty-handoff").exists()).toBe(false)
        expect(successor.exitCode).toBe(null)
      } finally {
        release.resolve()
        spy.mockRestore()
      }
    })
  }
}

test("late completion cannot erase another owner's handoff", async () => {
  await using fixture = await serviceFixture()
  const file = fixture.registration
  const previous = { id: "same", pid: 11, version: "test", url: "http://127.0.0.1:1", password: "first" }
  const current = { ...previous, password: "second" }
  const record = { source: { id: "earlier", pid: 12, url: previous.url }, handoff: null, expiresAt: Date.now() + 30_000 }
  await Bun.write(file, JSON.stringify(current))
  await Bun.write(file + ".pty-handoff", JSON.stringify(record))
  await PtyHandoff.complete(file, previous)
  expect(await Bun.file(file + ".pty-handoff").json()).toEqual(record)
  await PtyHandoff.complete(file, current)
  expect(await Bun.file(file + ".pty-handoff").exists()).toBe(false)
})
