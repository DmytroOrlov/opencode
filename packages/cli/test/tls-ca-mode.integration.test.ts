import { afterAll, beforeAll, expect, test } from "bun:test"
import { X509Certificate } from "node:crypto"
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { createServer } from "node:https"
import net from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { connect as tlsConnect } from "node:tls"
import { OPENCODE_VERSION } from "../src/version"
import { ServiceConfig } from "../src/services/service-config"
import { isolatedEnv } from "./fixture/environment"
import {
  bootstrapObservation,
  cleanEnvironment,
  fixtureDirectory,
  hostilePreload,
  hostilePreloadCjs,
  markerPids,
  nodeExecutable,
  runProcess,
  structuredLine,
} from "./fixture/tls-ca-mode/harness"
import {
  buildNodeBootstrapObservation,
  buildNodeInferenceProbe,
  buildNodeManagedAcquisition,
} from "./fixture/tls-ca-mode/node-bundle"

function findFreePort() {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      if (!address || typeof address === "string") return reject(new Error("No test port was allocated"))
      server.close(() => resolve(address.port))
    })
    server.on("error", reject)
  })
}

const installedNodeVersion = Bun.spawnSync([nodeExecutable(), "--version"]).stdout.toString().trim().slice(1)

const mixedArguments = [
  "command",
  "",
  "argument with spaces",
  "--flag=value",
  "--",
  "--tls-ca-mode=system",
  "literal tail",
]

let nodeBundle: Awaited<ReturnType<typeof buildNodeBootstrapObservation>>
let nodeManagedAcquisition: Awaited<ReturnType<typeof buildNodeManagedAcquisition>>
let nodeInference: Awaited<ReturnType<typeof buildNodeInferenceProbe>>

beforeAll(async () => {
  nodeBundle = await buildNodeBootstrapObservation()
  nodeManagedAcquisition = await buildNodeManagedAcquisition()
  nodeInference = await buildNodeInferenceProbe()
}, 30_000)

afterAll(async () => {
  await Promise.all([nodeBundle?.dispose(), nodeManagedAcquisition?.dispose(), nodeInference?.dispose()])
})

function isolatedTlsEnvironment(root: string) {
  const environment = isolatedEnv(root)
  return cleanEnvironment(
    Object.fromEntries(
      Object.entries(environment).filter((entry): entry is [string, string] => entry[1] !== undefined),
    ),
  )
}

type IncumbentMode = "bundled" | "system" | "unknown"

function managedIncumbent(root: string, mode: IncumbentMode = "system") {
  let requests = 0
  let authorized = 0
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/api/info") return new Response(null, { status: 404 })
      if (request.headers.get("authorization") !== "Basic " + btoa("opencode:private"))
        return new Response(null, { status: 401 })
      requests++
      authorized++
      return Response.json({
        version: OPENCODE_VERSION,
        pid: process.pid,
        urls: [new URL(request.url).origin],
        paths: { tmp: root },
        ...(mode === "unknown" ? {} : { tlsCaMode: mode }),
      })
    },
  })
  return {
    server,
    info: {
      id: crypto.randomUUID(),
      version: OPENCODE_VERSION,
      url: server.url.toString(),
      pid: process.pid,
      password: "private",
    },
    get requests() {
      return requests
    },
    get authorized() {
      return authorized
    },
  }
}

function tlsErrorMatches(value: unknown) {
  const serialized = JSON.stringify(value)
  return /UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate|unable to verify|UnknownIssuer/i.test(serialized)
}

const inferenceText = "fixture inference text"

const chatChunk = (text: string) =>
  `data: ${JSON.stringify({
    id: "response-1",
    object: "chat.completion.chunk",
    created: 0,
    model: "api-model",
    choices: [{ index: 0, delta: { content: text }, finish_reason: "stop" }],
  })}\n\ndata: [DONE]\n\n`

type InferencePeer = {
  readonly url: string
  readonly localhostUrl: string
  readonly requests: Array<{ method: string; path: string; body: string }>
  readonly tcpConnections: () => number
  readonly tlsFailures: () => number
  readonly secureConnections: () => number
  reset: () => void
  stop: () => Promise<void>
}

