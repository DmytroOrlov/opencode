import { expect, test } from "../../lab/playwright/test"
import type { Locator, Page } from "@playwright/test"

/**
 * Which control of the composer's row holds focus, as an identity a test can compare: `data-action` for the two
 * model controls, and the accessible name for the two variant controls. Those two names differ, which is what keeps
 * one Tab walk or locator from confusing the pair (FR-003).
 */
const focusedControl = () => {
  const element = document.activeElement

  return element?.getAttribute("data-action") ?? element?.getAttribute("aria-label") ?? element?.tagName ?? ""
}

/**
 * Steps off the draft and on to one control with real Tab presses, so the keyboard user's order is what the
 * assertions read instead of a Tab count guessed from unrelated toolbar controls (FR-022). Fails loudly if the
 * control is never reached.
 */
async function reachByTab(page: Page, input: Locator, key: string) {
  await input.click()

  for (let presses = 0; presses < 8; presses++) {
    await page.keyboard.press("Tab")

    if ((await page.evaluate(focusedControl)) === key) return
  }

  throw new Error(`Tab never reached "${key}" from the draft`)
}

const telemetrySlot = (component: Locator) => component.locator('[data-slot="composer-telemetry"]')

const storyTelemetryStep = (component: Locator) => component.locator('[data-slot="telemetry-story-step"]')

/**
 * Updates the story fixture without moving focus, so a test can prove that a
 * telemetry publication does not steal the editor's or a control's focus. The
 * fixture is a presentation input, not a production publication clock.
 */
async function setStoryTelemetryStep(component: Locator, step: string) {
  await storyTelemetryStep(component).evaluate((element, value) => {
    // SAFETY: the fixture's `data-slot="telemetry-story-step"` is the story's native <select>.
    const select = element as HTMLSelectElement
    select.value = value
    select.dispatchEvent(new Event("change", { bubbles: true }))
  }, step)
}

function sameBox(
  actual: { x: number; y: number; width: number; height: number } | null,
  expected: { x: number; y: number; width: number; height: number } | null,
) {
  if (!actual || !expected) throw new Error("Missing a measured box")
  expect(Math.abs(actual.x - expected.x)).toBeLessThan(0.6)
  expect(Math.abs(actual.y - expected.y)).toBeLessThan(0.6)
  expect(Math.abs(actual.width - expected.width)).toBeLessThan(0.6)
  expect(Math.abs(actual.height - expected.height)).toBeLessThan(0.6)
}

const modelControlTargets = (component: Locator) =>
  [
    ["composer-model", component.locator('[data-action="composer-model"]')],
    ["Choose model variant", component.getByRole("button", { name: "Choose model variant", exact: true })],
    ["composer-fallback-model", component.locator('[data-action="composer-fallback-model"]')],
    [
      "Choose fallback model variant",
      component.getByRole("button", { name: "Choose fallback model variant", exact: true }),
    ],
  ] as const

const visibleControlWidth = (target: { x: number; width: number }, viewport: { x: number; width: number }) =>
  Math.min(target.x + target.width, viewport.x + viewport.width) - Math.max(target.x, viewport.x)

const controlKeys = [
  "composer-model",
  "Choose model variant",
  "composer-fallback-model",
  "Choose fallback model variant",
] as const

const controlFor = (component: Locator, key: string) => {
  const target = modelControlTargets(component).find(([name]) => name === key)

  if (!target) throw new Error(`Missing ${key} control`)

  return target[1]
}

async function operateFocusedControl(page: Page, control: Locator) {
  await page.keyboard.press("Enter")

  const picker = page.locator('[role="dialog"]:visible, [role="menu"]:visible').first()

  await expect(picker).toBeVisible()
  await expect(picker).not.toHaveAttribute("data-opening")
  await expect(picker).not.toHaveAttribute("data-transitioning")
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement

        return Boolean(active?.closest('[role="dialog"], [role="menu"], [data-slot="model-selector-drawer"]'))
      }),
    )
    .toBe(true)
  await page.keyboard.press("Escape")
  await expect(page.locator('[role="dialog"]:visible, [role="menu"]:visible')).toHaveCount(0)
  await expect(control).toBeFocused()
}

test("cycles full prompts with plain arrows without opening the picker", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--prompt-history")
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  const options = component.getByRole("option")
  const composer = component.locator('[data-component="composer"]')
  const content = component.locator('[data-slot="composer-content"]')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const height = await composer.evaluate((element) => element.getBoundingClientRect().height)

  await input.press("ArrowUp")
  await expect(input).toHaveText("Explain the latest changes")
  await expect(input).toBeFocused()
  await expect(options).toHaveCount(0)
  await expect(content).toHaveCSS("mask-image", "none")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
  await expect(component.getByRole("img", { name: "layout.png", exact: true })).toBeVisible()
  await expect(component.getByText("Keep the search separate from the draft", { exact: true })).toBeVisible()
  await expect
    .poll(() => composer.evaluate((element) => element.getBoundingClientRect().height))
    .toBeGreaterThan(height)
  await expect(options).toHaveCount(0)
  await input.press("ArrowUp")
  await expect(input).toHaveText("Run the focused tests")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Run the focused tests")
  await input.press("ArrowDown")
  await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
  await input.press("ArrowDown")
  await expect(input).toHaveText("Explain the latest changes")
  await input.press("ArrowDown")
  await expect(input).toBeEmpty()
  await expect(composer).toHaveCSS("height", `${height}px`)

  // A new cycle saves and restores an empty-text draft's attachments and comments.
  await input.press("ArrowUp")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
  // A history step places the caret a frame later. Keys flush it first; a fill's direct selection would lose to it.
  await input.press("ControlOrMeta+a")
  await input.press("Delete")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Explain the latest changes")
  await expect(component.getByRole("img", { name: "layout.png", exact: true })).toHaveCount(0)
  await input.press("ArrowDown")
  await expect(input).toBeEmpty()
  await expect(component.getByRole("img", { name: "layout.png", exact: true })).toBeVisible()
  await expect(component.getByText("Keep the search separate from the draft", { exact: true })).toBeVisible()

  await input.press("ArrowUp")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
  await input.press("ArrowRight")
  await input.press("Shift+ArrowUp")
  await expect(options).toHaveCount(0)
  await expect.poll(() => input.evaluate(() => window.getSelection()?.toString())).toBe("R")
  await input.press("ArrowRight")
  await input.pressSequentially("!")
  await expect(input).toHaveText("R!eview the composer layout\nKeep keyboard navigation accessible")
  await input.press("ArrowUp")
  await expect(input).toHaveText("R!eview the composer layout\nKeep keyboard navigation accessible")

  await input.press("ControlOrMeta+a")
  await input.press("Delete")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Explain the latest changes")
  await input.press("Enter")
  await expect(input).toBeEmpty()
  await expect(component.getByRole("status")).toHaveText("Submitted: Explain the latest changes")
  await input.press("ArrowUp")
  await expect(input).toHaveText("Explain the latest changes")
  await expect(options).toHaveCount(0)

  await input.press("ControlOrMeta+a")
  await input.press("!")
  await expect(input).toBeEmpty()
  await input.press("ArrowUp")
  await expect(input).toHaveText("bun typecheck")
  await expect(options).toHaveCount(0)
  await input.press("ArrowDown")
  await expect(input).toBeEmpty()
  await input.press("ArrowUp")
  await input.press("Enter")
  await expect(component.getByRole("status")).toHaveText("Submitted: bun typecheck")
})

test(
  "previews history in the composer, accepts without sending, and cancels back to the original draft",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--prompt-history")
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const search = component.getByRole("combobox", { name: "Prompt history", exact: true })
    const options = component.getByRole("option")
    const composer = component.locator('[data-component="composer"]')
    const content = component.locator('[data-slot="composer-content"]')
    const viewport = component.locator('[data-component="composer-scroll"]')
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const height = await composer.evaluate((element) => element.getBoundingClientRect().height)

    await input.press("Shift+ArrowUp")
    await expect(search).toBeFocused()
    await expect(input).toHaveText("Explain the latest changes")
    await expect(composer).toHaveCSS("height", `${height}px`)
    const menu = await component.locator('[data-component="composer-suggestions"]').boundingBox()

    if (!menu) throw new Error("Missing history menu")
    await expect(options).toHaveText([
      "Explain the latest changes",
      "Review the composer layout Keep keyboard navigation accessible",
      "Run the focused tests",
    ])
    await expect(component.getByRole("option", { selected: true })).toHaveText("Explain the latest changes")
    await expect(
      component.getByRole("option", { name: "Explain the latest changes", exact: true }).locator("bdi"),
    ).toHaveCSS("font-weight", "440")
    await search.press("ArrowDown")
    await expect(component.getByRole("option", { selected: true })).toHaveText(
      "Review the composer layout Keep keyboard navigation accessible",
    )
    await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
    await expect(composer).toHaveCSS("height", `${height}px`)
    await expect
      .poll(() => component.locator('[data-slot="composer-content"]').evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0)
    await expect(input).toBeInViewport()
    await expect
      .poll(() =>
        input.evaluate(
          (element) =>
            element.getBoundingClientRect().top -
            element.closest('[data-slot="composer-content"]')!.getBoundingClientRect().top,
        ),
      )
      .toBe(0)
    await expect(content).not.toHaveCSS("mask-image", "none")
    await expect(viewport).toHaveCSS("mask-image", "none")
    await expect(content).toHaveCSS("--composer-fade-bottom", "16px")
    await content.evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    await expect(content).toHaveCSS("--composer-fade-bottom", "0px")
    await expect
      .poll(async () => (await component.locator('[data-component="composer-suggestions"]').boundingBox())?.y)
      .toBe(menu.y)
    await expect(component.getByRole("img", { name: "layout.png", exact: true })).toBeVisible()
    await expect(component.getByText("Keep the search separate from the draft", { exact: true })).toBeVisible()
    await search.press("ArrowDown")
    await expect(input).toHaveText("Run the focused tests")
    await expect(composer).toHaveCSS("height", `${height}px`)
    await search.press("ArrowDown")
    await expect(input).toHaveText("Run the focused tests")
    await search.press("ArrowUp")
    await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
    await expect(search).toBeFocused()
    await search.fill("ACCESSIBLE")
    await expect(composer).toHaveCSS("height", `${height}px`)
    await expect
      .poll(() =>
        component
          .locator('[data-slot="composer-content"]')
          .evaluate((element) => element.scrollHeight > element.clientHeight),
      )
      .toBe(true)
    await search.press("Enter")
    await expect(options).toHaveCount(0)
    await expect(content).toHaveCSS("mask-image", "none")
    await expect(viewport).not.toHaveCSS("mask-image", "none")
    await expect(content).toHaveCSS("--composer-fade-bottom", "0px")
    await expect(input).toBeFocused()
    await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
    await expect(component.getByRole("status")).toHaveText("Ready")
    await expect
      .poll(() => composer.evaluate((element) => element.getBoundingClientRect().height))
      .toBeGreaterThan(height)

    // History must not intercept navigation in a populated multiline editor.
    await input.press("ControlOrMeta+Home")
    await input.press("ArrowUp")
    await expect(search).toHaveCount(0)
    await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")

    // An empty-text draft can still have attachments and comments. Previewing must not lose them on cancel.
    await input.fill("")
    const restoredHeight = await composer.evaluate((element) => element.getBoundingClientRect().height)
    await input.press("Shift+ArrowUp")
    await expect(input).toHaveText("Explain the latest changes")
    await expect(component.getByRole("img", { name: "layout.png", exact: true })).toHaveCount(0)
    await expect(composer).toHaveCSS("height", `${restoredHeight}px`)
    await search.press("Escape")
    await expect(options).toHaveCount(0)
    await expect(input).toBeFocused()
    await expect(input).toBeEmpty()
    await expect(composer).toHaveCSS("height", `${restoredHeight}px`)
    await expect(component.getByRole("img", { name: "layout.png", exact: true })).toBeVisible()
    await expect(component.getByText("Keep the search separate from the draft", { exact: true })).toBeVisible()

    // A click elsewhere cancels the preview too; it used to leave the previewed prompt in place of the draft.
    await input.press("Shift+ArrowUp")
    await expect(input).toHaveText("Explain the latest changes")
    await page.mouse.click(1, 1)
    await expect(options).toHaveCount(0)
    await expect(input).toBeEmpty()
    await expect(component.getByRole("img", { name: "layout.png", exact: true })).toBeVisible()
    await expect(component.getByText("Keep the search separate from the draft", { exact: true })).toBeVisible()

    // A click into the draft keeps the previewed prompt to edit.
    await input.press("Shift+ArrowUp")
    await expect(search).toBeFocused()
    await input.click()
    await expect(options).toHaveCount(0)
    await expect(input).toHaveText("Explain the latest changes")

    // Opening the file picker while browsing keeps the way back to the draft; it used to end browsing.
    await input.fill("")
    await input.press("ArrowUp")
    await expect(input).toHaveText("Explain the latest changes")
    await input.press("ControlOrMeta+u")
    await input.press("ArrowDown")
    await expect(input).toBeEmpty()
  },
)

