import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { setTimeout as delay } from "node:timers/promises"
import { observe } from "./served-web.mjs"

await observe(async (page, run) => {
  run.chunk({}, { prompt_progress: { total: 10, cache: 2, processed: 3, time_ms: 1 } })
  await page.getByText("context 30%", { exact: true }).waitFor()
  for (let i = 0; i < 10; i++) {
    run.chunk({ role: "assistant", content: "Measured output. " })
    await delay(150)
  }
  const live = page.getByText(/~[0-9.]+ tok\/s/)
  await live.waitFor()
  const estimate = await live.textContent()
  assert.match(estimate, /^~[0-9]+[.][0-9] tok\/s$/)
  assert(Number.parseFloat(estimate.slice(1)) > 0)
  assert.equal((await page.locator("body").ariaSnapshot()).match(/tok\/s/g)?.length, 1)
  console.log("live", estimate)
  run.finish({ timings: { predicted_per_second: 1234.5 } })
  await page.getByText(/tok\/s/).waitFor({ state: "hidden" })
  const copy = page.getByRole("button", { name: "Copy response (1)" })
  await copy.waitFor()
  await delay(500)
  const box = await copy.boundingBox()
  const x = Math.floor(box.x),
    y = Math.floor(box.y)
  await page.mouse.move(x + 10, y + 10)
  await delay(400)
  // Rune paints the footer on the canvas. Locate the duration relative to Copy at 2x.
  const ocr = async (clip) =>
    execFileSync("tesseract", ["stdin", "stdout", "--psm", "11", "tsv"], {
      input: await page.screenshot({ clip }),
      encoding: "utf8",
    })
      .split("\n")
      .map((line) => line.split("\t"))
      .filter((row) => row[11])
      .slice(1)
  const footer = await ocr({ x: x + 23, y: y - 5, width: 250, height: 30 })
  assert(footer.some((row) => row[11] === "Gamma"))
  assert(!footer.some((row) => row[11].includes("tok")))
  const duration = footer.find((r) => /^\d+s$/.test(r[11]))
  assert(duration)
  await page.mouse.move(x + 23 + (+duration[6] + duration[8] / 2) / 2, y - 5 + (+duration[7] + duration[9] / 2) / 2)
  await delay(1100)
  const hover = await ocr({ x: x - 110, y: y - 90, width: 490, height: 190 })
  const visible = hover.map((row) => row[11]).join(" ")
  console.log("duration", duration[11], "hover", visible)
  assert.match(visible, /1,234[.]5 tok\/s/)
  assert.equal(visible.match(/tok\/s/g)?.length, 1)
  console.log("served Web prefill=30% live=one estimate cleared completed=Gamma hover=1,234.5 tok/s")
})