async function startInferencePeer(certFile: string, keyFile: string): Promise<InferencePeer> {
  const [cert, key] = await Promise.all([readFile(certFile, "utf8"), readFile(keyFile, "utf8")])
  const requests: InferencePeer["requests"] = []
  let tcpConnections = 0
  let tlsFailures = 0
  let secureConnections = 0

  const server = createServer({ cert, key }, (request, response) => {
    const chunks: Buffer[] = []
    request.on("data", (chunk) => chunks.push(Buffer.from(chunk)))
    request.on("end", () => {
      const url = new URL(request.url ?? "/", "https://peer.test")
      requests.push({
        method: request.method ?? "",
        path: url.pathname,
        body: Buffer.concat(chunks).toString("utf8"),
      })
      const inference = url.pathname.endsWith("/chat/completions")
      response.writeHead(200, {
        "content-type": inference ? "text/event-stream" : "text/plain",
        "cache-control": "no-cache",
      })
      response.end(inference ? chatChunk(inferenceText) : "ok")
    })
  })
  server.on("connection", () => {
    tcpConnections++
  })
  server.on("tlsClientError", () => {
    tlsFailures++
  })
  server.on("secureConnection", () => {
    secureConnections++
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", resolve)
  })
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("No inference peer port was allocated")
  const port = address.port

  return {
    url: `https://127.0.0.1:${port}`,
    localhostUrl: `https://localhost:${port}`,
    requests,
    tcpConnections: () => tcpConnections,
    tlsFailures: () => tlsFailures,
    secureConnections: () => secureConnections,
    reset() {
      requests.length = 0
      tcpConnections = 0
      tlsFailures = 0
      secureConnections = 0
    },
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}

async function explicitInferenceControl(peer: InferencePeer, root: string, url = peer.url) {
  const response = await fetch(`${url}/control`, { tls: { ca: root } })
  const body = await response.text()
  expect(response.status).toBe(200)
  expect(body).toBe("ok")
  return { status: response.status, body }
}

const tlsAttempts = (peer: InferencePeer) => peer.tcpConnections() + peer.tlsFailures() + peer.secureConnections()

async function assertRecordedIdentityCertificate(file: string, certificate: X509Certificate) {
  const recorded = JSON.parse(await readFile(path.join(fixtureDirectory, "identity-certificates.json"), "utf8"))
  expect(recorded.certificates[file]).toMatchObject({
    subject: certificate.subject,
    issuer: certificate.issuer,
    fingerprint256: certificate.fingerprint256,
    subjectAltName: certificate.subjectAltName ?? null,
    validFrom: certificate.validFrom,
    validTo: certificate.validTo,
  })
}

async function plainFetchControl(runtime: "bun" | "node", url: string, extra: Record<string, string> = {}) {
  const script =
    'fetch(process.env.TLS_CA_PROBE_URL).then(async (response) => { console.log("PROBE_RESPONSE", response.status, await response.text()) }).catch((error) => { console.error(error); process.exit(1) })'
  const command = runtime === "bun" ? [process.execPath, "-e", script] : [nodeExecutable(), "-e", script]
  return runProcess(command, {
    env: cleanEnvironment({ TLS_CA_PROBE_URL: url, ...extra }),
  })
}

async function runInference(
  runtime: "bun" | "node",
  sender: "native" | "aisdk",
  mode: "bundled" | "system",
  baseURL: string,
  extra: Record<string, string> = {},
) {
  const sourceDriver = path.join(import.meta.dirname, "../../core/test/fixture/tls-ca-inference.ts")
  const command =
    runtime === "bun"
      ? [
          process.execPath,
          "--conditions=browser",
          path.join(fixtureDirectory, "inference-probe.ts"),
          `--tls-ca-mode=${mode}`,
        ]
      : [
          nodeExecutable(),
          "--experimental-ffi",
          "--conditions=browser",
          "--no-warnings",
          "--disable-warning=ExperimentalWarning",
          nodeInference.file,
          `--tls-ca-mode=${mode}`,
        ]
  const environment = cleanEnvironment({
    TLS_CA_INFERENCE_SENDER: sender,
    TLS_CA_INFERENCE_BASE_URL: baseURL,
    TLS_CA_INFERENCE_PROMPT: "Say hello.",
    TLS_CA_INFERENCE_DRIVER: runtime === "bun" ? sourceDriver : nodeInference.driver,
    ...extra,
  })
  const result = await runProcess(command, { env: environment })
  await Bun.sleep(50)
  return result
}

function tlsFailureCode(url: string, ca: string, servername: string) {
  return new Promise<string>((resolve) => {
    const target = new URL(url)
    const socket = tlsConnect({
      host: target.hostname,
      port: Number(target.port),
      ca,
      servername,
      rejectUnauthorized: true,
    })
    socket.once("error", (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message))
    socket.once("secureConnect", () => {
      socket.destroy()
      resolve("connected")
    })
  })
}

function tlsFailureEvidence(value: unknown) {
  const serialized = JSON.stringify(value)
  expect(serialized).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate|unable to verify|UnknownIssuer/i)
  expect(serialized).not.toMatch(/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/i)
  return serialized
}

function recordEvidence(label: string, value: Record<string, unknown>) {
  if (process.env.TLS_CA_EVIDENCE !== "1") return
  console.log(`TLS_CA_EVIDENCE ${JSON.stringify({ label, ...value })}`)
}

