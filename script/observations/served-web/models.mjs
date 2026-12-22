import assert from "node:assert/strict"
import { isDeepStrictEqual } from "node:util"

function bounded(promise) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(Error("PATCH not observed")), 10000).unref()),
  ])
}
const alpha = { providerID: "local", model: "alpha", variant: "slow" }
const beta = { providerID: "local", model: "beta" }
const gamma = { providerID: "local", model: "gamma" }
const fast = { ...beta, variant: "fast" }
const button = (page, name) => page.getByRole("form").getByRole("button", { name, exact: true })
const option = (page, name) => page.getByRole("dialog").getByRole("option", { name, exact: true }).first()

// Rune's accessibility elements mirror the canvas. Send ordinary input at
// their current bounds, including touch on the drawer.
async function press(page, item, touch = false) {
  await item.waitFor()
  await (await item.elementHandle()).waitForElementState("stable")

  const { x, y, width, height } = await item.boundingBox()
  const input = touch ? page.touchscreen : page.mouse
  await input[touch ? "tap" : "click"](x + width / 2, y + height / 2)
}

async function displayed(page, primary, variant, fallback, effort) {
  const names = ["Choose model: " + primary, "Choose model variant: " + variant, "Choose fallback model: " + fallback]
  if (effort) names.push("Choose fallback model variant: " + effort)
  for (const name of names) await button(page, name).waitFor()
  if (!effort) assert.equal(await button(page, /Choose fallback model variant:/).count(), 0)
  console.log(primary, variant, "/", fallback, effort ?? "")
}

async function choose(page, name) {
  await button(page, /Choose fallback model:/).press("Enter")
  await press(page, option(page, name))
  await page.getByRole("dialog").waitFor({ state: "hidden" })
}

async function keyboard(page, trigger) {
  await trigger.press("Enter")
  await page.getByRole("textbox", { name: /Search models|البحث عن نماذج/ }).waitFor()
  await page.keyboard.type("Beta")
  await page.getByRole("document").getByRole("option", { name: /Beta/ }).first().waitFor()
  await page.getByRole("option", { name: /Alpha/ }).first().waitFor({ state: "hidden" })
  await page.keyboard.press("Enter")
}

