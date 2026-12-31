import { expect, test } from "bun:test"
import { Service } from "../src/promise/service"
import { serviceFixture } from "./fixture/service-fixture"
import { accelerate } from "./fixture/service-timing"

// The CLI Rust lifecycle observer also uses this owner. A current version
// would silently reuse it and never cross the slow handoff boundary.
test("slow handoff replaces the old owner and reaches the successor intact", async () => {
  await using fixture = await serviceFixture()
  const { registration } = fixture
  const old = fixture.spawn("slow-handoff")
  await fixture.waitForFile()
  expect(await Bun.file(registration).json()).toMatchObject({ version: "old", pid: old.pid })
  const endpoint = await accelerate(Service.ensure)({
    file: registration,
    version: "test",
    command: fixture.command("environment"),
  })
  const replacement = await Bun.file(registration).json()
  fixture.track(replacement.pid)
  expect(replacement.pid).not.toBe(old.pid)
  expect(replacement.url).toBe(endpoint.url)
  expect(await Bun.file(registration + ".handoff").json()).toEqual(await Bun.file(registration + ".prepared").json())
  expect(await Bun.file(registration + ".pty-handoff").exists()).toBe(false)
})
