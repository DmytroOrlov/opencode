import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, statSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { resolve, join } from "node:path"
import { once } from "node:events"
import { createServer } from "node:http"
import { randomUUID, createHash } from "node:crypto"
import { telemetry } from "./telemetry.mjs"
import { pair } from "./models.mjs"

const root = resolve(import.meta.dirname, "../../..")

const web = join(root, "packages/desktop/target/web")

const mode = process.argv[2]
assert(["identity", "models", "telemetry"].includes(mode), "choose identity, models or telemetry")
const sha = (data) => createHash("sha256").update(data).digest("hex")
const assets = new Map(
  ["index.html", "boot.js", "app.js", "app_bg.wasm"].map((name) => [name, sha(readFileSync(join(web, name)))]),
)
const dir = realpathSync(mkdtempSync(join(tmpdir(), "served-")))
const password = randomUUID()
const env = {
  ...process.env,
  OPENCODE_CONFIG_PROJECT_DISABLE: "1",
  OPENCODE_DISABLE_MODELS_FETCH: "1",
  OPENCODE_PASSWORD: password,
  OPENCODE_WEB_DIR: web,
  OPENCODE_DISABLE_AUTOUPDATE: "1",
}
for (const key of [
  "HOME",
  "TMPDIR",
  "XDG_CONFIG_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "XDG_DATA_HOME",
  "OPENCODE_CONFIG_DIR",
]) {
  env[key] = join(dir, key)
  mkdirSync(env[key])
}
const project = join(dir, "project")
mkdirSync(project)
const config = join(env.OPENCODE_CONFIG_DIR, "opencode.json")
env.OPENCODE_MODELS_PATH = join(dir, "models.json")
writeFileSync(env.OPENCODE_MODELS_PATH, "{}")
const provider = createServer()
const errors = []
let browser, cli, exited
try {
  provider.on("request", (_, response) => {
    if (provider.listenerCount("request") === 1) {
      errors.push("unexpected provider request")
      response.writeHead(400).end()
    }
  })
  provider.listen(0, "127.0.0.1")
  await once(provider, "listening")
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
      ...(mode === "telemetry" ? { fallback: null } : {}),
      agents: { title: { model: "local/beta" } },
      providers: {
        local: {
          name: "Local",
          package: "@opencode/ai/providers/openai-compatible",
          settings: {
            baseURL: "http://127.0.0.1:" + provider.address().port + "/v1",
            apiKey: "synthetic",
            splashTelemetry: true,
            mlxTelemetry: false,
          },
          models,
        },
      },
    }),
  )
  cli = spawn("bun", [join(import.meta.dirname, "cli.mjs"), "serve", "--hostname", "127.0.0.1", "--port", "0"], {
    env,
    cwd: project,
    stdio: ["ignore", "pipe", "inherit"],
  })
  exited = once(cli, "exit")
  const url = await new Promise((ok, fail) => {
    let output = ""
    cli.stdout.on("data", (data) => {
      output += data
      const m = output.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/)
      if (m) ok(m[1])
    })
    exited.then(() => fail(Error("CLI exited before listening")))
    setTimeout(() => fail(Error("CLI startup timeout")), 30000).unref()
  })
  async function verify(address, name) {
    const r = await fetch(address, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(20000) })
    assert.equal(r.status, 200)
    const bytes = Buffer.from(await r.arrayBuffer())
    const digest = sha(bytes)
    assert.equal(digest, assets.get(name), name)
    if (name === "index.html") for (const script of ["boot.js", "app.js"]) assert(bytes.includes(script))
    console.log(name, digest)
  }
  if (mode === "identity") {
    for (const name of assets.keys()) await verify(url + "/" + name, name)
  } else {
    const { chromium } = createRequire(join(root, "services/site/package.json"))("playwright-core")
    browser = await chromium.launch({ headless: true, args: ["--enable-unsafe-swiftshader"] })
    console.log("Chromium", browser.version())
    const open = async (language = "en", touch = false) => {
      const context = await browser.newContext({
        serviceWorkers: "block",
        deviceScaleFactor: mode === "telemetry" ? 2 : 1,
        locale: language,
        hasTouch: touch,
        isMobile: touch,
        viewport: touch ? { width: 390, height: 844 } : { width: 1400, height: 900 },
      })
      // Routing disables the HTTP cache. Never follow a redirect to another origin.
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === url ? route.continue() : route.abort(),
      )
      const page = await context.newPage()
      page.setDefaultTimeout(15000)
      page.on("pageerror", (e) => errors.push(e.message))
      await navigate(page, () =>
        page.goto(url + "/?" + new URLSearchParams({ directory: project, password, language }), {
          waitUntil: "domcontentloaded",
        }),
      )
      await page
        .getByRole("form")
        .getByRole("button", { name: /: Alpha$/ })
        .first()
        .waitFor({ timeout: 30000 })
      return page
    }
    async function navigate(page, action) {
      const wasm = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/app_bg.wasm"), { timeout: 30000 })
      const [r] = await Promise.all([wasm, action()])
      assert.equal(r.status(), 200)
      assert.equal(r.fromServiceWorker(), false)
      assert.equal(new URL(r.url()).origin, url)
      // Chromium can evict the 200 MB debug body from DevTools. Require a
      // complete transfer in the actual page and hash the same CLI URL uncached.
      await verify(r.url(), "app_bg.wasm")
      const size = statSync(join(web, "app_bg.wasm")).size
      await page.waitForFunction(
        ({ address, size }) =>
          performance
            .getEntriesByName(address)
            .some((entry) => entry.transferSize > 0 && entry.decodedBodySize === size),
        { address: r.url(), size },
      )
    }
    if (mode === "telemetry") {
      for (const language of ["de", "en"]) await telemetry(await open(language), language, provider)
    } else {
      await pair(
        open,
        () => JSON.parse(readFileSync(config)).fallback,
        (page) => navigate(page, () => page.reload({ waitUntil: "domcontentloaded" })),
      )
    }
    assert.deepEqual(errors, [])
  }
  assert.equal(cli.exitCode, null)
  assert.equal(cli.signalCode, null)
} catch (error) {
  console.error(String(error.stack ?? error).replaceAll(password, "[redacted]"))
  process.exitCode = 1
} finally {
  try {
    await browser?.close()
  } finally {
    provider.closeAllConnections()
    provider.close()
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
}
