import { appendFile, rename, rm, writeFile } from "node:fs/promises"

const [registration, mode, delay] = process.argv.slice(2)
if (registration === undefined || mode === undefined) throw new Error("Missing service fixture arguments")
if (mode === "failed") process.exit(1)
if (mode === "stderr-failed") {
  process.stderr.write("x".repeat(16_384) + "\nactionable startup failure\n")
  process.exit(1)
}
if (mode === "record-start") {
  await writeFile(registration + ".started", "")
  process.exit(1)
}
if (mode === "environment") {
  await writeFile(registration + ".environment", process.env.OPENCODE_SERVICE_ENV_TEST ?? "")
  await writeFile(registration + ".handoff", process.env.OPENCODE_PTY_HANDOFF ?? "null")
}
if (mode === "signal") process.kill(process.pid, process.platform === "win32" ? "SIGTERM" : "SIGKILL")

let controlled = ""
if (mode === "controlled") {
  await appendFile(registration + ".starts", process.pid + "\n")
  const release = registration + `.release-${process.pid}`
  while (!(await Bun.file(release).exists())) await Bun.sleep(5)
  controlled = await Bun.file(release).text()
  if (controlled === "fail") {
    process.stderr.write("actionable startup failure: storage initialization denied\n")
    process.exit(23)
  }
}

if (mode === "delayed" || mode === "delayed-failed" || mode === "coordinated" || mode === "coordinated-failed-loser") {
  await appendFile(registration + ".starts", process.pid + "\n")
  const owner = await writeFile(registration + ".owner", String(process.pid), { flag: "wx" })
    .then(() => true)
    .catch(() => false)
  if (!owner) process.exit(mode === "coordinated-failed-loser" ? 1 : 0)
  if (mode === "coordinated" || mode === "coordinated-failed-loser") {
    while ((await Bun.file(registration + ".starts").text()).trim().split("\n").length < 2) await Bun.sleep(10)
    if (mode === "coordinated-failed-loser") await Bun.sleep(Number(delay ?? 1_500))
  } else await Bun.sleep(Number(delay))
  if (mode === "delayed-failed") process.exit(1)
}