test("searches history, cancels with Escape, and keeps shell history separate", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--prompt-history")
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  const search = component.getByRole("combobox", { name: "Prompt history", exact: true })

  await input.press("Shift+ArrowUp")
  await expect(search).toBeFocused()
  await search.fill("ACCESSIBLE")
  await expect(component.getByRole("option")).toHaveCount(1)
  await expect(input).toHaveText("Review the composer layout\nKeep keyboard navigation accessible")
  await expect(search).toBeFocused()
  await search.press("Escape")
  await expect(search).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(component.getByRole("option")).toHaveCount(0)
  await expect(input).toBeEmpty()

  await input.press("Shift+ArrowUp")
  await expect(search).toBeFocused()
  await search.fill("no matching prompt")
  await expect(component.getByRole("option")).toHaveCount(0)
  await expect(component.getByText("No matching items", { exact: true })).toBeVisible()
  await search.press("ArrowUp")
  await search.press("Enter")
  await expect(search).toHaveValue("no matching prompt")
  await expect(input).toHaveText("Explain the latest changes")
  await search.fill("tests")
  await expect(input).toHaveText("Run the focused tests")
  await expect(search).toBeFocused()
  await search.press("Enter")
  await expect(search).toHaveCount(0)
  await expect(input).toBeFocused()
  await expect(component.getByRole("status")).toHaveText("Ready")

  await input.fill("")
  await input.press("Shift+ArrowUp")
  await component.getByRole("option", { name: "Run the focused tests", exact: true }).click()
  await expect(input).toHaveText("Run the focused tests")
  await expect(input).toBeFocused()
  await expect(component.getByRole("status")).toHaveText("Ready")

  await page.mouse.move(0, 0)
  await input.fill("")
  await input.press("Shift+ArrowUp")
  await expect(input).toHaveText("Explain the latest changes")
  await expect(component.getByRole("option")).toHaveCount(3)
  await expect(search).toBeFocused()
  await search.press("Enter")
  await expect(input).toBeFocused()
  await input.press("Shift+Digit1")
  await expect(component.getByRole("option")).toHaveCount(0)
  await expect(input).toHaveText("Explain the latest changes!")

  await input.fill("!")
  await expect(input).toBeEmpty()
  await input.press("Shift+ArrowUp")
  await expect(input).toHaveText("bun typecheck")
  await expect(component.getByRole("option")).toHaveText(["bun typecheck"])
  await search.press("Escape")
  await expect(input).toBeFocused()
  await expect(input).toBeEmpty()
  await input.press("Shift+ArrowUp")
  await search.press("Enter")
  await expect(input).toHaveText("bun typecheck")
  await expect(component.getByRole("status")).toHaveText("Ready")
})

test("pins history search above the scrolling prompts", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--prompt-history", { args: { many: true } })
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  await input.press("Shift+ArrowUp")
  const menu = component.locator('[data-component="composer-suggestions"]')
  const search = menu.getByRole("combobox", { name: "Prompt history", exact: true })
  const viewport = menu.locator("[data-scrollable]")
  await expect.poll(() => viewport.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)

  const clippedTop = () =>
    viewport.evaluate((element) => {
      const top = element.getBoundingClientRect().top

      return Array.from(element.querySelectorAll('[role="option"]')).some((row) => {
        const rect = row.getBoundingClientRect()

        return rect.top < top && rect.bottom > top
      })
    })

  await expect.poll(clippedTop).toBe(false)

  for (let index = 0; index < 12; index++) await search.press("ArrowDown")
  await expect(menu.getByRole("option", { selected: true })).toBeInViewport({ ratio: 1 })
  await expect.poll(clippedTop).toBe(false)
  await expect.poll(async () => (await search.boundingBox())!.y - (await viewport.boundingBox())!.y).toBeLessThan(0)
  const top = (await search.boundingBox())!.y

  await viewport.evaluate((element) => {
    element.scrollTop = 0
  })
  await expect(search).toBeInViewport()
  expect((await search.boundingBox())!.y).toBe(top)
  await viewport.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(search).toBeInViewport()
  expect((await search.boundingBox())!.y).toBe(top)
})

for (const direction of ["ltr", "rtl"]) {
  for (const alternate of ["none", "queue", "steer"]) {
    test(`scrolls overflowing controls beside fixed ${alternate} actions in ${direction}`, async ({ mount, page }) => {
      const component = await mount("opencode-composer-flow--toolbar-overflow", {
        args: { alternate },
        globals: { direction },
      })

      const controls = component.locator('[data-slot="composer-controls"]')
      const actions = component.locator('[data-slot="composer-actions"]')
      const submit = component.locator('[data-action="composer-submit"]')
      const add = component.locator('[data-action="composer-attach"]')
      const agent = controls.getByRole("button", { name: "Choose agent" })
      const variant = controls.getByRole("button", { name: "Choose model variant" })
      const fallbackChip = controls.locator('[data-action="composer-fallback-model"]')
      await expect(controls).toHaveCSS("overflow-x", "auto")
      await expect(controls).toHaveCSS("overscroll-behavior-x", "contain")
      await expect(controls).toHaveCSS("direction", direction)
      await expect(controls).toHaveCSS("padding-inline-start", "0px")
      await expect(controls).toHaveCSS("padding-inline-end", "0px")
      await expect(component.locator('[data-action="composer-alternate-delivery"]')).toHaveCount(
        alternate === "none" ? 0 : 1,
      )
      // A late Inter swap resizes the delivery keybind and shifts the toolbar; measure after fonts settle.
      await page.evaluate(() => document.fonts.ready.then(() => undefined))

      for (const width of [1024, 360]) {
        await page.setViewportSize({ width, height: 720 })
        await expect
          .poll(() => controls.evaluate((element) => element.scrollWidth - element.clientWidth))
          .toBeGreaterThan(0)
        const fixed = await submit.boundingBox()
        const fixedAdd = await add.boundingBox()
        const viewport = await controls.boundingBox()
        const action = await actions.boundingBox()
        expect(fixed).not.toBeNull()
        expect(viewport).not.toBeNull()
        expect(action).not.toBeNull()
        expect(fixedAdd).not.toBeNull()

        if (!fixed || !viewport || !action || !fixedAdd) return
        expect(direction === "ltr" ? fixedAdd.x + fixedAdd.width : viewport.x + viewport.width).toBeCloseTo(
          direction === "ltr" ? viewport.x - 4 : fixedAdd.x - 4,
          1,
        )
        expect(direction === "ltr" ? viewport.x + viewport.width : action.x + action.width).toBeCloseTo(
          direction === "ltr" ? action.x - 12 : viewport.x - 12,
          1,
        )

        await controls.evaluate((element) => {
          element.scrollLeft = 0
        })
        await expect(controls).toHaveAttribute("data-overflow-start", "false")
        await expect(controls).toHaveAttribute("data-overflow-end", "true")
        await expect(controls).toHaveCSS(
          "mask-image",
          `linear-gradient(to ${direction === "ltr" ? "right" : "left"}, rgba(0, 0, 0, 0), rgb(0, 0, 0) 0px, rgb(0, 0, 0) calc(100% - 16px), rgba(0, 0, 0, 0))`,
        )
        const first = await agent.boundingBox()

        if (!first) throw new Error("Missing agent control")
        expect(
          direction === "ltr" ? first.x - viewport.x : viewport.x + viewport.width - first.x - first.width,
        ).toBeCloseTo(0, 0)
        await controls.evaluate((element) => {
          element.scrollLeft =
            ((getComputedStyle(element).direction === "rtl" ? -1 : 1) * (element.scrollWidth - element.clientWidth)) / 2
        })
        await expect(controls).toHaveAttribute("data-overflow-start", "true")
        await expect(controls).toHaveAttribute("data-overflow-end", "true")
        const scrolled = (await controls.boundingBox())!
        expect(scrolled.x).toBeCloseTo(viewport.x, 1)
        expect(scrolled.width).toBeCloseTo(viewport.width, 1)
        await controls.hover()
        await page.mouse.wheel(direction === "ltr" ? 1000 : -1000, 0)
        await expect.poll(() => controls.evaluate((element) => Math.abs(element.scrollLeft))).toBeGreaterThan(0)
        expect(await submit.boundingBox()).toEqual(fixed)
        expect(await add.boundingBox()).toEqual(fixedAdd)

        // The fade disappears at the endpoint instead of reserving padding.
        await variant.focus()
        await controls.evaluate((element) => {
          element.scrollLeft =
            getComputedStyle(element).direction === "rtl" ? -element.scrollWidth : element.scrollWidth
        })
        await expect(controls).toHaveAttribute("data-overflow-start", "true")
        await expect(controls).toHaveAttribute("data-overflow-end", "false")
        // The fallback chip ends the row now that the fallback pair follows this composer's own controls
        // (`composer/editor/editor.tsx`: model, its variant, fallback model, fallback variant), so these endpoint
        // measurements are read on it - the same end edge and the same 12px gap as before, on the control that now
        // stands at the end. Its chevron span uses one logical inline margin (`-ms-0.5` in
        // `composer/composer.tsx`), so it still lands within the 1px tolerance.
        const last = await fallbackChip.boundingBox()

        if (!last) throw new Error("Missing fallback chip")
        expect(
          Math.abs(direction === "ltr" ? viewport.x + viewport.width - last.x - last.width : last.x - viewport.x),
        ).toBeLessThan(1)
        expect(
          Math.abs((direction === "ltr" ? action.x - last.x - last.width : last.x - action.x - action.width) - 12),
        ).toBeLessThan(1)
        await page.keyboard.press("Enter")

        // Below the mobile breakpoint the variant picker opens in a bottom drawer instead of a menu.
        const picker =
          width < 768
            ? page.getByRole("dialog", { name: "Choose model variant", exact: true })
            : page.getByRole("menuitemradio", { name: "high", exact: true })

        await expect(width < 768 ? picker.getByRole("button", { name: "high", exact: true }) : picker).toBeVisible()

        if (width < 768) {
          // An Escape sent while the drawer is still opening can be lost with the transition; dismiss only
          // once the drawer has settled and focus has moved inside it, as operateFocusedControl does above.
          await expect(picker).not.toHaveAttribute("data-opening")
          await expect(picker).not.toHaveAttribute("data-transitioning")
          await expect
            .poll(() =>
              page.evaluate(() => {
                const active = document.activeElement

                return Boolean(active?.closest('[role="dialog"]'))
              }),
            )
            .toBe(true)
        }

        await page.keyboard.press("Escape")
        await expect(variant).toBeFocused()
        await expect(submit).toBeInViewport()
        await expect(add).toBeInViewport()

        // The drawer's overlay leaves with its exit transition and intercepts pointer input until it is gone.
        if (width < 768) await expect(page.locator("[data-corvu-drawer-overlay]")).toHaveCount(0)
        await add.click()
        await expect(page.getByRole("menuitem", { name: "Images and files" })).toBeVisible()
        // The menu takes focus a task after it opens. Closed before that, it returns focus to the trigger later still,
        // taking it from the prompt this test fills next.
        await expect(page.getByRole("menu")).toBeFocused()
        await page.keyboard.press("Escape")
        await expect(add).toBeFocused()
        expect(await add.boundingBox()).toEqual(fixedAdd)
      }

      if (alternate !== "none") {
        const width = (await controls.boundingBox())!.width
        await component.getByRole("textbox", { name: "Prompt", exact: true }).fill("")
        await expect(component.locator('[data-action="composer-alternate-delivery"]')).toHaveCount(0)
        await expect.poll(async () => (await controls.boundingBox())!.width).toBeGreaterThan(width)
      }
    })
  }
}

