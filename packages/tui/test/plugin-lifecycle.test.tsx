import { expect, spyOn, test } from "bun:test"
import { useConfig } from "../src/config"
import { usePlugin } from "../src/plugin/context"
import * as discovery from "../src/plugin/discovery"
import Stats from "../src/feature-plugins/system/stats"
import { createAppFixture } from "./fixture/app"
import { directory, json, worktree } from "./fixture/tui-client"

test("serializes a manual plugin change with discovery and disposes each setup once", async () => {
  const ready = Promise.withResolvers<{ plugins: ReturnType<typeof usePlugin>; config: ReturnType<typeof useConfig> }>()
  const counts = { setups: 0, cleanups: 0, live: 0 }
  let fail = false
  using _setup = spyOn(Stats, "setup").mockImplementation((context) => {
    counts.setups++
    context.ui.slot({
      append: "app",
      render() {
        ready.resolve({ plugins: usePlugin(), config: useConfig() })
        return null
      },
    })
    if (fail) throw new Error("setup failed")
    counts.live++
    return () => {
      counts.cleanups++
      counts.live--
    }
  })
  let revision = 0
  {
    await using app = await createAppFixture({
      fetch: (url) => {
        if (url.pathname !== "/api/plugin") return
        // Another builtin in the server inventory triggers discovery without changing Stats.
        const data =
          revision === 0
            ? []
            : [
                {
                  id: "opencode.home.footer",
                  source: { type: "package", target: "opencode.home.footer", version: String(revision) },
                  features: { tui: true },
                  state: { status: "active" },
                },
              ]
        return json({ location: { directory, project: { id: "proj_test", directory, canonical: worktree } }, data })
      },
    })
    const { plugins, config } = await ready.promise
    const active = () => plugins.registered().filter((p) => p.id === Stats.id && p.active).length
    const discover = discovery.discoverPluginTargets
    using pending = spyOn(discovery, "discoverPluginTargets")
    const refresh = async () => {
      const entered = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      pending.mockImplementationOnce(async (directories) => {
        entered.resolve()
        await release.promise
        return discover(directories)
      })
      revision++
      app.events.emit({ id: `evt_refresh_${revision}`, created: revision, type: "plugin.updated", data: {} })
      await entered.promise
      return release.resolve
    }
    expect(await plugins.deactivate(Stats.id)).toBe(true)
    expect(counts).toEqual({ setups: 1, cleanups: 1, live: 0 })
    const resume = await refresh()
    const enabled = plugins.activate(Stats.id)
    resume()
    expect(await enabled).toBe(true)
    expect(counts).toEqual({ setups: 2, cleanups: 1, live: 1 })
    expect(active()).toBe(1)
    expect(await plugins.activate(Stats.id)).toBe(true)
    expect(counts).toEqual({ setups: 2, cleanups: 1, live: 1 })

    const resumeInverse = await refresh()
    const disabled = plugins.deactivate(Stats.id)
    resumeInverse()
    expect(await disabled).toBe(true)
    expect(counts).toEqual({ setups: 2, cleanups: 2, live: 0 })
    expect(active()).toBe(0)

    // Enqueue a lookup for an absent plugin to wait for all earlier lifecycle work.
    const drain = () => plugins.deactivate("absent")
    const unchanged = await refresh()
    unchanged()
    await drain()
    expect(active()).toBe(0)
    expect(counts.setups).toBe(2)
    fail = true
    await expect(plugins.activate(Stats.id)).rejects.toThrow("setup failed")
    fail = false
    expect(active()).toBe(0)
    const afterFailure = await refresh()
    afterFailure()
    await drain()
    expect(counts).toEqual({ setups: 3, cleanups: 2, live: 0 })

    const beforeChange = await refresh()
    const stale = plugins.deactivate(Stats.id)
    await config.update((draft) => {
      draft.plugins = [Stats.id]
    })
    beforeChange()
    expect(await stale).toBe(false)
    await drain()
    expect(active()).toBe(1)
    expect(counts).toEqual({ setups: 4, cleanups: 2, live: 1 })
  }
  expect(counts).toEqual({ setups: 4, cleanups: 3, live: 0 })
})
