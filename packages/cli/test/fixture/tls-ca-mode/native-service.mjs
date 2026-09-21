// Observe the actual read-only headless application against a disposable registration.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { mkdir, mkdtemp, stat } from "node:fs/promises"
import { renameSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const binary = resolve(import.meta.dirname, "../../../../desktop/target/debug/opencode-desktop")
assert(process.env.FORKSYNC_NATIVE_PROCESS_OWNER, "Run through script/n.py")
async function check(mode, allow) {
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
      return res.end(JSON.stringify(reply))
    }
    assert(
      probes.some((p) => p.id === id),
      "protected request before probe",
    )
    reads.push({ id, pathname, method: req.method })
    res.end("[]")
  })
  service.listen(0, "127.0.0.1")
  await once(service, "listening")
  try {
    registration.url = "http://127.0.0.1:" + service.address().port
    register()
    const child = spawn(binary, ["--live", "--tree", tree, "--directory", project], {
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
    if (mode === "rotate") assert(new Set(probes.map((p) => p.id)).size > 1)
    if (mode === "once") assert.equal(passwords.length, 2)
    if (allow) {
      const current = passwords.length - 1
      assert(probes.some((p) => p.id === current))
      assert(reads.every((r) => r.id === current))
      for (const name of ["/api/project", "/api/session"])
        assert(reads.some((r) => r.method === "GET" && r.pathname === name))
    } else assert.deepEqual(reads, [])
  } finally {
    service.closeAllConnections()
    service.close()
  }
}
for (const mode of ["bundled", "system", "missing", "unknown", "pid", "version", "rotate", "once"])
  await check(mode, mode === "bundled" || mode === "once")
console.log("desktop managed reads=bundled,once refused=system,missing,unknown,pid,version,rotate")
