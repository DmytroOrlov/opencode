export * as BackgroundServiceMachine from "./background-service-machine"

import { isManagedTlsPolicyError } from "@opencode/client/service"
import { Cause, Effect, Exit, FiberSet } from "effect"
import type { SidecarCredentials } from "./sidecar-credentials"

type Data = SidecarCredentials.Data

/** A classified local-policy refusal. It is never treated as absence or a transient failure. */
export type Denial = SidecarCredentials.Denial & { readonly error: Error }

/** `initial` may adopt a service the entry module found; `reconnect` always runs `Service.ensure`. */
export type ConnectMode = "initial" | "reconnect"

/** Settles one caller of `connection` or `reconnect`. */
export type Reply = {
  readonly resolve: (data: Data) => void
  readonly reject: (error: Error) => void
}

/**
 * The connection to the background service every window shares. Each attempt to reach it has an id, and a result
 * of any other attempt is stale. Callers that arrive while an attempt runs wait for that attempt.
 */
export type State =
  /** No service has been reached yet. */
  | { readonly status: "connecting"; readonly attempt: number; readonly waiters: readonly Reply[] }
  /** `data` is the checked, admitted service for the attempt. */
  | { readonly status: "ready"; readonly attempt: number; readonly data: Data }
  /**
   * Requests keep using `data` until the reconnect replaces it. `waiters` asked to reconnect and share its outcome.
   * `joiners` opened or reloaded a window meanwhile: a failed reconnect answers them with `data`, the service they
   * would have received before it started.
   */
  | {
      readonly status: "reconnecting"
      readonly attempt: number
      readonly data: Data
      readonly waiters: readonly Reply[]
      readonly joiners: readonly Reply[]
    }
  /**
   * The last attempt failed; the next caller starts a new one instead of receiving `error` again. `last` is the
   * service reached before it, if any.
   */
  | { readonly status: "failed"; readonly attempt: number; readonly error: Error; readonly last: Data | undefined }
  | { readonly status: "disposed" }

export type Event =
  | { readonly type: "connection.requested"; readonly reply: Reply }
  | { readonly type: "reconnect.requested"; readonly reply: Reply }
  | { readonly type: "waiter.cancelled"; readonly reply: Reply }
  | { readonly type: "connect.succeeded"; readonly attempt: number; readonly data: Data }
  | { readonly type: "connect.denied"; readonly attempt: number; readonly denial: Denial }
  | { readonly type: "connect.failed"; readonly attempt: number; readonly error: Error }
  | { readonly type: "disposed" }

export type Command =
  | { readonly type: "connect"; readonly attempt: number; readonly mode: ConnectMode }
  | { readonly type: "publish"; readonly data: Data }
  | { readonly type: "deny"; readonly denial: SidecarCredentials.Denial }
  | { readonly type: "resolve"; readonly replies: readonly Reply[]; readonly data: Data }
  | { readonly type: "reject"; readonly replies: readonly Reply[]; readonly error: Error }

export type Transition = {
  readonly state: State
  readonly commands: readonly Command[]
}

const DISPOSED_ERROR = new Error("Background service is disposed")

export function initialTransition(): Transition {
  return {
    state: { status: "connecting", attempt: 1, waiters: [] },
    commands: [{ type: "connect", attempt: 1, mode: "initial" }],
  }
}

export function transition(state: State, event: Event): Transition {
  if (state.status === "disposed") {
    if (event.type === "connection.requested" || event.type === "reconnect.requested")
      return { state, commands: [{ type: "reject", replies: [event.reply], error: DISPOSED_ERROR }] }

    return unchanged(state)
  }

  if (event.type === "disposed")
    return {
      state: { status: "disposed" },
      commands: reject(pending(state), DISPOSED_ERROR),
    }

  if (state.status === "connecting") return connecting(state, event)

  if (state.status === "reconnecting") return reconnecting(state, event)

  if (state.status === "ready") return ready(state, event)

  if (event.type !== "connection.requested" && event.type !== "reconnect.requested") return unchanged(state)

  const attempt = state.attempt + 1

  // A service that was reached before is replaced the way a reconnect replaces it; otherwise this is a new first
  // connect, so a failure that has since been fixed (a config error, a port race) is not replayed.
  if (state.last)
    return {
      state: {
        status: "reconnecting",
        attempt,
        data: state.last,
        waiters: event.type === "reconnect.requested" ? [event.reply] : [],
        joiners: event.type === "connection.requested" ? [event.reply] : [],
      },
      commands: [{ type: "connect", attempt, mode: "reconnect" }],
    }

  return {
    state: { status: "connecting", attempt, waiters: [event.reply] },
    commands: [{ type: "connect", attempt, mode: "initial" }],
  }
}

