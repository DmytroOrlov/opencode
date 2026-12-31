import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { observe } from "./served-web.mjs"
import { observeEvents } from "./web-events.mjs"

function exactRate(text, language) {
  const expected = language === "de" ? "1.234,5 tok/s" : "1,234.5 tok/s"
  assert.equal(text.match(/\S+ tok\/s/g)?.join(), expected, "missing exact terminal rate")
}

async function measure(language, withTool) {
  const name = withTool ? "Beta" : "Gamma"
  const observeTurn = async (page, run, _next, copy) => {
    run.chunk({}, { prompt_progress: { total: 10, cache: 2, processed: 3, time_ms: 1 } })
    await page.getByText("context 30%", { exact: true }).waitFor()
    for (let i = 0; i < 10; i++) {
      run.chunk({ role: "assistant", content: "Measured output. " })
      await delay(150)
    }
    const live = page.getByText(language === "de" ? /~[0-9,]+ tok\/s/ : /~[0-9.]+ tok\/s/)
    await live.waitFor()
    const estimate = await live.textContent()
    if (language === "de") assert.match(estimate, /^~[0-9]+,[0-9] tok\/s$/)
    else assert.match(estimate, /^~[0-9]+[.][0-9] tok\/s$/)
    assert(Number.parseFloat(estimate.slice(1).replace(",", ".")) > 0)
    assert.equal((await page.locator("body").ariaSnapshot()).match(/tok\/s/g)?.length, 1)
    console.log("live", estimate)
    run.finish({ timings: { predicted_per_second: 1234.5 } })
    await page.getByText(/tok\/s/).waitFor({ state: "hidden" })
    await copy.waitFor()
    await page.waitForFunction(() => window.sessionTrace.events.some((e) =>
      e.phase === "complete" && e.measurements.some((m) => m.tokensPerSecond === 1234.5),
    ))
    const events = await page.evaluate(() => window.sessionTrace.events)
    const starts = events.filter((e) => e.phase === "start")
    const completed = events.filter((e) => e.phase === "complete")
    assert.equal(starts.length, withTool ? 3 : 2)
    assert.equal(new Set(starts.map((e) => e.attemptID)).size, starts.length)
    assert.equal(new Set(starts.map((e) => e.sessionID)).size, 1)
    assert(events.some((e) => e.phase === "discard" && e.attemptID === starts[0].attemptID))
    assert.deepEqual(completed.map((e) => e.attemptID), starts.slice(1).map((e) => e.attemptID))
    const rates = completed.map((e) => e.measurements.find((m) => m.metric === "decode-rate"))
    assert(rates.every((m) => m.source === "provider-native" && !m.approximate))
    assert.deepEqual(rates.map((m) => m.tokensPerSecond), withTool ? [456.7, 1234.5] : [1234.5])
    await delay(500)
    const box = await copy.boundingBox()
    const x = Math.floor(box.x),
      y = Math.floor(box.y)
    await page.mouse.move(x + 10, y + 10)
    await delay(400)
    // Rune paints the footer on the canvas. Locate the duration relative to Copy at 2x.
    const ocr = async (clip, surface) => {
      const input = await page.screenshot({ clip })
      const path = process.env.FORKSYNC_OCR_DIR
      if (path) await writeFile(join(path, [language, name, surface].join("-") + ".png"), input, { flag: "wx" })
      return execFileSync("tesseract", ["stdin", "stdout", "--psm", "11", "tsv"], {
        input,
        encoding: "utf8",
      })
        .split("\n")
        .map((line) => line.split("\t"))
        .filter((row) => row[11])
        .slice(1)
    }
    const footer = await ocr({ x: x + 23, y: y - 5, width: 250, height: 30 }, "footer")
    assert(footer.some((row) => row[11] === name))
    assert(!footer.some((row) => row[11].includes("tok")))
    const duration = footer.find((r) => /^\d+s$/.test(r[11]))
    assert(duration)
    await page.mouse.move(x + 23 + (+duration[6] + duration[8] / 2) / 2, y - 5 + (+duration[7] + duration[9] / 2) / 2)
    await delay(1100)
    const hover = await ocr({ x: x - 110, y: y - 90, width: 490, height: 190 }, "hover")
    const visible = hover.map((row) => row[11]).join(" ")
    console.log("duration", duration[11], "hover", visible)
    if (language === "en") assert.match(visible, /1,234[.]5 tok\/s/)
    exactRate(visible, language)
    assert.equal(visible.match(/tok\/s/g)?.length, 1)
    // The timestamp and separators used to share the rate's line. During
    // the fade, the underlying reply bled into the punctuation. Require a
    // dedicated first row, while retaining the date underneath.
    const unit = hover.find((row) => row[11] === "tok/s")
    const line = hover.filter((row) => row.slice(1, 5).join() === unit.slice(1, 5).join())
    assert.deepEqual(line.map((row) => row[11]), [language === "de" ? "1.234,5" : "1,234.5", "tok/s"])
    assert(hover.some((row) => /\d+:\d+/.test(row[11]) && +row[7] > +unit[7] + +unit[9]))
    if (withTool) console.log(language, "turn=Beta-refused,Gamma-tool,Beta-final rates=456.7,1234.5 hover=last")
    else console.log("served Web prefill=30% live=one estimate cleared completed=Gamma hover=1,234.5 tok/s")
  }
  await observe(observeTurn, {
    language,
    withTool,
    checkFocus: language === "en" && !withTool,
    beforeReload: (page) => page.addInitScript(observeEvents),
  })
}

for (const language of ["en", "de"]) {
  const wrong = language === "de" ? ["1.234,6", "1,234.5", "456,7", "22,1"] : ["1,234.6", "1.234,5", "456.7", "22.1"]
  for (const value of wrong) assert.throws(() => exactRate(value + " tok/s", language), /missing exact terminal rate/)
}

const selected = process.argv[2]
if (!selected) {
  await measure("en", false)
  await measure("en", true)
  await measure("de", true)
} else {
  assert(["en", "de", "fallback"].includes(selected))
  await measure(selected === "de" ? "de" : "en", selected !== "fallback")
}
