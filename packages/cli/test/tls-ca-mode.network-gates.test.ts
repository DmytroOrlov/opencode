import { afterAll, beforeAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { Npm } from "@opencode/util/npm"
import { createRegistryFixture } from "../../core/test/fixture/npm-registry"
import { makeWebSocketServer } from "../../core/test/lib/websocket-server"
import { isolatedEnv } from "./fixture/environment"
import {
  cleanEnvironment,
  fixtureDirectory,
  nodeExecutable,
  runProcess,
  structuredLine,
} from "./fixture/tls-ca-mode/harness"
import { buildNodeInferenceProbe, buildNodeNpmProbe } from "./fixture/tls-ca-mode/node-bundle"

const rootPath = path.join(fixtureDirectory, "root.pem")
const certificatePath = path.join(fixtureDirectory, "server.pem")
const keyPath = path.join(fixtureDirectory, "server.key")
const websocketTexts = ["Hello", "Brief"]
const registrySpec = "@fixture/registry-plugin@latest"

let nodeInference: Awaited<ReturnType<typeof buildNodeInferenceProbe>>
let nodeNpm: Awaited<ReturnType<typeof buildNodeNpmProbe>>

beforeAll(async () => {
  ;[nodeInference, nodeNpm] = await Promise.all([buildNodeInferenceProbe(), buildNodeNpmProbe()])
}, 60_000)

afterAll(async () => {
  await Promise.all([nodeInference?.dispose(), nodeNpm?.dispose()])
})

function recordEvidence(label: string, value: Record<string, unknown>) {
  if (process.env.TLS_CA_EVIDENCE !== "1") return
  console.log(`TLS_CA_EVIDENCE ${JSON.stringify({ label, ...value })}`)
}

function isolatedTlsEnvironment(root: string, extra: Record<string, string | undefined> = {}) {
  const environment = isolatedEnv(root)
  const clean = cleanEnvironment(
    Object.fromEntries(
      Object.entries(environment).filter((entry): entry is [string, string] => entry[1] !== undefined),
    ),
  )
  for (const name of Object.keys(clean)) if (/^NPM_CONFIG_/i.test(name)) delete clean[name]
  return { ...clean, NPM_CONFIG_USERCONFIG: path.join(root, "npmrc-empty"), ...extra }
}

async function nodeIdentity() {
  const executable = nodeExecutable()
  const versionResult = Bun.spawnSync([executable, "--version"])
  const version = versionResult.stdout.toString().trim()
  expect(versionResult.exitCode).toBe(0)
  expect(version).toBe("v26.4.0")
  return {
    executable,
    version,
    sha256: createHash("sha256")
      .update(await readFile(executable))
      .digest("hex"),
  }
}

async function bunIdentity() {
  return {
    executable: process.execPath,
    version: `v${Bun.version}`,
    sha256: createHash("sha256")
      .update(await readFile(process.execPath))
      .digest("hex"),
  }
}

async function runWebSocketInference(
  runtime: "bun" | "node",
  mode: "bundled" | "system",
  baseURL: string,
  extra: Record<string, string | undefined> = {},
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
    TLS_CA_INFERENCE_SENDER: "websocket",
    TLS_CA_INFERENCE_BASE_URL: baseURL,
    TLS_CA_INFERENCE_PROMPT: "First",
    TLS_CA_INFERENCE_DRIVER: runtime === "bun" ? sourceDriver : nodeInference.driver,
    ...extra,
  })
  const result = await runProcess(command, { env: environment })
  await Bun.sleep(100)
  return result
}

