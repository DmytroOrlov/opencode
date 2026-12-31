import { expect, test } from "bun:test"
import path from "node:path"
import { tmpdir } from "../../core/test/fixture/tmpdir"

for (const trial of ["default", "system", "unverified", "drift", "after-listen"]) {
  test(`route admission before database initialization: ${trial}`, async () => {
    await using dir = await tmpdir("route-admission-")
    const flag = trial === "system" ? "--use-system-ca" : "--use-bundled-ca"
    const fixture = path.join(import.meta.dirname, "fixture/route-admission.ts")
    const child = Bun.spawn([process.execPath, flag, fixture, trial], {
      cwd: dir.path,
      timeout: 15_000,
      stdout: "pipe",
      stderr: "pipe",
    })
    const [exit, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    expect({ exit, stderr }).toEqual({ exit: 0, stderr: "" })
    const result = JSON.parse(
      stdout
        .split("\n")
        .find((line) => line.startsWith("ROUTE "))!
        .slice(6),
    )
    if (trial === "default" || trial === "system") {
      const mode = trial === "default" ? "bundled" : "system"
      expect(result).toMatchObject({
        disk: true,
        listened: false,
        released: false,
        mode,
        info: { status: 200, body: { tlsCaMode: mode } },
      })
      return
    }
    const reason =
      trial === "unverified" ? "TLS CA mode has not been verified" : "TLS certificate verification is disabled"
    expect(result).toEqual({
      disk: false,
      listened: trial === "after-listen",
      released: trial === "after-listen",
      mode: null,
      ...(trial === "after-listen"
        ? {
            error: expect.stringContaining("Server cannot listen before effective TLS CA policy is verified"),
            cause: expect.stringContaining(reason),
          }
        : { error: expect.stringContaining(reason) }),
    })
  })
}