test("does not mask or pad controls when they fit", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--model-and-variant")
  const controls = component.locator('[data-slot="composer-controls"]')
  await expect(controls).toHaveAttribute("data-overflow-start", "false")
  await expect(controls).toHaveAttribute("data-overflow-end", "false")
  await expect(controls).toHaveCSS("mask-image", "none")
  await expect(controls).toHaveCSS("padding-inline-start", "0px")
  await expect(controls).toHaveCSS("padding-inline-end", "0px")
})

test("keeps model, agent, and variant selector triggers compact", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--model-and-variant")
  const controls = component.locator('[data-slot="composer-controls"]')

  const selectorTriggers = [
    controls.locator('[data-action="composer-model"]'),
    controls.getByRole("button", { name: "Choose agent" }),
    controls.getByRole("button", { name: "Choose model variant" }),
  ]

  for (const trigger of selectorTriggers) {
    await expect(trigger).toHaveCSS("padding-left", "0px")
    await expect(trigger).toHaveCSS("padding-right", "0px")
  }
})

test("keeps toolbar focus rings whole and keyboard-only", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--toolbar-overflow", { args: { alternate: "none" } })
  const controls = component.locator('[data-slot="composer-controls"]')
  const agent = controls.getByRole("button", { name: "Choose agent" })
  const variant = controls.getByRole("button", { name: "Choose model variant" })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  // Arriving from the keyboard on a control parked half under the edge scrolls all of it, ring included, into view.
  await controls.evaluate((element) => {
    const control = element.querySelector('[aria-label="Choose agent"]')!.getBoundingClientRect()
    element.scrollLeft = control.width / 2
  })
  await page.keyboard.press("Shift")
  await agent.focus()
  await expect(agent).toHaveCSS("outline-style", "solid")
  await expect(agent).toHaveCSS("outline-offset", "-2px")
  await expect.poll(() => controls.evaluate((element) => element.scrollLeft)).toBe(0)

  // A menu the pointer opened returns focus to its trigger without a ring, even when Escape closes it.
  await variant.click()
  await expect(page.getByRole("menuitemradio", { name: "high", exact: true })).toBeVisible()
  // The menu takes focus a task after it opens; an Escape before that rings the trigger, which still holds focus.
  await expect(page.getByRole("menu")).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(variant).toBeFocused()
  await expect(variant).toHaveCSS("outline-style", "none")
})

test("keeps command selection on the keyboard until the pointer moves", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--slash-suggestions")

  const input = component.getByRole("textbox", { name: "Prompt", exact: true })

  const menu = component.locator('[data-component="composer-suggestions"]')

  const testCommand = menu.getByRole("option", { name: "/test", exact: true })

  const review = menu.getByRole("option", { name: "/review", exact: true })

  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await expect(testCommand).toHaveAttribute("data-active", "")

  const box = await review.boundingBox()

  if (!box) throw new Error("Missing review command")

  await input.press("Escape")
  await expect(menu).toHaveCount(0)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await input.fill("/")
  await expect(testCommand).toHaveAttribute("data-active", "")
  await expect(review).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")

  // Layout changes can deliver pointer events without any actual mouse movement.
  await review.dispatchEvent("pointermove", { movementX: 0, movementY: 0 })
  await expect(testCommand).toHaveAttribute("data-active", "")

  await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2)
  await expect(review).toHaveAttribute("data-active", "")
  await expect(testCommand).not.toHaveAttribute("data-active")
})

test("grows suggestions while preserving visible timeline context", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--constrained-command-suggestions")
  const boundary = component.locator('[data-slot="composer-suggestion-boundary-lab"]')
  const suggestions = component.locator('[data-component="composer-suggestions"]')

  await expect(suggestions).toHaveCSS("max-height", "164px")
  await expect(suggestions).toHaveCSS("scroll-padding-bottom", "18px")
  await expect.poll(() => suggestions.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true)
  await expect
    .poll(async () => {
      const menu = await suggestions.boundingBox()

      const items = await suggestions.locator("[data-suggestion-id]").evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()

          return { top: rect.top, bottom: rect.bottom }
        }),
      )

      if (!menu) return false
      const bottom = menu.y + menu.height

      return items.some((item) => item.top < bottom && item.bottom > bottom)
    })
    .toBe(true)

  await boundary.evaluate((element) => {
    element.style.height = "400px"
  })
  await expect(suggestions).toHaveCSS("max-height", "304px")
})

test("keeps the @ menu and its last results open while the next search is pending", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--slow-file-search")
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  const menu = component.locator('[data-component="composer-suggestions"]')
  const row = (id: string) => menu.locator(`[data-suggestion-id="${id}"]`)
  const pending = (query: string) => component.getByRole("button", { name: `Return files for ${query}`, exact: true })

  await input.pressSequentially("@r")
  await pending("r").click()
  await expect(row("file:r/plan.md")).toBeVisible()
  await expect(row("agent:review")).toHaveAttribute("data-active", "")
  const height = (await menu.boundingBox())!.height

  await input.pressSequentially("e")
  await expect(pending("re")).toBeVisible()
  await expect(row("file:r/plan.md")).toBeVisible()
  expect((await menu.boundingBox())!.height).toBe(height)

  await pending("re").click()
  await expect(row("file:re/plan.md")).toBeVisible()
  await expect(row("file:r/plan.md")).toHaveCount(0)
  await expect(row("agent:review")).toHaveAttribute("data-active", "")

  // Only a settled search with nothing to show empties the menu, and it stays open to say so.
  await input.pressSequentially("z")
  await expect(pending("rez")).toBeVisible()
  await expect(row("file:re/plan.md")).toBeVisible()
  await pending("rez").click()
  await expect(menu.getByText("No matching items", { exact: true })).toBeVisible()
})

test("ignores a detached suggestion boundary", async ({ mount }) => {
  const component = await mount("opencode-composer-flow--detached-command-suggestion-boundary")
  await expect(component.locator('[data-component="composer-suggestions"]')).toHaveCSS("max-height", "304px")
})

// ThemeProvider writes resolved token values into a <style> block, so toggling data-color-scheme by hand
// leaves every --v2-* variable at its previous value. Switch themes through the theme global instead.
for (const [theme, background] of [
  ["light", "rgb(255, 255, 255)"],
  ["dark", "rgb(36, 36, 36)"],
] as const) {
  test(`raises the docked composer only in dark mode (${theme})`, async ({ mount }) => {
    const component = await mount("opencode-composer-flow--empty-draft", { globals: { theme } })
    await expect(component.locator('[data-component="composer"]')).toHaveCSS("background-color", background)
  })
}

test("centers add menu shortcuts in a consistent column", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--empty-draft")
  await component.locator('[data-action="composer-attach"]').click()

  const shortcuts = page.locator('[role="menu"] [data-slot="menu-v2-item-shortcut"]')
  await expect(shortcuts).toHaveCount(4)

  const boxes = await shortcuts.evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect()

      return { width: box.width, center: box.left + box.width / 2 }
    }),
  )

  expect(new Set(boxes.map((box) => box.width)).size).toBe(1)
  expect(new Set(boxes.map((box) => box.center)).size).toBe(1)
})

for (const draft of ["empty-draft", "multiline-draft", "mixed-attachments"]) {
  test(`select all stays inside the composer with ${draft}`, async ({ mount, page }) => {
    const component = await mount(`opencode-composer-flow--${draft}`)
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const text = await input.textContent()

    for (let count = 0; count < 2; count++) {
      await input.press("ControlOrMeta+a")
      expect(
        await input.evaluate((editor) => {
          const selection = window.getSelection()

          return {
            text: selection?.toString(),
            inside: editor.contains(selection?.anchorNode ?? null) && editor.contains(selection?.focusNode ?? null),
          }
        }),
      ).toEqual({ text, inside: true })
    }

    await page.keyboard.type("Replacement draft")
    await expect(input).toHaveText("Replacement draft")
    await expect(component.getByRole("status")).toHaveText("Ready")

    if (draft === "mixed-attachments") {
      await expect(component.getByAltText("layout.png")).toBeVisible()
      await expect(component.getByAltText("screenshot.png")).toBeVisible()
      await expect(component.getByText("Keep the normal flow flat", { exact: true })).toBeVisible()
    }
  })
}

test.describe("touch attachments", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test("keeps attachment remove buttons visible without hover", async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--mixed-attachments")
    expect(await page.evaluate(() => matchMedia("(hover: none)").matches)).toBe(true)

    const remove = component.getByRole("button", { name: "Remove attachment", exact: true })
    await expect(remove).not.toHaveCount(0)

    for (const button of await remove.all()) await expect(button).toHaveCSS("opacity", "1")

    const count = await remove.count()
    await remove.first().tap()
    await expect(remove).toHaveCount(count - 1)
  })
})

