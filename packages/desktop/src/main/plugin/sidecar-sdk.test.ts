import { expect, test } from "bun:test"
import { OpenCode } from "@opencode/client"
import type { HostEndpoint } from "./host-machine"
import { createSidecarSdkAccess } from "./sidecar-sdk"

function endpoint(url: string, generation: number): HostEndpoint {
  return { url, authorization: "Basic test", generation }
}

test("an ordinary accepted replacement retires the previous main-process SDK before physical dispatch", async () => {
  let firstHandled = 0
  let movedHandled = 0

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      firstHandled++

      return Response.json({
        version: "2.0.0-test",
        pid: process.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
      })
    },
  })

  const moved = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      movedHandled++

      return Response.json({
        version: "2.0.0-test",
        pid: process.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
      })
    },
  })

  const module = { OpenCode }
  const access = createSidecarSdkAccess()
  const first = endpoint(server.url.toString(), 1)
  const second = endpoint(server.url.toString(), 2)
  const movedEndpoint = endpoint(moved.url.toString(), 3)

  try {
    const clientA = access.clientFor(module, first, first)
    await clientA.server.info()
    expect(firstHandled).toBe(1)

    // Publication of accepted generation B retires A at the main-process boundary.
    access.retire()
    const retired = await clientA.server.info().catch((cause: unknown) => cause)
    expect(String(retired)).toContain("retired by a newer accepted generation")
    expect(firstHandled).toBe(1)

    const clientB = access.clientFor(module, second, second)
    await clientB.server.info()
    expect(firstHandled).toBe(2)

    const clientC = access.clientFor(module, movedEndpoint, movedEndpoint)
    await clientC.server.info()
    expect(movedHandled).toBe(1)
    expect(String(await clientB.server.info().catch((cause: unknown) => cause))).toContain(
      "retired by a newer accepted generation",
    )
    expect(firstHandled).toBe(2)
    expect(movedHandled).toBe(1)
  } finally {
    server.stop(true)
    moved.stop(true)
  }
})

test("retires retained main-process SDKs from earlier endpoints and authorizes only a fresh epoch", async () => {
  let handled = 0

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      handled++

      return Response.json({
        version: "2.0.0-test",
        pid: process.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: "/tmp/opencode" },
      })
    },
  })

  const module = { OpenCode }
  const access = createSidecarSdkAccess()
  const first = endpoint(server.url.toString(), 1)
  const second = endpoint(server.url.toString(), 2)

  try {
    const clientA = access.clientFor(module, first, first)
    await clientA.server.info()
    expect(handled).toBe(1)

    const clientB = access.clientFor(module, second, second)
    await clientB.server.info()
    expect(handled).toBe(2)

    access.deny({ required: "bundled", observed: "system" })

    // Accepting B already retired A; the later policy denial retires B.
    expect(String(await clientA.server.info().catch((cause: unknown) => cause))).toContain(
      "retired by a newer accepted generation",
    )
    expect(String(await clientB.server.info().catch((cause: unknown) => cause))).toContain(
      "requires TLS CA mode bundled but reports system",
    )

    expect(handled).toBe(2)
    expect(() => access.clientFor(module, first, undefined)).toThrow("no longer available")

    const recovered = endpoint(server.url.toString(), 3)
    const clientC = access.clientFor(module, recovered, recovered)
    await clientC.server.info()
    expect(handled).toBe(3)

    expect(String(await clientA.server.info().catch((cause: unknown) => cause))).toContain(
      "retired by a newer accepted generation",
    )
    expect(String(await clientB.server.info().catch((cause: unknown) => cause))).toContain(
      "requires TLS CA mode bundled but reports system",
    )

    expect(handled).toBe(3)
  } finally {
    server.stop(true)
  }
})
