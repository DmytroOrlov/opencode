import { readFileSync } from "node:fs"
import { createServer, get as httpsGet } from "node:https"
import path from "node:path"
import tls from "node:tls"
import { Effect } from "effect"
import { HttpServer } from "effect/http"
import { getVerifiedTlsCaModeIfAvailable, verifyTlsCaMode } from "@opencode/util/tls-ca"
import { ServerProcess } from "../../src/process"

const [trial, rootPath] = process.argv.slice(2)

if ((trial !== "positive" && trial !== "mutation" && trial !== "disabled" && trial !== "c4-drift") || !rootPath)
  throw new Error("Usage: gate-a1.ts <positive|mutation|disabled|c4-drift> <root.pem>")

function normalizePem(value: string) {
  const clean = value.replace(/\r/g, "")
  const begin = "-----BEGIN CERTIFICATE-----"
  const end = "-----END CERTIFICATE-----"
  const first = clean.indexOf(begin)
  const last = clean.lastIndexOf(end)
  if (first === -1 || last === -1) return clean.trim()
  return `${begin}\n${clean.slice(first + begin.length, last).replace(/\s/g, "")}\n${end}`
}

function defaultSet() {
  return tls.getCACertificates("default").map(normalizePem)
}

let onListen = false
let listenAddress: string | undefined
let mutation:
  | {
      readonly changed: boolean
      readonly rootPresent: boolean
      readonly before: number
      readonly after: number
    }
  | undefined
let mutationAfter: { readonly preserved: boolean; readonly rootPresent: boolean } | undefined
let appliedDefaults: string[] | undefined

let verification: string | undefined
let admitted = false
let info: { readonly status: number; readonly body: unknown } | undefined
let failure: string | undefined
let c4Drift:
  | {
      readonly inputChanged: boolean
      readonly defaultsChanged: boolean
      readonly extraChanged: boolean
      readonly before: { readonly trusted: boolean; readonly handlers: number; readonly code?: string }
      readonly after: { readonly trusted: boolean; readonly handlers: number; readonly code?: string }
      readonly admission: "admitted" | "rejected"
    }
  | undefined

try {
  verification = verifyTlsCaMode("bundled")
} catch (error) {
  console.log(
    `GATE_A1_EVIDENCE ${JSON.stringify({
      trial,
      runtime: process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.versions.node}`,
      verification: false,
      message: error instanceof Error ? error.message : String(error),
    })}`,
  )
  process.exit(1)
}

if (trial === "c4-drift") {
  const fixture = path.dirname(rootPath)
  let hits = 0
  const server = createServer(
    { cert: readFileSync(path.join(fixture, "server.pem")), key: readFileSync(path.join(fixture, "server.key")) },
    (_request, response) => {
      hits++
      response.end("trusted")
    },
  )
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("The C4 drift probe did not bind a TCP port")
  const probe = () =>
    new Promise<{ readonly trusted: boolean; readonly handlers: number; readonly code?: string }>((resolve) => {
      const before = hits
      const request = httpsGet(
        { host: "127.0.0.1", port: address.port, rejectUnauthorized: true, timeout: 5_000 },
        (response) => {
          response.resume()
          response.on("end", () => resolve({ trusted: response.statusCode === 200, handlers: hits - before }))
        },
      )
      request.on("error", (error: NodeJS.ErrnoException) =>
        resolve({ trusted: false, handlers: hits - before, code: error.code }),
      )
    })
  const defaultsBefore = defaultSet()
  const extraBefore = tls.getCACertificates("extra").length
  const before = await probe()
  process.env.NODE_EXTRA_CA_CERTS = rootPath
  process.env.SSL_CERT_FILE = rootPath
  process.env.SSL_CERT_DIR = path.join(fixture, "ssl-cert-dir")
  const defaultsAfter = defaultSet()
  const extraAfter = tls.getCACertificates("extra").length
  const after = await probe()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  c4Drift = {
    inputChanged: true,
    defaultsChanged: JSON.stringify(defaultsBefore) !== JSON.stringify(defaultsAfter),
    extraChanged: extraBefore !== extraAfter,
    before,
    after,
    admission: "rejected",
  }
}

if (trial === "mutation") {
  const root = readFileSync(rootPath, "utf8")
  const before = defaultSet()
  tls.setDefaultCACertificates([...tls.getCACertificates("default"), root])
  const after = defaultSet()
  appliedDefaults = after
  mutation = {
    changed: JSON.stringify(before) !== JSON.stringify(after),
    rootPresent: after.includes(normalizePem(root)),
    before: before.length,
    after: after.length,
  }
  if (!mutation.changed || !mutation.rootPresent) {
    console.log(
      `GATE_A1_EVIDENCE ${JSON.stringify({
        trial,
        runtime: process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.versions.node}`,
        verification,
        limitation: "The runtime did not expose the mutated default CA membership",
        mutation,
      })}`,
    )
    process.exit(0)
  }
}

if (trial === "disabled") process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0"

try {
  const result = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const server = yield* ServerProcess.start<never, never>(
          {
            hostname: "127.0.0.1",
            port: 0,
            password: "secret",
            app: { version: "gate-a1" },
            database: { path: ":memory:" },
            config: { directory: process.cwd(), project: false, content: "{}" },
            models: { fetch: false },
            fs: { filewatcher: false },
          },
          {
            onListen: (address) =>
              Effect.sync(() => {
                onListen = true
                listenAddress = HttpServer.formatAddress(address)
              }).pipe(Effect.as(Effect.void)),
          },
        )
        admitted = true
        const response = yield* Effect.promise(() =>
          fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), {
            headers: { authorization: `Basic ${btoa("opencode:secret")}` },
          }),
        )
        return { status: response.status, body: yield* Effect.promise(() => response.json()) }
      }),
    ),
  )
  info = result
} catch (error) {
  failure = error instanceof Error ? error.message : String(error)
}

if (trial === "mutation" && appliedDefaults) {
  const current = defaultSet()
  mutationAfter = {
    preserved: JSON.stringify(current) === JSON.stringify(appliedDefaults),
    rootPresent: current.includes(normalizePem(readFileSync(rootPath, "utf8"))),
  }
}

if (c4Drift) c4Drift = { ...c4Drift, admission: admitted ? "admitted" : "rejected" }

console.log(
  `GATE_A1_EVIDENCE ${JSON.stringify({
    trial,
    runtime: process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.versions.node}`,
    verification,
    mutation,
    mutationAfter,
    c4Drift,
    disabledVerification: process.env.NODE_TLS_REJECT_UNAUTHORIZED === "0",
    onListen,
    listenAddress,
    admitted,
    info,
    failure,
    optional: getVerifiedTlsCaModeIfAvailable() ?? null,
  })}`,
)
