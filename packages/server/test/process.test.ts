import "./fixture/verified-tls"
import { afterAll, beforeAll, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { createConnection } from "node:net"
import { HttpServer, HttpServerRequest, HttpServerResponse } from "effect/http"
import { it } from "../../core/test/lib/effect"
import { ServerProcess } from "../src/process"

const repository = path.join(import.meta.dirname, "../../..")
const gateFixture = path.join(import.meta.dirname, "fixture/gate-a1.ts")
const reportingFixture = path.join(import.meta.dirname, "fixture/tls-ca-reporting.ts")
const rootPem = path.join(repository, "packages/cli/test/fixture/tls-ca-mode/root.pem")

const removedEnvironment = new Set([
  "BUN_OPTIONS",
  "NODE_OPTIONS",
  "BUN_BE_BUN",
  "OPENCODE_TLS_CA_BOOTSTRAPPED",
  "OPENCODE_TLS_CA_MODE",
  "NODE_TLS_REJECT_UNAUTHORIZED",
  "NODE_EXTRA_CA_CERTS",
  "NODE_USE_SYSTEM_CA",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
])

function cleanEnvironment() {
  const environment: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined || removedEnvironment.has(key)) continue
    environment[key] = value
  }
  return environment
}

async function runEvidence(command: ReadonlyArray<string>, cwd: string) {
  const child = Bun.spawn([...command], {
    cwd,
    env: cleanEnvironment(),
    stdout: "pipe",
    stderr: "pipe",
  })
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  const line = stdout
    .split("\n")
    .find((entry) => entry.startsWith("GATE_A1_EVIDENCE ") || entry.startsWith("REPORT_EVIDENCE "))
  return {
    pid: child.pid,
    exitCode,
    stdout,
    stderr,
    evidence: line ? (JSON.parse(line.slice(line.indexOf(" ") + 1)) as Record<string, unknown>) : undefined,
  }
}

function nodeExecutable() {
  const node = Bun.which("node")
  if (!node) throw new Error("The installed Node runtime is required for Gate A1 coverage")
  return node
}

async function packageDirectory(name: string, from: string) {
  return path.dirname(Bun.resolveSync(`${name}/package.json`, from))
}

async function ffiDirectory() {
  const store = path.join(repository, "node_modules/.bun")
  const entry = (await readdir(store)).find((name) => name.startsWith("ffi-rs@"))
  if (!entry) throw new Error("The installed ffi-rs package is required for the Node Gate A1 bundle")
  return path.join(store, entry, "node_modules/ffi-rs")
}

let nodeGate: { readonly file: string; readonly directory: string } | undefined

beforeAll(async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "opencode-node-gate-a1-"))
  const result = await Bun.build({
    entrypoints: [gateFixture],
    target: "node",
    format: "esm",
    outdir: directory,
    naming: "gate-a1.mjs",
    external: ["ffi-rs", "jsonc-parser", "@silvia-odwyer/photon-node"],
    throw: false,
  })
  if (!result.success || !result.outputs[0]) {
    await rm(directory, { recursive: true, force: true })
    throw new Error("Failed to build the Node Gate A1 fixture")
  }

  const modules = path.join(directory, "node_modules")
  await mkdir(path.join(modules, "@silvia-odwyer"), { recursive: true })
  await symlink(await ffiDirectory(), path.join(modules, "ffi-rs"), "dir")
  await symlink(
    await packageDirectory("jsonc-parser", path.join(repository, "packages/core")),
    path.join(modules, "jsonc-parser"),
    "dir",
  )
  await symlink(
    await packageDirectory("@silvia-odwyer/photon-node", path.join(repository, "packages/core")),
    path.join(modules, "@silvia-odwyer/photon-node"),
    "dir",
  )
  nodeGate = { file: result.outputs[0].path, directory }
}, 60_000)

afterAll(async () => {
  if (nodeGate) await rm(nodeGate.directory, { recursive: true, force: true })
})

