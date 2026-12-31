import { expect, test } from "bun:test"
import { ManagedClientAuthorityRetiredError, ManagedTlsPolicyError } from "@opencode/client/promise"
import { createMiniConnection, resolveMiniTarget } from "../src/mini"

for (const error of [new ManagedTlsPolicyError("system", "bundled"), new ManagedClientAuthorityRetiredError()]) {
  test("Mini does not replay a queued SDK mutation after " + error.name, async () => {
    let requests = 0
    let reconnects = 0
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        expect(request.method).toBe("POST")
        expect(new URL(request.url).pathname).toBe("/api/location/reload")
        requests++
        return new Response(null, { status: 204 })
      },
    })
    try {
      const endpoint = { url: server.url.toString() }
      const connection = createMiniConnection({
        endpoint,
        requiredTlsCaMode: "system",
        reconnect: async () => {
          reconnects++
          return endpoint
        },
      })
      const signal = new AbortController().signal
      if (error instanceof ManagedTlsPolicyError) connection.admission!.deny(error)
      else connection.admission!.retire(error)
      const result = await resolveMiniTarget({
        sdk: connection.sdk,
        reconnect: connection.reconnect,
        signal,
        resolve: (sdk) => sdk.location.reload(),
      }).catch((cause: unknown) => cause)
      expect(requests).toBe(0)
      expect(reconnects).toBe(0)
      expect(result).toBe(error)
      const fresh = await connection.reconnect!(signal)
      await fresh.location.reload()
      expect(reconnects).toBe(1)
      expect(requests).toBe(1)
    } finally {
      server.stop(true)
    }
  })
}