test("verified system policy trusts an allowed extra CA through ordinary HTTPS fetch", async () => {
  const cert = await Bun.file(path.join(fixtureDirectory, "server.pem")).text()
  const key = await Bun.file(path.join(fixtureDirectory, "server.key")).text()
  let handled = 0
  const server = Bun.serve({
    port: await findFreePort(),
    hostname: "127.0.0.1",
    tls: { cert, key },
    fetch() {
      handled++
      return new Response("ok")
    },
  })
  const url = `https://localhost:${server.port}`

  try {
    const result = await runProcess(
      [
        process.execPath,
        "--conditions=browser",
        path.join(fixtureDirectory, "bootstrap-probe.ts"),
        "--tls-ca-mode=system",
        "--",
        url,
      ],
      {
        env: cleanEnvironment({
          NODE_EXTRA_CA_CERTS: path.join(fixtureDirectory, "root.pem"),
        }),
      },
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(handled).toBe(1)
    expect(structuredLine(result.stdout, "TLS_ATTEMPT")).toMatchObject({
      runtime: expect.stringMatching(/^bun\//),
      mode: "system",
      url,
    })
    expect(structuredLine(result.stdout, "TLS_RESPONSE")).toMatchObject({ status: 200, body: "ok" })
  } finally {
    server.stop(true)
  }
}, 30_000)

test("verified bundled policy rejects an untrusted TLS root before HTTP handling", async () => {
  const cert = await Bun.file(path.join(fixtureDirectory, "server.pem")).text()
  const key = await Bun.file(path.join(fixtureDirectory, "server.key")).text()
  const root = await Bun.file(path.join(fixtureDirectory, "root.pem")).text()
  let handled = 0
  const server = Bun.serve({
    port: await findFreePort(),
    hostname: "127.0.0.1",
    tls: { cert, key },
    fetch() {
      handled++
      return new Response("ok")
    },
  })
  const url = `https://localhost:${server.port}`

  try {
    const control = await fetch(url, { tls: { ca: root } })
    expect(control.status).toBe(200)
    expect(handled).toBe(1)
    handled = 0

    const directProbe = await runProcess(
      [process.execPath, "--use-bundled-ca", path.join(fixtureDirectory, "probe.ts"), url],
      { env: cleanEnvironment() },
    )
    expect(directProbe.exitCode).not.toBe(0)
    expect(directProbe.stderr).not.toBe("")

    const result = await runProcess(
      [
        process.execPath,
        "--conditions=browser",
        path.join(fixtureDirectory, "bootstrap-probe.ts"),
        "--tls-ca-mode=bundled",
        "--",
        url,
      ],
      {
        env: cleanEnvironment({
          BUN_OPTIONS: "--use-system-ca",
          NODE_OPTIONS: "--use-system-ca",
          NODE_EXTRA_CA_CERTS: path.join(fixtureDirectory, "root.pem"),
          NODE_TLS_REJECT_UNAUTHORIZED: "0",
          SSL_CERT_FILE: path.join(fixtureDirectory, "root.pem"),
        }),
      },
    )

    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).not.toBe("")
    expect(structuredLine(result.stdout, "TLS_ATTEMPT")).toMatchObject({
      runtime: expect.stringMatching(/^bun\//),
      mode: "bundled",
      url,
    })
    const failure = structuredLine(result.stdout, "TLS_ERROR")
    expect(tlsErrorMatches(failure.error)).toBe(true)
    expect(handled).toBe(0)
  } finally {
    server.stop(true)
  }
}, 30_000)

test("Node source system policy trusts an allowed extra CA through ordinary HTTPS fetch", async () => {
  const cert = await Bun.file(path.join(fixtureDirectory, "server.pem")).text()
  const key = await Bun.file(path.join(fixtureDirectory, "server.key")).text()
  let handled = 0
  const server = Bun.serve({
    port: await findFreePort(),
    hostname: "127.0.0.1",
    tls: { cert, key },
    fetch() {
      handled++
      return new Response("ok")
    },
  })
  const url = `https://localhost:${server.port}`

  try {
    const result = await runProcess(
      [nodeExecutable(), nodeBundle.file, "--tls-ca-mode=system", `--https-probe=${url}`],
      {
        env: cleanEnvironment({
          NODE_EXTRA_CA_CERTS: path.join(fixtureDirectory, "root.pem"),
        }),
      },
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(handled).toBe(1)
    expect(structuredLine(result.stdout, "TLS_ATTEMPT")).toMatchObject({
      runtime: expect.stringMatching(/^node\//),
      mode: "system",
      url,
    })
    expect(structuredLine(result.stdout, "TLS_RESPONSE")).toMatchObject({ status: 200, body: "ok" })
  } finally {
    server.stop(true)
  }
}, 30_000)

test("Node source bundled policy rejects an untrusted TLS root before HTTP handling", async () => {
  const cert = await Bun.file(path.join(fixtureDirectory, "server.pem")).text()
  const key = await Bun.file(path.join(fixtureDirectory, "server.key")).text()
  const root = await Bun.file(path.join(fixtureDirectory, "root.pem")).text()
  let handled = 0
  const server = Bun.serve({
    port: await findFreePort(),
    hostname: "127.0.0.1",
    tls: { cert, key },
    fetch() {
      handled++
      return new Response("ok")
    },
  })
  const url = `https://localhost:${server.port}`

  try {
    const control = await fetch(url, { tls: { ca: root } })
    expect(control.status).toBe(200)
    expect(handled).toBe(1)
    handled = 0

    const result = await runProcess(
      [nodeExecutable(), nodeBundle.file, "--tls-ca-mode=bundled", `--https-probe=${url}`],
      {
        env: cleanEnvironment({
          NODE_EXTRA_CA_CERTS: path.join(fixtureDirectory, "root.pem"),
          NODE_TLS_REJECT_UNAUTHORIZED: "0",
          SSL_CERT_FILE: path.join(fixtureDirectory, "root.pem"),
        }),
      },
    )

    expect(result.exitCode).not.toBe(0)
    expect(structuredLine(result.stdout, "TLS_ATTEMPT")).toMatchObject({
      runtime: expect.stringMatching(/^node\//),
      mode: "bundled",
      url,
    })
    const failure = structuredLine(result.stdout, "TLS_ERROR")
    expect(tlsErrorMatches(failure.error)).toBe(true)
    expect(handled).toBe(0)
  } finally {
    server.stop(true)
  }
}, 30_000)

for (const runtime of ["bun", "node"] as const) {
  for (const sender of ["native", "aisdk"] as const) {
    test(`C1 ${runtime} ${sender} default inference loads a permitted extra CA and returns fixture text`, async () => {
      const rootPath = path.join(fixtureDirectory, "root.pem")
      const root = await readFile(rootPath, "utf8")
      const peer = await startInferencePeer(
        path.join(fixtureDirectory, "server.pem"),
        path.join(fixtureDirectory, "server.key"),
      )
      try {
        const control = await explicitInferenceControl(peer, root)
        peer.reset()

        const result = await runInference(runtime, sender, "system", `${peer.url}/v1`, {
          NODE_EXTRA_CA_CERTS: rootPath,
        })

        expect(result.exitCode).toBe(0)
        expect(result.stderr).toBe("")
        expect(structuredLine(result.stdout, "INFERENCE_VERIFIED")).toMatchObject({
          runtime: runtime === "bun" ? expect.stringMatching(/^bun\//) : expect.stringMatching(/^node\//),
          mode: "system",
          sender,
          path: "/v1/chat/completions",
        })
        expect(structuredLine(result.stdout, "INFERENCE_ATTEMPT")).toMatchObject({ mode: "system", sender })
        expect(structuredLine(result.stdout, "INFERENCE_RESULT")).toMatchObject({
          ok: true,
          text: inferenceText,
          mode: "system",
          sender,
        })
        expect(peer.requests).toHaveLength(1)
        expect(peer.requests[0]).toMatchObject({ method: "POST", path: "/v1/chat/completions" })
        const body = JSON.parse(peer.requests[0]!.body)
        expect(body.model).toBe("api-model")
        expect(JSON.stringify(body)).toContain("Say hello.")
        expect(peer.secureConnections()).toBe(1)
        console.log(`C1 ${runtime} ${sender} system private HTTPS POST=1`)
        recordEvidence(`C1 ${runtime} ${sender} system`, {
          runtime,
          sender,
          mode: "system",
          control,
          verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
          attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
          result: structuredLine(result.stdout, "INFERENCE_RESULT"),
          request: { method: peer.requests[0]!.method, path: peer.requests[0]!.path, body: peer.requests[0]!.body },
          handlerCount: peer.requests.length,
          secureConnections: peer.secureConnections(),
          tlsFailures: peer.tlsFailures(),
        })
      } finally {
        await peer.stop()
      }
    }, 30_000)

    test(`C1 ${runtime} ${sender} default inference rejects the bundled-only private CA before HTTP handling`, async () => {
      const root = await readFile(path.join(fixtureDirectory, "root.pem"), "utf8")
      const peer = await startInferencePeer(
        path.join(fixtureDirectory, "server.pem"),
        path.join(fixtureDirectory, "server.key"),
      )
      try {
        const control = await explicitInferenceControl(peer, root)
        peer.reset()

        const result = await runInference(runtime, sender, "bundled", `${peer.url}/v1`)

        expect(result.exitCode).not.toBe(0)
        expect(structuredLine(result.stdout, "INFERENCE_VERIFIED")).toMatchObject({
          runtime: runtime === "bun" ? expect.stringMatching(/^bun\//) : expect.stringMatching(/^node\//),
          mode: "bundled",
          sender,
        })
        expect(structuredLine(result.stdout, "INFERENCE_ATTEMPT")).toMatchObject({ mode: "bundled", sender })
        const inference = structuredLine(result.stdout, "INFERENCE_RESULT")
        expect(inference).toMatchObject({ ok: false, mode: "bundled", sender })
        tlsFailureEvidence(inference.error)
        expect(peer.requests).toHaveLength(0)
        expect(tlsAttempts(peer)).toBeGreaterThanOrEqual(1)
        console.log(`C1 ${runtime} ${sender} bundled private HTTPS refused requests=0`)
        recordEvidence(`C1 ${runtime} ${sender} bundled`, {
          runtime,
          sender,
          mode: "bundled",
          control,
          verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
          attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
          result: inference,
          handlerCount: peer.requests.length,
          tcpConnections: peer.tcpConnections(),
          secureConnections: peer.secureConnections(),
          tlsFailures: peer.tlsFailures(),
        })
      } finally {
        await peer.stop()
      }
    }, 30_000)
  }
}

test("C1 a trusted issuer accepts a valid identity leaf through default inference", async () => {
  const rootPath = path.join(fixtureDirectory, "identity-root.pem")
  const root = await readFile(rootPath, "utf8")
  const certificate = new X509Certificate(await readFile(path.join(fixtureDirectory, "identity-valid.pem")))
  expect(certificate.checkHost("localhost")).toBeTruthy()
  expect(certificate.checkIP("127.0.0.1")).toBeTruthy()
  expect(Date.parse(certificate.validTo)).toBeGreaterThan(Date.now())
  expect(certificate.issuer).toContain("Test Identity Root CA")
  await assertRecordedIdentityCertificate("identity-valid.pem", certificate)

  const peer = await startInferencePeer(
    path.join(fixtureDirectory, "identity-valid.pem"),
    path.join(fixtureDirectory, "identity-valid.key"),
  )
  try {
    const control = await explicitInferenceControl(peer, root)
    peer.reset()
    const result = await runInference("bun", "native", "system", `${peer.url}/v1`, {
      NODE_EXTRA_CA_CERTS: rootPath,
    })
    expect(result.exitCode).toBe(0)
    expect(structuredLine(result.stdout, "INFERENCE_RESULT")).toMatchObject({ ok: true, text: inferenceText })
    expect(peer.requests).toHaveLength(1)
    recordEvidence("C1 identity valid", {
      certificate: certificate.fingerprint256,
      control,
      verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
      attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
      result: structuredLine(result.stdout, "INFERENCE_RESULT"),
      handlerCount: peer.requests.length,
      secureConnections: peer.secureConnections(),
    })
  } finally {
    await peer.stop()
  }
}, 30_000)

test("C1 a trusted issuer rejects a leaf whose SAN excludes the reachable hostname", async () => {
  const rootPath = path.join(fixtureDirectory, "identity-root.pem")
  const root = await readFile(rootPath, "utf8")
  const certificate = new X509Certificate(await readFile(path.join(fixtureDirectory, "identity-wrong-host.pem")))
  expect(certificate.checkHost("localhost")).toBeTruthy()
  expect(certificate.checkIP("127.0.0.1")).toBeUndefined()
  expect(Date.parse(certificate.validTo)).toBeGreaterThan(Date.now())
  expect(certificate.issuer).toContain("Test Identity Root CA")
  await assertRecordedIdentityCertificate("identity-wrong-host.pem", certificate)

  const peer = await startInferencePeer(
    path.join(fixtureDirectory, "identity-wrong-host.pem"),
    path.join(fixtureDirectory, "identity-wrong-host.key"),
  )
  try {
    const control = await explicitInferenceControl(peer, root, peer.localhostUrl)
    peer.reset()
    const result = await runInference("bun", "native", "system", `${peer.url}/v1`, {
      NODE_EXTRA_CA_CERTS: rootPath,
    })
    expect(result.exitCode).not.toBe(0)
    const inference = structuredLine(result.stdout, "INFERENCE_RESULT")
    expect(inference).toMatchObject({ ok: false })
    expect(tlsFailureEvidence(inference.error)).toMatch(/altname|Hostname\/IP|does not match|IP: 127\.0\.0\.1/i)
    expect(peer.requests).toHaveLength(0)
    expect(tlsAttempts(peer)).toBeGreaterThanOrEqual(1)
    recordEvidence("C1 identity wrong hostname", {
      certificate: certificate.fingerprint256,
      control,
      verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
      attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
      result: inference,
      handlerCount: peer.requests.length,
      tcpConnections: peer.tcpConnections(),
      tlsFailures: peer.tlsFailures(),
    })
  } finally {
    await peer.stop()
  }
}, 30_000)

test("C1 a trusted issuer rejects a genuinely expired leaf before HTTP handling", async () => {
  const rootPath = path.join(fixtureDirectory, "identity-root.pem")
  const root = await readFile(rootPath, "utf8")
  const certificate = new X509Certificate(await readFile(path.join(fixtureDirectory, "identity-expired.pem")))
  expect(certificate.checkHost("localhost")).toBeTruthy()
  expect(certificate.checkIP("127.0.0.1")).toBeTruthy()
  expect(Date.parse(certificate.validTo)).toBeLessThan(Date.now())
  expect(certificate.issuer).toContain("Test Identity Root CA")
  await assertRecordedIdentityCertificate("identity-expired.pem", certificate)

  const peer = await startInferencePeer(
    path.join(fixtureDirectory, "identity-expired.pem"),
    path.join(fixtureDirectory, "identity-expired.key"),
  )
  try {
    const control = await tlsFailureCode(peer.url, root, "localhost")
    expect(control).toContain("CERT_HAS_EXPIRED")
    const result = await runInference("bun", "native", "system", `${peer.url}/v1`, {
      NODE_EXTRA_CA_CERTS: rootPath,
    })
    expect(result.exitCode).not.toBe(0)
    const inference = structuredLine(result.stdout, "INFERENCE_RESULT")
    expect(inference).toMatchObject({ ok: false })
    expect(tlsFailureEvidence(inference.error)).toMatch(/CERT_HAS_EXPIRED|certificate has expired|expired/i)
    expect(peer.requests).toHaveLength(0)
    expect(tlsAttempts(peer)).toBeGreaterThanOrEqual(1)
    recordEvidence("C1 identity expired", {
      certificate: certificate.fingerprint256,
      control,
      verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
      attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
      result: inference,
      handlerCount: peer.requests.length,
      tcpConnections: peer.tcpConnections(),
      tlsFailures: peer.tlsFailures(),
    })
  } finally {
    await peer.stop()
  }
}, 30_000)

function bootstrapCommand(runtime: "bun" | "node", args: ReadonlyArray<string>) {
  return runtime === "bun"
    ? [process.execPath, "--conditions=browser", bootstrapObservation, ...args]
    : [nodeExecutable(), nodeBundle.file, ...args]
}

type TlsCaEvidence = {
  readonly available: boolean
  readonly sets: {
    readonly extra: { readonly count: number; readonly fingerprints?: ReadonlyArray<string | null> }
  }
  readonly memberships: Record<string, Record<string, boolean>>
}

function c4Evidence(stdout: string) {
  const evidence = structuredLine(stdout, "BOOTSTRAP_EVIDENCE")
  expect(evidence.mode).toBe("system")
  return { evidence, tlsCa: evidence.tlsCa as TlsCaEvidence }
}

for (const runtime of ["bun", "node"] as const) {
  test(`C4 ${runtime} system startup excludes an unconfigured private root and rejects its peer`, async () => {
    const rootPath = path.join(fixtureDirectory, "root.pem")
    const fingerprint = new X509Certificate(await readFile(rootPath)).fingerprint256
    const peer = await startInferencePeer(
      path.join(fixtureDirectory, "server.pem"),
      path.join(fixtureDirectory, "server.key"),
    )
    try {
      const result = await runProcess(
        bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
        { env: cleanEnvironment({ TLS_CA_EVIDENCE_FINGERPRINTS: fingerprint }) },
      )
      await Bun.sleep(50)

      expect(result.exitCode).not.toBe(0)
      const { tlsCa } = c4Evidence(result.stdout)
      expect(tlsCa).toMatchObject({
        available: true,
        memberships: { [fingerprint]: { extra: false, default: false, bundled: false, system: false } },
      })
      expect(tlsCa.sets.extra).toMatchObject({ count: 0, fingerprints: [] })
      expect(structuredLine(result.stdout, "TLS_ATTEMPT")).toMatchObject({ mode: "system", url: peer.url })
      expect(tlsErrorMatches(structuredLine(result.stdout, "TLS_ERROR").error)).toBe(true)
      expect(peer.requests).toHaveLength(0)
      recordEvidence(`C4 ${runtime} absent extra`, {
        runtime,
        exitCode: result.exitCode,
        evidence: structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE"),
        attempt: structuredLine(result.stdout, "TLS_ATTEMPT"),
        error: structuredLine(result.stdout, "TLS_ERROR"),
        handlerCount: peer.requests.length,
        tcpConnections: peer.tcpConnections(),
        tlsFailures: peer.tlsFailures(),
      })
    } finally {
      await peer.stop()
    }
  }, 30_000)

  test(`C4 ${runtime} system startup loads and trusts a valid unique extra root`, async () => {
    const rootPath = path.join(fixtureDirectory, "root.pem")
    const root = await readFile(rootPath, "utf8")
    const fingerprint = new X509Certificate(root).fingerprint256
    const peer = await startInferencePeer(
      path.join(fixtureDirectory, "server.pem"),
      path.join(fixtureDirectory, "server.key"),
    )
    try {
      const result = await runProcess(
        bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
        {
          env: cleanEnvironment({
            NODE_EXTRA_CA_CERTS: rootPath,
            TLS_CA_EVIDENCE_FINGERPRINTS: fingerprint,
          }),
        },
      )

      expect(result.exitCode).toBe(0)
      expect(result.stderr).toBe("")
      const { tlsCa } = c4Evidence(result.stdout)
      expect(tlsCa).toMatchObject({
        available: true,
        memberships: { [fingerprint]: { extra: true, default: true, bundled: false, system: false } },
      })
      expect(tlsCa.sets.extra).toMatchObject({ count: 1 })
      expect(tlsCa.sets.extra.fingerprints).toContain(fingerprint)
      expect(structuredLine(result.stdout, "TLS_RESPONSE")).toMatchObject({ status: 200, body: "ok" })
      expect(peer.requests).toHaveLength(1)
      recordEvidence(`C4 ${runtime} valid extra`, {
        runtime,
        exitCode: result.exitCode,
        evidence: structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE"),
        response: structuredLine(result.stdout, "TLS_RESPONSE"),
        handlerCount: peer.requests.length,
        request: peer.requests[0],
      })
    } finally {
      await peer.stop()
    }
  }, 30_000)

  const temporaryCases = [
    { name: "missing", setup: async (_directory: string) => path.join(_directory, "missing-extra.pem") },
    {
      name: "malformed-only",
      setup: async (directory: string) => {
        const file = path.join(directory, "malformed-only.pem")
        await writeFile(file, "this is not a certificate\n")
        return file
      },
    },
    {
      name: "unreadable",
      setup: async (directory: string) => {
        const file = path.join(directory, "unreadable.pem")
        await writeFile(file, await readFile(path.join(fixtureDirectory, "root.pem")))
        await chmod(file, 0o000)
        return file
      },
    },
  ] as const

  for (const entry of temporaryCases) {
    test(`C4 ${runtime} system startup fails closed for a ${entry.name} extra file`, async () => {
      const directory = await mkdtemp(path.join(tmpdir(), `opencode-c4-${runtime}-${entry.name}-`))
      const peer = await startInferencePeer(
        path.join(fixtureDirectory, "server.pem"),
        path.join(fixtureDirectory, "server.key"),
      )
      try {
        const file = await entry.setup(directory)
        if (entry.name === "unreadable") {
          let readable = true
          try {
            await readFile(file)
          } catch {
            readable = false
          }
          expect(readable).toBe(false)
        }
        const result = await runProcess(
          bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
          { env: cleanEnvironment({ NODE_EXTRA_CA_CERTS: file }) },
        )

        expect(result.exitCode).not.toBe(0)
        expect(result.stdout).not.toContain("BOOTSTRAP_EVIDENCE")
        expect(result.stdout).not.toContain("TLS_ATTEMPT")
        expect(result.stderr).toContain("Explicit NODE_EXTRA_CA_CERTS")
        if (entry.name === "missing") expect(result.stderr).toMatch(/No such file or directory|ENOENT/i)
        if (entry.name === "unreadable") expect(result.stderr).toMatch(/Permission denied|EACCES/i)
        if (entry.name === "malformed-only" && runtime === "bun")
          expect(result.stderr).toMatch(/PEM routines|Ignoring extra certs/i)
        expect(peer.requests).toHaveLength(0)
        expect(peer.tlsFailures()).toBe(0)
        recordEvidence(`C4 ${runtime} ${entry.name} extra`, {
          runtime,
          case: entry.name,
          path: file,
          exitCode: result.exitCode,
          callbackRan: result.stdout.includes("BOOTSTRAP_EVIDENCE"),
          attempted: result.stdout.includes("TLS_ATTEMPT"),
          stderr: result.stderr,
          handlerCount: peer.requests.length,
          tcpConnections: peer.tcpConnections(),
        })
      } finally {
        await chmod(path.join(directory, "unreadable.pem"), 0o600).catch(() => undefined)
        await peer.stop()
        await rm(directory, { recursive: true, force: true })
      }
    }, 30_000)
  }

  test(`C4 ${runtime} system startup keeps a partially valid extra file usable`, async () => {
    const directory = await mkdtemp(path.join(tmpdir(), `opencode-c4-${runtime}-partial-`))
    const rootPath = path.join(fixtureDirectory, "root.pem")
    const root = await readFile(rootPath, "utf8")
    const fingerprint = new X509Certificate(root).fingerprint256
    const file = path.join(directory, "partial.pem")
    await writeFile(file, `${root}\nthis is not a certificate\n`)
    const peer = await startInferencePeer(
      path.join(fixtureDirectory, "server.pem"),
      path.join(fixtureDirectory, "server.key"),
    )
    try {
      const result = await runProcess(
        bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
        {
          env: cleanEnvironment({
            NODE_EXTRA_CA_CERTS: file,
            TLS_CA_EVIDENCE_FINGERPRINTS: fingerprint,
          }),
        },
      )
      expect(result.exitCode).toBe(0)
      const { tlsCa } = c4Evidence(result.stdout)
      expect(tlsCa.memberships[fingerprint]).toMatchObject({ extra: true, default: true })
      expect(structuredLine(result.stdout, "TLS_RESPONSE")).toMatchObject({ status: 200, body: "ok" })
      expect(peer.requests).toHaveLength(1)
      recordEvidence(`C4 ${runtime} partial extra`, {
        runtime,
        case: "partial",
        path: file,
        exitCode: result.exitCode,
        evidence: structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE"),
        response: structuredLine(result.stdout, "TLS_RESPONSE"),
        handlerCount: peer.requests.length,
      })
    } finally {
      await peer.stop()
      await rm(directory, { recursive: true, force: true })
    }
  }, 30_000)

  test(`C4 ${runtime} rejects an unreflected valid SSL_CERT_FILE control`, async () => {
    const rootPath = path.join(fixtureDirectory, "root.pem")
    const peer = await startInferencePeer(
      path.join(fixtureDirectory, "server.pem"),
      path.join(fixtureDirectory, "server.key"),
    )
    try {
      const control = await plainFetchControl(runtime, peer.url, { SSL_CERT_FILE: rootPath })
      // Node 26.4.0's fetch ignores SSL_CERT_FILE completely, while Bun honors it. The verifier must
      // reject this input either way because its effective membership is not exposed by the runtime.
      const controlTrusted = control.exitCode === 0
      if (runtime === "bun" || installedNodeVersion === "26.12.0") expect(controlTrusted).toBe(true)
      if (runtime === "node" && installedNodeVersion === "26.4.0") expect(controlTrusted).toBe(false)
      expect(peer.requests).toHaveLength(controlTrusted ? 1 : 0)
      if (controlTrusted) expect(control.stdout).toContain("PROBE_RESPONSE 200 ok")
      else {
        expect(control.stderr).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate/i)
        expect(control.stderr).not.toMatch(/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/i)
      }
      peer.reset()

      const result = await runProcess(
        bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
        { env: cleanEnvironment({ SSL_CERT_FILE: rootPath }) },
      )
      expect(result.exitCode).not.toBe(0)
      expect(result.stdout).not.toContain("BOOTSTRAP_EVIDENCE")
      expect(result.stdout).not.toContain("TLS_ATTEMPT")
      expect(result.stderr).toContain("SSL_CERT_FILE is not represented in the effective TLS CA set")
      expect(peer.requests).toHaveLength(0)
      expect(tlsAttempts(peer)).toBe(0)
      recordEvidence(`C4 ${runtime} SSL_CERT_FILE`, {
        runtime,
        control: controlTrusted ? control.stdout : control.stderr,
        controlTrusted,
        exitCode: result.exitCode,
        callbackRan: result.stdout.includes("BOOTSTRAP_EVIDENCE"),
        stderr: result.stderr,
        handlerCount: peer.requests.length,
        tlsAttempts: tlsAttempts(peer),
      })
    } finally {
      await peer.stop()
    }
  }, 30_000)

  test(`C4 ${runtime} rejects an unreflected valid SSL_CERT_DIR control`, async () => {
    const directory = path.join(fixtureDirectory, "ssl-cert-dir")
    const peer = await startInferencePeer(
      path.join(fixtureDirectory, "server.pem"),
      path.join(fixtureDirectory, "server.key"),
    )
    try {
      const control = await plainFetchControl(runtime, peer.url, { SSL_CERT_DIR: directory })
      // The same runtime difference applies to SSL_CERT_DIR: Bun trusts the directory for fetch,
      // Node 26.4.0 does not. Its getter representation is unattestable in both runtimes.
      const controlTrusted = control.exitCode === 0
      if (runtime === "bun" || installedNodeVersion === "26.12.0") expect(controlTrusted).toBe(true)
      if (runtime === "node" && installedNodeVersion === "26.4.0") expect(controlTrusted).toBe(false)
      expect(peer.requests).toHaveLength(controlTrusted ? 1 : 0)
      if (controlTrusted) expect(control.stdout).toContain("PROBE_RESPONSE 200 ok")
      else {
        expect(control.stderr).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate/i)
        expect(control.stderr).not.toMatch(/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH/i)
      }
      peer.reset()

      const result = await runProcess(
        bootstrapCommand(runtime, ["--tls-ca-mode=system", `--https-probe=${peer.url}`]),
        { env: cleanEnvironment({ SSL_CERT_DIR: directory }) },
      )
      expect(result.exitCode).not.toBe(0)
      expect(result.stdout).not.toContain("BOOTSTRAP_EVIDENCE")
      expect(result.stdout).not.toContain("TLS_ATTEMPT")
      expect(result.stderr).toContain("SSL_CERT_DIR is not represented in the effective TLS CA set")
      expect(peer.requests).toHaveLength(0)
      expect(tlsAttempts(peer)).toBe(0)
      recordEvidence(`C4 ${runtime} SSL_CERT_DIR`, {
        runtime,
        control: controlTrusted ? control.stdout : control.stderr,
        controlTrusted,
        exitCode: result.exitCode,
        callbackRan: result.stdout.includes("BOOTSTRAP_EVIDENCE"),
        stderr: result.stderr,
        handlerCount: peer.requests.length,
        tlsAttempts: tlsAttempts(peer),
      })
    } finally {
      await peer.stop()
    }
  }, 30_000)
}

test("Bun source recovery preserves exact application arguments and an explicit selection", async () => {
  const result = await runProcess(
    [process.execPath, "--use-system-ca", bootstrapObservation, "--tls-ca-mode=bundled", ...mixedArguments],
    {
      env: cleanEnvironment({
        OPENCODE_TLS_CA_MODE: "system",
      }),
    },
  )

  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const evidence = structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE")
  expect(evidence.pid).not.toBe(result.pid)
  expect(evidence).toMatchObject({
    mode: "bundled",
    origin: "explicit",
    rawArgv: ["--tls-ca-mode=bundled", ...mixedArguments],
    argv: mixedArguments,
    execArgv: ["--use-bundled-ca"],
    environment: {
      OPENCODE_TLS_CA_MODE: "bundled",
      OPENCODE_TLS_CA_BOOTSTRAPPED: null,
      BUN_OPTIONS: null,
      NODE_OPTIONS: null,
    },
  })
}, 30_000)

test("Node source recovery preserves exact application arguments and an explicit selection", async () => {
  const result = await runProcess(
    [nodeExecutable(), "--use-system-ca", nodeBundle.file, "--tls-ca-mode=bundled", ...mixedArguments],
    {
      env: cleanEnvironment({
        OPENCODE_TLS_CA_MODE: "system",
      }),
    },
  )

  expect(result.exitCode).toBe(0)
  expect(result.stderr).toBe("")
  const evidence = structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE")
  expect(evidence.pid).not.toBe(result.pid)
  expect(evidence).toMatchObject({
    mode: "bundled",
    origin: "explicit",
    rawArgv: ["--tls-ca-mode=bundled", ...mixedArguments],
    argv: mixedArguments,
    execArgv: ["--use-bundled-ca"],
    environment: {
      OPENCODE_TLS_CA_MODE: "bundled",
      OPENCODE_TLS_CA_BOOTSTRAPPED: null,
      BUN_OPTIONS: null,
      NODE_OPTIONS: null,
    },
  })
}, 30_000)

test("Bun source implicit recovery keeps bundled implicit and exact application arguments", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "opencode-bun-implicit-recovery-"))
  const preloadMarker = path.join(directory, "preload-pids.txt")
  try {
    const result = await runProcess(
      [process.execPath, "--preload", hostilePreload, bootstrapObservation, ...mixedArguments],
      {
        env: cleanEnvironment({
          TLS_CA_PRELOAD_MARKER: preloadMarker,
        }),
      },
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(await markerPids(preloadMarker)).toEqual([result.pid])
    const evidence = structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE")
    expect(evidence.pid).not.toBe(result.pid)
    expect(evidence).toMatchObject({
      mode: "bundled",
      origin: "default",
      rawArgv: mixedArguments,
      argv: mixedArguments,
      execArgv: ["--use-bundled-ca"],
      preloadSentinel: null,
      environment: {
        OPENCODE_TLS_CA_MODE: "bundled",
        OPENCODE_TLS_CA_BOOTSTRAPPED: null,
        BUN_OPTIONS: null,
        NODE_OPTIONS: null,
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

test.each([
  ["bundled", true],
  ["system", false],
  ["unknown", false],
] as const)(
  "recovered implicit bundled Bun acquisition handles a %s incumbent",
  async (mode, accepted) => {
    const root = await mkdtemp(path.join(tmpdir(), `opencode-managed-implicit-${mode}-`))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const incumbent = managedIncumbent(root, mode)
    try {
      await mkdir(path.dirname(registration), { recursive: true })
      await writeFile(registration, JSON.stringify(incumbent.info), { mode: 0o600 })

      const result = await runProcess(
        [
          process.execPath,
          "--preload",
          hostilePreload,
          path.join(import.meta.dirname, "../src/index.ts"),
          "service",
          "start",
        ],
        {
          cwd: path.join(import.meta.dirname, ".."),
          env: isolatedTlsEnvironment(root),
        },
      )

      if (accepted) {
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain(incumbent.info.url)
      } else {
        expect(result.exitCode).not.toBe(0)
        expect(result.stderr).toContain(
          `Managed service requires TLS CA mode bundled but reports ${mode === "unknown" ? "unknown" : mode}`,
        )
      }
      expect(incumbent.requests).toBe(1)
      expect(incumbent.authorized).toBe(1)
      expect(await Bun.file(registration).json()).toEqual(incumbent.info)
      expect(await Bun.file(registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(registration + ".pty-handoff").exists()).toBe(false)
    } finally {
      incumbent.server.stop(true)
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000,
)

test.each([
  ["bundled", true],
  ["system", false],
  ["unknown", false],
] as const)(
  "recovered explicit bundled Bun acquisition handles a %s incumbent",
  async (mode, accepted) => {
    const root = await mkdtemp(path.join(tmpdir(), `opencode-managed-explicit-${mode}-`))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const incumbent = managedIncumbent(root, mode)
    try {
      await mkdir(path.dirname(registration), { recursive: true })
      await writeFile(registration, JSON.stringify(incumbent.info), { mode: 0o600 })

      const result = await runProcess(
        [
          process.execPath,
          "--preload",
          hostilePreload,
          path.join(import.meta.dirname, "../src/index.ts"),
          "--tls-ca-mode=bundled",
          "service",
          "start",
        ],
        {
          cwd: path.join(import.meta.dirname, ".."),
          env: isolatedTlsEnvironment(root),
        },
      )

      if (accepted) {
        expect(result.exitCode).toBe(0)
        expect(result.stdout).toContain(incumbent.info.url)
      } else {
        expect(result.exitCode).not.toBe(0)
        expect(result.stderr).toContain(
          `Managed service requires TLS CA mode bundled but reports ${mode === "unknown" ? "unknown" : mode}`,
        )
      }
      expect(incumbent.requests).toBe(1)
      expect(incumbent.authorized).toBe(1)
      expect(await Bun.file(registration).json()).toEqual(incumbent.info)
      expect(await Bun.file(registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(registration + ".pty-handoff").exists()).toBe(false)
    } finally {
      incumbent.server.stop(true)
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000,
)

test.each([
  ["bundled", true],
  ["system", false],
  ["unknown", false],
] as const)(
  "recovered Node implicit bundled acquisition handles a %s incumbent",
  async (mode, accepted) => {
    const root = await mkdtemp(path.join(tmpdir(), `opencode-node-managed-implicit-${mode}-`))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const incumbent = managedIncumbent(root, mode)
    try {
      await mkdir(path.dirname(registration), { recursive: true })
      await writeFile(registration, JSON.stringify(incumbent.info), { mode: 0o600 })
      const result = await runProcess(
        [
          nodeExecutable(),
          "--experimental-ffi",
          "--conditions",
          "browser",
          "--no-warnings",
          "--disable-warning=ExperimentalWarning",
          "--require",
          hostilePreloadCjs,
          nodeManagedAcquisition.file,
        ],
        { cwd: path.join(import.meta.dirname, ".."), env: isolatedTlsEnvironment(root) },
      )

      const evidence = structuredLine(result.stdout, "MANAGED_ACQUISITION_EVIDENCE")
      expect(evidence).toMatchObject({
        runtime: `node/${installedNodeVersion}`,
        mode: "bundled",
        origin: "default",
        argv: [],
        outcome: accepted
          ? { ok: true, url: incumbent.info.url }
          : {
              ok: false,
              code: "MANAGED_TLS_CA_MODE_MISMATCH",
              required: "bundled",
              observed: mode === "unknown" ? "unknown" : mode,
            },
      })
      expect(result.exitCode).toBe(accepted ? 0 : 1)
      expect(evidence.execArgv).toContain("--use-bundled-ca")
      expect(incumbent.requests).toBe(1)
      expect(incumbent.authorized).toBe(1)
      expect(await Bun.file(registration).json()).toEqual(incumbent.info)
      expect(await Bun.file(registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(registration + ".pty-handoff").exists()).toBe(false)
    } finally {
      incumbent.server.stop(true)
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000,
)

test.each([
  ["bundled", true],
  ["system", false],
  ["unknown", false],
] as const)(
  "recovered Node explicit bundled acquisition handles a %s incumbent",
  async (mode, accepted) => {
    const root = await mkdtemp(path.join(tmpdir(), `opencode-node-managed-explicit-${mode}-`))
    const registration = path.join(root, "state", "opencode", ServiceConfig.filename())
    const incumbent = managedIncumbent(root, mode)
    try {
      await mkdir(path.dirname(registration), { recursive: true })
      await writeFile(registration, JSON.stringify(incumbent.info), { mode: 0o600 })
      const result = await runProcess(
        [
          nodeExecutable(),
          "--experimental-ffi",
          "--conditions",
          "browser",
          "--no-warnings",
          "--disable-warning=ExperimentalWarning",
          "--require",
          hostilePreloadCjs,
          nodeManagedAcquisition.file,
          "--tls-ca-mode=bundled",
        ],
        { cwd: path.join(import.meta.dirname, ".."), env: isolatedTlsEnvironment(root) },
      )

      const evidence = structuredLine(result.stdout, "MANAGED_ACQUISITION_EVIDENCE")
      expect(evidence).toMatchObject({
        runtime: `node/${installedNodeVersion}`,
        mode: "bundled",
        origin: "explicit",
        argv: [],
        outcome: accepted
          ? { ok: true, url: incumbent.info.url }
          : {
              ok: false,
              code: "MANAGED_TLS_CA_MODE_MISMATCH",
              required: "bundled",
              observed: mode === "unknown" ? "unknown" : mode,
            },
      })
      expect(result.exitCode).toBe(accepted ? 0 : 1)
      expect(evidence.execArgv).toContain("--use-bundled-ca")
      expect(incumbent.requests).toBe(1)
      expect(incumbent.authorized).toBe(1)
      expect(await Bun.file(registration).json()).toEqual(incumbent.info)
      expect(await Bun.file(registration + ".signal").exists()).toBe(false)
      expect(await Bun.file(registration + ".pty-handoff").exists()).toBe(false)
    } finally {
      incumbent.server.stop(true)
      await rm(root, { recursive: true, force: true })
    }
  },
  30_000,
)

test("Node source implicit recovery keeps bundled implicit, approved flags and exact application arguments", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "opencode-node-implicit-recovery-"))
  const preloadMarker = path.join(directory, "preload-pids.txt")
  try {
    const result = await runProcess(
      [
        nodeExecutable(),
        "--experimental-ffi",
        "--conditions=browser",
        "--no-warnings",
        "--disable-warning=ExperimentalWarning",
        "--require",
        hostilePreloadCjs,
        nodeBundle.file,
        ...mixedArguments,
      ],
      {
        env: cleanEnvironment({
          TLS_CA_PRELOAD_MARKER: preloadMarker,
        }),
      },
    )

    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(await markerPids(preloadMarker)).toEqual([result.pid])
    const evidence = structuredLine(result.stdout, "BOOTSTRAP_EVIDENCE")
    expect(evidence.pid).not.toBe(result.pid)
    expect(evidence).toMatchObject({
      mode: "bundled",
      origin: "default",
      rawArgv: mixedArguments,
      argv: mixedArguments,
      execArgv: [
        "--experimental-ffi",
        "--conditions=browser",
        "--no-warnings",
        "--disable-warning=ExperimentalWarning",
        "--use-bundled-ca",
      ],
      ffiError: null,
      preloadSentinel: null,
      environment: {
        OPENCODE_TLS_CA_MODE: "bundled",
        OPENCODE_TLS_CA_BOOTSTRAPPED: null,
        BUN_OPTIONS: null,
        NODE_OPTIONS: null,
      },
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

test("a single marked Bun inspector with a clean launch is accepted", async () => {
  const cli = path.join(import.meta.dirname, "../src/index.ts")
  const result = await runProcess(
    [
      process.execPath,
      "--use-system-ca",
      "--inspect=127.0.0.1:0",
      "--conditions=browser",
      cli,
      "--tls-ca-mode=system",
      "--version",
    ],
    {
      cwd: path.join(import.meta.dirname, ".."),
      env: cleanEnvironment({
        OPENCODE_TLS_CA_BOOTSTRAPPED: "1",
        OPENCODE_TLS_CA_MODE: "system",
      }),
    },
  )

  expect(result.exitCode).toBe(0)
  expect(result.stdout).toMatch(/opencode v/)
  const combined = `${result.stdout}\n${result.stderr}`
  expect(combined.match(/Listening:/g)).toHaveLength(1)
  expect(combined).not.toContain("EADDRINUSE")
  expect(combined.toLowerCase()).not.toContain("failed to start inspector")
}, 30_000)
