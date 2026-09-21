import { describe, expect, test } from "bun:test"
import { ManagedTlsPolicyError } from "@opencode/client/service"
import { Cause, Deferred, Effect, Exit, Fiber } from "effect"
import { BackgroundServiceMachine } from "./background-service-machine"
import { ensurePromise } from "./ensure-promise"

const A = { url: "http://127.0.0.1:4100", password: "a" }

const refusal = (required: "bundled" | "system", observed: "bundled" | "system" | "unknown") => ({
  required,
  observed,
  error: new ManagedTlsPolicyError(required, observed),
})

const B = { url: "http://127.0.0.1:4200", password: "b" }

const C = { url: "http://127.0.0.1:4300", password: "c" }

const reply = (): BackgroundServiceMachine.Reply => ({ resolve: () => undefined, reject: () => undefined })

// Folds events through the machine and keeps the commands of each step.
function replay(
  events: readonly BackgroundServiceMachine.Event[],
  from: BackgroundServiceMachine.State = BackgroundServiceMachine.initialTransition().state,
) {
  return events.reduce<{
    state: BackgroundServiceMachine.State
    commands: (readonly BackgroundServiceMachine.Command[])[]
  }>(
    (result, event) => {
      const next = BackgroundServiceMachine.transition(result.state, event)

      return { state: next.state, commands: [...result.commands, next.commands] }
    },
    { state: from, commands: [] },
  )
}

const readyA = replay([{ type: "connect.succeeded", attempt: 1, data: A }]).state

