import tls from "node:tls"
import { Effect } from "effect"
import {
  getVerifiedTlsCaMode,
  getVerifiedTlsCaModeIfAvailable,
  verifyTlsCaMode,
  type TlsCaMode,
} from "@opencode/util/tls-ca"

const [api, attestation, directory, requestedMode, lifetimeFlag] = process.argv.slice(2)

if (
  (api !== "promise" && api !== "effect") ||
  (attestation !== "unattested" && attestation !== "attested") ||
  !directory
)
  throw new Error(
    "Usage: tls-ca-attestation.ts <promise|effect> <unattested|attested> <directory> [bundled|system] [lifetime]",
  )

if (lifetimeFlag !== undefined && lifetimeFlag !== "lifetime") throw new Error("Unknown lifetime fixture argument")

const lifetime = lifetimeFlag === "lifetime"

if (attestation === "attested" && requestedMode !== "bundled" && requestedMode !== "system")
  throw new Error("An attested run requires an explicit bundled or system mode")

const mode = requestedMode as TlsCaMode | undefined
const recoveryMode: TlsCaMode = mode ?? "bundled"

function fail(message: string): never {
  throw new Error(message)
}

function failVerification() {
  // The verifier is a runtime boundary for untyped callers.
  try {
    ;(verifyTlsCaMode as (mode: unknown) => unknown)("openssl")
  } catch {}
}

function strictValue() {
  try {
    return getVerifiedTlsCaMode()
  } catch {
    return "throws"
  }
}

function projection(info: { readonly tlsCaMode?: TlsCaMode; readonly pid?: number }) {
  return {
    hasTlsCaMode: Object.hasOwn(info, "tlsCaMode"),
    tlsCaMode: info.tlsCaMode ?? null,
    pid: info.pid ?? null,
    optional: getVerifiedTlsCaModeIfAvailable() ?? null,
    strict: strictValue(),
  }
}

function defaultCaFingerprint() {
  return tls
    .getCACertificates("default")
    .map((certificate) => certificate.replace(/\r/g, "").trim())
    .sort()
}

const forbiddenEnvironment = [
  "BUN_OPTIONS",
  "NODE_OPTIONS",
  "BUN_BE_BUN",
  "OPENCODE_TLS_CA_BOOTSTRAPPED",
  "NODE_EXTRA_CA_CERTS",
  "NODE_USE_SYSTEM_CA",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
] as const

for (const key of forbiddenEnvironment)
  if (Object.hasOwn(process.env, key) && process.env[key] !== undefined) fail(`Fresh process retained ${key}`)

const attestationBeforeVerification = getVerifiedTlsCaModeIfAvailable()
if (attestationBeforeVerification !== undefined)
  fail("TLS CA mode was already attested before this process selected a policy")

const defaultCaBefore = defaultCaFingerprint()

if (attestation === "attested") {
  const selected = verifyTlsCaMode(mode!)
  if (selected !== mode) fail(`Verifier selected ${selected}, expected ${mode}`)
}

if (getVerifiedTlsCaModeIfAvailable() !== (attestation === "attested" ? mode : undefined))
  fail("Optional attestation metadata did not match the selected policy")

const options = {
  app: { version: "sdk-tls-attestation-test" },
  database: { path: ":memory:" },
  config: {
    directory,
    project: false,
    content: "{}",
  },
  models: { fetch: false },
  fs: { filewatcher: false },
}

type Info = {
  readonly version: string
  readonly tlsCaMode?: TlsCaMode
  readonly pid?: number
}

async function inspectHost(readInfo: () => Promise<Info>, optionalAfterCreate: TlsCaMode | undefined) {
  const info = await readInfo()
  const optionalAfterRequest = getVerifiedTlsCaModeIfAvailable()
  const strictAfterRequest = strictValue()
  const raw = attestation === "unattested" ? await rawInfo() : undefined
  if (!lifetime) return { info, optionalAfterCreate, optionalAfterRequest, strictAfterRequest, raw }

  const before = projection(info)
  failVerification()
  const afterFailure = projection(await readInfo())
  verifyTlsCaMode(recoveryMode)
  const afterRecovery = projection(await readInfo())
  return {
    info,
    optionalAfterCreate,
    optionalAfterRequest,
    strictAfterRequest,
    raw,
    lifetime: { before, afterFailure, afterRecovery },
  }
}

async function promiseInfo() {
  const { OpenCode } = await import("../../src")
  const host = await OpenCode.create(options)
  const optionalAfterCreate = getVerifiedTlsCaModeIfAvailable()
  const hosted = await inspectHost(() => host.server.info(), optionalAfterCreate).finally(() => host.close())
  return {
    ...hosted,
    optionalAfterClose: getVerifiedTlsCaModeIfAvailable(),
    strictAfterClose: strictValue(),
  }
}

async function effectInfo() {
  const { OpenCode } = await import("../../src/effect")
  const hosted = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const host = yield* OpenCode.create(options)
        const optionalAfterCreate = getVerifiedTlsCaModeIfAvailable()
        return yield* Effect.promise(() =>
          inspectHost(() => Effect.runPromise(host.server.info()), optionalAfterCreate),
        )
      }),
    ),
  )
  return {
    ...hosted,
    optionalAfterClose: getVerifiedTlsCaModeIfAvailable(),
    strictAfterClose: strictValue(),
  }
}

async function rawInfo() {
  const { EmbeddedHost } = await import("../../src/internal/host")
  const host = await Effect.runPromise(EmbeddedHost.create(options))
  try {
    const response = await host.fetch("http://opencode.local/api/info")
    return { status: response.status, body: await response.text() }
  } finally {
    await host.close()
  }
}

const hosted = api === "promise" ? await promiseInfo() : await effectInfo()
const info = hosted.info
if (info.version !== "sdk-tls-attestation-test") fail(`Unexpected version: ${info.version}`)

const optionalAfterRequest = hosted.optionalAfterRequest
const strictAfterRequest = hosted.strictAfterRequest

const raw = hosted.raw
if (raw && raw.status !== 200) fail(`Raw embedded info request failed with ${raw.status}`)

const defaultCaAfter = defaultCaFingerprint()

console.log(
  `TLS_CA_ATTESTATION ${JSON.stringify({
    pid: process.pid,
    bun: process.versions.bun ?? null,
    node: process.versions.node,
    api,
    attestation,
    ambientMode: process.env.OPENCODE_TLS_CA_MODE ?? null,
    attestationBeforeVerification: attestationBeforeVerification ?? null,
    optionalAfterCreate: hosted.optionalAfterCreate ?? null,
    optionalAfterRequest: optionalAfterRequest ?? null,
    optionalAfterClose: hosted.optionalAfterClose ?? null,
    strictAfterRequest,
    strictAfterClose: hosted.strictAfterClose,
    lifetime: "lifetime" in hosted ? hosted.lifetime : undefined,
    version: info.version,
    tlsCaMode: info.tlsCaMode ?? null,
    tlsCaModeOwnProperty: Object.hasOwn(info, "tlsCaMode"),
    defaultCaCountBefore: defaultCaBefore.length,
    defaultCaCountAfter: defaultCaAfter.length,
    defaultCaUnchanged: JSON.stringify(defaultCaBefore) === JSON.stringify(defaultCaAfter),
    raw: raw ? { status: raw.status, body: raw.body, hasTlsCaModeField: raw.body.includes('"tlsCaMode"') } : null,
  })}`,
)