test("renders a draft once and supports editing, caret restoration, and failure recovery", async ({ mount, page }) => {
  await page.addInitScript(() => {
    const replace = Element.prototype.replaceChildren
    Element.prototype.replaceChildren = function (this: Element, ...nodes) {
      // The ref can run before data-component is assigned, so count on every target.
      this.setAttribute("data-test-replacements", String(Number(this.getAttribute("data-test-replacements")) + 1))

      return replace.apply(this, nodes)
    }
  })
  const component = await mount("opencode-composer-flow--failed-submission-restoration")
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  await expect(input).toHaveText("Preserve this draft on failure")
  await expect(input).toHaveAttribute("data-test-replacements", "1")

  await input.press("Home")
  await input.press("Shift+ArrowRight")
  await input.pressSequentially("XY")
  await expect(input).toHaveText("XYreserve this draft on failure")
  await expect(input).toHaveAttribute("data-test-replacements", "1")

  // Closing the model picker restores the controller's saved caret through its editor ref.
  await component.locator('[data-action="composer-model"]').click()
  await page
    .getByRole("dialog", { name: "Select model", exact: true })
    .getByRole("combobox", { name: "Search models", exact: true })
    .press("Escape")
  await expect(input).toBeFocused()
  await input.pressSequentially("!")
  await expect(input).toHaveText("XY!reserve this draft on failure")

  // FR-022's pointer rule holds for the added control too: opening the FALLBACK picker with the pointer and closing
  // it leaves the same text-entry caret where it was, so the fourth control did not add a second, weaker handoff.
  // The caret sat after `!`, so the next typed character lands there and nowhere else.
  await component.locator('[data-action="composer-fallback-model"]').click()
  const fallbackDialog = page.getByRole("dialog", { name: "Select model", exact: true })
  await expect(fallbackDialog).toBeVisible()
  await fallbackDialog.getByRole("combobox", { name: "Search models", exact: true }).press("Escape")
  await expect(fallbackDialog).toBeHidden()
  await expect(input).toBeFocused()
  await input.pressSequentially("?")
  await expect(input).toHaveText("XY!?reserve this draft on failure")

  await component.getByRole("button", { name: "Send", exact: true }).click()
  await expect(component.getByRole("status")).toHaveText("Submission failed; draft restored")
  await expect(input).toHaveText("Preserve this draft on failure")
})

test("shows thinking on composer hover or when a non-default variant is selected", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--model-and-variant")
  const composer = component.locator('[data-component="composer"]')
  const input = composer.getByRole("textbox", { name: "Prompt", exact: true })
  const control = composer.getByRole("button", { name: "Choose model variant" })

  await component.getByRole("status").click()
  await page.mouse.move(0, 0)
  await expect(control).toHaveText("balanced")
  await expect(control).toHaveCSS("opacity", "1")

  await control.click()
  await page.getByRole("menuitemradio", { name: "default", exact: true }).click()
  await component.getByRole("status").click()
  await expect(control).toHaveText("default")
  await expect(control).toHaveCSS("opacity", "0")
  await expect(control).toHaveCSS("pointer-events", "none")

  await input.hover()
  await expect(control).toHaveCSS("opacity", "1")
  await expect(control).toHaveCSS("pointer-events", "auto")
  await input.click()
  await page.mouse.move(0, 0)
  await expect(input).toBeFocused()
  await expect(control).toHaveCSS("opacity", "0")

  await input.hover()
  await control.click()
  const high = page.getByRole("menuitemradio", { name: "high" })
  await expect(high).toBeVisible()
  await page.mouse.move(0, 0)
  await expect(control).toHaveAttribute("aria-expanded", "true")
  await expect(control).toHaveCSS("opacity", "1")
  await expect(high).toBeVisible()
  await high.click()
  await component.getByRole("status").click()
  await expect(control).toHaveText("high")
  await expect(control).toHaveCSS("opacity", "1")

  await control.click()
  await page.getByRole("menuitemradio", { name: "default", exact: true }).click()
  await component.getByRole("status").click()
  await expect(control).toHaveCSS("opacity", "0")
})

test("keeps default thinking accessible by keyboard without composer hover", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--model-and-variant")
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })
  const control = component.getByRole("button", { name: "Choose model variant" })

  await control.click()
  await page.getByRole("menuitemradio", { name: "default", exact: true }).click()
  await input.click()
  await page.mouse.move(0, 0)
  await expect(control).toHaveCSS("opacity", "0")

  // Tab through Add, Agent, and Model to the visually hidden thinking trigger.
  for (let count = 0; count < 4; count++) await page.keyboard.press("Tab")
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS("opacity", "1")
  await page.keyboard.press("Enter")
  await expect(control).toHaveAttribute("aria-expanded", "true")
  await expect(page.getByRole("menuitemradio", { name: "default", exact: true })).toBeFocused()
  await expect(control).toHaveCSS("opacity", "1")
  await page.keyboard.press("Escape")
  await expect(control).toHaveAttribute("aria-expanded", "false")
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS("opacity", "1")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menuitemradio", { name: "default", exact: true })).toBeFocused()
  await page.keyboard.press("End")
  await expect(page.getByRole("menuitemradio", { name: "high", exact: true })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(control).toHaveText("high")
  await expect(control).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("menuitemradio", { name: "default", exact: true })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(control).toHaveText("default")
  await expect(control).toBeFocused()
  await expect(control).toHaveCSS("opacity", "1")
  await page.keyboard.press("Tab")
  await expect(control).not.toBeFocused()
  await expect(control).toHaveCSS("opacity", "0")
})

test.describe("mobile variant drawer", () => {
  test.use({ viewport: { width: 360, height: 720 } })

  // Guards patches/@corvu%2Fdrawer@0.2.4.patch. The drawer starts its opening transition two frames after it opens.
  // Dismissing it before then used to slide it open anyway, and dismissing it in that frame left it closing off screen
  // for good, holding focus and disabling pointer input on the page. Playwright input cannot target those frames, so
  // the page dismisses it.
  for (const moment of ["before", "as"] as const) {
    test(`closes and restores focus when dismissed ${moment} it starts opening`, async ({ mount, page }) => {
      const component = await mount("opencode-composer-flow--model-and-variant")
      const variant = component.getByRole("button", { name: "Choose model variant" })
      const drawer = page.getByRole("dialog", { name: "Choose model variant", exact: true })
      const high = drawer.getByRole("button", { name: "high", exact: true })

      // Load the lazy drawer first so the dismissal below races only the drawer's own transition.
      await variant.click()
      await expect(high).toBeInViewport()
      const content = await drawer.elementHandle()

      if (!content) throw new Error("Missing variant drawer")
      await page.keyboard.press("Escape")
      await expect(drawer).toBeHidden()
      await expect(variant).toBeFocused()

      await variant.evaluate(
        (trigger: HTMLElement, race) =>
          new Promise<void>((resolve) => {
            const dismiss = () => {
              document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
              resolve()
            }

            // Mutation records arrive before the browser renders the opening transition's first frame.
            const observer = new MutationObserver(() => {
              if (!race.content.hasAttribute("data-opening")) return
              observer.disconnect()
              dismiss()
            })

            if (race.moment === "as") observer.observe(race.content, { attributeFilter: ["data-opening"] })
            trigger.click()

            if (race.moment === "before") dismiss()
          }),
        { content, moment },
      )
      await expect(drawer).toBeHidden()
      await expect(variant).toBeFocused()
      await expect(page.locator("body")).not.toHaveCSS("pointer-events", "none")

      await variant.click()
      await expect(high).toBeInViewport()
    })
  }
})

test(
  "shows model, its variant, the fallback model and its variant as four controls in one row",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--model-and-variant", {
      args: { fallbackVariant: true },
    })

    const controls = component.locator('[data-slot="composer-controls"]')
    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const primaryModel = controls.locator('[data-action="composer-model"]')
    const fallbackModel = controls.locator('[data-action="composer-fallback-model"]')
    const primaryVariant = controls.getByRole("button", { name: "Choose model variant", exact: true })
    const fallbackVariant = controls.getByRole("button", { name: "Choose fallback model variant", exact: true })

    // FR-001/FR-002: exactly four controls, and the two variant controls resolve under distinct names so a locator
    // never gets both of them (FR-034's naming rule).
    for (const control of [primaryModel, fallbackModel, primaryVariant, fallbackVariant]) {
      await expect(control).toHaveCount(1)
    }

    await expect(controls.getByRole("button", { name: "Choose model variant" })).toHaveCount(1)
    await expect(controls.getByRole("button", { name: "Choose fallback model variant" })).toHaveCount(1)

    // FR-004/FR-015: no swap and no clear affordance exists anywhere, so nothing else can promote a model.
    await expect(component.locator('[data-action="composer-fallback-swap"]')).toHaveCount(0)
    await expect(component.locator('[data-action="composer-fallback-clear"]')).toHaveCount(0)

    for (const direction of ["ltr", "rtl"] as const) {
      await component.evaluate((element, value) => element.setAttribute("dir", value), direction)

      const boxes = await Promise.all(
        [primaryModel, primaryVariant, fallbackModel, fallbackVariant].map((control) => control.boundingBox()),
      )

      const [model, variant, pairModel, pairVariant] = boxes

      if (!model || !variant || !pairModel || !pairVariant) throw new Error("Missing a control in the row")

      // One row, so all four share a vertical center (FR-019).
      const centers = [model, variant, pairModel, pairVariant].map((box) => box.y + box.height / 2)
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(2)

      const [modelLeft, variantLeft, pairLeft, pairVariantLeft] = [model.x, variant.x, pairModel.x, pairVariant.x]
      // Each variant sits beside the model it belongs to, in both directions (FR-001/FR-002 adjacency), with nothing
      // overlapping: in that direction's own inline axis each control starts at or past the previous control's end, and
      // all four stay inside the row they scroll in (nothing clipped).
      const row = await controls.boundingBox()

      if (!row) throw new Error("Missing the control row")

      for (const [from, to] of [
        [model, variant],
        [variant, pairModel],
        [pairModel, pairVariant],
      ]) {
        const ahead = direction === "ltr" ? to.x - (from.x + from.width) : from.x - (to.x + to.width)

        expect(ahead, `${direction}: controls overlap`).toBeGreaterThanOrEqual(0)
      }

      if (direction === "ltr") {
        expect(modelLeft).toBeGreaterThanOrEqual(row.x)
        expect(pairVariant.x + pairVariant.width).toBeLessThanOrEqual(row.x + row.width + 1)
      } else {
        expect(pairVariantLeft).toBeGreaterThanOrEqual(row.x)
        expect(model.x + model.width).toBeLessThanOrEqual(row.x + row.width + 1)
      }

      if (direction === "ltr") {
        expect(modelLeft).toBeLessThan(variantLeft)
        expect(variantLeft).toBeLessThan(pairLeft)
        expect(pairLeft).toBeLessThan(pairVariantLeft)
      } else {
        expect(modelLeft).toBeGreaterThan(variantLeft)
        expect(variantLeft).toBeGreaterThan(pairLeft)
        expect(pairLeft).toBeGreaterThan(pairVariantLeft)
      }
    }

    // FR-032's quiet-at-rest parity: the `composer-variant-default` class parks a `default` entry per control
    // (`composer/editor/editor.css`), so the row never highlights one variant control while its partner sits plain. Both
    // slots show a named variant in this scenario, so neither carries it yet.
    await expect(primaryVariant).not.toHaveClass(/composer-variant-default/)
    await expect(fallbackVariant).not.toHaveClass(/composer-variant-default/)

    // Parking is read per control, not shared by the row: choosing `default` for this composer's model marks only that
    // control, and the fallback's own variant control stays plain until the fallback itself parks `default`.
    await primaryVariant.click()
    await page.getByRole("menuitemradio", { name: "default", exact: true }).click()
    await expect(primaryVariant).toHaveClass(/composer-variant-default/)
    await expect(fallbackVariant).not.toHaveClass(/composer-variant-default/)

    // FR-003's asymmetry: a variant control exists only where its own model offers a choice. The same scenario without
    // a variant-bearing fallback shows the model's own variant control and no fallback variant control, so a pair half
    // with one variant never presents a control that would write a variant nobody can choose (the production gate is
    // `control.options().length > 1` in `composer/editor/editor.tsx`).
    const plain = await mount("opencode-composer-flow--model-and-variant")
    const plainControls = plain.locator('[data-slot="composer-controls"]')
    await expect(plainControls.getByRole("button", { name: "Choose model variant", exact: true })).toHaveCount(1)
    await expect(plainControls.getByRole("button", { name: "Choose fallback model variant", exact: true })).toHaveCount(
      0,
    )
    await expect(plainControls.locator('[data-action="composer-model"]')).toHaveCount(1)
    await expect(plainControls.locator('[data-action="composer-fallback-model"]')).toHaveCount(1)
  },
)

