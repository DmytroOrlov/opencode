import { getVerifiedTlsCaMode } from "@opencode/util/tls-ca"
import { pathToFileURL } from "node:url"
import { runTlsCaBootstrap } from "../../../src/bootstrap"

const cache = process.env.TLS_CA_NPM_CACHE
const spec = process.env.TLS_CA_NPM_SPEC
const operation = process.env.TLS_CA_NPM_OPERATION ?? "add"
const driver = process.env.TLS_CA_NPM_DRIVER

if (!cache || !spec || !driver || (operation !== "add" && operation !== "check")) {
  console.error("TLS_CA_NPM_CACHE, TLS_CA_NPM_SPEC and TLS_CA_NPM_DRIVER are required")
  process.exit(1)
}

function errorDetails(error: unknown, depth = 0): unknown {
  if (depth >= 6 || !(error instanceof Error)) return String(error)
  const value = error as Error & { readonly code?: unknown; readonly cause?: unknown; readonly errors?: unknown }
  return {
    name: value.name,
    message: value.message,
    code: value.code ?? null,
    cause: value.cause === undefined ? null : errorDetails(value.cause, depth + 1),
    errors: Array.isArray(value.errors) ? value.errors.map((entry) => errorDetails(entry, depth + 1)) : null,
  }
}

await runTlsCaBootstrap(async (selection) => {
  const mode = getVerifiedTlsCaMode()
  const runtime = process.versions.bun ? `bun/${process.versions.bun}` : `node/${process.versions.node}`
  const identity = {
    pid: process.pid,
    runtime,
    mode,
    origin: selection.origin,
    operation,
    cache,
    spec,
  }

  console.log(`NPM_VERIFIED ${JSON.stringify(identity)}`)
  console.log(`NPM_ATTEMPT ${JSON.stringify(identity)}`)

  try {
    // The npm package-acquisition graph is deliberately loaded only after bootstrap verification.
    const module = (await import(pathToFileURL(driver).href)) as {
      configuredRegistry(input: { cache: string; spec: string; operation: "add" | "check" }): Promise<string>
      runNpmProbe(input: { cache: string; spec: string; operation: "add" | "check" }): Promise<Record<string, unknown>>
    }
    const registry = await module.configuredRegistry({ cache, spec, operation })
    console.log(`NPM_REGISTRY ${JSON.stringify({ pid: process.pid, registry })}`)
    const result = await module.runNpmProbe({ cache, spec, operation })
    console.log(
      `NPM_RESULT ${JSON.stringify({
        pid: process.pid,
        runtime,
        mode,
        operation,
        ok: true,
        ...result,
      })}`,
    )
  } catch (error) {
    console.log(
      `NPM_RESULT ${JSON.stringify({
        pid: process.pid,
        runtime,
        mode,
        operation,
        ok: false,
        error: errorDetails(error),
      })}`,
    )
    process.exitCode = 1
  }
})