async function websocketLane(runtime: "bun" | "node", mode: "bundled" | "system") {
  const [cert, key, root] = await Promise.all([
    readFile(certificatePath, "utf8"),
    readFile(keyPath, "utf8"),
    readFile(rootPath, "utf8"),
  ])
  let httpHandlers = 0
  return Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const requests: Array<Record<string, unknown>> = []
        const server = yield* makeWebSocketServer({
          tls: { cert, key },
          http() {
            httpHandlers++
            return new Response("ok")
          },
          message(socket, message) {
            const request = JSON.parse(message.toString())
            requests.push(request)
            const index = requests.length
            const id = `msg_${index}`
            const text = websocketTexts[index - 1] ?? "unexpected"
            const reasoning = {
              type: "reasoning",
              id: `rs_${index}`,
              summary: [],
              encrypted_content: "stream-encrypted",
            }
            const item = {
              type: "message",
              id,
              status: "completed",
              role: "assistant",
              content: [{ type: "output_text", text, annotations: [], logprobs: [] }],
            }
            socket.send(JSON.stringify({ type: "response.created", response: { id: `resp_${index}` } }))
            socket.send(JSON.stringify({ type: "response.output_item.done", item: reasoning }))
            socket.send(JSON.stringify({ type: "response.output_item.added", item: { type: "message", id } }))
            socket.send(JSON.stringify({ type: "response.output_text.delta", item_id: id, delta: text }))
            socket.send(JSON.stringify({ type: "response.output_text.done", item_id: id, text }))
            socket.send(JSON.stringify({ type: "response.output_item.done", item }))
            socket.send(
              JSON.stringify({
                type: "response.completed",
                response: {
                  id: `resp_${index}`,
                  output: [{ ...reasoning, encrypted_content: "terminal-encrypted" }, item],
                },
              }),
            )
          },
        })
        const controlUrl = server.url.replace(/^wss:/, "https:")
        const controlResponse = yield* Effect.promise(() => fetch(controlUrl, { tls: { ca: root } }))
        const controlBody = yield* Effect.promise(() => controlResponse.text())
        expect(controlResponse.status).toBe(200)
        expect(controlBody).toBe("ok")

        const baseline = {
          headers: server.state.headers.length,
          upgrades: server.state.upgrades,
          opens: server.state.opens,
          closes: server.state.closes,
          messages: server.state.messages.length,
          httpHandlers,
        }
        const baseURL = controlUrl.replace(/\/responses$/, "")
        const extra =
          mode === "system"
            ? { NODE_EXTRA_CA_CERTS: rootPath }
            : {
                NODE_EXTRA_CA_CERTS: rootPath,
                NODE_TLS_REJECT_UNAUTHORIZED: "0",
                SSL_CERT_FILE: rootPath,
              }
        const result = yield* Effect.promise(() => runWebSocketInference(runtime, mode, baseURL, extra))
        return {
          control: { status: controlResponse.status, body: controlBody, url: controlUrl },
          result,
          url: server.url,
          requests,
          state: {
            headers: server.state.headers.length - baseline.headers,
            upgrades: server.state.upgrades - baseline.upgrades,
            opens: server.state.opens - baseline.opens,
            closes: server.state.closes - baseline.closes,
            messages: server.state.messages.length - baseline.messages,
            httpHandlers: httpHandlers - baseline.httpHandlers,
          },
        }
      }),
    ),
  )
}

function runtimeIdentity(runtime: "bun" | "node") {
  return runtime === "bun" ? bunIdentity() : nodeIdentity()
}

for (const runtime of ["bun", "node"] as const) {
  test(`C2 ${runtime} system WSS trusts the permitted private CA and completes real Responses inference`, async () => {
    const identity = await runtimeIdentity(runtime)
    const lane = await websocketLane(runtime, "system")
    const result = lane.result
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe("")
    expect(structuredLine(result.stdout, "INFERENCE_VERIFIED")).toMatchObject({
      runtime: `${runtime}/${identity.version.slice(1)}`,
      mode: "system",
      sender: "websocket",
      path: "/responses",
    })
    expect(structuredLine(result.stdout, "INFERENCE_ATTEMPT")).toMatchObject({ mode: "system", sender: "websocket" })
    expect(structuredLine(result.stdout, "INFERENCE_RESULT")).toMatchObject({
      ok: true,
      text: websocketTexts[0],
      texts: websocketTexts,
      mode: "system",
      sender: "websocket",
    })
    expect(lane.state).toMatchObject({ upgrades: 1, opens: 1, messages: 2, httpHandlers: 0 })
    expect(lane.requests).toHaveLength(2)
    expect(lane.requests[1]).toMatchObject({ previous_response_id: "resp_1" })
    console.log(`C2 ${runtime} system private WSS upgrades=1 messages=2`)
    recordEvidence(`C2 ${runtime} system`, {
      runtime: identity,
      control: lane.control,
      url: lane.url,
      verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
      attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
      result: structuredLine(result.stdout, "INFERENCE_RESULT"),
      state: lane.state,
      requests: lane.requests,
    })
  }, 60_000)

  test(`C2 ${runtime} bundled WSS rejects the private CA with zero upgrades and no inference`, async () => {
    const identity = await runtimeIdentity(runtime)
    const lane = await websocketLane(runtime, "bundled")
    const result = lane.result
    expect(result.exitCode).not.toBe(0)
    expect(structuredLine(result.stdout, "INFERENCE_VERIFIED")).toMatchObject({
      runtime: `${runtime}/${identity.version.slice(1)}`,
      mode: "bundled",
      sender: "websocket",
    })
    const inference = structuredLine(result.stdout, "INFERENCE_RESULT")
    expect(inference).toMatchObject({
      ok: false,
      mode: "bundled",
      sender: "websocket",
      error: { tlsProbe: { type: "error" } },
    })
    const error = inference.error as { httpFallbackAttempts: number; tlsProbe: Record<string, unknown> }
    const serialized = JSON.stringify(error.tlsProbe)
    expect(serialized).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate|unable to verify|UnknownIssuer/i)
    expect(serialized).not.toMatch(/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|Cannot find module/i)
    expect(typeof error.httpFallbackAttempts).toBe("number")
    expect(lane.state).toMatchObject({ upgrades: 0, opens: 0, messages: 0, httpHandlers: 0 })
    expect(lane.requests).toHaveLength(0)
    console.log(`C2 ${runtime} bundled private WSS refused upgrades=0 messages=0`)
    recordEvidence(`C2 ${runtime} bundled`, {
      runtime: identity,
      control: lane.control,
      url: lane.url,
      verified: structuredLine(result.stdout, "INFERENCE_VERIFIED"),
      attempt: structuredLine(result.stdout, "INFERENCE_ATTEMPT"),
      result: inference,
      state: lane.state,
    })
  }, 60_000)
}

