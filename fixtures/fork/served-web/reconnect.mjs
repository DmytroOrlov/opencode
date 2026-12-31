// Reconnect verification (disposable-checkout observer, not shipped).
// Scenario: pick fallback Gamma, start a held generation (live estimate visible),
// kill the CLI server, restart it on the SAME port with the same isolated
// HOME/project/config, and observe the SAME browser page (no reload):
//  - telemetry live slot clears at the connection-epoch boundary,
//  - a fresh prompt's telemetry is accepted (attempt sequences restart),
//  - fallback selection still matches persisted server config (no stale rewrite),
//  - a post-reconnect fallback change persists Beta with no late Gamma overwrite.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, statSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve, join } from "node:path"
import { once } from "node:events"
import { createServer } from "node:http"
import { randomUUID, createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { setTimeout as delay } from "node:timers/promises"

const root = resolve(import.meta.dirname, "../../..")
const web = join(root, "packages/desktop/target/web")
const sha = (data) => createHash("sha256").update(data).digest("hex")
const assets = new Map(
  ["index.html", "boot.js", "app.js", "app_bg.wasm"].map((name) => [name, sha(readFileSync(join(web, name)))]),
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), "served-reconnect-")))
const password = randomUUID()
const env = {
  ...process.env,
  OPENCODE_CONFIG_PROJECT_DISABLE: "1",
  OPENCODE_DISABLE_MODELS_FETCH: "1",
  OPENCODE_PASSWORD: password,
  OPENCODE_WEB_DIR: web,
  OPENCODE_DISABLE_AUTOUPDATE: "1",
}
for (const key of ["HOME", "TMPDIR", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "OPENCODE_CONFIG_DIR"]) {
  env[key] = join(dir, key)
  mkdirSync(env[key])
}
const project = join(dir, "project")
mkdirSync(project)
const config = join(env.OPENCODE_CONFIG_DIR, "opencode.json")
env.OPENCODE_MODELS_PATH = join(dir, "models.json")
writeFileSync(env.OPENCODE_MODELS_PATH, "{}")

// Pick a free fixed port so the restarted server keeps the same origin.
const port = await new Promise((res, rej) => {
  const s = createServer()
  s.listen(0, "127.0.0.1", () => {
    const p = s.address().port
    s.close(() => res(p))
  })
  s.on("error", rej)
})
const url = `http://127.0.0.1:${port}`

const provider = createServer()
const errors = []
const failures = []
const seen = []
let mode = "first"
const firstHold = Promise.withResolvers()
const secondProgress = Promise.withResolvers()
const secondEstimate = Promise.withResolvers()

async function respond(req, res) {
  let body = ""
  for await (const chunk of req) body += chunk
  const { model, stream } = JSON.parse(body)
  console.log("provider", mode, model, stream)
  if (req.url !== "/v1/chat/completions" || !stream || !["alpha", "beta"].includes(model))
    failures.push("unexpected provider request " + req.url + " " + model)
  if (/splashTelemetry|mlxTelemetry|return_progress/i.test(req.url + JSON.stringify(req.headers) + body))
    failures.push("private setting on wire")
  seen.push(model)
  const id = "chatcmpl-" + seen.length
  const gone = new Promise((r) => res.once("close", r))
  function send(delta, extra = {}, finish_reason = null) {
    if (res.writableEnded || res.destroyed) return
    const frame = { id, model, object: "chat.completion.chunk", created: 123, choices: [{ index: 0, delta, finish_reason }], ...extra }
    try { res.write("data: " + JSON.stringify(frame) + "\n\n") } catch {}
  }
  function terminal(rate) {
    send({}, { timings: { predicted_per_second: rate }, usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 } }, "stop")
    if (!res.writableEnded && !res.destroyed) res.end("data: [DONE]\n\n")
  }
  if (model === "beta") {
    res.writeHead(200, { "Content-Type": "text/event-stream" })
    send({ role: "assistant" })
    send({ content: "Background title" })
    terminal(22.1)
    return
  }
  // alpha, foreground
  res.writeHead(200, { "Content-Type": "text/event-stream" })
  send({ role: "assistant" })
  send({}, { prompt_progress: { processed: 30, total: 100, cache: 0, time_ms: 100 } })
  if (mode === "first") {
    for (const token of "First answer before reconnect ".split(" ")) {
      send({ content: token + " " })
      await delay(250)
    }
    console.log("first alpha held at barrier")
    await Promise.race([firstHold.promise, gone])
    console.log("first alpha released/closed, destroyed=", res.destroyed)
    return
  }
  await Promise.race([secondProgress.promise, gone])
  for (const token of "Second answer after reconnect.".split(" ")) {
    send({ content: token + " " })
    await delay(250)
  }
  await Promise.race([secondEstimate.promise, gone])
  terminal(1234.5)
}
provider.on("request", (req, res) =>
  respond(req, res).catch((e) => {
    failures.push("provider handler: " + e.message)
    try { res.destroy() } catch {}
  }),
)
await new Promise((r) => provider.listen(0, "127.0.0.1", r))
const providerPort = provider.address().port

