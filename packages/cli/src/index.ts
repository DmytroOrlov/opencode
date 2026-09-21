#!/usr/bin/env bun

import { runTlsCaBootstrap } from "./bootstrap"

await runTlsCaBootstrap(async (selection) => {
  const { runCli } = await import("./main")
  return runCli(selection)
})
