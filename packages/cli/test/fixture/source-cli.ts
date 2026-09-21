import { runTlsCaBootstrap } from "../../src/bootstrap"

// These subprocess tests exercise CLI command behavior from an isolated temporary cwd. The source CLI
// needs the trusted Solid transform, while TLS recovery deliberately discards arbitrary startup flags.
// Register the transform only after real CA verification; do not weaken bootstrap or its own process tests.
await runTlsCaBootstrap(async (selection) => {
  const { ensureSolidTransformPlugin } = await import("@opentui/solid/bun-plugin")
  ensureSolidTransformPlugin()
  const { runCli } = await import("../../src/main")
  return runCli(selection)
})