const models = Object.fromEntries(
  ["Alpha", "Beta", "Gamma"].map((name) => [
    name.toLowerCase(),
    { name, variants: [{ id: "slow" }, { id: "fast" }], limit: { context: 64000, output: 8192 } },
  ]),
)
writeFileSync(
  config,
  JSON.stringify({
    model: "local/alpha#slow",
    agents: { title: { model: "local/beta" } },
    providers: {
      local: {
        name: "Local",
        package: "@opencode/ai/providers/openai-compatible",
        settings: {
          baseURL: "http://127.0.0.1:" + providerPort + "/v1",
          apiKey: "synthetic",
          splashTelemetry: true,
          mlxTelemetry: false,
        },
        models,
      },
    },
  }),
)

let cli, exited
async function startCli() {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const child = spawn("bun", [join(import.meta.dirname, "cli.mjs"), "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
      env,
      cwd: project,
      stdio: ["ignore", "pipe", "inherit"],
    })
    const done = once(child, "exit")
    try {
      const found = await new Promise((ok, fail) => {
        let output = ""
        child.stdout.on("data", (d) => {
          output += d
          const m = output.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/)
          if (m) ok(m[1])
        })
        done.then(() => fail(Error("CLI exited before listening")))
        setTimeout(() => fail(Error("CLI startup timeout")), 30000).unref()
      })
      assert.equal(found, url)
      console.log("CLI listening", url, "attempt", attempt)
      return { child, done }
    } catch (e) {
      console.log("CLI start attempt", attempt, "failed:", e.message)
      await delay(1000)
    }
  }
  throw Error("CLI never listened on fixed port")
}

let browser
const patches = []
const eventRequests = []
let navigations = 0
const gamma = { providerID: "local", model: "gamma" }
const beta = { providerID: "local", model: "beta" }
const button = (page, name) => page.getByRole("form").getByRole("button", { name, exact: true })
const option = (page, name) => page.getByRole("dialog").getByRole("option", { name, exact: true }).first()