async function runNpmGate(
  runtime: "bun" | "node",
  mode: "bundled" | "system",
  directory: string,
  cache: string,
  operation: "add" | "check",
  extra: Record<string, string | undefined> = {},
) {
  const sourceDriver = path.join(import.meta.dirname, "../../core/test/fixture/tls-ca-npm.ts")
  await writeFile(path.join(directory, "npmrc-empty"), "")
  const command =
    runtime === "bun"
      ? [process.execPath, "--conditions=browser", path.join(fixtureDirectory, "npm-probe.ts"), `--tls-ca-mode=${mode}`]
      : [
          nodeExecutable(),
          "--experimental-ffi",
          "--conditions=browser",
          "--no-warnings",
          "--disable-warning=ExperimentalWarning",
          nodeNpm.file,
          `--tls-ca-mode=${mode}`,
        ]
  const environment = isolatedTlsEnvironment(directory, {
    TLS_CA_NPM_CACHE: cache,
    TLS_CA_NPM_SPEC: registrySpec,
    TLS_CA_NPM_OPERATION: operation,
    TLS_CA_NPM_DRIVER: runtime === "bun" ? sourceDriver : nodeNpm.driver,
    ...extra,
  })
  const result = await runProcess(command, { env: environment })
  await Bun.sleep(50)
  return result
}

function registryTlsFailure(value: unknown) {
  const serialized = JSON.stringify(value)
  expect(serialized).toMatch(/UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate|unable to verify|UnknownIssuer/i)
  expect(serialized).not.toMatch(/ENOTFOUND|ECONNREFUSED|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|Cannot find module/i)
  return serialized
}

async function registryGenerationDirectories(cache: string) {
  const root = path.join(cache, "npm", await Npm.cacheKey(registrySpec))
  const entries = await readdir(root).catch(() => [] as string[])
  return entries.filter((entry) => /^\d+$/.test(entry))
}