let requests = 0
let version = "test"
if (mode === "old" || mode === "handoff" || mode === "slow-handoff") version = "old"
if (mode === "old-system" || mode === "old-system-race") version = "old"
if (mode === "incompatible") version = "1.9.0"
if (mode === "compatible" || mode === "delayed-compatible") version = "2.1.0-next.1"
const id = crypto.randomUUID()
const handoff = {
  directory: registration + ".daemon",
  instanceID: crypto.randomUUID(),
  ticket: crypto.randomUUID(),
  expiresAt: Date.now() + 30_000,
}
if (mode === "registered-only") {
  // A live process whose registration names a different, non-listening address. Used for the
  // incumbent bind-race lane: the actual responder is controlled by the test at the expected address.
  if (delay === undefined) throw new Error("registered-only requires a URL")
  await writeFile(
    registration + ".tmp",
    JSON.stringify({ id, version, url: delay, pid: process.pid, password: "private" }),
    { mode: 0o600 },
  )
  await rename(registration + ".tmp", registration)
  await new Promise(() => {})
}
const server = Bun.serve({
  port: 0,
  async fetch(request): Promise<Response> {
    const pathname = new URL(request.url).pathname
    if (pathname === "/api/info-redirect-target") {
      await appendFile(registration + ".redirect-target-requests", process.pid + "\n")
      return Response.json({ version, pid: process.pid })
    }
    if (
      (mode === "old-system" ||
        mode === "old-system-race" ||
        mode === "test-system" ||
        mode === "tls-system" ||
        mode === "tls-bundled") &&
      pathname.startsWith("/api/experimental/persistent-pty/")
    ) {
      await appendFile(registration + ".pty-requests", `${process.pid} ${pathname}\n`)
      if (pathname.endsWith("/shutdown")) return Response.json({})
      if (pathname.endsWith("/handoff")) {
        if (mode === "old-system" && (delay === "reply" || delay === "error"))
          await rename(registration + ".rotated", registration)
        if (delay === "error" || delay === "broken") return new Response(null, { status: 500 })
        return Response.json({ handoff: null })
      }
    }
    if (mode === "protocol" && pathname === "/api/experimental/persistent-pty/handoff") {
      await writeFile(registration + ".handoff-request", "")
      return Response.json({ handoff: null })
    }
    if (pathname === "/api/experimental/persistent-pty/handoff" && (mode === "handoff" || mode === "slow-handoff")) {
      if (request.method !== "POST" || request.headers.get("authorization") !== "Basic " + btoa("opencode:private"))
        return new Response(null, { status: 401 })
      // A handoff suspends running Code Mode scripts before answering, past the old 2-second request timeout.
      if (mode === "slow-handoff") await Bun.sleep(2_200)
      await writeFile(registration + ".prepared", JSON.stringify(handoff))
      return Response.json({ handoff })
    }
    if (pathname === "/api/experimental/persistent-pty/handoff" && mode === "handoff-broken")
      return new Response(null, { status: 500 })
    if (pathname !== "/api/info") return new Response(null, { status: 404 })
    const policy = mode.startsWith("tls-") || mode === "old-system" || mode === "old-system-race" || mode === "test-system"
    if (policy || delay === "count-policy") await appendFile(registration + ".policy-requests", process.pid + "\n")
    if (mode === "protocol" && (await Bun.file(registration + ".missing-health").exists()))
      return new Response(null, { status: 404 })
    if (policy) {
      // Positive policy lanes prove the registered credential reaches the owner. The
      // unauthenticated lane is the explicit missing-credentials negative case.
      const authorization = request.headers.get("authorization")
      if (
        mode !== "tls-no-auth" &&
        authorization !== "Basic " + btoa("opencode:private") &&
        !(
          (mode === "tls-system-race" || mode === "tls-system-race-pid") &&
          authorization === "Basic " + btoa("opencode:rotated")
        )
      )
        return new Response(null, { status: 401 })
      if (mode === "tls-redirect-system")
        return new Response(null, { status: 302, headers: { location: "/api/info-redirect-target" } })
      if (mode === "tls-unauthorized-system") return new Response(null, { status: 401 })
      if (mode === "tls-forbidden-system") return new Response(null, { status: 403 })
      if (mode === "tls-malformed-system")
        return new Response("{", { status: 200, headers: { "content-type": "application/json" } })
      if (mode === "tls-body-fail-system")
        return new Response("[", { status: 200, headers: { "content-type": "application/json" } })
      if (mode === "tls-body-hang-system")
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("{"))
            },
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        )
      const tlsCaMode =
        mode === "tls-bundled"
          ? "bundled"
          : mode === "tls-missing-system" || mode === "tls-unsupported-system"
            ? undefined
            : "system"
      const body = {
        version: mode === "tls-wrong-version-system" ? "other" : version,
        pid: mode === "tls-wrong-pid-system" ? process.pid + 1 : process.pid,
        urls: [server.url.toString()],
        paths: { tmp: "/tmp/opencode" },
        ...(tlsCaMode === undefined ? {} : { tlsCaMode }),
        ...(mode === "tls-unsupported-system" ? { tlsCaMode: "openssl" } : {}),
      }
      if (mode === "old-system-race" || mode === "tls-system-race") {
        await writeFile(registration + ".probe-responded", "")
        while (!(await Bun.file(registration + ".probe-release").exists())) await Bun.sleep(5)
      }
      if (mode === "tls-system-race-pid") {
        await writeFile(registration + `.probe-responded-${process.pid}`, "")
        while (!(await Bun.file(registration + `.probe-release-${process.pid}`).exists())) await Bun.sleep(5)
      }
      const status =
        mode === "tls-starting-system"
          ? 503
          : mode === "tls-failed-system"
            ? 500
            : mode === "tls-unsupported-status-system"
              ? 418
              : 200
      return Response.json(body, { status })
    }
    requests += 1
    if (mode === "starting") await writeFile(registration + ".status-request", "")
    if (mode === "hanging" || controlled === "hang") {
      await appendFile(registration + ".requests", process.pid + "\n")
      return new Promise<Response>(() => {})
    }
    if (mode === "modern" && requests === 1) {
      await writeFile(registration + ".first-request", "")
      while (!(await Bun.file(registration + ".release").exists())) await Bun.sleep(5)
      return new Response(null, { status: 503 })
    }
    if (mode === "starting" && !(await Bun.file(registration + ".release").exists()))
      return Response.json(
        {
          version,
          pid: process.pid,
          urls: [server.url.toString()],
          paths: { tmp: "/tmp/opencode" },
          tlsCaMode: "bundled",
        },
        { status: 503 },
      )
    if (mode === "failed-owner")
      return Response.json(
        {
          version,
          pid: process.pid,
          urls: [server.url.toString()],
          paths: { tmp: "/tmp/opencode" },
          tlsCaMode: "bundled",
        },
        { status: 500 },
      )
    return Response.json({
      version,
      pid: process.pid,
      urls: [server.url.toString()],
      paths: { tmp: "/tmp/opencode" },
      tlsCaMode: "bundled",
    })
  },
})

// Install handlers before publishing: a test may signal as soon as the registration appears.
if (controlled !== "hang") {
  process.on("SIGTERM", () => void shutdown("SIGTERM"))
  process.on("SIGINT", () => void shutdown("SIGINT"))
}

await writeFile(
  registration + ".tmp",
  JSON.stringify({
    id,
    version,
    url: server.url.toString(),
    pid: process.pid,
    password: mode === "tls-no-auth" ? undefined : "private",
  }),
  { mode: 0o600 },
)
await rename(registration + ".tmp", registration)

async function shutdown(signal?: NodeJS.Signals) {
  if (signal !== undefined) await writeFile(registration + ".signal", signal)
  // A lingering server unregisters on SIGTERM but keeps running, and holds its port, until killed.
  if (mode === "lingering") {
    await rm(registration, { force: true })
    await writeFile(registration + ".unregistered", "")
    await Bun.sleep(Number(delay))
  }
  server.stop(true)
  process.exit()
}
