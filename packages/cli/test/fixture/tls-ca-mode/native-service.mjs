// Observe the actual read-only headless application against a disposable registration.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { mkdir, mkdtemp, readFile, stat } from "node:fs/promises"
import { existsSync, renameSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const binary = resolve(import.meta.dirname, "../../../../desktop/target/debug/opencode-desktop")
assert(process.env.FORKSYNC_NATIVE_PROCESS_OWNER, "Run through script/n.py")
// An always-visible plugin exercises the side-tab branch even without the
// badge. Use the actual native layout tree after the health probe settles.
async function titlebar(home, layout, language) {
  const dir = join(home, "plugins", "edge")
  await mkdir(dir, { recursive: true })
  writeFileSync(join(dir, "plugin.toml"), `id = "edge"
name = "Edge"
version = "1.0.0"
contract = "1.22"
description = "Titlebar edge"
`)
  writeFileSync(join(dir, "init.js"), `
    module.exports = require("@opencode/plugin").defineWindow((ctx) => {
      ctx.AddTitlebarItem({ id: "inset", alwaysInTitlebar: true, show: () => ({ label: "Edge control" }) })
    })
  `)
  return [
    "--size", "1280x720", "--settle", "--plugins-eager",
    "--plugin-dir", join(home, "plugins"), "--tab-layout", layout, "--language", language,
  ]
}

async function check(mode, allow, layout, language) {
  const home = await mkdtemp(join(tmpdir(), "admit-"))
  const project = join(home, "project")
  const state = join(home, "state", "opencode")
  await mkdir(project)
  await mkdir(state, { recursive: true })
  const tree = join(home, "tree.json")
  const path = join(state, "service.json")
  const registration = { pid: process.pid, version: "fixture" }
  const passwords = []
  function register() {
    registration.password = randomUUID()
    passwords.push("Basic " + Buffer.from("opencode:" + registration.password).toString("base64"))
    writeFileSync(path + ".new", JSON.stringify(registration), { mode: 0o600 })
    renameSync(path + ".new", path)
  }
  const probes = [],
    reads = []
  // Hold the first snapshot acquisition past a normal frame. A late
  // background poll can observe the same replies after writing the tree.
  const hold = !layout && (mode === "system" || mode === "once")
  let answeredBeforeTree = false
  const service = createServer((req, res) => {
    const id = passwords.indexOf(req.headers.authorization)
    assert(id >= 0, "unexpected credentials")
    res.setHeader("Content-Type", "application/json")
    const pathname = new URL(req.url, registration.url).pathname
    if (pathname === "/api/info") {
      assert.equal(req.method, "GET")
      probes.push({ id, ms: Math.round(performance.now()) })
      const reply = { pid: registration.pid, version: registration.version, tlsCaMode: "bundled" }
      if (mode === "rotate" || (mode === "once" && probes.length === 1)) register()
      if (mode === "pid") reply.pid++
      if (mode === "version") reply.version = "other"
      if (mode === "missing") delete reply.tlsCaMode
      if (mode === "system" || mode === "unknown") reply.tlsCaMode = mode
      if (hold && probes.length === 2) {
        return setTimeout(() => {
          answeredBeforeTree = !existsSync(tree) && !res.destroyed
          res.end(JSON.stringify(reply))
        }, 250)
      }
      return res.end(JSON.stringify(reply))
    }
    assert(
      probes.some((p) => p.id === id),
      "protected request before probe",
    )
    reads.push({ id, pathname, method: req.method })
    if (layout && pathname === "/api/event") {
      res.writeHead(200, { "Content-Type": "text/event-stream" })
      return res.write('data: {"type":"server.connected","data":{},"id":"evt_local"}\n\n')
    }
    res.end("[]")
  })
  service.listen(0, "127.0.0.1")
  await once(service, "listening")
  try {
    registration.url = "http://127.0.0.1:" + service.address().port
    register()
    const args = layout ? await titlebar(home, layout, language) : []
    const child = spawn(binary, ["--live", "--tree", tree, "--directory", project, ...args], {
      cwd: project,
      timeout: 12000,
      stdio: "ignore",
      env: {
        ...process.env,
        HOME: home,
        XDG_STATE_HOME: join(home, "state"),
        XDG_DATA_HOME: join(home, "data"),
        XDG_CONFIG_HOME: join(home, "config"),
        XDG_CACHE_HOME: join(home, "cache"),
      },
    })
    const [exit, signal] = await once(child, "exit")
    console.log(mode, { exit, signal, probes, reads })
    assert.equal(exit, 0)
    assert((await stat(tree)).size > 0)
    assert(probes.length > 0)
    if (!allow) assert(probes.length >= 2, `missing snapshot acquisition on ${mode}`)
    if (hold) {
      assert.deepEqual(probes.slice(0, 2).map((p) => p.id), [0, mode === "once" ? 1 : 0])
      assert(answeredBeforeTree, `snapshot finished before the second ${mode} probe answered`)
      console.log(`desktop snapshot waited for ${mode}`)
    }
    if (mode === "rotate") assert(new Set(probes.map((p) => p.id)).size > 1)
    if (mode === "once") assert.equal(passwords.length, 2)
    if (allow) {
      const current = passwords.length - 1
      assert(probes.some((p) => p.id === current))
      assert(reads.every((r) => r.id === current))
      for (const name of ["/api/project", "/api/session"])
        assert(reads.some((r) => r.method === "GET" && r.pathname === name))
    } else assert.deepEqual(reads, [])
    if (layout) return JSON.parse(await readFile(tree, "utf8"))
  } finally {
    service.closeAllConnections()
    service.close()
  }
}
for (const mode of ["bundled", "system", "missing", "unknown", "pid", "version", "rotate", "once"]) {
  await check(mode, mode === "bundled" || mode === "once")
  console.log(`desktop managed passed ${mode}`)
}
console.log("desktop managed reads=bundled,once refused=system,missing,unknown,pid,version,rotate")

function badgeText(elements) {
  return elements.filter((item) => item.path.includes("tls-ca-badge/") && item.role === "text").map((item) => item.text)
}

// The horizontal cluster is the control for each writing direction.
// Side tabs keep the plugin at the same outer inset and hide the badge.
for (const language of ["en", "ar"]) {
  const gaps = []
  for (const layout of ["horizontal", "vertical"]) {
    const { elements, viewport } = await check("bundled", true, layout, language)
    const byKey = (key) => elements.filter((item) => item.key === key)
    assert.equal(byKey("plugin-titlebar-edge.inset").length, 1)
    const top = layout === "horizontal"
    assert.equal(byKey("tls-ca-badge").length, top ? 1 : 0)
    if (top) assert.deepEqual(badgeText(elements), [language === "ar" ? "\u2066CA:BUNDLED\u2069" : "CA:BUNDLED"])
    const edge = byKey(top ? "titlebar-trailing" : "plugin-titlebar-items")
    assert.equal(edge.length, 1)
    const [x, , width] = edge[0].rect
    gaps.push(Math.round(language === "ar" ? x : viewport[0] - x - width))
  }
  console.log("titlebar", language, "outer insets", gaps)
  assert.deepEqual(gaps, language === "ar" ? [12, 12] : [24, 24])
}
const refused = await check("system", false, "horizontal", "en")
assert.deepEqual(badgeText(refused.elements), ["CA:UNKNOWN"])
console.log("desktop titlebar bundled=horizontal hidden=vertical refused=unknown plugin=en,ar")