// No service was reached yet, so every caller shares the attempt's outcome, failure included.
function connecting(state: Extract<State, { status: "connecting" }>, event: Event): Transition {
  // Every caller joins the attempt in flight, so windows that start together run one `Service.ensure`.
  if (event.type === "connection.requested" || event.type === "reconnect.requested")
    return { state: { ...state, waiters: [...state.waiters, event.reply] }, commands: [] }

  if (event.type === "waiter.cancelled") {
    if (!state.waiters.includes(event.reply)) return unchanged(state)

    return { state: { ...state, waiters: without(state.waiters, event.reply) }, commands: [] }
  }

  if (!("attempt" in event) || event.attempt !== state.attempt) return unchanged(state)

  if (event.type === "connect.succeeded")
    return {
      state: { status: "ready", attempt: state.attempt, data: event.data },
      commands: [{ type: "publish", data: event.data }, ...resolve(state.waiters, event.data)],
    }

  if (event.type === "connect.denied")
    return {
      state: { status: "failed", attempt: state.attempt, error: event.denial.error, last: undefined },
      commands: [deny(event.denial), ...reject(state.waiters, event.denial.error)],
    }

  if (event.type === "connect.failed")
    return {
      state: { status: "failed", attempt: state.attempt, error: event.error, last: undefined },
      commands: reject(state.waiters, event.error),
    }

  return unchanged(state)
}

function reconnecting(state: Extract<State, { status: "reconnecting" }>, event: Event): Transition {
  // Windows that reconnect together run one `Service.ensure`; a window that opens meanwhile waits for it too.
  if (event.type === "reconnect.requested")
    return { state: { ...state, waiters: [...state.waiters, event.reply] }, commands: [] }

  if (event.type === "connection.requested")
    return { state: { ...state, joiners: [...state.joiners, event.reply] }, commands: [] }

  if (event.type === "waiter.cancelled") {
    if (!state.waiters.includes(event.reply) && !state.joiners.includes(event.reply)) return unchanged(state)

    return {
      state: { ...state, waiters: without(state.waiters, event.reply), joiners: without(state.joiners, event.reply) },
      commands: [],
    }
  }

  if (event.type !== "connect.succeeded" && event.type !== "connect.denied" && event.type !== "connect.failed")
    return unchanged(state)

  if (event.attempt !== state.attempt) return unchanged(state)

  if (event.type === "connect.succeeded")
    return {
      state: { status: "ready", attempt: state.attempt, data: event.data },
      commands: [
        ...(same(state.data, event.data) ? [] : [{ type: "publish" as const, data: event.data }]),
        ...resolve([...state.waiters, ...state.joiners], event.data),
      ],
    }

  // A classified refusal revokes the accepted endpoint for every caller. No cached data survives it.
  if (event.type === "connect.denied")
    return {
      state: { status: "failed", attempt: state.attempt, error: event.denial.error, last: undefined },
      commands: [deny(event.denial), ...reject([...state.waiters, ...state.joiners], event.denial.error)],
    }

  // A window that only asked for the connection still gets the last service, as it would have before the reconnect
  // started; only the windows that asked to reconnect see the failure.
  return {
    state: { status: "failed", attempt: state.attempt, error: event.error, last: state.data },
    commands: [...resolve(state.joiners, state.data), ...reject(state.waiters, event.error)],
  }
}

function ready(state: Extract<State, { status: "ready" }>, event: Event): Transition {
  if (event.type === "connection.requested")
    return { state, commands: [{ type: "resolve", replies: [event.reply], data: state.data }] }

  if (event.type === "reconnect.requested") {
    const attempt = state.attempt + 1

    // The new attempt also supersedes a verification still running for the current one.
    return {
      state: { status: "reconnecting", attempt, data: state.data, waiters: [event.reply], joiners: [] },
      commands: [{ type: "connect", attempt, mode: "reconnect" }],
    }
  }

  return unchanged(state)
}

