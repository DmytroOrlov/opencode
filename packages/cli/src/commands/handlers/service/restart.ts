import { EOL } from "node:os"
import { Effect } from "effect"
import { Service } from "@opencode/client/effect/service"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"
import { ServiceConfig } from "../../../services/service-config"

export default Runtime.handler(
  Commands.commands.service.commands.restart,
  Effect.fn("cli.service.restart")(function* () {
    const options = yield* ServiceConfig.options()
    const requiredTlsCaMode = yield* ServerConnection.managedTlsCaRequirement()
    // No explicit daemon shutdown: stopping without a handoff drops the daemon's owner, which stops it with its processes.
    yield* Service.stop(options)
    const transport = yield* Service.ensure(
      requiredTlsCaMode === undefined ? options : { ...options, requiredTlsCaMode },
    )
    process.stdout.write(transport.url + EOL)
  }),
)
