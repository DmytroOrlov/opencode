import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import { setTimeout as delay } from "node:timers/promises"
import { observe } from "./served-web.mjs"
import { observeEvents } from "./web-events.mjs"

// A replacement transcript read can cancel the first one after its 200.
// Only a complete GET started after this point proves that the reload arrived.
async function readAfterResume(page, path) {
  const reads = new Set()
  const started = (request) => {
    if (request.method() === "GET" && new URL(request.url()).pathname === path) reads.add(request)
  }
  page.on("request", started)
  try {
    const request = await page.waitForEvent("requestfinished", (request) => reads.has(request))
    assert.equal((await request.response()).status(), 200, path)
    return request
  } finally {
    page.off("request", started)
  }
}

// Hold a real body open after headers and cancel it before the replacement.
// Use a separate page so neither read touches the app's SSE or its counters.
async function replacedRead(browser) {
  const path = "/api/session/held/message"
  let count = 0
  const server = createServer((req, res) => {
    if (req.url !== path) return res.end("<!doctype html>")
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" })
    if (++count === 1) res.write("[")
    else res.end("[]")
  })
  const page = await browser.newPage({ serviceWorkers: "block" })
  try {
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    await page.goto("http://127.0.0.1:" + server.address().port)
    const selected = readAfterResume(page, path)
    const failed = page.waitForEvent("requestfailed", (r) => new URL(r.url()).pathname === path)
    const headers = page.waitForResponse((r) => new URL(r.url()).pathname === path)
    await page.evaluate(async (path) => {
      const controller = new AbortController()
      const first = await fetch(path, { signal: controller.signal })
      await first.body.getReader().read()
      controller.abort()
    }, path)
    const first = await headers
    assert.equal(first.status(), 200)
    assert((await failed) === first.request(), "the first read must fail after returning its headers")
    const second = page.waitForEvent("requestfinished", (r) => new URL(r.url()).pathname === path)
    assert.deepEqual(await page.evaluate((path) => fetch(path).then((r) => r.json()), path), [])
    const complete = await second
    assert.equal(count, 2)
    assert(complete !== first.request())
    const result = await Promise.race([selected, delay(5000, null, { ref: false })])
    assert(result, "a canceled 200 trapped the reload observer after the replacement finished")
    assert(result === complete, "selected a canceled read instead of the completed replacement")
    console.log("reload canceled=200 incomplete replacement=200 finished reads=2")
  } finally {
    server.closeAllConnections()
    server.close()
    await page.close()
  }
}

async function rendered(page) {
  await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame)
  })
  return page.getByText(/tok\/s|context [0-9]+%/).allTextContents()
}

const progress = (stream, processed) =>
  stream.chunk({}, { prompt_progress: { total: 100, cache: 0, processed, time_ms: processed * 10 } })
const decode = (stream) => stream.chunk({ role: "assistant", content: "A longer decoded sentence. " })

async function gap(phase) {
  await observe(async (page, run, next) => {
    const active = page.getByText(/tok\/s|context [0-9]+%/)
    progress(run, 10)
    await page.getByText("context 10%", { exact: true }).waitFor()
    assert.deepEqual(await rendered(page), ["context 10%"])
    if (phase === "decode") {
      for (let i = 0; i < 10; i++) {
        decode(run)
        await delay(150)
      }
      await page.getByText(/tok\/s/).waitFor()
      await delay(400)
    }
    const before = await rendered(page)
    assert.equal(before.length, 1)
    if (phase === "decode") assert.match(before[0], /^~[\d.]+ tok\/s$/)
    const original = await page.evaluate((phase) => {
      const trace = window.sessionTrace
      const current = trace.events.findLast((e) => e.phase === phase)
      trace.attempt = current.attemptID
      trace.arm = phase
      return current
    }, phase)
    const transcript = "/api/session/" + original.sessionID + "/message"
    // Splash coalesces progress inside 250 ms. Space the input frames
    // so every expected observation has its own publication interval.
    if (phase === "prefill") await delay(300)
    const refreshed = [readAfterResume(page, "/api/session/active"), readAfterResume(page, transcript)]
    if (phase === "prefill") progress(run, 30)
    else decode(run)
    await Promise.all(refreshed)
    const first = await page.evaluate(() => window.sessionTrace)
    const queued = first.events[first.gap]
    assert.equal(first.opens, 1)
    assert.equal(first.skew, 15_000)
    assert(first.reloaded.includes("/api/session/active") && first.reloaded.includes(transcript))
    assert.equal(queued.attemptID, original.attemptID)
    if (phase === "prefill") assert.equal(queued.measurements[0].processed, 30)
    else assert(queued.measurements.some((m) => m.metric === "decode-rate" && m.tokensPerSecond > 0))
    const slots = [await rendered(page)]
    console.log(phase, "before", before, "gap=15000 resync=active+transcript same SSE after", slots[0])

    // Drive five real updates from the same provider request. Wait for each
    // on the wire and sample its effect on the accessibility tree.
    for (let i = 0; i < 5; i++) {
      const count = await page.evaluate(() => window.sessionTrace.events.length)
      await delay(400)
      if (phase === "prefill") progress(run, 40 + i * 10)
      else decode(run)
      await page.waitForFunction((n) => window.sessionTrace.events.length > n, count)
      const late = await page.evaluate((n) => window.sessionTrace.events[n], count)
      assert.equal(late.attemptID, original.attemptID)
      assert.equal(late.attemptSequence, original.attemptSequence)
      assert.equal(late.phase, phase)
      if (phase === "prefill") assert.equal(late.measurements[0].processed, 40 + i * 10)
      slots.push(await rendered(page))
    }
    console.log(phase, "late slots", JSON.stringify(slots.slice(1)))
    assert.deepEqual(slots, [[], [], [], [], [], []])
    if (phase === "prefill") decode(run)
    run.finish()
    const fresh = await next()
    progress(fresh, 10)
    await page.getByText("context 10%", { exact: true }).waitFor()
    await delay(300)
    progress(fresh, 30)
    await page.getByText("context 30%", { exact: true }).waitFor()
    assert.deepEqual(await rendered(page), ["context 30%"])
    const trace = await page.evaluate(() => window.sessionTrace)
    assert.equal(trace.opens, 1)
    const start = trace.events.findLast((event) => event.phase === "start")
    assert.equal(start.sessionID, original.sessionID)
    assert.notEqual(start.attemptID, original.attemptID)
    assert(start.attemptSequence > original.attemptSequence)
    decode(fresh)
    fresh.finish()
    await active.waitFor({ state: "hidden" })
    console.log(phase, "gap=15000 discarded late=5 empty fresh=10%,30% SSE=1")
  }, { beforeReload: (page) => page.addInitScript(observeEvents, "gap"), nextPrompt: "Fresh after resume" })
}

