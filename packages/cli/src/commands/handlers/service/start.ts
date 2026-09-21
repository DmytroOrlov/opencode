import { EOL } from "node:os"
import { Effect } from "effect"
import { Service } from "@opencode/client/effect/service"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"
import { ServiceConfig } from "../../../services/service-config"

export default Runtime.handler(
  Commands.commands.service.commands.start,
  Effect.fn("cli.service.start")(function* () {
    const options = yield* ServiceConfig.options()
    const requiredTlsCaMode = yield* ServerConnection.managedTlsCaRequirement()
    const transport = yield* Service.ensure(
      requiredTlsCaMode === undefined ? options : { ...options, requiredTlsCaMode },
    )
    process.stdout.write(transport.url + EOL)
  }),
)
