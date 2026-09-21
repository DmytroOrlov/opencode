import { Effect, Deferred } from "effect"
import { HttpServer } from "effect/http"
import {
  getVerifiedTlsCaMode,
  getVerifiedTlsCaModeIfAvailable,
  verifyTlsCaMode,
  type TlsCaMode,
} from "@opencode/util/tls-ca"
import { ServerProcess } from "../../src/process"

const trial = process.argv[2]
if (trial !== "pre-ready" && trial !== "ready") throw new Error("Usage: tls-ca-reporting.ts <pre-ready|ready>")

const options = {
  hostname: "127.0.0.1",
  port: 0,
  password: "secret",
  app: { version: "tls-ca-reporting" },
  database: { path: ":memory:" },
  config: { directory: process.cwd(), project: false, content: "{}" },
  models: { fetch: false },
  fs: { filewatcher: false },
}

type Observation = {
  readonly status: number
  readonly retryAfter: string | null
  readonly hasTlsCaMode: boolean
  readonly tlsCaMode: string | null
  readonly version: unknown
  readonly pid: unknown
  readonly urls: unknown
  readonly paths: unknown
}

async function observe(base: string): Promise<Observation> {
  const response = await fetch(new URL("/api/info", base), {
    headers: { authorization: `Basic ${btoa("opencode:secret")}` },
  })
  const body = (await response.json()) as Record<string, unknown>
  return {
    status: response.status,
    retryAfter: response.headers.get("retry-after"),
    hasTlsCaMode: Object.hasOwn(body, "tlsCaMode"),
    tlsCaMode: typeof body.tlsCaMode === "string" ? body.tlsCaMode : null,
    version: body.version,
    pid: body.pid,
    urls: body.urls,
    paths: body.paths,
  }
}

function failVerification() {
  // The verifier is a runtime boundary for untyped callers.
  try {
    ;(verifyTlsCaMode as (mode: unknown) => unknown)("openssl")
  } catch {}
}

function strictThrows() {
  try {
    getVerifiedTlsCaMode()
    return false
  } catch {
    return true
  }
}

verifyTlsCaMode("bundled")

try {
  const observations = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const observed: Observation[] = []
        const release = yield* Deferred.make<void>()

        const inspect = (base: string) =>
          Effect.gen(function* () {
            const before = yield* Effect.promise(() => observe(base))
            yield* Effect.sync(failVerification)
            const failed = yield* Effect.promise(() => observe(base))
            yield* Effect.sync(() => void verifyTlsCaMode("bundled"))
            const recovered = yield* Effect.promise(() => observe(base))
            observed.push(before, failed, recovered)
          })

        if (trial === "pre-ready") {
          const server = yield* ServerProcess.start<never, never>(options, {
            onListen: (address) =>
              Effect.gen(function* () {
                const base = HttpServer.formatAddress(address)
                yield* Effect.forkChild(
                  inspect(base).pipe(
                    Effect.ensuring(Deferred.succeed(release, undefined)),
                    Effect.catchCause(() => Effect.void),
                  ),
                )
                yield* Deferred.await(release)
                return Effect.void
              }),
          })
          void server
        } else {
          const server = yield* ServerProcess.start<never, never>(options)
          yield* inspect(HttpServer.formatAddress(server.address))
        }

        return observed
      }),
    ),
  )

  console.log(
    `REPORT_EVIDENCE ${JSON.stringify({
      trial,
      runtime: process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.versions.node}`,
      observations,
      optionalAfterFinal: getVerifiedTlsCaModeIfAvailable() ?? null,
      strictAfterFinal: strictThrows() ? "throws" : (getVerifiedTlsCaMode() as TlsCaMode),
    })}`,
  )
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