async function gate(trial: "positive" | "mutation" | "disabled" | "c4-drift", runtime: "bun" | "node") {
  const directory = await mkdtemp(path.join(tmpdir(), `opencode-gate-a1-${runtime}-`))
  try {
    const command =
      runtime === "bun"
        ? [process.execPath, "--use-bundled-ca", gateFixture, trial, rootPem]
        : [nodeExecutable(), "--use-bundled-ca", "--no-warnings", nodeGate!.file, trial, rootPem]
    const result = await runEvidence(command, directory)
    if (result.exitCode !== 0) console.error(result.stderr)
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(result.evidence).toBeDefined()
    return result
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function report(trial: "pre-ready" | "ready") {
  const directory = await mkdtemp(path.join(tmpdir(), `opencode-report-${trial}-`))
  try {
    const result = await runEvidence([process.execPath, "--use-bundled-ca", reportingFixture, trial], directory)
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(result.evidence).toBeDefined()
    return result
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

test("Gate A1: Bun admits an unchanged verified bundled listener", async () => {
  const { evidence } = await gate("positive", "bun")
  expect(evidence).toMatchObject({
    trial: "positive",
    verification: "bundled",
    onListen: true,
    admitted: true,
    optional: "bundled",
    info: { status: 200, body: { version: "gate-a1", tlsCaMode: "bundled" } },
  })
  expect(evidence?.failure).toBeUndefined()
}, 30_000)

test("Gate A1: Bun rejects an invalidating default-set mutation before onListen", async () => {
  const { evidence } = await gate("mutation", "bun")
  expect(evidence).toMatchObject({
    trial: "mutation",
    verification: "bundled",
    mutation: { changed: true, rootPresent: true },
    mutationAfter: { preserved: true, rootPresent: true },
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
  expect(evidence?.info).toBeUndefined()
}, 30_000)

test("Gate A1: Bun rejects post-verification disabled checking before onListen", async () => {
  const { evidence } = await gate("disabled", "bun")
  expect(evidence).toMatchObject({
    trial: "disabled",
    verification: "bundled",
    disabledVerification: true,
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
  expect(evidence?.info).toBeUndefined()
}, 30_000)

test("Gate A1: Node admits an unchanged verified bundled listener", async () => {
  const { evidence } = await gate("positive", "node")
  expect(evidence).toMatchObject({
    trial: "positive",
    runtime: expect.stringMatching(/^node\//),
    verification: "bundled",
    onListen: true,
    admitted: true,
    optional: "bundled",
    info: { status: 200, body: { version: "gate-a1", tlsCaMode: "bundled" } },
  })
  expect(evidence?.failure).toBeUndefined()
}, 60_000)

test("Gate A1: Node rejects an invalidating default-set mutation before onListen", async () => {
  const { evidence } = await gate("mutation", "node")
  expect(evidence).toMatchObject({
    trial: "mutation",
    runtime: expect.stringMatching(/^node\//),
    verification: "bundled",
    mutation: { changed: true, rootPresent: true },
    mutationAfter: { preserved: true, rootPresent: true },
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
  expect(evidence?.info).toBeUndefined()
}, 60_000)

test("Gate A1: Node rejects post-verification disabled checking before onListen", async () => {
  const { evidence } = await gate("disabled", "node")
  expect(evidence).toMatchObject({
    trial: "disabled",
    runtime: expect.stringMatching(/^node\//),
    verification: "bundled",
    disabledVerification: true,
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
  expect(evidence?.info).toBeUndefined()
}, 60_000)

test("Gate A1: Bun post-verification C4 input strings do not change effective bundled trust", async () => {
  const { evidence } = await gate("c4-drift", "bun")
  expect(evidence).toMatchObject({
    trial: "c4-drift",
    verification: "bundled",
    c4Drift: {
      inputChanged: true,
      defaultsChanged: false,
      extraChanged: false,
      before: { trusted: false, handlers: 0 },
      after: { trusted: false, handlers: 0 },
      admission: "rejected",
    },
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect((evidence?.c4Drift as { before: { code?: string } }).before.code).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED/)
  expect(evidence?.info).toBeUndefined()
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
}, 30_000)

test("Gate A1: Node post-verification C4 input strings do not change effective bundled trust", async () => {
  const { evidence } = await gate("c4-drift", "node")
  expect(evidence).toMatchObject({
    trial: "c4-drift",
    runtime: expect.stringMatching(/^node\//),
    verification: "bundled",
    c4Drift: {
      inputChanged: true,
      defaultsChanged: false,
      extraChanged: false,
      before: { trusted: false, handlers: 0 },
      after: { trusted: false, handlers: 0 },
      admission: "rejected",
    },
    onListen: false,
    admitted: false,
    optional: null,
  })
  expect((evidence?.c4Drift as { before: { code?: string } }).before.code).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED/)
  expect(evidence?.info).toBeUndefined()
  expect(String(evidence?.failure)).toContain("Server cannot listen before effective TLS CA policy is verified")
}, 60_000)

test("a pre-ready report owner stops publishing invalidated evidence and reports fresh verification", async () => {
  const { pid, evidence } = await report("pre-ready")
  expect(evidence?.trial).toBe("pre-ready")
  const observations = evidence?.observations as ReadonlyArray<Record<string, unknown>>
  const [before, failed, recovered] = observations
  expect(before).toMatchObject({
    status: 503,
    retryAfter: "1",
    hasTlsCaMode: true,
    tlsCaMode: "bundled",
    version: "tls-ca-reporting",
    pid,
  })
  expect(failed).toMatchObject({ status: 503, retryAfter: "1", hasTlsCaMode: false, tlsCaMode: null })
  expect(recovered).toMatchObject({ status: 503, retryAfter: "1", hasTlsCaMode: true, tlsCaMode: "bundled" })
  for (const observation of observations) {
    expect(observation.pid).toBe(pid)
    expect(observation.urls).toEqual(before?.urls)
    expect(observation.paths).toEqual(before?.paths)
  }
  expect(evidence).toMatchObject({ optionalAfterFinal: "bundled", strictAfterFinal: "bundled" })
}, 30_000)

test("an existing ready report owner follows current evidence without reconstruction", async () => {
  const { pid, evidence } = await report("ready")
  expect(evidence?.trial).toBe("ready")
  const observations = evidence?.observations as ReadonlyArray<Record<string, unknown>>
  const [before, failed, recovered] = observations
  expect(before).toMatchObject({
    status: 200,
    retryAfter: null,
    hasTlsCaMode: true,
    tlsCaMode: "bundled",
    version: "tls-ca-reporting",
    pid,
  })
  expect(failed).toMatchObject({ status: 200, retryAfter: null, hasTlsCaMode: false, tlsCaMode: null })
  expect(recovered).toMatchObject({ status: 200, retryAfter: null, hasTlsCaMode: true, tlsCaMode: "bundled" })
  for (const observation of observations) {
    expect(observation.pid).toBe(pid)
    expect(observation.urls).toEqual(before?.urls)
    expect(observation.paths).toEqual(before?.paths)
  }
  expect(evidence).toMatchObject({ optionalAfterFinal: "bundled", strictAfterFinal: "bundled" })
}, 30_000)

test("rejects a forged TLS mode before an unverified host can listen", async () => {
  const child = Bun.spawn([process.execPath, new URL("./fixture/unverified-server.ts", import.meta.url).pathname], {
    stdout: "pipe",
    stderr: "pipe",
  })
  const [exitCode, stdout] = await Promise.all([child.exited, new Response(child.stdout).text()])
  expect(exitCode).toBe(0)
  expect(stdout).toContain("cannot listen before effective TLS CA policy is verified")
})

it.live("authenticates API requests behind the frontend transform while allowing browser preflight", () =>
  Effect.gen(function* () {
    const fallback = "fallback".repeat(256)
    const server = yield* ServerProcess.start<never, never>(
      {
        hostname: "127.0.0.1",
        port: 0,
        password: "secret",
        cors: ["http://192.168.1.10:3001", "https://example.com"],
        app: { version: "test-version" },
        database: { path: ":memory:" },
      },
      undefined,
      (api) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest
          const url = new URL(request.url, "http://localhost")
          if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname === "/openapi.json")
            return yield* api
          return HttpServerResponse.raw(fallback, { contentType: "text/plain" })
        }),
    )
    const response = yield* Effect.promise(() =>
      fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), {
        method: "OPTIONS",
        headers: {
          origin: "http://localhost:3000",
          "access-control-request-method": "GET",
          "access-control-request-headers": "authorization",
        },
      }),
    )

    expect(response.status).toBe(204)
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:3000")
    expect(response.headers.get("access-control-allow-headers")).toBe("authorization")

    const status = yield* Effect.promise(() =>
      fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), {
        headers: {
          authorization: `Basic ${btoa("opencode:secret")}`,
          origin: "http://localhost:3000",
        },
      }),
    )

    expect(status.status).toBe(200)
    expect(status.headers.get("access-control-allow-origin")).toBe("http://localhost:3000")
    expect(yield* Effect.promise(() => status.json())).toMatchObject({
      version: "test-version",
      tlsCaMode: "bundled",
    })

    yield* Effect.forEach(
      ["http://192.168.1.10:3001", "https://example.com", "https://untrusted.example.com"],
      (origin) =>
        Effect.gen(function* () {
          const allowed = origin === "https://untrusted.example.com" ? null : origin
          const preflight = yield* Effect.promise(() =>
            fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), {
              method: "OPTIONS",
              headers: {
                origin,
                "access-control-request-method": "GET",
                "access-control-request-headers": "authorization",
              },
            }),
          )
          expect(preflight.status).toBe(204)
          expect(preflight.headers.get("access-control-allow-origin")).toBe(allowed)

          const status = yield* Effect.promise(() =>
            fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), {
              headers: { origin, authorization: `Basic ${btoa("opencode:secret")}` },
            }),
          )
          expect(status.status).toBe(200)
          expect(status.headers.get("access-control-allow-origin")).toBe(allowed)
          yield* Effect.promise(() => status.arrayBuffer())

          const denied = yield* Effect.promise(() =>
            fetch(new URL("/api/info", HttpServer.formatAddress(server.address)), { headers: { origin } }),
          )
          expect(denied.status).toBe(401)
          expect(denied.headers.get("access-control-allow-origin")).toBe(allowed)
          yield* Effect.promise(() => denied.arrayBuffer())
        }),
    )

    const event = yield* Effect.promise(() =>
      fetch(new URL("/api/event", HttpServer.formatAddress(server.address)), {
        headers: {
          "accept-encoding": "br",
          authorization: `Basic ${btoa("opencode:secret")}`,
        },
      }),
    )
    expect(event.status).toBe(200)
    expect(event.headers.get("content-encoding")).toBeNull()
    expect(event.headers.get("vary")?.toLowerCase()).toContain("accept-encoding")
    const body = event.body
    if (!body) return yield* Effect.die(new Error("Event response has no body"))
    const reader = body.getReader()
    yield* Effect.promise(() => readUntil(reader, "server.connected"))
    yield* server.updateAvailable("2.0.0")
    yield* Effect.promise(() => readUntil(reader, "installation.update-available"))
    yield* server.updated("2.0.0")
    yield* Effect.promise(() => readUntil(reader, "installation.updated"))
    yield* Effect.promise(() => reader.cancel())

    const eventGzip = yield* Effect.promise(() =>
      fetch(new URL("/api/event", HttpServer.formatAddress(server.address)), {
        headers: {
          "accept-encoding": "gzip",
          authorization: `Basic ${btoa("opencode:secret")}`,
        },
      }),
    )
    expect(eventGzip.status).toBe(200)
    expect(eventGzip.headers.get("content-encoding")).toBe("gzip")
    expect(eventGzip.headers.get("cache-control")?.toLowerCase()).toContain("no-transform")
    expect(eventGzip.headers.get("vary")?.toLowerCase()).toContain("accept-encoding")
    const gzipBody = eventGzip.body
    if (!gzipBody) return yield* Effect.die(new Error("Gzip event response has no body"))
    const gzipReader = gzipBody.getReader()
    yield* Effect.promise(() => readUntil(gzipReader, "server.connected"))
    yield* server.updateAvailable("2.0.1")
    yield* Effect.promise(() => readUntil(gzipReader, "installation.update-available"))
    yield* Effect.promise(() => gzipReader.cancel())

    yield* Effect.forEach(["gzip;q=0", "*"], (acceptEncoding) =>
      Effect.gen(function* () {
        const plainEvent = yield* Effect.promise(() =>
          fetch(new URL("/api/event", HttpServer.formatAddress(server.address)), {
            headers: {
              "accept-encoding": acceptEncoding,
              authorization: `Basic ${btoa("opencode:secret")}`,
            },
          }),
        )
        expect(plainEvent.status).toBe(200)
        expect(plainEvent.headers.get("content-encoding")).toBeNull()
        expect(plainEvent.headers.get("vary")?.toLowerCase()).toContain("accept-encoding")
        const plainBody = plainEvent.body
        if (!plainBody) return yield* Effect.die(new Error("Plain event response has no body"))
        const plainReader = plainBody.getReader()
        yield* Effect.promise(() => readUntil(plainReader, "server.connected"))
        yield* Effect.promise(() => plainReader.cancel())
      }),
    )

    const missing = yield* Effect.promise(() =>
      fetch(new URL("/missing", HttpServer.formatAddress(server.address)), {
        headers: {
          "accept-encoding": "br",
          authorization: `Basic ${btoa("opencode:secret")}`,
        },
      }),
    )
    expect(missing.status).toBe(200)
    expect(missing.headers.get("content-encoding")).toBe("br")
    expect(missing.headers.get("content-type")).toBe("text/plain")
    expect(missing.headers.get("vary")?.toLowerCase()).toContain("accept-encoding")
    expect(yield* Effect.promise(() => missing.text())).toBe(fallback)

    yield* Effect.forEach(["/api", "/api/missing", "/openapi.json"], (pathname) =>
      Effect.gen(function* () {
        const response = yield* Effect.promise(() => fetch(new URL(pathname, HttpServer.formatAddress(server.address))))
        expect(response.status).toBe(401)
        expect(yield* Effect.promise(() => response.json())).toEqual({
          _tag: "UnauthorizedError",
          message: "Authentication required",
        })
      }),
    )

    yield* Effect.forEach(["/", "/workspace/example", "/_assets/app.js", "/icons/icon.svg", "/sw.js"], (pathname) =>
      Effect.gen(function* () {
        yield* Effect.forEach(["GET", "HEAD"], (method) =>
          Effect.gen(function* () {
            yield* Effect.forEach([undefined, `Basic ${btoa("opencode:wrong")}`], (authorization) =>
              Effect.gen(function* () {
                const response = yield* Effect.promise(() =>
                  fetch(new URL(pathname, HttpServer.formatAddress(server.address)), {
                    method,
                    headers: authorization ? { authorization } : undefined,
                  }),
                )
                expect(response.status).toBe(200)
                expect(response.headers.get("www-authenticate")).toBeNull()
                expect(yield* Effect.promise(() => response.text())).toBe(method === "HEAD" ? "" : fallback)
              }),
            )
            const response = yield* Effect.promise(() =>
              fetch(new URL(pathname, HttpServer.formatAddress(server.address)), {
                method,
                headers: { authorization: `Basic ${btoa("opencode:secret")}` },
              }),
            )
            expect(response.status).toBe(200)
            expect(yield* Effect.promise(() => response.text())).toBe(method === "HEAD" ? "" : fallback)
          }),
        )
      }),
    )
  }),
)

it.live("pairing links sign in browsers with a cookie and API clients with a token", () =>
  Effect.gen(function* () {
    const server = yield* ServerProcess.start<never, never>({
      hostname: "127.0.0.1",
      port: 0,
      password: "secret",
      app: { version: "test-version" },
      database: { path: ":memory:" },
      // Pairing reads managed policy, which loads config.
      models: { fetch: false },
    })
    const base = HttpServer.formatAddress(server.address)
    const request = (pathname: string, init?: RequestInit) =>
      Effect.promise(() => fetch(new URL(pathname, base), { redirect: "manual", ...init }))
    const pair = Effect.gen(function* () {
      const response = yield* request("/api/pair", {
        method: "POST",
        headers: { authorization: `Basic ${btoa("opencode:secret")}` },
      })
      expect(response.status).toBe(200)
      return (yield* Effect.promise(() => response.json())) as { code: string; expires_in: number }
    })

    const rejected = yield* request("/api/pair", { method: "POST" })
    expect(rejected.status).toBe(401)
    expect(rejected.headers.get("www-authenticate")).toBe('Basic realm="Secure Area"')
    // A Basic challenge on fetch makes browsers show a native prompt instead of the app's sign-in screen.
    const fetched = yield* request("/api/info", { headers: { "sec-fetch-mode": "cors" } })
    expect(fetched.status).toBe(401)
    expect(fetched.headers.get("www-authenticate")).toBeNull()

    const browser = yield* pair
    expect(browser.expires_in).toBe(300)
    // Browser HTML navigation redirects to the web app fragment without consuming the code or setting cookies.
    const redirect = yield* request(`/auth/connect/${browser.code}`, { headers: { accept: "text/html" } })
    expect(redirect.status).toBe(302)
    expect(redirect.headers.get("location")).toBe(`/#pair=${encodeURIComponent(browser.code)}`)
    expect(redirect.headers.get("cache-control")).toBe("no-store")
    expect(redirect.headers.get("set-cookie")).toBeNull()

    // The web app redeems the code explicitly via JSON and authenticates with HTTP Basic token credentials.
    const browserRedeemed = yield* request(`/auth/connect/${browser.code}`, {
      headers: { accept: "application/json" },
    })
    expect(browserRedeemed.status).toBe(200)
    const browserSession = (yield* Effect.promise(() => browserRedeemed.json())) as { token: string }
    expect(
      (
        yield* request("/api/info", {
          headers: { authorization: `Basic ${btoa(`opencode:${browserSession.token}`)}` },
        })
      ).status,
    ).toBe(200)
    // Legacy session cookies are never accepted.
    const legacyCookie = `opencode_session_${new URL(base).port}=${browserSession.token}`
    expect((yield* request("/api/info", { headers: { cookie: legacyCookie } })).status).toBe(401)
    expect((yield* request(`/auth/connect/${browser.code}`, { headers: { accept: "application/json" } })).status).toBe(
      401,
    )

    const client = yield* pair
    const redeemed = yield* request(`/auth/connect/${client.code}`)
    expect(redeemed.status).toBe(200)
    const session = (yield* Effect.promise(() => redeemed.json())) as { token: string }
    expect(
      (yield* request("/api/info", { headers: { authorization: `Basic ${btoa(`opencode:${session.token}`)}` } }))
        .status,
    ).toBe(200)
    expect((yield* request(`/auth/connect/${client.code}`)).status).toBe(401)
    expect((yield* request("/auth/connect/unknown")).status).toBe(401)
  }),
)

async function readUntil(reader: ReadableStreamDefaultReader<Uint8Array>, expected: string) {
  while (true) {
    const next = await reader.read()
    if (next.done) throw new Error(`Event stream ended before ${expected}`)
    if (new TextDecoder().decode(next.value).includes(expected)) return
  }
}

it.live("server info lists remote URLs alongside local addresses while they are available", () =>
  Effect.gen(function* () {
    const remote = { urls: ["https://example.opentunnel.xyz"] as ReadonlyArray<string> }
    const server = yield* ServerProcess.start<never, never>(
      { hostname: "127.0.0.1", port: 0, password: "secret", database: { path: ":memory:" } },
      undefined,
      undefined,
      () => remote.urls,
    )
    const base = HttpServer.formatAddress(server.address)
    const info = () =>
      Effect.promise(() =>
        fetch(new URL("/api/info", base), { headers: { authorization: `Basic ${btoa("opencode:secret")}` } }).then(
          (response) => response.json() as Promise<{ urls: ReadonlyArray<string> }>,
        ),
      )

    expect((yield* info()).urls).toEqual([base, "https://example.opentunnel.xyz"])
    remote.urls = []
    expect((yield* info()).urls).toEqual([base])
  }),
)

function rawHttpStatus(port: number, rawTarget: string, extraHeaders = "") {
  return new Promise<number>((resolve, reject) => {
    const socket = createConnection({ host: "127.0.0.1", port })
    let data = ""
    socket.on("connect", () => {
      socket.write(`GET ${rawTarget} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n${extraHeaders}Connection: close\r\n\r\n`)
    })
    socket.on("data", (chunk) => {
      data += chunk.toString("utf8")
    })
    socket.on("end", () => {
      const match = /^HTTP\/1\.1 (\d{3})/.exec(data)
      if (!match) return reject(new Error(`Unexpected HTTP response: ${JSON.stringify(data.slice(0, 200))}`))
      resolve(Number(match[1]))
    })
    socket.on("error", reject)
  })
}

it.live("rejects raw path-traversal ticket smuggling, //api cross-site bypass, and malformed //host URLs cleanly", () =>
  Effect.gen(function* () {
    const server = yield* ServerProcess.start<never, never>({
      hostname: "127.0.0.1",
      port: 0,
      password: "secret",
      database: { path: ":memory:" },
    })
    const port = Number(new URL(HttpServer.formatAddress(server.address)).port)
    const auth = `Authorization: Basic ${btoa("opencode:secret")}\r\n`

    expect(
      yield* Effect.promise(() =>
        rawHttpStatus(port, "/api/experimental/machine/file/read;path=gpu%3A%2Fetc%2Fpasswd&a=/../read?ticket=1"),
      ),
    ).toBe(401)
    expect(
      yield* Effect.promise(() =>
        rawHttpStatus(port, "/x/%2e%2e/api/experimental/machine/file/read?path=gpu%3A%2Fetc%2Fpasswd&ticket=1"),
      ),
    ).toBe(401)
    expect(yield* Effect.promise(() => rawHttpStatus(port, "//a:b/api/info"))).toBe(401)
    expect(yield* Effect.promise(() => rawHttpStatus(port, "//a:b/api/info", auth))).toBe(404)
    expect(
      yield* Effect.promise(() =>
        rawHttpStatus(
          port,
          "//api/info",
          `${auth}Sec-Fetch-Site: cross-site\r\nSec-Fetch-Mode: navigate\r\n`,
        ),
      ),
    ).toBe(403)
  }),
)

it.live("advertises a 60 s HTTP/1.1 Keep-Alive timeout", () =>
  Effect.gen(function* () {
    const server = yield* ServerProcess.start<never, never>({
      hostname: "127.0.0.1",
      port: 0,
      password: "secret",
      database: { path: ":memory:" },
    })
    const port = Number(new URL(HttpServer.formatAddress(server.address)).port)
    const auth = `Basic ${btoa("opencode:secret")}`
    const head = yield* Effect.promise(
      () =>
        new Promise<string>((resolve, reject) => {
          const socket = createConnection({ host: "127.0.0.1", port })
          let data = ""
          let settled = false
          const done = (fn: () => void) => {
            if (settled) return
            settled = true
            socket.destroy()
            fn()
          }
          socket.on("connect", () => {
            socket.write(`GET /api/info HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nAuthorization: ${auth}\r\n\r\n`)
          })
          socket.on("data", (chunk) => {
            data += chunk.toString("utf8")
            const end = data.indexOf("\r\n\r\n")
            if (end !== -1) done(() => resolve(data.slice(0, end)))
          })
          socket.on("end", () => done(() => reject(new Error(`Unexpected EOF: ${JSON.stringify(data.slice(0, 200))}`))))
          socket.on("error", (err) => done(() => reject(err)))
        }),
    )

    expect(head).toMatch(/^HTTP\/1\.1 200\b/)
    expect(head).toMatch(/\r\nconnection:\s*keep-alive\b/i)
    expect(head).toMatch(/\r\nkeep-alive:\s*timeout=60\b/i)
  }),
)
