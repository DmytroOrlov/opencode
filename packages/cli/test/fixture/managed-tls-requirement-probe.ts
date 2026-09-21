import { Cause, Effect, Exit } from "effect"
import { managedTlsCaRequirement } from "../../src/services/server-connection"

const exit = await Effect.runPromise(managedTlsCaRequirement().pipe(Effect.exit))

if (Exit.isSuccess(exit)) {
  console.log(JSON.stringify({ ok: true, mode: exit.value }))
} else {
  const error = Cause.squash(exit.cause)
  console.log(JSON.stringify({ ok: false, message: error instanceof Error ? error.message : String(error) }))
  process.exitCode = 1
}
