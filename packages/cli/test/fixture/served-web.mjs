import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { once } from "node:events"
import { mkdir, readFile, writeFile, mkdtemp } from "node:fs/promises"
import { createServer } from "node:http"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { tmpdir } from "node:os"
import { setTimeout as delay } from "node:timers/promises"

const root = resolve(import.meta.dirname, "../../../..")
const { chromium } = createRequire(join(root, "services/site/package.json"))("playwright-core")
const assets = join(root, "packages/desktop/target/web")
// Only a disposable recipe environment may start the source server.
export async function observe(
  complete,
  { beforeReload, nextPrompt, reopen, language = "en", withTool, checkFocus = import.meta.main } = {},
) {
  assert(process.env.FORKSYNC_NATIVE_PROCESS_OWNER, "Run through script/n.py")
  const workspace = await mkdtemp(join(tmpdir(), "web-"))
  const project = join(workspace, "project")
  const directory = join(workspace, "config", "opencode")
  await mkdir(directory, { recursive: true })
  await mkdir(project)
  if (withTool) await writeFile(join(project, "local.txt"), "local tool result")
  const labels = language === "de"
    ? { model: "Modell auswählen: ", fallback: "Ersatz · Modell auswählen: ", none: "Keines", copy: "Antwort kopieren (1)" }
    : { model: "Choose model: ", fallback: "Choose fallback model: ", none: "None", copy: "Copy response (1)" }
  const config = join(directory, "opencode.json")
  const inference = []
  const active = Promise.withResolvers()
  const next = Promise.withResolvers()
  const followUp = []
  const foreground = "local measurement"
  const titleStarted = Promise.withResolvers()
  const titles = []
  function stream(res, model) {
    res.writeHead(200, { "content-type": "text/event-stream" })
    const chunk = (delta, extra = {}, finish_reason = null) =>
      res.write(
        "data: " +
          JSON.stringify({
            id: "local",
            object: "chat.completion.chunk",
            created: 1,
            model,
            choices: [{ index: 0, delta, finish_reason }],
            ...extra,
          }) +
          "\n\n",
      )
    return {
      chunk,
      finish: (extra = {}, reason = "stop") => {
        chunk({}, { usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150 }, ...extra }, reason)
        res.end("data: [DONE]\n\n")
      },
    }
  }
  const provider = createServer(async (req, res) => {
    assert.equal(req.method, "POST")
    assert.equal(req.url, "/v1/chat/completions")
    let body = ""
    for await (const part of req) body += part
    const request = JSON.parse(body)
    assert.equal(request.stream, true)
    assert(Object.hasOwn(models, request.model))
    assert(!/splashTelemetry|mlxTelemetry/.test(body), "private option on provider wire")
    const content = request.messages.findLast((message) => message.role === "user")?.content
    const tool = request.messages.at(-1)
    if (withTool && tool.role === "tool") {
      // A successful tool step has its own terminal measurement. The next
      // physical attempt uses the primary again within this same user turn.
      assert.equal(content, foreground)
      assert.deepEqual(inference, ["beta", "gamma"])
      assert.equal(tool.tool_call_id, "call_file")
      assert.match(tool.content, /local tool result/)
      assert.equal(request.model, "beta")
      followUp.push(request.model)
      active.resolve(stream(res, request.model))
      return
    }
    if (nextPrompt && content === nextPrompt) {
      assert(request.tools?.length > 0)
      assert.deepEqual(inference, ["beta", "gamma"])
      followUp.push(request.model)
      console.log("next turn", followUp)
      next.resolve(stream(res, request.model))
      return
    }
    if (content !== foreground) {
      // The title quotes the entire prompt. Keep that independent request
      // open through Beta's failure, even if it arrives after the turn.
      assert.equal(typeof content, "string")
      assert(content.includes(`<message>\n${foreground}\n</message>`))
      assert(!request.tools?.length)
      titles.push(request.model)
      assert.deepEqual(titles, ["alpha"])
      const title = stream(res, request.model)
      title.chunk({ role: "assistant" })
      titleStarted.resolve()
      await active.promise
      title.chunk({ content: "Local title" })
      title.finish({ timings: { predicted_per_second: 22.1 } })
      return
    }
    assert(request.tools?.length > 0)
    inference.push(request.model)
    if (request.model === "beta") {
      await titleStarted.promise
      return res.writeHead(400).end("scripted refusal")
    }
    assert.equal(request.model, "gamma")
    assert.deepEqual(inference, ["beta", "gamma"])
    if (!withTool) return active.resolve(stream(res, request.model))
    assert(request.tools.some((tool) => tool.function.name === "execute"))
    const first = stream(res, request.model)
    const args = JSON.stringify({ code: 'return await tools.read({ path: "local.txt" })' })
    first.chunk({
      role: "assistant",
      tool_calls: [{ index: 0, id: "call_file", type: "function", function: { name: "execute", arguments: args } }],
    })
    first.finish({ timings: { predicted_per_second: 456.7 } }, "tool_calls")
  })
  provider.listen(0, "127.0.0.1")
  await once(provider, "listening")
  const models = Object.fromEntries(
    ["Alpha", "Beta", "Gamma"].map((name) => [
      name.toLowerCase(),
      {
        name,
        limit: { context: 64000, output: 4096 },
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        variants: [{ id: "fast" }, { id: "slow" }],
      },
    ]),
  )
  await writeFile(
    config,
    JSON.stringify(
      {
        model: "local/alpha",
        agents: { title: { model: "local/alpha" } },
        fallback: null,
        update: "disable",
        share: "disabled",
        snapshots: false,
        providers: {
          local: {
            name: "Fixture",
            package: "@opencode/ai/providers/openai-compatible",
            settings: {
              baseURL: "http://127.0.0.1:" + provider.address().port + "/v1",
              apiKey: "fixture",
              splashTelemetry: true,
            },
            models,
          },
        },
      },
      null,
      2,
    ),
  )
  const password = randomUUID()
  const cli = spawn(
    "bun",
    [join(import.meta.dirname, "source-cli.ts"), "serve", "--hostname", "127.0.0.1", "--port", "0"],
    {
      cwd: project,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        HOME: workspace,
        OPENCODE_TEST_HOME: workspace,
        OPENCODE_PASSWORD: password,
        OPENCODE_DISABLE_FILEWATCHER: "true",
        OPENCODE_DISABLE_MODELS_FETCH: "true",
        OPENCODE_DISABLE_AUTOUPDATE: "true",
        OPENCODE_WEB_DIR: assets,
        XDG_CONFIG_HOME: join(workspace, "config"),
        XDG_DATA_HOME: join(workspace, "data"),
        XDG_CACHE_HOME: join(workspace, "cache"),
        XDG_STATE_HOME: join(workspace, "state"),
      },
    },
  )
  const exited = once(cli, "exit")
  let output = ""
  for (const stream of [cli.stdout, cli.stderr])
    stream.on("data", (b) => {
      output += b.toString()
    })
  let browser
  try {
    let origin
    for (let i = 0; i < 200 && cli.exitCode === null; i++) {
      origin = output.match(/server listening on (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
      if (origin) break
      await delay(100)
    }
    if (!origin) throw new Error("CLI failed: " + output.replaceAll(password, "[redacted]").slice(-1200))
    const auth = "Basic " + Buffer.from("opencode:" + password).toString("base64")
    const get = async (path) => {
      const response = await fetch(origin + path, {
        headers: { authorization: auth },
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      })
      assert.equal(response.status, 200, path)
      return response
    }
    browser = await chromium.launch({ headless: true })
    const query = new URLSearchParams({
      server: origin,
      password,
      directory: project,
      language,
      "sidebar-closed": "1",
    })
    const digest = (data) => createHash("sha256").update(data).digest("hex")
    for (const file of ["index.html", "boot.js", "app.js"]) {
      const response = await get(file === "index.html" ? "/" : "/" + file)
      assert.equal(
        digest(new Uint8Array(await response.arrayBuffer())),
        digest(await readFile(join(assets, file))),
        file,
      )
    }
    const expected = await readFile(join(assets, "app_bg.wasm"))
    const hash = digest(expected)
    const open = async (touch) => {
      const context = await browser.newContext({
        serviceWorkers: "block",
        locale: language,
        httpCredentials: { username: "opencode", password, origin },
        ...(touch
          ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
          : { deviceScaleFactor: 2, viewport: { width: 1250, height: 850 } }),
      })
      // Interception disables the HTTP cache. Read back the exact observed asset separately.
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
      )
      const page = await context.newPage()
      page.setDefaultTimeout(18000)
      const transferred = page.waitForResponse((r) => new URL(r.url()).pathname === "/app_bg.wasm")
      await page.goto(origin + "/?" + query, { waitUntil: "domcontentloaded" })
      const wasm = await transferred
      assert.equal(wasm.status(), 200)
      const url = new URL(wasm.url())
      assert.equal(url.origin, origin)
      const button = (name) => page.getByRole("button", { name, exact: true })
      await button(labels.model + "Alpha").waitFor()
      const size = await page.evaluate(
        (url) => performance.getEntriesByName(url).map((e) => [e.decodedBodySize, e.transferSize]),
        wasm.url(),
      )
      console.log("wasm", size, hash)
      assert(size.some(([decoded, bytes]) => decoded === expected.byteLength && bytes > 0))
      assert.equal(digest(new Uint8Array(await (await get(url.pathname + url.search)).arrayBuffer())), hash)
      // Rune's mirrored accessibility nodes describe the layout. Send real input to the canvas.
      async function press(locator) {
        await locator.waitFor()
        await locator.evaluate(
          (el) =>
            new Promise((resolve) => {
              let prev,
                stable = 0
              const poll = () => {
                const r = JSON.stringify(el.getBoundingClientRect())
                stable = r === prev ? stable + 1 : 0
                prev = r
                if (stable >= 5) resolve()
                else requestAnimationFrame(poll)
              }
              poll()
            }),
        )
        const box = await locator.boundingBox()
        assert(box && box.width > 0 && box.height > 0)
        const x = box.x + box.width / 2,
          y = box.y + box.height / 2
        if (touch) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
      }
      async function fallback(from, to) {
        await press(button(labels.fallback + from))
        const dialog = page.getByRole("dialog")
        const option = dialog.getByRole("option", { name: to, exact: true })
        await option.waitFor()
        const written = page.waitForResponse(
          (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === "/api/experimental/config",
        )
        if (touch) await press(option)
        else {
          await page.keyboard.type(to.toLowerCase())
          await dialog.getByRole("option", { name: "Alpha", exact: true }).waitFor({ state: "hidden" })
          await page.keyboard.press("Enter")
        }
        const response = await written
        assert.equal(response.status(), 204)
        const value = { providerID: "local", model: to.toLowerCase() }
        assert.deepEqual(response.request().postDataJSON(), { fallback: value })
        await button(labels.fallback + to).waitFor()
        await dialog.waitFor({ state: "hidden" })
        const entries = await (await get("/api/config")).json()
        assert.deepEqual(
          entries.findLast((e) => e.type === "document" && Object.hasOwn(e.info, "fallback"))?.info.fallback,
          value,
        )
        assert.deepEqual(JSON.parse(await readFile(config)).fallback, value)
      }
      // The primary lives in the draft's local record. Check that very
      // record again after reload and guard against a corrective PATCH.
      async function reload(primary, secondary) {
        const persisted = await page.waitForFunction((id) => {
          const entries = JSON.parse(localStorage.getItem("opencode.global.dat:rune.model-selection") ?? "{}")
          return Object.entries(entries).find(([, entry]) =>
            entry.choice?.providerID === "local" && entry.choice.modelID === id,
          )
        }, primary.toLowerCase())
        const [scope, entry] = await persisted.jsonValue()
        const model = { providerID: "local", modelID: primary.toLowerCase() }
        assert.deepEqual(entry.choice, { ...model, variant: { type: "default" } })
        assert.deepEqual(entry.choices[entry.agent], { ...model, variant: { type: "inherit" } })
        const patches = []
        const record = (r) => {
          if (r.method() === "PATCH" && new URL(r.url()).pathname === "/api/experimental/config") {
            patches.push(r.postDataJSON())
          }
        }
        page.on("request", record)
        const readback = page.waitForResponse(
          (r) => r.request().method() === "GET" && new URL(r.url()).pathname === "/api/config",
        )
        await page.reload({ waitUntil: "domcontentloaded" })
        const value = { providerID: "local", model: secondary.toLowerCase() }
        const docs = await (await readback).json()
        assert.deepEqual(docs.findLast((doc) => Object.hasOwn(doc.info ?? {}, "fallback"))?.info.fallback, value)
        const stored = await page.evaluate(
          (scope) => JSON.parse(localStorage.getItem("opencode.global.dat:rune.model-selection"))[scope],
          scope,
        )
        assert.deepEqual(stored.choice, entry.choice)
        assert.deepEqual(stored.choices, entry.choices)
        await button(labels.model + primary).waitFor()
        await button(labels.fallback + secondary).waitFor()
        assert.deepEqual(JSON.parse(await readFile(config)).fallback, value)
        assert.deepEqual(patches, [])
        page.off("request", record)
        console.log("reloaded", primary, secondary, "without a fallback rewrite")
      }
      return { page, button, press, fallback, reload }
    }
    const { page, button, press, fallback, reload } = await open(false)
    if (checkFocus) {
      // The canvas owns keyboard focus. Prove which control has it by reopening
      // that exact picker without tabbing, then type after a pointer close.
      const form = page.getByRole("form")
      const prompt = form.getByRole("combobox")
      for (const [tabs, name, picker] of [
        [3, "Choose model: Alpha", page.getByRole("menu", { name: "Favorite models" })],
        [5, "Choose fallback model: None", page.getByRole("dialog", { name: "Select model" })],
      ]) {
        // The modal hides the toolbar from the accessibility tree while open.
        const option = picker.getByRole("option", { name: "Beta", exact: true })
        const opened = async () => {
          await picker.waitFor()
          await option.waitFor()
          if (name === "Choose fallback model: None") await picker.getByRole("option", { name: "None", selected: true }).waitFor()
          else await form.getByRole("button", { name, exact: true, expanded: true }).waitFor()
        }
        const escape = async () => {
          await page.keyboard.press("Escape")
          await picker.waitFor({ state: "hidden" })
          await form.getByRole("button", { name, exact: true, expanded: false }).waitFor()
        }
        await press(prompt)
        const emptyPrompt = await prompt.ariaSnapshot()
        for (let i = 0; i < tabs; i++) await page.keyboard.press("Tab")
        await page.keyboard.press("Enter")
        await opened()
        await escape()
        await page.keyboard.press("Enter")
        await opened()
        await escape()

        // The focused button also has a Rune accessibility proxy outside the form.
        await press(form.getByRole("button", { name, exact: true }))
        await opened()
        await escape()
        await page.keyboard.type("x")
        await form.getByRole("button", { name: "Send", disabled: false }).waitFor()
        assert.match(await form.ariaSnapshot(), /combobox "Prompt": x/)
        await page.keyboard.press("Backspace")
        await form.getByRole("button", { name: "Send", disabled: true }).waitFor()
        assert.equal(await prompt.ariaSnapshot(), emptyPrompt)
        console.log(name, "Escape/Enter reopened, pointer returned to prompt")
      }
    }
    await fallback(labels.none, "Gamma")
    await press(button(labels.model + "Alpha"))
    const menu = page.getByRole("menu")
    await press(menu.getByRole("option", { name: "Beta", exact: true }))
    await button(labels.model + "Beta").waitFor()
    await page.keyboard.press("Escape")
    await beforeReload?.(page)
    await reload("Beta", "Gamma")
    await press(page.getByRole("form").getByRole("combobox"))
    await page.keyboard.type(foreground)
    await page.keyboard.press("Enter")
    const run = await Promise.race([
      active.promise,
      delay(12000, null, { ref: false }).then(() => {
        throw Error("No fallback")
      }),
    ])
    assert.deepEqual(inference, ["beta", "gamma"])
    assert.deepEqual(titles, ["alpha"])
    if (reopen) await press(button("Local title"))
    await page.getByRole("heading", { name: "Local title", exact: true }).waitFor()
    console.log("title=Alpha foreground=Beta refused by content fallback=Gamma")
    const copy = button(labels.copy)
    await complete(page, run, async () => {
      assert(nextPrompt)
      await copy.waitFor()
      await press(page.getByRole("form").getByRole("combobox"))
      await page.keyboard.type(nextPrompt)
      await page.keyboard.press("Enter")
      return await Promise.race([
        next.promise,
        delay(12000, null, { ref: false }).then(() => {
          throw Error("No fresh request after resume")
        }),
      ])
    }, copy)
    await copy.waitFor()

    await page.context().close()
    const mobile = await open(true)
    await mobile.fallback("Gamma", "Beta")
    await mobile.press(mobile.button(labels.model + "Alpha"))
    await mobile.press(mobile.page.getByRole("option", { name: "Gamma", exact: true }).last())
    await mobile.button(labels.model + "Gamma").waitFor()
    await mobile.button(labels.fallback + "Beta").waitFor()
    await mobile.reload("Gamma", "Beta")
    if (nextPrompt || withTool) assert.deepEqual(followUp, ["beta"])
    assert.deepEqual(titles, ["alpha"])
    assert.deepEqual(inference, ["beta", "gamma"])
  } finally {
    await browser?.close()
    cli.kill("SIGTERM")
    provider.closeAllConnections()
    provider.close()
    const [code, signal] = await exited
    assert(code === 143 || signal === "SIGTERM")
  }
  console.log("served Web keyboard=Gamma mouse=Beta refused=Beta completed=Gamma touch=Gamma/Beta persisted")
}

if (import.meta.main)
  await observe(async (page, run) => {
    run.chunk({ role: "assistant", content: "Local response" })
    run.finish()
    await page.getByText("Local response", { exact: true }).waitFor()
  })