for (const runtime of ["bun", "node"] as const) {
  test(`C3 ${runtime} system npm registry accepts the private CA and installs real package content`, async () => {
    const identity = await runtimeIdentity(runtime)
    const directory = await mkdtemp(path.join(tmpdir(), `opencode-c3-${runtime}-system-`))
    try {
      const [cert, key, root] = await Promise.all([
        readFile(certificatePath, "utf8"),
        readFile(keyPath, "utf8"),
        readFile(rootPath, "utf8"),
      ])
      await using registry = await createRegistryFixture(directory, { tls: { cert, key } })
      const cache = path.join(directory, "cache")
      await registry.configure(cache, registrySpec)

      const control = await fetch(`${registry.url}/@fixture/registry-plugin`, { tls: { ca: root } })
      expect(control.status).toBe(200)
      expect((await control.json()).name).toBe("@fixture/registry-plugin")
      registry.state.audits = 0
      registry.state.metadataRequests = 0
      registry.state.tarballRequests = 0

      const add = await runNpmGate(runtime, "system", directory, cache, "add", {
        NODE_EXTRA_CA_CERTS: rootPath,
      })
      const installed = structuredLine(add.stdout, "NPM_RESULT")
      expect(add.exitCode).toBe(0)
      expect(add.stderr).toBe("")
      expect(structuredLine(add.stdout, "NPM_VERIFIED")).toMatchObject({
        runtime: `${runtime}/${identity.version.slice(1)}`,
        mode: "system",
        operation: "add",
      })
      expect(structuredLine(add.stdout, "NPM_REGISTRY")).toMatchObject({ registry: registry.url })
      expect(installed).toMatchObject({
        ok: true,
        operation: "add",
        installed: { name: "@fixture/registry-plugin", version: "1.0.0" },
        package: { name: "@fixture/registry-plugin", version: "1.0.0" },
        registry: registry.url,
      })
      expect(installed.index).toContain('version = "1.0.0"')
      expect((installed.installed as { directory: string }).directory).toEndWith(
        path.join("node_modules", "@fixture", "registry-plugin"),
      )
      expect(registry.state.metadataRequests).toBeGreaterThan(0)
      expect(registry.state.tarballRequests).toBeGreaterThan(0)
      expect(registry.state.audits).toBe(0)

      const addMetadata = registry.state.metadataRequests
      const addTarballs = registry.state.tarballRequests
      registry.state.latest = "1.1.0"
      registry.state.metadataRequests = 0
      registry.state.tarballRequests = 0

      const check = await runNpmGate(runtime, "system", directory, cache, "check", {
        NODE_EXTRA_CA_CERTS: rootPath,
      })
      const checked = structuredLine(check.stdout, "NPM_RESULT")
      expect(check.exitCode).toBe(0)
      expect(check.stderr).toBe("")
      expect(structuredLine(check.stdout, "NPM_REGISTRY")).toMatchObject({ registry: registry.url })
      expect(checked).toMatchObject({ ok: true, operation: "check", outdated: true, registry: registry.url })
      expect(registry.state.metadataRequests).toBeGreaterThan(0)
      expect(registry.state.tarballRequests).toBe(0)
      expect(registry.state.audits).toBe(0)

      console.log(`C3 ${runtime} system private npm installed and update detected`)
      recordEvidence(`C3 ${runtime} system`, {
        runtime: identity,
        control: { status: control.status, url: registry.url },
        add: installed,
        check: checked,
        counts: {
          addMetadata,
          addTarballs,
          checkMetadata: registry.state.metadataRequests,
          checkTarballs: registry.state.tarballRequests,
          audits: registry.state.audits,
        },
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }, 90_000)

  test(`C3 ${runtime} bundled npm registry rejects the private CA before application requests`, async () => {
    const identity = await runtimeIdentity(runtime)
    const directory = await mkdtemp(path.join(tmpdir(), `opencode-c3-${runtime}-bundled-`))
    try {
      const [cert, key, root] = await Promise.all([
        readFile(certificatePath, "utf8"),
        readFile(keyPath, "utf8"),
        readFile(rootPath, "utf8"),
      ])
      await using registry = await createRegistryFixture(directory, { tls: { cert, key } })
      const cache = path.join(directory, "cache")
      await registry.configure(cache, registrySpec)

      const control = await fetch(`${registry.url}/@fixture/registry-plugin`, { tls: { ca: root } })
      expect(control.status).toBe(200)
      registry.state.audits = 0
      registry.state.metadataRequests = 0
      registry.state.tarballRequests = 0

      const add = await runNpmGate(runtime, "bundled", directory, cache, "add", {
        NODE_EXTRA_CA_CERTS: rootPath,
        NODE_TLS_REJECT_UNAUTHORIZED: "0",
        SSL_CERT_FILE: rootPath,
      })
      const failed = structuredLine(add.stdout, "NPM_RESULT")
      expect(add.exitCode).not.toBe(0)
      expect(structuredLine(add.stdout, "NPM_VERIFIED")).toMatchObject({
        runtime: `${runtime}/${identity.version.slice(1)}`,
        mode: "bundled",
        operation: "add",
      })
      expect(structuredLine(add.stdout, "NPM_REGISTRY")).toMatchObject({ registry: registry.url })
      expect(failed).toMatchObject({ ok: false, operation: "add", mode: "bundled" })
      registryTlsFailure(failed.error)
      expect(registry.state.metadataRequests).toBe(0)
      expect(registry.state.tarballRequests).toBe(0)
      expect(registry.state.audits).toBe(0)
      expect(await registryGenerationDirectories(cache)).toEqual([])

      console.log(`C3 ${runtime} bundled private npm refused metadata=0 tarballs=0`)
      recordEvidence(`C3 ${runtime} bundled`, {
        runtime: identity,
        control: { status: control.status, url: registry.url },
        result: failed,
        counts: {
          metadataRequests: registry.state.metadataRequests,
          tarballRequests: registry.state.tarballRequests,
          audits: registry.state.audits,
        },
      })
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }, 90_000)
}
