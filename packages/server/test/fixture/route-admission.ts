import { getVerifiedTlsCaModeIfAvailable, verifyTlsCaMode } from "@opencode/util/tls-ca"
import { Effect } from "effect"
import { existsSync } from "node:fs"
import path from "node:path"
import { ServerFetch } from "../../src/fetch"
import { ServerProcess } from "../../src/process"
import { createRoutes } from "../../src/routes"

// A new process per case. A previous listener must not supply this host's attestation.
const trial = process.argv[2]
const database = path.join(process.cwd(), "protected.sqlite")
const options = {
  hostname: "127.0.0.1",
  port: 0,
  password: "secret",
  config: { directory: process.cwd() },
  database: { path: database },
  models: { fetch: false },
  fs: { filewatcher: false },
}
let listened = false
let released = false
const boot = Effect.gen(function* () {
  if (trial === "unverified") {
    process.env.OPENCODE_TLS_CA_MODE = "bundled"
    yield* ServerFetch.build(createRoutes(options))
    return
  }
  if (trial === "after-listen") {
    verifyTlsCaMode("bundled")
    yield* ServerProcess.start<never, never>(options, {
      onListen: () =>
        Effect.sync(() => {
          listened = true
          process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"
          return Effect.sync(() => {
            released = true
          })
        }),
    })
    return
  }
  if (trial === "system") verifyTlsCaMode("system")
  if (trial === "drift") {
    verifyTlsCaMode("bundled")
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"
  }
  const handle = yield* ServerFetch.make(options)
  const response = yield* Effect.promise(() =>
    handle(
      new Request("http://opencode.local/api/info", { headers: { authorization: `Basic ${btoa("opencode:secret")}` } }),
    ),
  )
  return { status: response.status, body: yield* Effect.promise(() => response.json()) }
})
const result = await Effect.runPromise(Effect.scoped(boot)).then(
  (info) => ({ info }),
  (error) => ({ error: String(error), cause: error instanceof Error && error.cause ? String(error.cause) : undefined }),
)
console.log(
  "ROUTE " +
    JSON.stringify({
      ...result,
      listened,
      released,
      disk: existsSync(database),
      mode: getVerifiedTlsCaModeIfAvailable() ?? null,
    }),
)
