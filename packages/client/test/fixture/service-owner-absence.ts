import { expect, test } from "bun:test"
import type { DiscoverOptions, EnsureOptions } from "../../src/service"
import { serviceFixture } from "./service-fixture"

type Client = {
  readonly name: string
  readonly discover: (options: DiscoverOptions) => Promise<{ readonly url: string } | undefined>
  readonly ensure: (options: EnsureOptions) => Promise<{ readonly url: string }>
}

/**
 * Effect and Promise clients share the same registration contract. These cases pin the confirmed
 * owner-absence shortcut to required-policy work and keep the previously accepted policy-neutral
 * probe behavior in place.
 */
export function runOwnerAbsenceMatrix(client: Client) {
  test(`${client.name} treats a confirmed dead owner at a reused address as absence only under a requirement`, async () => {
    await using fixture = await serviceFixture()
    const dead = fixture.spawn("graceful")
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    dead.kill("SIGKILL")
    await dead.exited

    const port = Number(new URL(info.url).port)
    let requests = 0
    const responder = Bun.serve({
      hostname: "127.0.0.1",
      port,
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
      // The responder would satisfy the registered identity and policy if it were probed.
      expect(
        await client.discover({ file: fixture.registration, version: "test", requiredTlsCaMode: "bundled" }),
      ).toBeUndefined()
      expect(requests).toBe(0)

      const starts: string[] = []
      const endpoint = await client.ensure({
        file: fixture.registration,
        version: "test",
        requiredTlsCaMode: "bundled",
        command: fixture.command("delayed", "10"),
        onStart: (reason) => starts.push(reason),
      })
      const replacement = await Bun.file(fixture.registration).json()
      fixture.track(replacement.pid)

      expect(replacement.pid).not.toBe(dead.pid)
      expect(endpoint.url).toBe(replacement.url)
      expect(starts).toEqual(["missing"])
      expect(requests).toBe(0)
    } finally {
      responder.stop(true)
    }
  })

  test(`${client.name} keeps the policy-neutral probe for the same dead owner and reused address`, async () => {
    await using fixture = await serviceFixture()
    const dead = fixture.spawn("graceful")
    await fixture.waitForFile()
    const info = await Bun.file(fixture.registration).json()
    dead.kill("SIGKILL")
    await dead.exited

    const port = Number(new URL(info.url).port)
    let requests = 0
    const responder = Bun.serve({
      hostname: "127.0.0.1",
      port,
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
      expect(await client.discover({ file: fixture.registration, version: "test" })).toMatchObject({ url: info.url })
      expect(requests).toBe(1)
    } finally {
      responder.stop(true)
    }
  })
}
