import { NodeFileSystem } from "@effect/platform-node"
import { expect, test } from "bun:test"
import { Effect, FileSystem } from "effect"
import { Service, isManagedTlsPolicyError } from "../src/effect/service"
import { serviceFixture } from "./fixture/service-fixture"
import { checkManagedService, forPolicy } from "./fixture/service-policy"

const ensure = forPolicy(Service.ensure)
const discover = forPolicy(Service.discover)

checkManagedService({
  name: "Effect",
  ensure: (options) => run(ensure(options)),
  discover: (options) => run(discover(options)),
})

test("managed registration with malformed JSON refuses incumbent and checked stop without clearing PTY data", async () => {
  await using fixture = await serviceFixture()
  const file = fixture.registration
  await Bun.write(file, "{")
  await Bun.write(file + ".pty-handoff", "unchanged")
  const options = { file, requiredTlsCaMode: "bundled" as const }
  const incumbent = await run(Service.incumbent({ ...options, url: "http://127.0.0.1:1" })).catch((error: unknown) => error)
  const stop = await run(Service.stopChecked({ ...options, pty: "clear" })).catch((error: unknown) => error)
  expect(isManagedTlsPolicyError(incumbent)).toBe(true)
  expect(isManagedTlsPolicyError(stop)).toBe(true)
  expect(await Bun.file(file + ".pty-handoff").text()).toBe("unchanged")
  expect(await Bun.file(file).text()).toBe("{")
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

function run<A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem>) {
  return Effect.runPromise(effect.pipe(Effect.provide(NodeFileSystem.layer)))
}
