import { execFileSync } from "node:child_process"
import assert from "node:assert/strict"
import { setTimeout as delay } from "node:timers/promises"

export async function telemetry(page, language, provider) {
  const seen = []
  const progress = Promise.withResolvers()
  const background = Promise.withResolvers()
  const estimate = Promise.withResolvers()
  const failures = []
  async function respond(req, res) {
    let body = ""
    for await (const chunk of req) body += chunk
    const { model, stream } = JSON.parse(body)
    console.log("provider", model, stream)
    if (req.url !== "/v1/chat/completions" || !stream || !["alpha", "beta"].includes(model))
      failures.push("unexpected provider request")
    seen.push(model)
    const id = "chatcmpl-" + seen.length
    if (/splashTelemetry|mlxTelemetry|return_progress/i.test(req.url + JSON.stringify(req.headers) + body))
      failures.push("private setting")
    if (model === "alpha" && seen.filter((m) => m === "alpha").length === 1) {
      console.log("first Alpha 503")
      res
        .writeHead(503, { "Content-Type": "application/json" })
        .end(JSON.stringify({ error: { message: "busy", type: "server_error" } }))
      return
    }
    const title = model === "beta"
    const rate = title ? 22.1 : 1234.5
    res.writeHead(200, { "Content-Type": "text/event-stream" })
    function send(delta, extra = {}, finish_reason = null) {
      const frame = {
        id,
        model,
        object: "chat.completion.chunk",
        created: 123,
        choices: [{ index: 0, delta, finish_reason }],
        ...extra,
      }
      res.write("data: " + JSON.stringify(frame) + "\n\n")
    }
    send({ role: "assistant" })
    if (title) {
      await background.promise
      send({ content: "Background title" })
    } else {
      send({}, { prompt_progress: { processed: 30, total: 100, cache: 0, time_ms: 100 } })
      await progress.promise
      for (const token of "Here is some synthetic output for the foreground answer.".split(" ")) {
        send({ content: token + " " })
        await delay(240)
      }
      await estimate.promise
    }
    console.log("terminal", model, rate)
    send(
      {},
      {
        timings: { predicted_per_second: rate },
        usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 },
      },
      "stop",
    )
    res.end("data: [DONE]\n\n")
  }
  const handler = (req, res) =>
    respond(req, res).catch((e) => {
      failures.push(e.message)
      res.destroy()
    })
  provider.on("request", handler)
  try {
    const prompt = page.getByRole("form").getByRole("combobox")
    const rect = await prompt.boundingBox()
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await page.keyboard.type("Show the local example")
    await page.keyboard.press("Enter")
    const form = page.getByRole("form")
    await form.getByText("context 30%", { exact: true }).waitFor()
    console.log(language, "context 30%")
    progress.resolve()
    const live = form.getByText(language === "de" ? /~\d+,\d tok\/s/ : /~\d+\.\d tok\/s/).first()
    await live.waitFor()
    console.log("estimate", await live.textContent())
    // Make the title the last provider measurement while the foreground
    // stream is still open, with no further text to mask a wrong overwrite.
    await page
      .getByText(/foreground answer\./)
      .first()
      .waitFor()
    background.resolve()
    await page.getByRole("heading", { name: "Background title", exact: true }).waitFor()
    assert(await live.isVisible())
    console.log("after title", await live.textContent())
    assert.equal(await page.getByText(/tok\/s/).count(), 1)
    assert(!/22[,.]1|234[,.]5/.test(await live.textContent()))
    estimate.resolve()
    const copy = page.getByRole("button", { name: /Antwort kopieren|Copy response/ })
    await copy.waitFor()
    await page
      .getByText(/foreground answer\./)
      .first()
      .waitFor()
    await form.getByText(/tok\/s|context \d+%/).waitFor({ state: "hidden" })
    await hoverRate(page, copy, language === "de" ? "1.234,5" : "1,234.5")
    assert.equal(await page.getByText(/tok\/s/).count(), 0)
    assert.deepEqual(seen.sort(), ["alpha", "alpha", "beta"])
    assert.deepEqual(failures, [])
  } catch (e) {
    console.log(await page.locator("body").ariaSnapshot())
    throw e
  } finally {
    progress.resolve()
    background.resolve()
    estimate.resolve()
    provider.off("request", handler)
    await page.context().close()
  }
}

// Rune hides the painted metadata from accessibility. Locate the visible
// duration on the same baseline as Copy, then read the actual hover pixels.
async function hoverRate(page, copy, expected) {
  const { x, y, width, height } = await copy.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  const scale = await page.evaluate(() => devicePixelRatio)
  const row = { x: x + width, y, width: width * 12, height }
  const read = async (clip, format = []) =>
    execFileSync("tesseract", ["stdin", "stdout", "--psm", format.length ? "7" : "11", ...format, "quiet"], {
      input: await page.screenshot({ clip }),
      encoding: "utf8",
      timeout: 5000,
      env: { ...process.env, OMP_THREAD_LIMIT: "1" },
    })
  let duration, words
  for (let end = Date.now() + 10000; Date.now() < end; ) {
    words = (await read(row, ["tsv"]))
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => l.split("\t"))
      .filter((w) => w[11])
    if (
      words.some((w) => w[11] === "Alpha") &&
      words.some((w) => w[11] === "Slow") &&
      /^\d+s$/.test(words.at(-1)?.[11])
    ) {
      duration = words.at(-1)
      break
    }
  }
  console.log(
    "footer",
    words.map((w) => w[11]),
  )
  assert(duration, "missing reply duration")
  assert(!words.some((w) => w[11].includes("tok")))
  const center = row.x + (Number(duration[6]) + Number(duration[8]) / 2) / scale
  await page.mouse.move(center, y + height / 2)
  let text
  for (let end = Date.now() + 10000; Date.now() < end; ) {
    text = await read({ x: Math.max(0, center - 15 * width), y: y - 3 * height, width: 30 * width, height: 3 * height })
    if (text.includes("tok/s")) break
  }
  console.log("hover", text)
  assert.equal(text.match(/\S+ tok\/s/g)?.join(), expected + " tok/s", "missing exact terminal rate")
  assert(!text.includes("~"))
}
