import { NodeServices } from "@effect/platform-node"
import { isManagedTlsPolicyError } from "@opencode/client/effect/service"
import { Global } from "@opencode/util/global"
import { Effect } from "effect"
import path from "node:path"
import { runTlsCaBootstrap } from "../../../src/bootstrap"
import { TlsCaSelectionRef } from "../../../src/commands/commands"
import { ServerConnection } from "../../../src/services/server-connection"

await runTlsCaBootstrap(async (selection) => {
  const root = process.env.OPENCODE_TEST_HOME
  if (!root) throw new Error("Missing OPENCODE_TEST_HOME")

  const outcome = await Effect.runPromise(
    ServerConnection.resolve().pipe(
      Effect.provide(
        Global.layerWith({
          home: root,
          config: path.join(root, "config"),
          state: path.join(root, "state", "opencode"),
        }),
      ),
      Effect.provide(NodeServices.layer),
      Effect.provideService(TlsCaSelectionRef, selection),
      Effect.scoped,
    ),
  ).then(
    (server) => ({ ok: true as const, url: server.endpoint.url }),
    (error: unknown) =>
      isManagedTlsPolicyError(error)
        ? {
            ok: false as const,
            code: error.code,
            required: error.required,
            observed: error.observed,
            message: error.message,
          }
        : { ok: false as const, error: String(error) },
  )

  console.log(
    `MANAGED_ACQUISITION_EVIDENCE ${JSON.stringify({
      pid: process.pid,
      runtime: `node/${process.versions.node}`,
      mode: selection.mode,
      origin: selection.origin,
      argv: process.argv.slice(2),
      execArgv: process.execArgv,
      outcome,
    })}`,
  )
  if (!outcome.ok) process.exitCode = 1
})