describe("background service connection", () => {
  test("starts the initial connect at once", () => {
    expect(BackgroundServiceMachine.initialTransition()).toEqual({
      state: { status: "connecting", attempt: 1, waiters: [] },
      commands: [{ type: "connect", attempt: 1, mode: "initial" }],
    })
  })

  test("windows that reconnect together share one attempt and all move to its service", () => {
    const [r1, r2, r3] = [reply(), reply(), reply()]

    const result = replay(
      [
        { type: "reconnect.requested", reply: r1 },
        { type: "reconnect.requested", reply: r2 },
        { type: "connection.requested", reply: r3 },
        { type: "connect.succeeded", attempt: 2, data: B },
      ],
      readyA,
    )

    expect(result.commands).toEqual([
      [{ type: "connect", attempt: 2, mode: "reconnect" }],
      [],
      [],
      [
        { type: "publish", data: B },
        { type: "resolve", replies: [r1, r2, r3], data: B },
      ],
    ])
    expect(result.state).toEqual({ status: "ready", attempt: 2, data: B })
  })

  test("a reconnect that finds the same service publishes nothing", () => {
    const r1 = reply()

    const result = replay(
      [
        { type: "reconnect.requested", reply: r1 },
        { type: "connect.succeeded", attempt: 2, data: { ...A } },
      ],
      readyA,
    )

    expect(result.commands.at(-1)).toEqual([{ type: "resolve", replies: [r1], data: A }])
  })

  test("the first checked acquisition publishes exactly once", () => {
    const r1 = reply()

    const result = replay([
      { type: "connection.requested", reply: r1 },
      { type: "connect.succeeded", attempt: 1, data: A },
    ])

    expect(result.commands.at(-1)).toEqual([
      { type: "publish", data: A },
      { type: "resolve", replies: [r1], data: A },
    ])
    expect(result.state).toEqual({ status: "ready", attempt: 1, data: A })
  })

  test("a failed initial connect is retried by the next window instead of replayed", () => {
    const [r1, r2] = [reply(), reply()]
    const error = new Error("config invalid")

    const result = replay([
      { type: "connection.requested", reply: r1 },
      { type: "connect.failed", attempt: 1, error },
      { type: "connection.requested", reply: r2 },
      { type: "connect.succeeded", attempt: 2, data: A },
    ])

    expect(result.commands).toEqual([
      [],
      [{ type: "reject", replies: [r1], error }],
      [{ type: "connect", attempt: 2, mode: "initial" }],
      [
        { type: "publish", data: A },
        { type: "resolve", replies: [r2], data: A },
      ],
    ])
  })

  test("a failed reconnect keeps the last service and retries as a reconnect", () => {
    const [r1, r2] = [reply(), reply()]
    const error = new Error("port in use")

    const failed = replay(
      [
        { type: "reconnect.requested", reply: r1 },
        { type: "connect.failed", attempt: 2, error },
      ],
      readyA,
    )

    expect(failed.state).toEqual({ status: "failed", attempt: 2, error, last: A })
    expect(failed.commands.at(-1)).toEqual([{ type: "reject", replies: [r1], error }])

    const retried = replay([{ type: "connection.requested", reply: r2 }], failed.state)

    expect(retried.state).toEqual({ status: "reconnecting", attempt: 3, data: A, waiters: [], joiners: [r2] })
    expect(retried.commands).toEqual([[{ type: "connect", attempt: 3, mode: "reconnect" }]])
  })

  test("a window that opens during a reconnect that fails still gets the last service", () => {
    const [reconnect, opened, retry] = [reply(), reply(), reply()]
    const error = new Error("port in use")

    const result = replay(
      [
        { type: "reconnect.requested", reply: reconnect },
        { type: "connection.requested", reply: opened },
        { type: "connect.failed", attempt: 2, error },
        // The next window to open retries, and keeps the last service if that fails too.
        { type: "connection.requested", reply: retry },
        { type: "connect.failed", attempt: 3, error },
      ],
      readyA,
    )

    expect(result.commands).toEqual([
      [{ type: "connect", attempt: 2, mode: "reconnect" }],
      [],
      [
        { type: "resolve", replies: [opened], data: A },
        { type: "reject", replies: [reconnect], error },
      ],
      [{ type: "connect", attempt: 3, mode: "reconnect" }],
      [{ type: "resolve", replies: [retry], data: A }],
    ])
    expect(result.state).toEqual({ status: "failed", attempt: 3, error, last: A })
  })

  test("without a previous service, every caller of a failed attempt gets the error", () => {
    const [opened, reconnect] = [reply(), reply()]
    const error = new Error("config invalid")

    const result = replay([
      { type: "connection.requested", reply: opened },
      { type: "reconnect.requested", reply: reconnect },
      { type: "connect.failed", attempt: 1, error },
    ])

    expect(result.commands.at(-1)).toEqual([{ type: "reject", replies: [opened, reconnect], error }])
  })

  test("ignores results of an attempt a reconnect superseded", () => {
    const r1 = reply()
    const reconnecting = replay([{ type: "reconnect.requested", reply: r1 }], readyA).state

    const result = replay(
      [
        { type: "connect.succeeded", attempt: 1, data: C },
        { type: "connect.failed", attempt: 1, error: new Error("late") },
      ],
      reconnecting,
    )

    expect(result.state).toBe(reconnecting)
    expect(result.commands.flat()).toEqual([])
  })

  test("a window that closes while it waits for a reconnect is not answered", () => {
    const [reconnect, opened] = [reply(), reply()]
    const error = new Error("port in use")

    const result = replay(
      [
        { type: "reconnect.requested", reply: reconnect },
        { type: "connection.requested", reply: opened },
        { type: "waiter.cancelled", reply: opened },
        { type: "connect.failed", attempt: 2, error },
      ],
      readyA,
    )

    expect(result.commands.at(-1)).toEqual([{ type: "reject", replies: [reconnect], error }])
  })

  test("a window that stops waiting leaves the attempt to the others", () => {
    const [r1, r2] = [reply(), reply()]

    const waiting = replay([
      { type: "connection.requested", reply: r1 },
      { type: "connection.requested", reply: r2 },
    ]).state

    const cancelled = replay([{ type: "waiter.cancelled", reply: r1 }], waiting)
    const unknown = replay([{ type: "waiter.cancelled", reply: reply() }], cancelled.state)
    const done = replay([{ type: "connect.succeeded", attempt: 1, data: A }], cancelled.state)

    expect(cancelled.state).toEqual({ status: "connecting", attempt: 1, waiters: [r2] })
    expect(unknown.state).toBe(cancelled.state)
    expect(done.commands.at(-1)).toContainEqual({ type: "resolve", replies: [r2], data: A })
  })

  test("disposal rejects every waiter and every later caller", () => {
    const [r1, r2, r3] = [reply(), reply(), reply()]
    const reconnecting = replay([{ type: "reconnect.requested", reply: r1 }], readyA).state

    const result = replay(
      [
        { type: "disposed" },
        { type: "connect.succeeded", attempt: 2, data: B },
        { type: "connection.requested", reply: r2 },
        { type: "reconnect.requested", reply: r3 },
      ],
      reconnecting,
    )

    expect(result.state).toEqual({ status: "disposed" })
    expect(result.commands.map((commands) => commands.map((command) => command.type))).toEqual([
      ["reject"],
      [],
      ["reject"],
      ["reject"],
    ])
    expect(result.commands.flat().flatMap((command) => (command.type === "reject" ? command.replies : []))).toEqual([
      r1,
      r2,
      r3,
    ])
  })
})

