import { expect, test } from "bun:test"
import { ManagedTlsPolicyError } from "../src/service"
import { decide, type LocalService } from "../src/service-probe"

const protocolError =
  "Background service uses an incompatible health protocol. Update this client or explicitly restart the service."

function service(input: Pick<LocalService, "state" | "compatible" | "version" | "tlsCaMode">) {
  return {
    info: { url: "http://127.0.0.1:4096", pid: 4242, version: input.version },
    endpoint: { url: "http://127.0.0.1:4096" },
    ...input,
  } satisfies LocalService
}

test("a missing health endpoint fails unless the caller requires a different version", () => {
  const missing = service({ version: "2.0.0", state: "ready", compatible: false })
  expect(decide(missing, {})).toEqual({ _tag: "fail", error: new Error(protocolError) })
  expect(decide(missing, { version: "2.0.0" })).toEqual({ _tag: "fail", error: new Error(protocolError) })
  expect(decide(missing, { version: (version) => version.startsWith("2.") })).toEqual({
    _tag: "fail",
    error: new Error(protocolError),
  })
  expect(decide(missing, { version: "3.0.0" })).toEqual({ _tag: "replace", pty: "handoff" })
  expect(decide(service({ state: "ready", compatible: false }), { version: "3.0.0" })).toEqual({
    _tag: "replace",
    pty: "handoff",
  })
})

test("a compatible service is reused when ready, awaited while starting, and fails when it failed", () => {
  expect(decide(service({ version: "2.0.0", state: "ready", compatible: true }), {})).toEqual({ _tag: "reuse" })
  expect(decide(service({ version: "2.0.0", state: "waiting", compatible: true }), { version: "2.0.0" })).toEqual({
    _tag: "wait",
  })
  expect(decide(service({ version: "2.0.0", state: "failed", compatible: true }), {})).toEqual({
    _tag: "fail",
    error: new Error("Background service failed to start"),
  })
})

test("a version mismatch replaces the service, handing off terminals only when it is ready", () => {
  expect(decide(service({ version: "1.0.0", state: "ready", compatible: true }), { version: "2.0.0" })).toEqual({
    _tag: "replace",
    pty: "handoff",
  })
  expect(decide(service({ version: "1.0.0", state: "waiting", compatible: true }), { version: "2.0.0" })).toEqual({
    _tag: "replace",
    pty: "clear",
  })
  expect(decide(service({ version: "1.0.0", state: "failed", compatible: true }), { version: "2.0.0" })).toEqual({
    _tag: "replace",
    pty: "clear",
  })
})

test("an optional TLS requirement is compared before version replacement", () => {
  const matching = service({ version: "1.0.0", state: "ready", compatible: true, tlsCaMode: "system" })
  expect(decide(matching, { version: "2.0.0", requiredTlsCaMode: "system" })).toEqual({
    _tag: "replace",
    pty: "handoff",
  })

  const bundled = service({ version: "2.0.0", state: "ready", compatible: true, tlsCaMode: "bundled" })
  const refused = decide(bundled, { version: "1.0.0", requiredTlsCaMode: "system" })
  expect(refused._tag).toBe("fail")
  if (refused._tag !== "fail") throw refused
  expect(refused.error).toBeInstanceOf(ManagedTlsPolicyError)
  expect(refused.error).toMatchObject({
    code: "MANAGED_TLS_CA_MODE_MISMATCH",
    required: "system",
    observed: "bundled",
  })
  expect(refused.error.message).toContain("requires TLS CA mode system but reports bundled")
})

test("missing and unsupported TLS evidence is a refusal rather than a version decision", () => {
  const missing = decide(service({ version: "1.0.0", state: "ready", compatible: true }), {
    version: "2.0.0",
    requiredTlsCaMode: "system",
  })
  expect(missing._tag).toBe("fail")
  if (missing._tag !== "fail") throw missing
  expect(missing.error).toMatchObject({ observed: "unknown" })
  expect((missing.error as ManagedTlsPolicyError).observed).toBe("unknown")

  const legacy = decide(service({ version: "1.0.0", state: "ready", compatible: false }), {
    version: "2.0.0",
    requiredTlsCaMode: "system",
  })
  expect(legacy._tag).toBe("fail")
  if (legacy._tag !== "fail") throw legacy
  expect(legacy.error).toMatchObject({ code: "MANAGED_TLS_CA_MODE_MISMATCH" })

  // Without a requirement the existing version and protocol decisions are unchanged.
  expect(decisionWithoutRequirement()).toEqual({ _tag: "replace", pty: "handoff" })
})

function decisionWithoutRequirement() {
  return decide(service({ version: "1.0.0", state: "ready", compatible: true, tlsCaMode: "bundled" }), {
    version: "2.0.0",
  })
}