// FR-022 read with FR-001/FR-003 at this boundary: the four controls receive keyboard focus in the order the row
// carries them in the document, and `dir=rtl` mirrors the row's inline axis without mirroring the Tab order. The
// per-control picker handoff is the case below, where each control is the only picker on its page.
test("reaches the four controls by keyboard in row order, in both directions", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--model-and-variant", { args: { fallbackVariant: true } })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  const controls = component.locator('[data-slot="composer-controls"]')
  const input = component.getByRole("textbox", { name: "Prompt", exact: true })

  const row = [
    controls.locator('[data-action="composer-model"]'),
    controls.getByRole("button", { name: "Choose model variant", exact: true }),
    controls.locator('[data-action="composer-fallback-model"]'),
    controls.getByRole("button", { name: "Choose fallback model variant", exact: true }),
  ]

  const keys = ["composer-model", "Choose model variant", "composer-fallback-model", "Choose fallback model variant"]

  // Tab order equals document order, so no CSS `order:` or absolute positioning can quietly mirror the row while
  // leaving the keys in the old sequence.
  for (let index = 0; index < row.length - 1; index++) {
    const next = await row[index + 1]!.elementHandle()

    if (!next) throw new Error(`Missing control ${index + 1} in the row`)

    const following = await row[index]!.evaluate(
      (node, nextNode) => (node.compareDocumentPosition(nextNode) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      next,
    )

    expect(following, `DOM order: control ${index} must precede control ${index + 1}`).toBe(true)
  }

  // The visual row mirrors with `dir`; the keyboard sequence above does not, which is the half an `order:`-based
  // direction hack would get wrong.
  for (const direction of ["ltr", "rtl"] as const) {
    await component.evaluate((element, value) => element.setAttribute("dir", value), direction)

    // Walking the row with Tab, filtered to the row's own controls, gives exactly the required sequence.
    await input.click()
    const walked: string[] = []

    for (let presses = 0; presses < 12 && walked.length < keys.length; presses++) {
      await page.keyboard.press("Tab")
      const focused = await page.evaluate(focusedControl)

      if (keys.includes(focused)) walked.push(focused)
    }

    expect(walked, `${direction}: Tab order through the row`).toEqual(keys)

    const boxes = await Promise.all(row.map((control) => control.boundingBox()))

    if (boxes.some((box) => !box)) throw new Error(`Missing a control box in ${direction}`)
    const starts = boxes.map((box) => box!.x)
    const ordered = [...starts].sort((a, b) => (direction === "ltr" ? a - b : b - a))
    expect(starts, `${direction}: visual order of the row`).toEqual(ordered)
  }
})

// FR-022's focus handoff, one control per case: a picker the keyboard opened closes back onto that control, keyboard
// ring included, so the added fourth control adds no new focus trap. Each case mounts its own composer because the
// shared dialog stack deliberately chains the focus origin when a second picker opens inside the previous one's
// exit window (`focus: replace && first ? first.focus : event.focus` at `packages/ui/src/context/dialog-machine.ts:176`,
// which predates this feature): a second dismissal in the same page would measure that chain, not this control's
// handoff. That chain is recorded as a limitation of this slice rather than asserted here as wanted behavior.
test("returns focus to the control that opened its picker, for each of the four controls", async ({ mount, page }) => {
  const modelControls = [
    ["composer-model", '[data-action="composer-model"]'],
    ["composer-fallback-model", '[data-action="composer-fallback-model"]'],
  ] as const

  for (const [key, selector] of modelControls) {
    const component = await mount("opencode-composer-flow--model-and-variant", { args: { fallbackVariant: true } })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const control = controls.locator(selector)

    await reachByTab(page, input, key)
    await page.keyboard.press("Enter")

    const dialog = page.getByRole("dialog", { name: "Select model", exact: true })
    await expect(dialog).toBeVisible()
    const search = dialog.getByRole("combobox", { name: "Search models", exact: true })
    // The dialog takes its search focus a task after opening, so the dismissal key goes to the control holding focus
    // there, which is what a user pressing Escape in the open picker does.
    await expect(search).toBeFocused()
    await search.press("Escape")
    await expect(dialog).toBeHidden()
    await expect(control).toBeFocused()
    await expect(control).toHaveCSS("outline-style", "solid")
  }

  const variantControls = ["Choose model variant", "Choose fallback model variant"] as const

  for (const key of variantControls) {
    const component = await mount("opencode-composer-flow--model-and-variant", { args: { fallbackVariant: true } })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const control = controls.getByRole("button", { name: key, exact: true })

    await reachByTab(page, input, key)
    await expect(control).toHaveAttribute("aria-expanded", "false")
    await page.keyboard.press("Enter")
    await expect(control).toHaveAttribute("aria-expanded", "true")
    // One menu is open, and it is this control's own: its distinct accessible name is what addresses it, and the
    // option list belongs to the model beside it (FR-003/FR-002).
    await expect(page.getByRole("menu")).toHaveCount(1)
    await expect(page.getByRole("menuitemradio", { name: "high", exact: true })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(control).toHaveAttribute("aria-expanded", "false")
    await expect(control).toBeFocused()
    await expect(control).toHaveCSS("outline-style", "solid")
  }
})

// FR-003 read with FR-022: parking a variant control on its `default` entry makes it visually quiet, and that quiet
// style (`composer-variant-default` in `composer/editor/editor.css`) is per control and never leaves the keyboard
// path: opacity and `pointer-events` are what change, not focusability.
test(
  "keeps both default variant controls in the keyboard path while they are quiet at rest",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--model-and-variant", { args: { fallbackVariant: true } })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const primaryVariant = controls.getByRole("button", { name: "Choose model variant", exact: true })
    const fallbackChip = controls.locator('[data-action="composer-fallback-model"]')
    const fallbackVariant = controls.getByRole("button", { name: "Choose fallback model variant", exact: true })

    // Park both slots on `default`, then leave the composer unhovered with focus in the draft: neither control shows.
    for (const control of [primaryVariant, fallbackVariant]) {
      await control.click()
      await page.getByRole("menuitemradio", { name: "default", exact: true }).click()
    }

    await input.click()
    await page.mouse.move(0, 0)

    for (const control of [primaryVariant, fallbackVariant]) {
      await expect(control).toHaveClass(/composer-variant-default/)
      await expect(control).toHaveCSS("opacity", "0")
      await expect(control).toHaveCSS("pointer-events", "none")
    }

    // Neither quiet control is out of the tab order: Tab reaches the primary one, focus alone brings it back to
    // full opacity, and it opens its menu from the keyboard.
    await reachByTab(page, input, "Choose model variant")
    await expect(primaryVariant).toHaveCSS("opacity", "1")
    await page.keyboard.press("Enter")
    await expect(page.getByRole("menuitemradio", { name: "default", exact: true })).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(primaryVariant).toBeFocused()

    // Two more Tab steps cross the fallback chip and land on the fallback slot's own variant control. Traversing the
    // row by key opens no picker on the way: the chip only answers the keyboard once it is the control being opened.
    await page.keyboard.press("Tab")
    await expect(fallbackChip).toBeFocused()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await page.keyboard.press("Tab")
    await expect(fallbackVariant).toBeFocused()
    await expect(fallbackVariant).toHaveClass(/composer-variant-default/)
    await expect(fallbackVariant).toHaveCSS("opacity", "1")
    await page.keyboard.press("Enter")
    await expect(fallbackVariant).toHaveAttribute("aria-expanded", "true")
    await page.keyboard.press("Escape")
    await expect(fallbackVariant).toBeFocused()
    await expect(fallbackVariant).toHaveCSS("opacity", "1")
  },
)