describe("classified policy refusals", () => {
  test("a refused reconnect revokes the accepted service and rejects waiters and joiners", () => {
    const [reconnect, opened] = [reply(), reply()]
    const denial = refusal("bundled", "system")

    const result = replay(
      [
        { type: "reconnect.requested", reply: reconnect },
        { type: "connection.requested", reply: opened },
        { type: "connect.denied", attempt: 2, denial },
      ],
      readyA,
    )

    expect(result.state).toEqual({ status: "failed", attempt: 2, error: denial.error, last: undefined })
    expect(result.commands.at(-1)).toEqual([
      { type: "deny", denial: { required: "bundled", observed: "system", error: denial.error } },
      { type: "reject", replies: [reconnect, opened], error: denial.error },
    ])
  })

  test("a generic failure after a denial cannot restore the retired service", () => {
    const [retry, again] = [reply(), reply()]
    const denial = refusal("bundled", "system")
    const denied = replay([{ type: "connect.denied", attempt: 1, denial }]).state
    const error = new Error("port in use")

    const retried = replay(
      [
        { type: "connection.requested", reply: retry },
        { type: "connect.failed", attempt: 2, error },
      ],
      denied,
    )

    const later = replay([{ type: "connection.requested", reply: again }], retried.state)

    expect(retried.state).toEqual({ status: "failed", attempt: 2, error, last: undefined })
    expect(retried.commands.at(-1)).toEqual([{ type: "reject", replies: [retry], error }])
    expect(later.state).toEqual({ status: "connecting", attempt: 3, waiters: [again] })
    expect(later.commands).toEqual([[{ type: "connect", attempt: 3, mode: "initial" }]])
  })

  test("a fresh same-address acquisition after denial publishes a new generation", () => {
    const denial = refusal("bundled", "system")
    const denied = replay([{ type: "connect.denied", attempt: 1, denial }]).state
    const [r1] = [reply()]

    const result = replay(
      [
        { type: "connection.requested", reply: r1 },
        { type: "connect.succeeded", attempt: 2, data: { ...A } },
      ],
      denied,
    )

    expect(result.commands.at(-1)).toEqual([
      { type: "publish", data: { ...A } },
      { type: "resolve", replies: [r1], data: { ...A } },
    ])
    expect(result.state).toEqual({ status: "ready", attempt: 2, data: { ...A } })
  })

  test("a classified ensure rejection is never retried as a version fallback", async () => {
    const denial = new ManagedTlsPolicyError("bundled", "system")

    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const denied: string[] = []
          let published = 0

          const machine = yield* BackgroundServiceMachine.make({
            ensure: () => ensurePromise(() => Promise.reject(denial)),
            publish: () => {
              published++
            },
            deny: (input) => denied.push(`${input.required}:${input.observed}`),
          })

          const exit = yield* machine.connection.pipe(Effect.exit)
          const failure = Exit.isFailure(exit) ? Cause.squash(exit.cause) : undefined

          return { exit, denied, published, failure }
        }),
      ),
    )

    expect(Exit.isFailure(result.exit)).toBe(true)
    expect(result.denied).toEqual(["bundled:system"])
    expect(result.published).toBe(0)
    expect(result.failure).toBe(denial)
  })
})

describe("background service driver", () => {
  test("callers wait for the initial connect", async () => {
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const gate = yield* Deferred.make<void>()

          const machine = yield* BackgroundServiceMachine.make({
            ensure: () => Deferred.await(gate).pipe(Effect.as(A)),
            publish: () => undefined,
          })

          const consumer = yield* Effect.forkChild(machine.connection, { startImmediately: true })
          yield* Effect.yieldNow
          expect(consumer.pollUnsafe()).toBeUndefined()
          yield* Deferred.succeed(gate, undefined)

          return yield* Fiber.join(consumer)
        }),
      ),
    )

    expect(result).toEqual(A)
  })

  test("a connect that dies fails its callers, and the next caller connects again", async () => {
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const gate = yield* Deferred.make<void>()
          const attempts: string[] = []

          const machine = yield* BackgroundServiceMachine.make({
            ensure: (mode) =>
              Effect.suspend(() => {
                attempts.push(mode)

                return attempts.length === 1
                  ? Deferred.await(gate).pipe(Effect.andThen(Effect.die(new Error("CLI missing"))))
                  : Effect.succeed(A)
              }),
            publish: () => undefined,
          })

          const waiting = yield* Effect.forkChild(machine.connection.pipe(Effect.exit), { startImmediately: true })
          yield* Deferred.succeed(gate, undefined)
          const first = yield* Fiber.join(waiting)

          return { first: first._tag, second: yield* machine.connection, attempts }
        }),
      ),
    )

    expect(result).toEqual({ first: "Failure", second: A, attempts: ["initial", "initial"] })
  })

  test("concurrent reconnects run one ensure and publish each new service once", async () => {
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const gate = yield* Deferred.make<void>()
          const attempts: string[] = []
          const published: string[] = []

          const machine = yield* BackgroundServiceMachine.make({
            ensure: (mode) =>
              Effect.suspend(() => {
                attempts.push(mode)

                return mode === "initial" ? Effect.succeed(A) : Deferred.await(gate).pipe(Effect.as(B))
              }),
            publish: (data) => published.push(data.url),
          })

          yield* machine.connection

          const fibers = yield* Effect.forEach([1, 2, 3], () =>
            Effect.forkChild(machine.reconnect, { startImmediately: true }),
          )

          yield* Effect.yieldNow
          yield* Deferred.succeed(gate, undefined)

          return { replies: yield* Fiber.joinAll(fibers), attempts, published }
        }),
      ),
    )

    expect(result).toEqual({
      replies: [B, B, B],
      attempts: ["initial", "reconnect"],
      published: [A.url, B.url],
    })
  })
})