async function restart() {
  await observe(async (page, run, next, copy) => {
    progress(run, 10)
    await page.getByText("context 10%", { exact: true }).waitFor()
    decode(run)
    run.finish()
    await copy.waitFor()
    await page.waitForFunction(() => window.sessionTrace.events.at(-1)?.phase === "complete")
    const last = await page.evaluate(() => window.sessionTrace.events.at(-1))
    assert(last.attemptSequence > 1)
    assert.deepEqual(await rendered(page), [])
    const history = "/api/session/" + last.sessionID + "/message"
    await Promise.all([
      readAfterResume(page, "/api/session/active"),
      readAfterResume(page, history),
      page.evaluate(() => window.closeSessionStream()),
    ])
    await rendered(page)
    const fresh = await next()
    progress(fresh, 30)
    await page.waitForFunction(() =>
      window.sessionTrace.events.some((e) => e.phase === "prefill" && e.measurements[0].processed === 30),
    )
    const trace = await page.evaluate(() => window.sessionTrace)
    const start = trace.events.findLast((e) => e.phase === "start")
    assert.equal(trace.opens, 2)
    assert.equal(trace.skew, 15_000)
    assert.equal(start.sessionID, last.sessionID)
    assert.notEqual(start.attemptID, last.attemptID)
    assert.equal(start.attemptSequence, 1)
    assert(trace.reloaded.includes("/api/session/active") && trace.reloaded.includes(history))
    assert(trace.reloaded.includes("/api/session/" + last.sessionID + "/prompt"))
    await page.getByText("context 30%", { exact: true }).waitFor({ timeout: 5000 })
    assert.deepEqual(await rendered(page), ["context 30%"])
    decode(fresh)
    fresh.finish()
    await page.getByText(/tok\/s|context [0-9]+%/).waitFor({ state: "hidden" })
    console.log("reconnected gap=15000 restarted=1 fresh=30% SSE=2")
  }, {
    beforeReload: async (page) => {
      await replacedRead(page.context().browser())
      await page.addInitScript(observeEvents, "restart")
    },
    nextPrompt: "Fresh after reconnect",
  })
}

async function deletion() {
  await observe(async (page, run) => {
    progress(run, 30)
    await page.waitForFunction(() =>
      window.sessionTrace.events.some((e) => e.phase === "prefill" && e.measurements[0].processed === 30),
    )
    const trace = await page.evaluate(() => window.sessionTrace)
    assert.equal(trace.opens, 1)
    const updates = trace.events.filter((e) => e.sessionID === trace.child && e.phase === "prefill")
    assert.deepEqual(updates.map((e) => e.measurements[0].processed), [96, 30])
    assert(updates[0].attemptSequence > updates[1].attemptSequence)
    // Publication follows the socket read. Wait for either value to render,
    // then require the exact fresh one and prove it goes away on completion.
    await page.getByText(/^context [0-9]+%$/).waitFor()
    const live = await rendered(page)
    decode(run)
    run.finish()
    await page.getByRole("button", { name: "Copy response (1)" }).waitFor()
    const done = await rendered(page)
    console.log("reopened child", live, "after finish", done)
    assert.deepEqual(live, ["context 30%"])
    assert.deepEqual(done, [])
    console.log("deleted parent child=30% finished=empty")
  }, { beforeReload: (page) => page.addInitScript(observeEvents, "deletion"), reopen: true })
}

const cases = { prefill: () => gap("prefill"), decode: () => gap("decode"), deletion, restart }
const selected = process.argv[2]
if (selected) {
  assert(Object.hasOwn(cases, selected))
  await cases[selected]()
} else {
  for (const run of Object.values(cases)) await run()
}