async function press(page, item) {
  await item.waitFor()
  await (await item.elementHandle()).waitForElementState("stable")
  const { x, y, width, height } = await item.boundingBox()
  await page.mouse.click(x + width / 2, y + height / 2)
}
async function displayed(page, primary, variant, fallback, effort) {
  const names = ["Choose model: " + primary, "Choose model variant: " + variant, "Choose fallback model: " + fallback]
  if (effort) names.push("Choose fallback model variant: " + effort)
  for (const name of names) await button(page, name).waitFor()
  if (!effort) assert.equal(await button(page, /Choose fallback model variant:/).count(), 0)
  console.log("displayed", primary, variant, "/", fallback, effort ?? "")
}
async function chooseFallback(page, name) {
  await button(page, /Choose fallback model:/).press("Enter")
  await press(page, option(page, name))
  await page.getByRole("dialog").waitFor({ state: "hidden" })
}
async function savedFallback(page, value, action) {
  const response = page.waitForResponse(
    (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === "/api/experimental/config",
  )
  const readback = page.waitForResponse(async (r) =>
    new URL(r.url()).pathname === "/api/config" && r.status() === 200 &&
    (await r.json()).some((doc) => isDeepStrictEqual(doc.info?.fallback, value)),
  )
  const [reply] = await Promise.all([response, readback, action()])
  assert.equal(reply.status(), 204)
  await reply.finished()
  assert.deepEqual(JSON.parse(readFileSync(config)).fallback, value)
  console.log("PATCH", JSON.stringify(value), 204)
}
async function sendPrompt(page, text) {
  const prompt = page.getByRole("form").getByRole("combobox")
  const rect = await prompt.boundingBox()
  await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.keyboard.type(text)
  await page.keyboard.press("Enter")
}

try {
  const started = await startCli()
  cli = started.child
  exited = started.done

  const { chromium } = createRequire(join(root, "services/site/package.json"))("playwright-core")
  browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] })
  console.log("Chromium", browser.version())
  const context = await browser.newContext({
    serviceWorkers: "block",
    deviceScaleFactor: 1,
    locale: "en",
    viewport: { width: 1400, height: 900 },
  })
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === url ? route.continue() : route.abort(),
  )
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navigations++ })
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/event") eventRequests.push(Date.now())
    if (r.method() === "PATCH" && new URL(r.url()).pathname === "/api/experimental/config") {
      try { patches.push(r.postDataJSON()) } catch { patches.push(null) }
    }
  })

  async function verifyWasm(address) {
    const r = await fetch(address, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) })
    assert.equal(r.status, 200)
    const digest = sha(Buffer.from(await r.arrayBuffer()))
    assert.equal(digest, assets.get("app_bg.wasm"))
    console.log("wasm", digest)
  }
  async function navigate(action) {
    const wasm = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/app_bg.wasm"), { timeout: 30000 })
    const [r] = await Promise.all([wasm, action()])
    assert.equal(r.status(), 200)
    assert.equal(r.fromServiceWorker(), false)
    await verifyWasm(r.url())
    const size = statSync(join(web, "app_bg.wasm")).size
    await page.waitForFunction(
      ({ address, size }) => performance.getEntriesByName(address).some((e) => e.transferSize > 0 && e.decodedBodySize === size),
      { address: r.url(), size },
    )
  }
  await navigate(() => page.goto(url + "/?" + new URLSearchParams({ directory: project, password, language: "en" }), { waitUntil: "domcontentloaded" }))
  await page.getByRole("form").getByRole("button", { name: /: Alpha$/ }).first().waitFor({ timeout: 30000 })
  console.log("navigations after open =", navigations, "eventRequests =", eventRequests.length)
  const navAfterOpen = navigations

  // 1. Pick fallback Gamma pre-disconnect; must persist + display.
  await displayed(page, "Alpha", "Slow", "qwen3.8-27b (unavailable)")
  await savedFallback(page, gamma, () => chooseFallback(page, "Gamma"))
  await displayed(page, "Alpha", "Slow", "Gamma", "Default")
  assert.deepEqual(patches, [{ fallback: gamma }])

  // 2. First prompt: provider holds mid-stream; live estimate must appear.
  await sendPrompt(page, "First prompt before reconnect")
  const live = page.getByRole("form").getByText(/~\d+\.\d tok\/s/).first()
  await live.waitFor()
  const live1 = await live.textContent()
  console.log("LIVE1", live1)
  assert.match(live1, /^~\d+\.\d tok\/s$/)
  assert.equal(seen.filter((m) => m === "alpha").length, 1)

  // 3. Kill server mid-generation; restart on same port; same page, no reload.
  const navBeforeKill = navigations
  console.log("navigations before kill =", navBeforeKill)
  const eventsBeforeKill = eventRequests.length
  const sent = cli.kill("SIGTERM")
  const [code1, signal1] = await exited
  console.log("CLI killed exit", code1, signal1, "sent", sent)
  assert(sent)
  await delay(2000)
  const restarted = await startCli()
  cli = restarted.child
  exited = restarted.done

  // Evidence of in-place SSE reconnect: a new /api/event request after restart.
  const deadline = Date.now() + 30000
  while (eventRequests.length <= eventsBeforeKill && Date.now() < deadline) await delay(250)
  console.log("eventRequests beforeKill =", eventsBeforeKill, "now =", eventRequests.length, "navigations =", navigations)
  assert(eventRequests.length > eventsBeforeKill, "no new /api/event request after restart")
  assert.equal(navigations, navBeforeKill, "page must not have reloaded/navigated")

  // 4. Telemetry epoch reset: stale live slot from killed attempt must clear.
  await page.getByRole("form").getByText(/tok\/s|context \d+%/).first().waitFor({ state: "hidden", timeout: 30000 })
  console.log("LIVE SLOT CLEARED after reconnect")
  assert.equal(await page.getByRole("form").getByText(/tok\/s/).count(), 0)

  // 5. Model selection survives reconnect exactly as persisted; no rewrite.
  await displayed(page, "Alpha", "Slow", "Gamma", "Default")
  assert.deepEqual(JSON.parse(readFileSync(config)).fallback, gamma)
  assert.deepEqual(patches, [{ fallback: gamma }], "no PATCH issued by reconnect")
  console.log("MODEL SURVIVED RESTART", JSON.stringify(gamma))

  // 6. Fresh prompt after reconnect: sequences restarted, new telemetry accepted.
  const navBeforeSecond = navigations
  mode = "second"
  await sendPrompt(page, "Second prompt after reconnect")
  await page.getByRole("form").getByText("context 30%", { exact: true }).waitFor()
  console.log("context 30% (fresh prefill after reconnect)")
  secondProgress.resolve()
  await live.waitFor()
  const live2 = await live.textContent()
  console.log("LIVE2", live2)
  assert.match(live2, /^~\d+\.\d tok\/s$/)
  assert.equal(seen.filter((m) => m === "alpha").length, 2)
  secondEstimate.resolve()
  await page.getByRole("button", { name: /Copy response/ }).waitFor()
  await page.getByRole("form").getByText(/tok\/s|context \d+%/).first().waitFor({ state: "hidden" })
  console.log("second generation completed, live slot removed")

  // 7. Post-reconnect fallback change persists; no late stale overwrite.
  await savedFallback(page, beta, () => chooseFallback(page, "Beta"))
  await displayed(page, "Alpha", "Slow", "Beta", "Default")
  await delay(3000)
  await displayed(page, "Alpha", "Slow", "Beta", "Default")
  assert.deepEqual(patches, [{ fallback: gamma }, { fallback: beta }])
  assert.deepEqual(JSON.parse(readFileSync(config)).fallback, beta)
  assert.equal(navigations, navBeforeSecond)
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
  console.log("RESULT", JSON.stringify({
    verdict: "PASS", url, navigations, eventRequests: eventRequests.length,
    live1, live2, patches, seen,
    diskFallback: JSON.parse(readFileSync(config)).fallback,
  }))
} catch (error) {
  console.error(String(error.stack ?? error).replaceAll(password, "[redacted]"))
  process.exitCode = 1
} finally {
  firstHold.resolve()
  secondProgress.resolve()
  secondEstimate.resolve()
  try { await browser?.close() } catch {}
  try { provider.closeAllConnections() } catch {}
  try { provider.close() } catch {}
  try {
    if (cli) {
      const sent = cli.kill()
      const reap = setTimeout(() => cli.kill("SIGKILL"), 5000).unref()
      const [code, signal] = await exited
      clearTimeout(reap)
      console.log("CLI exit", code, signal)
      assert(sent && (code === 143 || signal === "SIGTERM" || code === 0))
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