export async function pair(open, disk, reload) {
  const patches = []
  const expected = []
  const notices = []
  let hold
  async function mount(locale, touch) {
    const page = await open(locale, touch)
    await button(page, /: Build$/).waitFor()
    await page.route("**/api/experimental/config*", async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback()
      patches.push(route.request().postDataJSON())
      if (hold) {
        const pending = hold
        hold = undefined
        pending.resolve(route)
        return
      }
      await route.continue()
    })
    // Capture transient failures even if a subsequent render dismisses them.
    await page.exposeFunction("recordNotice", () => notices.push(true))
    await page.addInitScript(() => {
      const observer = new MutationObserver((records) => {
        for (const record of records)
          for (const element of record.addedNodes) {
            if (element.textContent?.includes("PATCH /api/experimental/config")) window.recordNotice()
          }
      })
      observer.observe(document, { subtree: true, childList: true })
    })
    return page
  }
  const verify = (value) => {
    assert.deepEqual(patches, expected)
    assert.deepEqual(disk(), value)
  }
  async function saved(page, value, action) {
    const response = page.waitForResponse(
      (r) => r.request().method() === "PATCH" && new URL(r.url()).pathname === "/api/experimental/config",
    )
    expected.push({ fallback: value })
    const readback = page.waitForResponse(
      async (r) =>
        new URL(r.url()).pathname === "/api/config" &&
        r.status() === 200 &&
        (await r.json()).some((doc) => isDeepStrictEqual(doc.info?.fallback, value)),
    )
    const [reply] = await Promise.all([response, readback, action()])
    assert.equal(reply.status(), 204)
    await reply.finished()

    verify(value)
    console.log("PATCH", JSON.stringify(value), 204)
  }
  let page = await mount("en")
  try {
    await displayed(page, "Alpha", "Slow", "qwen3.8-27b (unavailable)")
    await choose(page, "Alpha")
    await displayed(page, "Alpha", "Slow", "qwen3.8-27b (unavailable)")
    verify(undefined)
    await saved(page, beta, () => keyboard(page, button(page, /Choose fallback model:/)))
    await displayed(page, "Alpha", "Slow", "Beta", "Default")
    await saved(page, fast, async () => {
      await button(page, /Choose fallback model variant:/).press("Enter")
      await press(page, page.getByRole("document").getByRole("menuitemradio", { name: "Fast" }))
    })
    await choose(page, "Beta")
    await displayed(page, "Alpha", "Slow", "Beta", "Fast")
    verify(fast)
    await saved(page, alpha, () => choose(page, "Alpha"))
    await displayed(page, "Beta", "Fast", "Alpha", "Slow")
    await reload(page)
    await displayed(page, "Beta", "Fast", "Alpha", "Slow")
    verify(alpha)
    await saved(page, fast, async () => {
      await press(page, button(page, /Choose model:/))
      await press(page, page.getByRole("menu").getByRole("option", { name: "Alpha Slow" }).first())
    })
    await displayed(page, "Alpha", "Slow", "Beta", "Fast")
    await page.keyboard.press("Escape")
    await page.getByRole("menu").first().waitFor({ state: "hidden" })
    await saved(page, null, () => choose(page, "None"))
    await choose(page, "None")
    await displayed(page, "Alpha", "Slow", "None")
    verify(null)
    await reload(page)
    await displayed(page, "Alpha", "Slow", "None")
    verify(null)
    // Hold Beta at the browser transport. Gamma must be visible while
    // disk still says None. Both orders exercise the same serial writer.
    for (const staleFails of [false, true]) {
      const pending = (hold = Promise.withResolvers())
      expected.push({ fallback: beta })
      await choose(page, "Beta")
      await displayed(page, "Alpha", "Slow", "Beta", "Default")
      const first = await bounded(pending.promise)
      const next = (hold = Promise.withResolvers())
      await choose(page, "Gamma")
      await displayed(page, "Alpha", "Slow", "Gamma", "Default")
      verify(null)
      if (staleFails) {
        await first.abort()
        const second = await bounded(next.promise)
        console.log("superseded Beta aborted, Gamma released")
        await saved(page, gamma, () => second.continue())
        await displayed(page, "Alpha", "Slow", "Gamma", "Default")
        assert.equal(notices.length, 0)
      } else {
        expected.push({ fallback: gamma })
        const result = page.waitForResponse((r) => r.request() === first.request())
        await first.continue()
        assert.equal((await result).status(), 204)
        const second = await bounded(next.promise)
        verify(beta)
        await displayed(page, "Alpha", "Slow", "Gamma", "Default")
        await second.abort()
        console.log("Beta committed, current Gamma aborted")
        const notice = page.getByRole("region").getByText(/PATCH .*config/)
        await notice.waitFor()
        assert.equal(await notice.count(), 1)
        await displayed(page, "Alpha", "Slow", "Beta", "Default")
        verify(beta)
        await press(page, page.getByRole("button", { name: "Dismiss" }))
        await notice.waitFor({ state: "hidden" })
        assert(notices.length > 0)
        notices.length = 0
        await saved(page, null, () => choose(page, "None"))
        await displayed(page, "Alpha", "Slow", "None")
      }
    }
    assert.equal(notices.length, 0)
    await page.context().close()
    page = await mount("en", true)
    await displayed(page, "Alpha", "Slow", "Gamma", "Default")
    const tap = (item) => press(page, item, true)
    await saved(page, { ...gamma, variant: "fast" }, async () => {
      await tap(button(page, /fallback model variant:/))
      await tap(option(page, "Fast"))
    })
    await displayed(page, "Alpha", "Slow", "Gamma", "Fast")
    async function manage() {
      await tap(button(page, /Choose model:/))
      await tap(page.getByRole("button", { name: "Manage models" }))
      const toggle = page.getByRole("switch", { name: "Gamma" }).first()
      await toggle.waitFor()
      return toggle
    }
    await tap(await manage())
    await page.getByRole("switch", { name: "Gamma", checked: false }).first().waitFor()
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "hidden" })
    await saved(page, alpha, async () => {
      await tap(button(page, /Choose model:/))
      await tap(option(page, "Gamma"))
    })
    await displayed(page, "Gamma", "Fast", "Alpha", "Slow")
    assert.equal(await (await manage()).getAttribute("aria-checked"), "false")
    verify(alpha)
    await page.context().close()
    page = await mount("ar")
    const labels = [
      "اختيار نموذج: Alpha",
      "اختيار متغير النموذج: Slow",
      "احتياطي · اختيار نموذج: النموذج نفسه",
      "احتياطي · اختيار متغير النموذج: Slow",
    ]
    let edge = Infinity
    for (const name of labels) {
      const control = button(page, name)
      await control.waitFor()
      const rect = await control.boundingBox()
      assert(rect.x + rect.width <= edge)
      edge = rect.x
    }
    await keyboard(page, button(page, labels[0]))
    await button(page, "اختيار نموذج: Beta").waitFor()
    await button(page, "احتياطي · اختيار نموذج: Alpha").waitFor()
    await button(page, labels[3]).waitFor()
    verify(alpha)
    console.log("RTL collision resolved without a fallback write")
  } catch (e) {
    console.error(await page.locator("body").ariaSnapshot(), patches)
    throw e
  } finally {
    await page.context().close()
  }
}
