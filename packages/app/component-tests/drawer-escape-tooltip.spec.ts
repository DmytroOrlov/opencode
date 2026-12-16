import { expect, test } from "../../lab/playwright/test"

// Retained regression witness for the F0 drawer-Escape failure: with the fallback chip's tooltip
// active on mobile, an open tooltip layer registered before the drawer's dismissible consumes the
// first Escape (Kobalte preventDefault), leaving the drawer expanded. The mobile drawer trigger
// carries no tooltip (inactive={mobile()}), so no tooltip mounts on hover and a single trusted
// Escape closes the drawer, restores focus to the variant trigger, and leaves no overlay.
test("closes the variant drawer on one Escape after hover-opening the fallback chip", async ({ mount, page }) => {
  const component = await mount("opencode-composer-flow--toolbar-overflow", {
    args: { alternate: "queue" },
    globals: { direction: "ltr" },
  })

  await page.setViewportSize({ width: 360, height: 720 })
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const controls = component.locator('[data-slot="composer-controls"]')
  const variant = controls.getByRole("button", { name: "Choose model variant" })
  const fallbackChip = controls.locator('[data-action="composer-fallback-model"]')
  await expect
    .poll(() => controls.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeGreaterThan(0)
  await controls.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
  })

  for (const hover of [true, true, false]) {
    if (hover) {
      await fallbackChip.hover()
      await page.waitForTimeout(900)
      await expect(page.locator('[data-component="tooltip-v2"]')).toHaveCount(0)
    }

    await variant.focus()
    await page.keyboard.press("Enter")
    const picker = page.getByRole("dialog", { name: "Choose model variant", exact: true })
    await expect(picker.getByRole("button", { name: "high", exact: true })).toBeVisible()

    await page.keyboard.press("Escape")

    await expect(variant).toBeFocused()
    await expect(variant).toHaveAttribute("aria-expanded", "false")
    await expect(page.locator("[data-corvu-drawer-overlay]")).toHaveCount(0)
  }
})
