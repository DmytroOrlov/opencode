// Run from the disposable project, outside packages/cli's bunfig preload.
import { createRequire } from "node:module"
import { runTlsCaBootstrap } from "../../../packages/cli/src/bootstrap.ts"

await runTlsCaBootstrap(async (selection) => {
  await import(
    createRequire(new URL("../../../packages/cli/package.json", import.meta.url)).resolve("@opentui/solid/preload")
  )
  const { runCli } = await import("../../../packages/cli/src/main.ts")
  return runCli(selection)
})