// FR-023/SC-011 at this boundary: the fourth control steals no control height, a long model label clips inside its
// own chip instead of pushing the row's controls apart, and where the row cannot fit it stays scrollable and brings
// the control the keyboard reaches into view (`onFocusIn` in `composer/editor/editor.tsx`).
test(
  "keeps the four controls 28px and their long labels clipped at ordinary and compact widths",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--model-and-variant", {
      args: { fallbackVariant: true, longLabels: true },
    })

    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const primaryModel = controls.locator('[data-action="composer-model"]')
    const primaryVariant = controls.getByRole("button", { name: "Choose model variant", exact: true })
    const fallbackModel = controls.locator('[data-action="composer-fallback-model"]')
    const fallbackVariant = controls.getByRole("button", { name: "Choose fallback model variant", exact: true })
    const row = [primaryModel, primaryVariant, fallbackModel, fallbackVariant]

    for (const width of [1280, 390] as const) {
      await page.setViewportSize({ width, height: 720 })

      // The shared control height survives at both widths, for all four controls.
      for (const control of row) await expect(control).toHaveCSS("height", "28px")

      // The established chip caps hold, so a long name is clipped inside the control: `max-w-[170px]` for the fallback
      // chip at every width, and `max-w-[60cqw]` for the primary chip once the row is compact.
      const primaryBox = await primaryModel.boundingBox()
      const fallbackBox = await fallbackModel.boundingBox()

      if (!primaryBox || !fallbackBox) throw new Error(`Missing a chip box at ${width}`)
      expect(fallbackBox.width, `${width}: the fallback chip cap`).toBeLessThanOrEqual(171)
      expect(primaryBox.width, `${width}: the primary chip cap`).toBeLessThanOrEqual(width * 0.6 + 1)
      expect(
        await fallbackModel.locator("bdi").evaluate((element) => element.scrollWidth > element.clientWidth),
        `${width}: the fallback label must clip inside the chip`,
      ).toBe(true)

      if (width < 768) {
        expect(
          await primaryModel.locator("bdi").evaluate((element) => element.scrollWidth > element.clientWidth),
          `${width}: the primary label must clip inside the chip`,
        ).toBe(true)
      }

      // Long labels change nothing about the logical order: in this LTR row each control still starts at or past the
      // previous control's end, in the same sequence.
      const boxes = await Promise.all(row.map((control) => control.boundingBox()))

      if (boxes.some((box) => !box)) throw new Error(`Missing a control box at ${width}`)

      for (let index = 0; index < row.length - 1; index++) {
        const from = boxes[index]!
        const to = boxes[index + 1]!
        expect(
          to.x - (from.x + from.width),
          `${width}: controls ${index} and ${index + 1} overlap`,
        ).toBeGreaterThanOrEqual(0)
      }

      // The row overflows and is scrollable, rather than shrinking controls or wrapping them into a second row (the
      // one-row and endpoint arithmetic contract stays owned by the toolbar-overflow story above).
      const overflow = await controls.evaluate((element) => element.scrollWidth - element.clientWidth)
      expect(overflow, `${width}: the row must overflow, not squeeze`).toBeGreaterThan(0)
    }

    // Reaching the control parked past the inline end with the keyboard scrolls it whole into the row's viewport, ring
    // included: no control can be focused while sitting under the edge.
    await reachByTab(page, input, "Choose fallback model variant")
    await expect(fallbackVariant).toBeFocused()
    const revealed = await fallbackVariant.boundingBox()
    const viewport = await controls.boundingBox()

    if (!revealed || !viewport) throw new Error("Missing the focused control or the row viewport")
    expect(revealed.x, "the focused control must not sit under the start edge").toBeGreaterThanOrEqual(viewport.x - 0.5)
    expect(revealed.x + revealed.width, "the focused control must not sit under the end edge").toBeLessThanOrEqual(
      viewport.x + viewport.width + 0.5,
    )
  },
)

// FR-029/FR-030/FR-020: the chip states what recovery would use, or why it would not, without opening a picker, and
// a fallback the workspace catalog cannot name keeps the picker's existing unavailable affordance instead of going
// blank. One table, one state per case, since the copy differs per state.
for (const [state, text, described] of [
  ["model", "Claude Sonnet 4", false],
  ["off", "None", false],
  ["inactive", "Same model", true],
  ["unavailable", "legacy-model (unavailable)", false],
] as const) {
  test(`states the fallback chip as ${state}`, async ({ mount }) => {
    const component = await mount("opencode-composer-flow--model-and-variant", {
      args: { fallbackState: state },
    })

    const chip = component.locator('[data-action="composer-fallback-model"]')
    await expect(chip).toHaveText(text)

    // The two-word label is never the only carrier of its meaning: an inactive fallback also says why.
    if (described)
      await expect(chip).toHaveAttribute("aria-description", "Fallback inactive: it would repeat the primary model")
    else await expect(chip).not.toHaveAttribute("aria-description", /.*/)
  })
}

// FR-024/FR-033 read with FR-016/FR-034: the model sitting in the other slot is offered as an ordinary row even though
// this composer's user hid it, its flyout names the variant this dialog's own slot records for THAT model, and the
// keyboard path reaches the same row a pointer click would.
test(
  "offers the other slot's hidden model as a row with its own flyout and keyboard path",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--model-and-variant", {
      args: { fallbackHidden: true },
    })

    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const controls = component.locator('[data-slot="composer-controls"]')
    const primary = controls.locator('[data-action="composer-model"]')
    const fallbackChip = controls.locator('[data-action="composer-fallback-model"]')
    // The chip states the pair's other half by name, hidden or not (FR-029).
    await expect(fallbackChip).toHaveText("Hidden Model")

    await primary.click()
    const dialog = page.getByRole("dialog", { name: "Select model" })
    await expect(dialog).toBeVisible()

    // This scenario hides that model in the catalog (`visible()` says no), so a row for it exists only because the pair
    // offered it (FR-024). The composer's own model is still listed as usual.
    const offered = dialog.locator('[data-option-key="anthropic:hidden-model"]')
    await expect(offered).toBeVisible()
    await expect(dialog.locator('[data-option-key="anthropic:claude-sonnet-4"]')).toBeVisible()

    // Hovering that row opens its flyout, and the check mark is the variant recorded for the model under the row (`high`),
    // not the one this composer's own model wears (`balanced`): naming a variant is per model, which is what the pair
    // rule carries when this row is clicked (FR-034 read with FR-036).
    await offered.hover()
    const flyout = dialog.locator('[data-slot="model-dialog-flyout"]')
    await expect(flyout).toBeVisible()
    await expect(flyout.getByRole("menuitemradio", { name: "high", exact: true })).toHaveAttribute(
      "aria-checked",
      "true",
    )
    await expect(flyout.getByRole("menuitemradio", { name: "balanced", exact: true })).toHaveAttribute(
      "aria-checked",
      "false",
    )

    // Keyboard parity: the search box's arrows move the marker there themselves (they wrap, per
    // `packages/ui/src/forms/search-list/search-list.tsx:54`), so stepping off the hovered row and back onto it proves the
    // marker travelled by key, and Enter selects the row under it.
    const search = dialog.getByRole("combobox", { name: "Search models", exact: true })
    await search.click()
    await search.press("ArrowUp")
    await expect(dialog.locator('[data-option-key="anthropic:claude-sonnet-4"]')).toHaveAttribute("data-active", "")
    await expect(dialog.locator('[data-option-key="anthropic:hidden-model"]')).not.toHaveAttribute("data-active", "")
    await search.press("ArrowDown")
    await expect(dialog.locator('[data-option-key="anthropic:hidden-model"]')).toHaveAttribute("data-active", "")
    await search.press("Enter")
    await expect(component.getByRole("status")).toHaveText("Selected hidden-model")
    // The selection closes the dialog, exactly as a row click does, so the list a user sees afterwards is read from a
    // picker reopened on the pair: the composer's own model is still listed and the other slot's model is still offered,
    // which is FR-033's "the ordinary list is what it was" at this boundary.
    await expect(dialog).toBeHidden()
    await primary.click()
    const reopened = page.getByRole("dialog", { name: "Select model" })
    await expect(reopened).toBeVisible()
    await expect(reopened.locator('[data-option-key="anthropic:claude-sonnet-4"]')).toBeVisible()
    await expect(reopened.locator('[data-option-key="anthropic:hidden-model"]')).toBeVisible()
  },
)

// FR-024/FR-033 read with FR-036/FR-037: the hidden opposite-slot model can be a speed sibling, which the ordinary
// list deliberately omits. Only the include lookup resolves it through the owner's find, and the flyout previews the
// variant the same row selection carries.
test("offers the other slot's unlisted speed sibling as a row with its pair variant", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--model-and-variant", {
    args: { fallbackHiddenSpeed: true },
  })

  await page.evaluate(() => document.fonts.ready.then(() => undefined))

  const controls = component.locator('[data-slot="composer-controls"]')
  const primary = controls.locator('[data-action="composer-model"]')
  const fallbackChip = controls.locator('[data-action="composer-fallback-model"]')
  await expect(fallbackChip).toHaveText("Hidden Model Fast")

  await primary.click()
  const dialog = page.getByRole("dialog", { name: "Select model" })
  await expect(dialog).toBeVisible()

  // The ordinary list omits speed siblings; the row exists because the pair included the other slot's identity and
  // the owner resolved it through find.
  const offered = dialog.locator('[data-option-key="anthropic:hidden-model-fast"]')
  await expect(offered).toHaveCount(1)
  await expect(offered).toBeVisible()
  await expect(dialog.locator('[data-option-key="anthropic:claude-sonnet-4"]')).toBeVisible()

  // The flyout reads the pair rule's preview for that identity, not the variant this composer's own model wears.
  await offered.hover()
  const flyout = dialog.locator('[data-slot="model-dialog-flyout"]')
  await expect(flyout).toBeVisible()
  await expect(flyout.getByRole("menuitemradio", { name: "high", exact: true })).toHaveAttribute("aria-checked", "true")
  await expect(flyout.getByRole("menuitemradio", { name: "balanced", exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  )

  // Selecting the real row goes through the picker's own controller and closes the dialog with the chosen identity.
  const search = dialog.getByRole("combobox", { name: "Search models", exact: true })
  await search.click()
  await search.press("ArrowUp")
  await expect(dialog.locator('[data-option-key="anthropic:claude-sonnet-4"]')).toHaveAttribute("data-active", "")
  await expect(offered).not.toHaveAttribute("data-active", "")
  await search.press("ArrowDown")
  await expect(offered).toHaveAttribute("data-active", "")
  await search.press("Enter")
  await expect(component.getByRole("status")).toHaveText("Selected hidden-model-fast")
  await expect(dialog).toBeHidden()
})

