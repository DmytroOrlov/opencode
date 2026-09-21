import { getVerifiedTlsCaMode } from "@opencode/util/tls-ca"
import { pathToFileURL } from "node:url"
import { runTlsCaBootstrap } from "../../../src/bootstrap"

const sender = process.env.TLS_CA_INFERENCE_SENDER
const baseURL = process.env.TLS_CA_INFERENCE_BASE_URL
const prompt = process.env.TLS_CA_INFERENCE_PROMPT ?? "Say hello."
const driver = process.env.TLS_CA_INFERENCE_DRIVER

if ((sender !== "native" && sender !== "aisdk" && sender !== "websocket") || !baseURL || !driver) {
  console.error("TLS_CA_INFERENCE_SENDER, TLS_CA_INFERENCE_BASE_URL and TLS_CA_INFERENCE_DRIVER are required")
  process.exit(1)
}

function errorDetails(error: unknown, depth = 0): unknown {
  if (depth >= 6 || !(error instanceof Error)) return String(error)
  const value = error as Error & {
    readonly code?: unknown
    readonly cause?: unknown
    readonly errors?: unknown
    readonly httpFallbackAttempts?: unknown
    readonly tlsProbe?: unknown
  }
  return {
    name: value.name,
    message: value.message,
    code: value.code ?? null,
    httpFallbackAttempts: value.httpFallbackAttempts ?? null,
    tlsProbe: value.tlsProbe ?? null,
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
    sender,
    baseURL,
    path: sender === "websocket" ? "/responses" : "/v1/chat/completions",
  }

  console.log(`INFERENCE_VERIFIED ${JSON.stringify(identity)}`)
  console.log(`INFERENCE_ATTEMPT ${JSON.stringify(identity)}`)

  try {
    // The production inference graph is deliberately loaded only after bootstrap verification.
    const module = (await import(pathToFileURL(driver).href)) as {
      runInference(input: {
        sender: "native" | "aisdk" | "websocket"
        baseURL: string
        prompt: string
      }): Promise<{ text: string; texts?: readonly string[] }>
    }
    const result = await module.runInference({ sender, baseURL, prompt })
    console.log(
      `INFERENCE_RESULT ${JSON.stringify({
        pid: process.pid,
        runtime,
        mode,
        sender,
        ok: true,
        text: result.text,
        texts: result.texts ?? [result.text],
      })}`,
    )
  } catch (error) {
    console.log(
      `INFERENCE_RESULT ${JSON.stringify({
        pid: process.pid,
        runtime,
        mode,
        sender,
        ok: false,
        error: errorDetails(error),
      })}`,
    )
    process.exitCode = 1
  }
})