function resolve(replies: readonly Reply[], data: Data): Command[] {
  return replies.length > 0 ? [{ type: "resolve", replies, data }] : []
}

function reject(replies: readonly Reply[], error: Error): Command[] {
  return replies.length > 0 ? [{ type: "reject", replies, error }] : []
}

function deny(denial: Denial): Command {
  return { type: "deny", denial }
}

function denial(error: Error): Denial | undefined {
  if (!isManagedTlsPolicyError(error)) return

  return { required: error.required, observed: error.observed, error }
}

/** Every caller still waiting on an attempt. */
function pending(state: State) {
  if (state.status === "connecting") return state.waiters

  if (state.status === "reconnecting") return [...state.waiters, ...state.joiners]

  return []
}

function without(replies: readonly Reply[], reply: Reply) {
  return replies.filter((item) => item !== reply)
}

function same(a: Data, b: Data) {
  return a.url === b.url && a.password === b.password
}

function unchanged(state: State): Transition {
  return { state, commands: [] }
}

/**
 * Runs the machine for the scope's lifetime. The initial connect starts at once, in the background: windows are
 * created as soon as the main process is up, and their renderers load while the CLI service is resolved.
 */
export const make = Effect.fn("BackgroundServiceMachine.make")(function* (input: {
  readonly ensure: (mode: ConnectMode) => Effect.Effect<Data, unknown>
  /** Called when an accepted service generation changes. */
  readonly publish: (data: Data) => void
  /** Called synchronously on a classified refusal, before any waiter is rejected. */
  readonly deny?: (denial: SidecarCredentials.Denial) => void
}) {
  const fibers = yield* FiberSet.make()
  const run = yield* FiberSet.runtime(fibers)()
  const initial = initialTransition()
  const current = { state: initial.state }

  const dispatch = (event: Event) => {
    const next = transition(current.state, event)
    current.state = next.state
    next.commands.forEach(perform)
  }

  // A failure of `ensure` can be a defect (`DesktopCli.resolve` dies), so every exit reports back as an event. An
  // interrupt only happens on disposal, which the machine already left.
  const report = (effect: Effect.Effect<Event, unknown>, failed: (error: Error) => Event) =>
    run(
      effect.pipe(
        Effect.exit,
        Effect.flatMap((exit) => {
          if (Exit.isSuccess(exit)) return Effect.sync(() => dispatch(exit.value))

          if (Cause.hasInterruptsOnly(exit.cause)) return Effect.void

          const error = Cause.squash(exit.cause)
          const event = failed(error instanceof Error ? error : new Error(String(error)))

          return Effect.logError("v2 CLI background service failed", { event }).pipe(
            Effect.andThen(Effect.sync(() => dispatch(event))),
          )
        }),
      ),
    )

  const perform = (command: Command) => {
    if (command.type === "connect") {
      const attempt = command.attempt

      return void report(
        input.ensure(command.mode).pipe(Effect.map((data): Event => ({ type: "connect.succeeded", attempt, data }))),
        (error) => {
          const refused = denial(error)

          return refused
            ? { type: "connect.denied", attempt, denial: refused }
            : { type: "connect.failed", attempt, error }
        },
      )
    }

    if (command.type === "publish") return input.publish(command.data)

    if (command.type === "deny") return input.deny?.(command.denial)

    if (command.type === "resolve") return command.replies.forEach((reply) => reply.resolve(command.data))

    command.replies.forEach((reply) => reply.reject(command.error))
  }

  const request = (type: "connection.requested" | "reconnect.requested") =>
    Effect.callback<Data>((resume) => {
      const reply: Reply = {
        resolve: (data) => resume(Effect.succeed(data)),
        reject: (error) => resume(Effect.die(error)),
      }

      dispatch({ type, reply })

      // A window that closes or aborts its reconnect leaves the attempt, which keeps running for the others.
      return Effect.sync(() => dispatch({ type: "waiter.cancelled", reply }))
    })

  const dispose = Effect.sync(() => dispatch({ type: "disposed" }))

  yield* Effect.addFinalizer(() => dispose)
  initial.commands.forEach(perform)

  return {
    connection: request("connection.requested"),
    reconnect: request("reconnect.requested"),
    /** Refuses every later request, so nothing starts the service again. */
    dispose,
  }
})