test(
  "renders one composer live slot only for an applicable attempt and keeps the toolbar stable",
  async ({ mount, page }) => {
    const component = await mount("opencode-composer-flow--telemetry-lifecycle", {
      args: { alternate: "queue", longLabels: true, working: true },
    })

    const composer = component.locator('[data-component="composer"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const controls = component.locator('[data-slot="composer-controls"]')
    const actions = component.locator('[data-slot="composer-actions"]')
    const slot = telemetrySlot(component)
    const submit = component.locator('[data-action="composer-submit"]')
    const alternate = component.locator('[data-action="composer-alternate-delivery"]')
    const attach = component.locator('[data-action="composer-attach"]')
    const model = component.locator('[data-action="composer-model"]')
    const fallback = component.locator('[data-action="composer-fallback-model"]')
    const variant = component.getByRole("button", { name: "Choose model variant", exact: true })
    const chooseStep = (step: string) => storyTelemetryStep(component).selectOption(step)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))

    const labels = async () => ({
      model: await model.textContent(),
      fallback: await fallback.textContent(),
      variant: await variant.textContent(),
    })

    await chooseStep("none")
    await expect(slot).toHaveCount(0)
    await expect(actions).toBeVisible()
    await expect(controls).toBeVisible()
    await expect(submit).toBeVisible()
    await expect(alternate).toBeVisible()
    await expect(attach).toBeVisible()
    await expect(model).toBeVisible()
    await expect(fallback).toBeVisible()
    await expect(variant).toBeVisible()
    const idleControls = await controls.boundingBox()
    const idleActions = await actions.boundingBox()
    const idleComposer = await composer.boundingBox()
    const idleSubmit = await submit.boundingBox()
    const idleLabels = await labels()

    if (!idleControls || !idleActions || !idleComposer || !idleSubmit) throw new Error("Missing idle geometry")

    await chooseStep("prefill-37")
    await expect(slot).toHaveCount(1)
    await expect(slot).toHaveText("context 37%")
    await expect(slot.locator('[dir="ltr"]')).toHaveText("context 37%")
    await expect(slot).toHaveCSS("white-space", "nowrap")
    await expect(slot).toHaveCSS("font-variant-numeric", "tabular-nums")
    expect(await slot.evaluate((element) => element.tabIndex)).toBe(-1)
    expect(await slot.evaluate((element) => element.closest('[data-slot="composer-actions"]') !== null)).toBe(true)
    expect(
      await slot.evaluate((element) =>
        Boolean(element.nextElementSibling?.querySelector('[data-action="composer-submit"]')),
      ),
    ).toBe(true)
    expect(await slot.evaluate((element) => element.closest('[data-slot="composer-controls"]') === null)).toBe(true)
    const firstControls = await controls.boundingBox()
    const firstActions = await actions.boundingBox()

    if (!firstControls || !firstActions) throw new Error("Missing prefill geometry")
    expect(firstControls.width).toBeLessThan(idleControls.width)
    expect(firstActions.width).toBeGreaterThan(idleActions.width)
    sameBox(await submit.boundingBox(), idleSubmit)
    expect((await composer.boundingBox())!.height).toBeCloseTo(idleComposer.height, 1)
    expect((await actions.boundingBox())!.height).toBeCloseTo(idleActions.height, 1)
    expect(await labels()).toEqual(idleLabels)
    expect(await composer.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)

    const widths: number[] = []
    const slotWidths = new Map<string, number>()
    const controlsWidths = new Map<string, number>()
    const liveSlot = await slot.elementHandle()
    const liveEditor = await input.elementHandle()

    if (!liveSlot || !liveEditor) throw new Error("Missing live handles")

    for (const [step, text] of [
      ["prefill-37", "context 37%"],
      ["prefill-100", "context 100%"],
      ["estimate", "~46.9 tok/s"],
      ["native", "46.9 tok/s"],
      ["large", "~1,234.6 tok/s"],
    ] as const) {
      await chooseStep(step)
      await expect(slot).toHaveText(text)
      const box = await slot.boundingBox()
      const controlsBox = await controls.boundingBox()

      if (!box || !controlsBox) throw new Error(`Missing geometry for ${step}`)
      widths.push(box.width)
      slotWidths.set(step, box.width)
      controlsWidths.set(step, controlsBox.width)
      expect(box.width).toBeCloseTo(92, 1)
      expect(await liveSlot.evaluate((element) => element.isConnected)).toBe(true)
      expect(await liveEditor.evaluate((element) => element.isConnected)).toBe(true)
      sameBox(await submit.boundingBox(), idleSubmit)
    }

    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1)
    expect(slotWidths.get("estimate")).toBeCloseTo(slotWidths.get("native")!, 1)
    expect(slotWidths.get("large")).toBeCloseTo(slotWidths.get("native")!, 1)
    expect(controlsWidths.get("estimate")).toBeCloseTo(controlsWidths.get("native")!, 1)
    expect(controlsWidths.get("large")).toBeCloseTo(controlsWidths.get("native")!, 1)

    await controls.evaluate((element) => {
      element.scrollLeft = 40
    })
    const groupedScroll = await controls.evaluate((element) => element.scrollLeft)

    expect(groupedScroll).toBeGreaterThan(0)
    await setStoryTelemetryStep(component, "large")
    await expect(slot).toHaveText("~1,234.6 tok/s")
    await expect.poll(() => controls.evaluate((element) => element.scrollLeft)).toBe(groupedScroll)
    await setStoryTelemetryStep(component, "native")
    await expect(slot).toHaveText("46.9 tok/s")
    await expect.poll(() => controls.evaluate((element) => element.scrollLeft)).toBe(groupedScroll)
    expect(await liveSlot.evaluate((element) => element.isConnected)).toBe(true)
    sameBox(await submit.boundingBox(), idleSubmit)

    for (const [step, text] of [
      ["native-47-5", "47.5 tok/s"],
      ["native-48-0", "48.0 tok/s"],
      ["native-51-2", "51.2 tok/s"],
    ] as const) {
      await setStoryTelemetryStep(component, step)
      await expect(slot).toHaveText(text)
      expect(await slot.evaluate((element) => element.closest('[data-slot="composer-actions"]') !== null)).toBe(true)
      sameBox(await submit.boundingBox(), idleSubmit)
    }

    await chooseStep("output-gap")
    await expect(slot).toHaveCount(0)
    await expect(submit).toBeVisible()

    await chooseStep("native")
    await expect(slot).toHaveText("46.9 tok/s")
    const slotHandle = await slot.elementHandle()
    const editorHandle = await input.elementHandle()

    if (!slotHandle || !editorHandle) throw new Error("Missing live handles")
    const steadySubmit = await submit.boundingBox()
    const steadySlot = await slot.boundingBox()

    await setStoryTelemetryStep(component, "native-unchanged")
    await expect(slot).toHaveText("46.9 tok/s")
    expect(await slotHandle.evaluate((element) => element.isConnected)).toBe(true)
    expect(await editorHandle.evaluate((element) => element.isConnected)).toBe(true)
    sameBox(await submit.boundingBox(), steadySubmit)
    sameBox(await slot.boundingBox(), steadySlot)

    for (const step of ["native-47-5", "native-48-0", "native-51-2", "native-47-5", "native-48-0", "native-51-2"]) {
      await setStoryTelemetryStep(component, step)
      await expect(slot).toHaveCount(1)
    }

    expect(await slotHandle.evaluate((element) => element.isConnected)).toBe(true)
    expect(await editorHandle.evaluate((element) => element.isConnected)).toBe(true)
    sameBox(await submit.boundingBox(), steadySubmit)

    await input.click()
    await expect(input).toBeFocused()
    await setStoryTelemetryStep(component, "native-47-5")
    await expect(input).toBeFocused()
    await model.focus()
    await expect(model).toBeFocused()
    await setStoryTelemetryStep(component, "native-48-0")
    await expect(model).toBeFocused()

    await controls.evaluate((element) => {
      element.scrollLeft = 24
    })
    const scrollBefore = await controls.evaluate((element) => element.scrollLeft)
    await setStoryTelemetryStep(component, "native-51-2")
    await expect.poll(() => controls.evaluate((element) => element.scrollLeft)).toBe(scrollBefore)
    await expect(model).toBeVisible()

    await chooseStep("stream-ended")
    await expect(slot).toHaveCount(0)
    expect(await slotHandle.evaluate((element) => element.isConnected)).toBe(false)
    expect(await editorHandle.evaluate((element) => element.isConnected)).toBe(true)
    await expect.poll(async () => (await controls.boundingBox())!.width).toBeCloseTo(idleControls.width, 0)
    expect((await composer.boundingBox())!.height).toBeCloseTo(idleComposer.height, 1)
    expect((await actions.boundingBox())!.height).toBeCloseTo(idleActions.height, 1)
    expect((await submit.boundingBox())!.x).toBeCloseTo(idleSubmit.x, 1)

    await chooseStep("complete")
    await expect(slot).toHaveCount(0)
    await expect(submit).toBeVisible()
    expect((await composer.boundingBox())!.height).toBeCloseTo(idleComposer.height, 1)
  },
)

test("reaches and operates all four model controls at a 372px RTL composer", async ({ mount, page }) => {
  await page.setViewportSize({ width: 452, height: 720 })

  const boxes = new Map<string, { target: { x: number; width: number }; viewport: { x: number; width: number } }>()

  for (const key of controlKeys) {
    const component = await mount("opencode-composer-flow--telemetry-lifecycle", {
      args: { alternate: "queue", longLabels: true, working: true, step: "large", fallbackVariant: true },
      globals: { direction: "rtl" },
    })

    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const composer = component.locator('[data-component="composer"]')
    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const control = controlFor(component, key)
    const composerBox = await composer.boundingBox()
    const controlsBox = await controls.boundingBox()

    if (!composerBox || !controlsBox) throw new Error(`Missing ${key} 372px geometry`)
    expect(composerBox.width).toBeCloseTo(372, 0)
    expect(controlsBox.width).toBeGreaterThan(0)
    await expect(controls).toHaveCSS("overflow-x", "auto")
    await expect
      .poll(() => controls.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeGreaterThan(0)
    expect(await composer.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)

    if (key === controlKeys[0]) {
      const slot = telemetrySlot(component)
      await expect(slot).toHaveCount(1)
      await expect(slot).toHaveText("~1,234.6 tok/s")
      expect((await slot.boundingBox())!.width).toBeCloseTo(92, 1)
      expect(
        await slot.evaluate((element) =>
          Boolean(element.nextElementSibling?.querySelector('[data-action="composer-submit"]')),
        ),
      ).toBe(true)
      await expect(component.locator('[data-action="composer-submit"]')).toBeVisible()
      await expect(component.locator('[data-action="composer-alternate-delivery"]')).toBeVisible()
      await expect(component.locator('[data-action="composer-attach"]')).toBeVisible()
    }

    await reachByTab(page, input, key)
    await expect(control).toBeFocused()
    const target = await control.boundingBox()
    const viewport = await controls.boundingBox()

    if (!target || !viewport) throw new Error(`Missing ${key} focus geometry`)
    expect(visibleControlWidth(target, viewport)).toBeGreaterThan(0)
    boxes.set(key, { target, viewport })
    await operateFocusedControl(page, control)
  }

  const fallbackVariant = boxes.get("Choose fallback model variant")

  if (!fallbackVariant) throw new Error("Missing fallback variant geometry")
  expect(fallbackVariant.target.x).toBeGreaterThanOrEqual(fallbackVariant.viewport.x - 0.5)
  expect(fallbackVariant.target.x + fallbackVariant.target.width).toBeLessThanOrEqual(
    fallbackVariant.viewport.x + fallbackVariant.viewport.width + 0.5,
  )
})

test(
  "reaches and operates all four model controls at a 292px composer without alternate delivery",
  async ({ mount, page }) => {
    await page.setViewportSize({ width: 372, height: 720 })

    const boxes = new Map<string, { target: { x: number; width: number }; viewport: { x: number; width: number } }>()

    for (const key of controlKeys) {
      const component = await mount("opencode-composer-flow--telemetry-lifecycle", {
        args: { alternate: "none", longLabels: false, working: true, step: "large", fallbackVariant: true },
      })

      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      const composer = component.locator('[data-component="composer"]')
      const controls = component.locator('[data-slot="composer-controls"]')
      const input = component.getByRole("textbox", { name: "Prompt", exact: true })
      const control = controlFor(component, key)
      const composerBox = await composer.boundingBox()
      const controlsBox = await controls.boundingBox()

      if (!composerBox || !controlsBox) throw new Error(`Missing ${key} 292px geometry`)
      expect(composerBox.width).toBeCloseTo(292, 0)
      expect(controlsBox.width).toBeGreaterThan(0)
      await expect(controls).toHaveCSS("overflow-x", "auto")
      await expect
        .poll(() => controls.evaluate((element) => element.scrollWidth - element.clientWidth))
        .toBeGreaterThan(0)
      expect(await composer.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)

      if (key === controlKeys[0]) {
        const slot = telemetrySlot(component)
        await expect(slot).toHaveCount(1)
        await expect(slot).toHaveText("~1,234.6 tok/s")
        expect((await slot.boundingBox())!.width).toBeCloseTo(92, 1)
        await expect(component.locator('[data-action="composer-submit"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-attach"]')).toBeVisible()
      }

      await reachByTab(page, input, key)
      await expect(control).toBeFocused()
      const target = await control.boundingBox()
      const viewport = await controls.boundingBox()

      if (!target || !viewport) throw new Error(`Missing ${key} focus geometry`)
      expect(visibleControlWidth(target, viewport)).toBeGreaterThan(0)
      boxes.set(key, { target, viewport })
      await operateFocusedControl(page, control)
    }

    for (const key of ["Choose model variant", "Choose fallback model variant"] as const) {
      const box = boxes.get(key)

      if (!box) throw new Error(`Missing ${key} geometry`)
      expect(box.target.x).toBeGreaterThanOrEqual(box.viewport.x - 0.5)
      expect(box.target.x + box.target.width).toBeLessThanOrEqual(box.viewport.x + box.viewport.width + 0.5)
    }
  },
)

test("documents and operates the 280px composer stress case", async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 720 })

  for (const key of controlKeys) {
    const component = await mount("opencode-composer-flow--telemetry-lifecycle", {
      args: { alternate: "queue", longLabels: true, working: true, step: "large", fallbackVariant: true },
      globals: { direction: "rtl" },
    })

    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const composer = component.locator('[data-component="composer"]')
    const controls = component.locator('[data-slot="composer-controls"]')
    const input = component.getByRole("textbox", { name: "Prompt", exact: true })
    const control = controlFor(component, key)
    const composerBox = await composer.boundingBox()
    const controlsBox = await controls.boundingBox()

    if (!composerBox || !controlsBox) throw new Error(`Missing ${key} 280px geometry`)
    expect(composerBox.width).toBeCloseTo(280, 0)
    expect(controlsBox.width).toBeGreaterThan(30)
    expect(controlsBox.width).toBeLessThan(35)
    await expect(controls).toHaveCSS("overflow-x", "auto")
    await expect
      .poll(() => controls.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeGreaterThan(0)
    expect(await composer.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)

    if (key === controlKeys[0]) {
      const slot = telemetrySlot(component)
      const actions = component.locator('[data-slot="composer-actions"]')
      await expect(slot).toHaveCount(1)
      await expect(slot).toHaveText("~1,234.6 tok/s")
      await expect(slot).toHaveCSS("white-space", "nowrap")
      expect(
        await slot.evaluate((element) => {
          const range = document.createRange()
          range.selectNodeContents(element)

          return range.getBoundingClientRect().width <= element.getBoundingClientRect().width + 1
        }),
      ).toBe(true)
      expect(
        await slot.evaluate((element) =>
          Boolean(element.nextElementSibling?.querySelector('[data-action="composer-submit"]')),
        ),
      ).toBe(true)
      expect(await slot.evaluate((element) => element.closest('[data-slot="composer-actions"]') !== null)).toBe(true)
      await expect(component.locator('[data-action="composer-submit"]')).toBeVisible()
      await expect(component.locator('[data-action="composer-alternate-delivery"]')).toBeVisible()
      await expect(component.locator('[data-action="composer-attach"]')).toBeVisible()
      const slotBox = await slot.boundingBox()
      const actionBox = await actions.boundingBox()

      if (!slotBox || !actionBox) throw new Error("Missing narrow slot geometry")
      expect(slotBox.x).toBeGreaterThanOrEqual(actionBox.x - 1)
      expect(slotBox.x + slotBox.width).toBeLessThanOrEqual(actionBox.x + actionBox.width + 1)
      expect(slotBox.y + slotBox.height).toBeLessThanOrEqual(composerBox.y + composerBox.height + 1)
    }

    await reachByTab(page, input, key)
    await expect(control).toBeFocused()
    const target = await control.boundingBox()
    const viewport = await controls.boundingBox()

    if (!target || !viewport) throw new Error(`Missing ${key} focus geometry`)
    expect(visibleControlWidth(target, viewport)).toBeGreaterThan(0)
    await operateFocusedControl(page, control)
  }
})

test.describe("touch live telemetry", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  for (const dock of [true, false] as const) {
    test(
      `pins the slot outside the scrolling model controls (${dock ? "docked" : "undocked"})`,
      async ({ mount, page }) => {
        const component = await mount(
          dock ? "opencode-composer-touch--telemetry-docked" : "opencode-composer-touch--telemetry-undocked",
        )

        const composer = component.locator('[data-component="composer"]')
        const controls = component.locator('[data-slot="composer-controls"]')
        const slot = telemetrySlot(component)
        const bar = component.locator('[data-slot="composer-touch-bar"]')
        const mountPoint = component.locator('[data-slot="composer-touch-bar-mount"]')
        const input = component.getByRole("textbox", { name: "Prompt", exact: true })
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        await input.tap()

        await expect(slot).toHaveCount(1)
        await expect(slot).toHaveText("~46.9 tok/s")
        // The approved touch placement is the existing bar's trailing action region: one slot, not a second row beside
        // the composer, and never inside the scrolling model controls.
        expect(await slot.evaluate((element) => element.closest('[data-slot="composer-controls"]') === null)).toBe(true)
        expect(await slot.evaluate((element) => element.closest('[data-slot="composer-touch-bar"]') !== null)).toBe(
          true,
        )
        expect(await bar.evaluate((element) => element.closest('[data-slot="composer-controls"]') === null)).toBe(true)
        expect(
          await bar.evaluate((element) => element.closest('[data-slot="composer-touch-bar-mount"]') !== null),
        ).toBe(dock)
        await expect(mountPoint).toHaveCount(dock ? 1 : 0)
        await expect(component.locator('[data-action="composer-submit"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-attach-file"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-commands"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-context"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-shell"]')).toBeVisible()
        await expect(component.locator('[data-action="composer-alternate-delivery"]')).toBeVisible()

        const barActions = await bar
          .locator("[data-action]")
          .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-action")))

        expect(barActions).toEqual([
          "composer-attach-file",
          "composer-commands",
          "composer-context",
          "composer-shell",
          "composer-alternate-delivery",
          "composer-submit",
        ])

        const slotBox = await slot.boundingBox()
        const composerBox = await composer.boundingBox()
        const barBox = await bar.boundingBox()
        const rowHeight = await slot.evaluate((element) => element.parentElement!.getBoundingClientRect().height)

        if (!slotBox || !composerBox || !barBox) throw new Error("Missing touch geometry")
        // The approved placement is the existing touch bar's trailing region, so the slot shares the bar's own row
        // instead of adding a second 44px telemetry row under the composer.
        expect(Math.abs(rowHeight - barBox.height)).toBeLessThan(1)
        expect(slotBox.x).toBeGreaterThanOrEqual(composerBox.x)
        expect(slotBox.x + slotBox.width).toBeLessThanOrEqual(composerBox.x + composerBox.width + 1)
        expect(await slot.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true)

        for (const direction of ["ltr", "rtl"] as const) {
          await component.evaluate((element, value) => element.setAttribute("dir", value), direction)
          await expect(slot).toHaveText("~46.9 tok/s")
          const box = await slot.boundingBox()

          if (!box) throw new Error(`Missing ${direction} slot box`)
          expect(box.x + box.width).toBeLessThanOrEqual(composerBox.x + composerBox.width + 1)
          expect(box.x).toBeGreaterThanOrEqual(composerBox.x - 1)
        }

        await input.click()
        await expect(input).toBeFocused()
        await setStoryTelemetryStep(component, "native")
        await expect(input).toBeFocused()
        await expect(slot).toHaveText("46.9 tok/s")
        const variant = controls.getByRole("button", { name: "Choose model variant", exact: true })
        await variant.focus()
        await expect(variant).toBeFocused()
        await setStoryTelemetryStep(component, "native-47-5")
        await expect(variant).toBeFocused()
        const focusedBox = await variant.boundingBox()
        const controlsBox = await controls.boundingBox()

        if (!focusedBox || !controlsBox) throw new Error("Missing focused control geometry")
        expect(focusedBox.x).toBeGreaterThanOrEqual(controlsBox.x - 0.5)
        expect(focusedBox.x + focusedBox.width).toBeLessThanOrEqual(controlsBox.x + controlsBox.width + 0.5)

        await storyTelemetryStep(component).selectOption("none")
        await expect(slot).toHaveCount(0)
        await expect(bar).toBeVisible()
        expect(
          await bar
            .locator("[data-action]")
            .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-action"))),
        ).toEqual(barActions)
        await storyTelemetryStep(component).selectOption("estimate")
        await expect(slot).toHaveText("~46.9 tok/s")
        await expect(bar).toBeVisible()
      },
    )
  }

  test("has no slot in the shell presentation", async ({ mount }) => {
    const component = await mount("opencode-composer-touch--telemetry-docked", { args: { state: "shell" } })
    await component.getByRole("textbox", { name: "Prompt", exact: true }).tap()
    await expect(telemetrySlot(component)).toHaveCount(0)
    await expect(component.locator('[data-action="composer-exit-shell"]')).toBeVisible()
  })

  test("shows the full grouped German value at 390px", async ({ mount, page }) => {
    const component = await mount("opencode-composer-touch--telemetry-docked", {
      args: { telemetry: "large" },
      globals: { locale: "de" },
    })

    const slot = telemetrySlot(component)
    const controls = component.locator('[data-slot="composer-controls"]')
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    await component.getByRole("textbox", { name: "Prompt", exact: true }).tap()
    await expect(slot).toHaveCount(1)
    await expect(slot).toHaveText("~1.234,6 tok/s")
    await expect(slot).toHaveCSS("white-space", "nowrap")
    expect(
      await slot.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)

        return range.getBoundingClientRect().width <= element.getBoundingClientRect().width + 1
      }),
    ).toBe(true)
    expect(await slot.evaluate((element) => element.closest('[data-slot="composer-controls"]') === null)).toBe(true)
    await expect(controls).toHaveCSS("overflow-x", "auto")
  })
})

for (const [id, dock] of [
  ["session-composer-docks--question", '[data-component="dock-prompt"][data-kind="question"]'],
  ["session-composer-docks--permission-responding", '[data-component="dock-prompt"][data-kind="permission"]'],
  ["session-composer-docks--web-search", '[data-component="session-websearch-dock"]'],
] as const) {
  test(`keeps ${id} free of the primary telemetry slot`, async ({ mount }) => {
    const component = await mount(id)
    await expect(component.locator(dock)).toBeVisible()
    await expect(component.locator('[data-component="composer"]')).toHaveCount(0)
    await expect(component.locator('[data-slot="composer-telemetry"]')).toHaveCount(0)
  })
}

// Upstream assertion retained and adapted to the restored pair row: the last scrolling control is now the fallback
// chip, so Shift+Tab from Send lands there instead of on the primary variant control.
test("outsets the Send ring without changing the scrolling toolbar rings", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--toolbar-overflow", { args: { alternate: "none" } })

  const send = component.locator('[data-action="composer-submit"]')
  const last = component.locator('[data-action="composer-fallback-model"]')

  await expect(send).toBeEnabled()
  await send.press("Shift+Tab")
  await expect(last).toBeFocused()
  await expect(last).toHaveCSS("outline-offset", "-2px")
  await page.keyboard.press("Tab")
  await expect(send).toBeFocused()
  await expect(send).toHaveCSS("outline-style", "solid")
  await expect(send).toHaveCSS("outline-offset", "2px")
})
