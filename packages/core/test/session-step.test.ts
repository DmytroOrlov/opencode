import { expect, spyOn } from "bun:test"
import * as SplashModule from "@opencode/ai/telemetry/splash"
import { AIError, InvalidRequestError, ai, LanguageModel, LLMEvent } from "@opencode/ai/effect"
import { OpenAIChat } from "@opencode/ai/protocols/openai-chat"
import { TestLLM } from "@opencode/ai/testing"
import { Agent } from "@opencode/core/agent"
import { Bus } from "@opencode/core/bus"
import { Database } from "@opencode/core/database/database"
import { AppNodeBuilder } from "@opencode/core/effect/app-node-builder"
import { EventTable } from "@opencode/core/event/sql"
import { Project } from "@opencode/core/project"
import { ProjectTable } from "@opencode/core/project/sql"
import { AbsolutePath, RelativePath } from "@opencode/core/schema"
import { Session } from "@opencode/core/session"
import { SessionMessage } from "@opencode/core/session/message"
import { SessionProjector } from "@opencode/core/session/projector"
import { SessionRunnerModel } from "@opencode/core/session/runner/model"
import { SessionStep } from "@opencode/core/session/runner/step"
import { SessionMessageTable, SessionTable } from "@opencode/core/session/sql"
import { SessionHistory } from "@opencode/core/session/history"
import { Snapshot } from "@opencode/core/snapshot"
import { Tool } from "@opencode/core/tool"
import { Permission } from "@opencode/core/permission"
import { ToolOutput } from "@opencode/core/tool-output"
import { Money } from "@opencode/schema/money"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { asc, eq } from "drizzle-orm"
import { Cause, Deferred, Effect, Exit, Fiber, Layer, Stream } from "effect"
import { testEffect } from "./lib/effect"

const it = testEffect(
  Layer.merge(
    AppNodeBuilder.build(LayerNode.group([Database.node, Bus.node, SessionProjector.node, ToolOutput.node]), [
      Bus.node.replace(Bus.configured({ persist: true })),
    ]),
    TestLLM.testLayer(),
  ),
)

for (const fixture of [
  { finish: "stop", toolChoice: undefined },
  { finish: "content-filter", toolChoice: undefined },
  { finish: "stop", toolChoice: "none" },
] as const) {
  it.effect(`settles ${fixture.finish} with tool choice ${fixture.toolChoice ?? "default"}`, () =>
    Effect.gen(function* () {
      const db = (yield* Database.Service).db
      const llm = yield* TestLLM.Test
      const sessionID = Session.ID.create()
      const assistantMessageID = SessionMessage.ID.create()
      const start = Snapshot.ID.make("before")
      const end = Snapshot.ID.make("after")
      const files = [RelativePath.make("changed.ts")]
      let captures = 0
      let executions = 0
      const steps = yield* SessionStep.make.pipe(
        Effect.provide(
          Layer.mock(Snapshot.Service)({
            capture: () => Effect.sync(() => (captures++ === 0 ? start : end)),
            files: (input) => {
              expect(input).toEqual({ from: start, to: end })
              return Effect.succeed(files)
            },
          }),
        ),
      )
      yield* db
        .insert(ProjectTable)
        .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
        .run()
      yield* db
        .insert(SessionTable)
        .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
        .run()
      const model = SessionRunnerModel.resolved(
        LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
        {
          capabilities: { tools: true, input: ["text"], output: ["text"] },
          limit: { context: 100_000, output: 1_000 },
          cost: [
            {
              input: Money.USDPerMillionTokens.make(1),
              output: Money.USDPerMillionTokens.make(2),
              cache: { read: Money.USDPerMillionTokens.make(0.1), write: Money.USDPerMillionTokens.make(0.5) },
            },
          ],
        },
      )
      yield* llm.push(
        TestLLM.complete(
          {
            reason: fixture.finish,
            usage: {
              inputTokens: 15,
              outputTokens: 6,
              nonCachedInputTokens: 10,
              cacheReadInputTokens: 3,
              cacheWriteInputTokens: 2,
              reasoningTokens: 2,
            },
          },
          LLMEvent.toolCall({ id: "call-test", name: "test", input: {} }),
        ),
      )
      const result = yield* steps
        .attempt({
          isLocationClosed: () => false,
          sessionID,
          assistantMessageID,
          agent: Agent.defaultID,
          model,
          prepared: {
            retry: () => Effect.succeed({ retry: false as const }),
            request: ai.request({ model: model.model, prompt: "Run one tool", toolChoice: fixture.toolChoice }),
            options: {},
            executeTool: () =>
              Effect.sync(() => {
                executions++
                return { content: [{ type: "text", text: "Completed tool" }] }
              }),
          },
          retry: (_cause, _error, retry) =>
            Effect.succeed(retry ? { retry: true, attempt: 2, delay: 0 } : { retry: false }),
          recoverContinuation: true,
          recoverOverflow: Effect.succeed(false),
        })
        .pipe(Effect.exit)
      expect(Exit.isSuccess(result)).toBe(fixture.finish === "stop")
      expect(executions).toBe(fixture.toolChoice === "none" ? 0 : 1)
      if (Exit.isSuccess(result))
        expect(result.value).toEqual(
          SessionStep.Outcome.Completed({ needsContinuation: fixture.toolChoice !== "none" }),
        )
      expect(yield* llm.requests()).toHaveLength(1)
      expect(captures).toBe(2)
      const [message] = yield* SessionHistory.withParts(
        db,
        yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id, assistantMessageID)).all(),
      )
      expect(message?.data).toMatchObject({
        finish: fixture.finish,
        tokens: { input: 10, output: 4, reasoning: 2, cache: { read: 3, write: 2 } },
        snapshot: { start, end, files },
        content: [{ type: "tool", state: { status: fixture.toolChoice === "none" ? "error" : "completed" } }],
      })
      expect(message?.data).toHaveProperty("cost", expect.closeTo(0.0000233, 10))
      const events = yield* db
        .select({ type: EventTable.type })
        .from(EventTable)
        .where(eq(EventTable.aggregate_id, sessionID))
        .orderBy(asc(EventTable.seq))
        .all()
      const types = events.map((event) => event.type)
      const terminal = fixture.finish === "stop" ? "session.step.ended.1" : "session.step.failed.1"
      expect(types.filter((type) => type === "session.step.streamed.1")).toHaveLength(1)
      expect(types.filter((type) => type === terminal)).toHaveLength(1)
      expect(types.indexOf("session.step.streamed.1")).toBeLessThan(types.indexOf(terminal))
      expect(
        types.indexOf(fixture.toolChoice === "none" ? "session.tool.failed.2" : "session.tool.success.2"),
      ).toBeLessThan(types.indexOf(terminal))
    }),
  )
}

it.effect("discards a fresh-rejected generation without a request, attempt or telemetry", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const llm = yield* TestLLM.Test
    const bus = yield* Bus.Service
    const sessionID = Session.ID.create()
    const assistantMessageID = SessionMessage.ID.create()
    const steps = yield* SessionStep.make.pipe(
      Effect.provide(
        Layer.mock(Snapshot.Service)({
          capture: () => Effect.succeed(undefined),
          files: () => Effect.succeed([]),
        }),
      ),
    )
    yield* db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .run()
    yield* db
      .insert(SessionTable)
      .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
      .run()
    const model = SessionRunnerModel.resolved(
      LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    const telemetry: unknown[] = []
    yield* bus.listen((event) =>
      Effect.sync(() => {
        if (event.type === "session.telemetry") telemetry.push(event.data)
      }),
    )
    yield* llm.push(TestLLM.text("must not run", "fresh-rejected"))
    const outcome = yield* steps.attempt({
      isLocationClosed: () => false,
      sessionID,
      assistantMessageID,
      agent: Agent.defaultID,
      model,
      prepared: {
        retry: () => Effect.succeed({ retry: false as const }),
        request: ai.request({ model: model.model, prompt: "Fresh rejected" }),
        options: {},
        executeTool: () => new Tool.Error({ message: "unexpected tool" }),
      },
      retry: () => Effect.succeed({ retry: false as const }),
      fresh: Effect.succeed(false),
      recoverContinuation: false,
      recoverOverflow: Effect.succeed(false),
    })
    expect(outcome._tag).toBe("Superseded")
    expect(yield* llm.requests()).toHaveLength(0)
    expect(telemetry).toEqual([])
    expect(yield* db.select().from(EventTable).all()).toEqual([])
  }),
)

it.effect("allocates a monotonic attempt identity and publishes telemetry only after accepted dispatch", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const llm = yield* TestLLM.Test
    const bus = yield* Bus.Service
    const sessionID = Session.ID.create()
    const assistantMessageID = SessionMessage.ID.create()
    const steps = yield* SessionStep.make.pipe(
      Effect.provide(
        Layer.mock(Snapshot.Service)({
          capture: () => Effect.succeed(undefined),
          files: () => Effect.succeed([]),
        }),
      ),
    )
    yield* db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .run()
    yield* db
      .insert(SessionTable)
      .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
      .run()
    const model = SessionRunnerModel.resolved(
      LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    const telemetry: Array<{ phase: string; attemptID: string; attemptSequence: number; generationState?: string }> = []
    const complete = yield* Deferred.make<void>()
    yield* bus.listen((event) =>
      Effect.sync(() => {
        if (event.type !== "session.telemetry") return
        const data = event.data as { readonly phase: string }
        telemetry.push(data as never)
        if (data.phase === "complete") Deferred.doneUnsafe(complete, Effect.void)
      }),
    )
    yield* llm.push(TestLLM.text("Accepted", "accepted-dispatch"))
    let dispatches = 0
    const outcome = yield* steps.attempt({
      isLocationClosed: () => false,
      sessionID,
      assistantMessageID,
      agent: Agent.defaultID,
      model,
      prepared: {
        retry: () => Effect.succeed({ retry: false as const }),
        request: ai.request({ model: model.model, prompt: "Accepted dispatch" }),
        options: {},
        executeTool: () => new Tool.Error({ message: "unexpected tool" }),
      },
      retry: () => Effect.succeed({ retry: false as const }),
      fresh: Effect.succeed(true),
      onDispatch: () => {
        dispatches++
      },
      recoverContinuation: false,
      recoverOverflow: Effect.succeed(false),
    })
    yield* Deferred.await(complete).pipe(Effect.timeout("1 second"))
    expect(outcome._tag).toBe("Completed")
    expect(dispatches).toBe(1)
    expect(telemetry.map((event) => event.phase)).toEqual(["start", "decode", "decode", "complete"])
    expect(new Set(telemetry.map((event) => event.attemptID)).size).toBe(1)
    expect(new Set(telemetry.map((event) => event.attemptSequence)).size).toBe(1)
    expect(telemetry.map((event) => event.generationState)).toEqual([
      "awaiting-output",
      "output-started",
      "stream-ended",
      "stream-ended",
    ])
  }),
)

it.effect("records the cost the endpoint reports instead of the catalog price", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const llm = yield* TestLLM.Test
    const sessionID = Session.ID.create()
    const assistantMessageID = SessionMessage.ID.create()
    const steps = yield* SessionStep.make.pipe(
      Effect.provide(
        Layer.mock(Snapshot.Service)({
          capture: () => Effect.succeed(undefined),
          files: () => Effect.succeed([]),
        }),
      ),
    )
    yield* db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .run()
    yield* db
      .insert(SessionTable)
      .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
      .run()
    const model = SessionRunnerModel.resolved(
      LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [
          {
            input: Money.USDPerMillionTokens.make(1),
            output: Money.USDPerMillionTokens.make(2),
            cache: { read: Money.USDPerMillionTokens.zero, write: Money.USDPerMillionTokens.zero },
          },
        ],
      },
    )
    yield* llm.push(
      TestLLM.complete({
        reason: "stop",
        usage: { inputTokens: 10, outputTokens: 4, nonCachedInputTokens: 10, cost: 0 },
      }),
    )
    yield* steps.attempt({
      isLocationClosed: () => false,
      sessionID,
      assistantMessageID,
      agent: Agent.defaultID,
      model,
      prepared: {
        retry: () => Effect.succeed({ retry: false as const }),
        request: ai.request({ model: model.model, prompt: "Hello" }),
        options: {},
        executeTool: () => Effect.die("no tools"),
      },
      retry: () => Effect.succeed({ retry: false }),
      recoverContinuation: true,
      recoverOverflow: Effect.succeed(false),
    })

    const message = yield* db
      .select()
      .from(SessionMessageTable)
      .where(eq(SessionMessageTable.id, assistantMessageID))
      .get()
    expect(message?.data).toMatchObject({ finish: "stop", cost: 0 })
    expect(yield* db.select().from(SessionTable).where(eq(SessionTable.id, sessionID)).get()).toMatchObject({ cost: 0 })
  }),
)

// Interrupts an attempt running a tool that stops on `cancel` and one that never does, and returns how the step and
// its calls were recorded.
const stopTwoTools = (how: {
  reason: "user" | "shutdown" | undefined
  locationClosed: boolean
  handoffPrepared?: boolean
  // What the cooperative tool does once asked to stop; by default it fails with its partial output.
  stopped?: Effect.Effect<never, Permission.DeclinedError>
}) =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const llm = yield* TestLLM.Test
    const sessionID = Session.ID.create()
    const assistantMessageID = SessionMessage.ID.create()
    const steps = yield* SessionStep.make.pipe(
      Effect.provide(
        Layer.mock(Snapshot.Service)({
          capture: () => Effect.succeed(undefined),
          files: () => Effect.succeed([]),
        }),
      ),
    )
    yield* db
      .insert(ProjectTable)
      .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
      .onConflictDoNothing()
      .run()
    yield* db
      .insert(SessionTable)
      .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
      .run()
    const model = SessionRunnerModel.resolved(
      LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    yield* llm.push(
      TestLLM.complete(
        { reason: "tool-calls", usage: { inputTokens: 1, outputTokens: 1 } },
        LLMEvent.toolCall({ id: "call-cooperative", name: "test", input: {} }),
        LLMEvent.toolCall({ id: "call-stuck", name: "test", input: {} }),
      ),
    )
    const stopped: Effect.Effect<never, Permission.DeclinedError | Tool.Error> =
      how.stopped ?? Effect.fail(new Tool.Error({ message: "partial output", metadata: { interrupted: true } }))
    const listening = yield* Deferred.make<void>()
    const stuck = yield* Deferred.make<void>()
    let interrupted = false
    const attempt = yield* steps
      .attempt({
        isLocationClosed: () => how.locationClosed,
        interruption: () => how.reason,
        handoffPrepared: () => how.handoffPrepared === true,
        sessionID,
        assistantMessageID,
        agent: Agent.defaultID,
        model,
        prepared: {
          retry: () => Effect.succeed({ retry: false as const }),
          request: ai.request({ model: model.model, prompt: "Run two tools" }),
          options: {},
          executeTool: (input) =>
            input.call.id === "call-cooperative"
              ? // Like the shell tool: stops on `cancel` and fails with what it has.
                Deferred.succeed(listening, undefined).pipe(
                  Effect.andThen(input.cancel ?? Effect.never),
                  Effect.andThen(stopped),
                )
              : Deferred.succeed(stuck, undefined).pipe(
                  Effect.andThen(Effect.never),
                  Effect.onInterrupt(() =>
                    Effect.sync(() => {
                      interrupted = true
                    }),
                  ),
                ),
        },
        retry: () => Effect.succeed({ retry: false }),
        recoverContinuation: true,
        recoverOverflow: Effect.succeed(false),
      })
      .pipe(Effect.forkChild({ startImmediately: true }))
    yield* Deferred.await(listening)
    yield* Deferred.await(stuck)
    yield* Fiber.interrupt(attempt)
    const exit = yield* Fiber.await(attempt)
    const [message] = yield* SessionHistory.withParts(
      db,
      yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id, assistantMessageID)).all(),
    )
    return { exit, data: message?.data, requests: (yield* llm.requests()).length, interrupted }
  })

for (const locationClosed of [false, true])
  it.live(
    `lets a tool the user stopped fail with its own error and interrupts the others at once${locationClosed ? ", after a Location reload" : ""}`,
    () =>
      Effect.gen(function* () {
        const started = Date.now()
        const { exit, data, requests, interrupted } = yield* stopTwoTools({ reason: "user", locationClosed })
        expect(Exit.hasInterrupts(exit)).toBe(true)
        expect(requests).toBe(1)
        expect(interrupted).toBe(true)
        expect(Date.now() - started).toBeLessThan(2_000)
        expect(data).toMatchObject({
          error: { type: "aborted", message: "Step interrupted" },
          content: [
            {
              type: "tool",
              id: "call-cooperative",
              state: {
                status: "error",
                error: { type: "tool.execution", message: "partial output" },
                metadata: { interrupted: true },
              },
            },
            {
              type: "tool",
              id: "call-stuck",
              state: { status: "error", error: { type: "aborted", message: "Tool execution interrupted" } },
            },
          ],
        })
      }),
  )

// The provider stream has completed when the step is stopped, so the stop arrives while the step waits for its tools.
it.live("classifies what a tool raises while the user's stop settles it: a decline", () =>
  Effect.gen(function* () {
    const { exit, data } = yield* stopTwoTools({
      reason: "user",
      locationClosed: false,
      stopped: Effect.fail(new Permission.DeclinedError()),
    })
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(data).toMatchObject({
      error: { type: "aborted", message: "Step interrupted" },
      content: [
        {
          type: "tool",
          id: "call-cooperative",
          state: { status: "error", error: { type: "aborted", message: "The user declined this tool call" } },
        },
        {
          type: "tool",
          id: "call-stuck",
          state: { status: "error", error: { type: "aborted", message: "Tool execution interrupted" } },
        },
      ],
    })
  }),
)

it.live("classifies what a tool raises while the user's stop settles it: a defect", () =>
  Effect.gen(function* () {
    const { exit } = yield* stopTwoTools({ reason: "user", locationClosed: false, stopped: Effect.die("tool broke") })
    expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true)
  }),
)

// Without a handoff nothing will take the calls over, so they settle here however the step was interrupted.
for (const reason of ["shutdown", undefined] as const)
  it.live(
    `settles every call as interrupted on ${reason === "shutdown" ? "a server shutdown" : "an unexplained interrupt"} without a handoff`,
    () =>
      Effect.gen(function* () {
        const { exit, data, requests, interrupted } = yield* stopTwoTools({ reason, locationClosed: false })
        expect(Exit.hasInterrupts(exit)).toBe(true)
        expect(requests).toBe(1)
        expect(interrupted).toBe(true)
        const generic = { status: "error", error: { type: "aborted", message: "Tool execution interrupted" } }
        expect(data).toMatchObject({
          error: { type: "aborted", message: "Step interrupted" },
          content: [
            { type: "tool", id: "call-cooperative", state: generic },
            { type: "tool", id: "call-stuck", state: generic },
          ],
        })
      }),
  )

it.live("leaves an interrupted step as a crash would while the server hands its daemon over", () =>
  Effect.gen(function* () {
    const { exit, data, requests } = yield* stopTwoTools({
      reason: "shutdown",
      locationClosed: false,
      handoffPrepared: true,
    })
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(requests).toBe(1)
    // No step end and no settled call: the next server finds the calls unsettled.
    expect(data).not.toHaveProperty("error")
    expect(data).toMatchObject({
      content: [
        { type: "tool", id: "call-cooperative", state: { status: "running" } },
        { type: "tool", id: "call-stuck", state: { status: "running" } },
      ],
    })
  }),
)

type TelemetryData = {
  readonly phase: string
  readonly generationState?: string
  readonly attemptID: string
  readonly attemptSequence: number
  readonly measurements: ReadonlyArray<{
    readonly metric: string
    readonly source?: string
    readonly tokensPerSecond?: number
    readonly approximate?: boolean
  }>
}

const telemetryFixture = Effect.gen(function* () {
  const db = (yield* Database.Service).db
  const llm = yield* TestLLM.Test
  const bus = yield* Bus.Service
  const sessionID = Session.ID.create()
  const assistantMessageID = SessionMessage.ID.create()
  const steps = yield* SessionStep.make.pipe(
    Effect.provide(
      Layer.mock(Snapshot.Service)({
        capture: () => Effect.succeed(undefined),
        files: () => Effect.succeed([]),
      }),
    ),
  )
  yield* db
    .insert(ProjectTable)
    .values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] })
    .run()
  yield* db
    .insert(SessionTable)
    .values({ id: sessionID, project_id: Project.ID.global, slug: "step", directory: "/project", version: "test" })
    .run()
  const base = SessionRunnerModel.resolved(
    LanguageModel.make({ id: "test-model", provider: "test", route: OpenAIChat.route }),
    {
      capabilities: { tools: true, input: ["text"], output: ["text"] },
      limit: { context: 100_000, output: 1_000 },
      cost: [],
    },
  )
  const telemetry: TelemetryData[] = []
  const completed = yield* Deferred.make<TelemetryData>()
  yield* bus.listen((event) =>
    Effect.sync(() => {
      if (event.type !== "session.telemetry") return
      const data = event.data as TelemetryData
      telemetry.push(data)
      if (data.phase === "complete") Deferred.doneUnsafe(completed, Effect.succeed(data))
    }),
  )
  const attempt = (model: typeof base, assistantID: SessionMessage.ID) =>
    steps.attempt({
      isLocationClosed: () => false,
      sessionID,
      assistantMessageID: assistantID,
      agent: Agent.defaultID,
      model,
      prepared: {
        retry: () => Effect.succeed({ retry: false as const }),
        request: ai.request({ model: model.model, prompt: "Telemetry arbitration" }),
        options: {},
        executeTool: () => new Tool.Error({ message: "unexpected tool" }),
      },
      retry: () => Effect.succeed({ retry: false as const }),
      fresh: Effect.succeed(true),
      recoverContinuation: false,
      recoverOverflow: Effect.succeed(false),
    })
  const completeMeasurements = () =>
    telemetry.filter((event) => event.phase === "complete").flatMap((event) => event.measurements)
  const awaitComplete = () => Deferred.await(completed)
  return {
    llm,
    bus,
    sessionID,
    assistantMessageID,
    base,
    attempt,
    telemetry,
    completeMeasurements,
    awaitComplete,
  }
})

const rawChunk = (extra: Record<string, unknown>) =>
  LLMEvent.raw({ data: { object: "chat.completion.chunk", choices: [{}], ...extra } })
const terminalChunk = (rate: number) =>
  rawChunk({ choices: [{ finish_reason: "stop" }], timings: { predicted_per_second: rate } })

it.effect("accepts Splash native decode at finalize and does not let a later estimate override it", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    const gate = yield* Deferred.make<void>()
    const tailReached = yield* Deferred.make<void>()
    const head = [
      LLMEvent.textStart({ id: "text" }),
      LLMEvent.textDelta({ id: "text", text: "x".repeat(400) }),
      terminalChunk(42),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([LLMEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
          ),
        ),
      ),
    )
    yield* s.llm.push(stream)
    const fiber = yield* Effect.forkChild(s.attempt(model, s.assistantMessageID))
    // Real estimator time passes while the stream is held; the estimate is produced at finish,
    // before Splash finalize accepts the native measurement.
    // The head has been consumed by SessionStep, including fallback.push.
    yield* Deferred.await(tailReached)
    yield* Effect.promise(() => Bun.sleep(120))
    yield* Deferred.succeed(gate, undefined)
    yield* Fiber.join(fiber)
    yield* s.awaitComplete()

    const decode = s.completeMeasurements().filter((measurement) => measurement.metric === "decode-rate")
    expect(decode).toEqual([
      expect.objectContaining({ tokensPerSecond: 42, source: "provider-native", approximate: false }),
    ])
  }),
)

it.effect("permits decode estimation after prefill only", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    const gate = yield* Deferred.make<void>()
    const tailReached = yield* Deferred.make<void>()
    const head = [
      rawChunk({ prompt_progress: { total: 100, cache: 0, processed: 50, time_ms: 10 } }),
      LLMEvent.textStart({ id: "text" }),
      LLMEvent.textDelta({ id: "text", text: "x".repeat(400) }),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([LLMEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
          ),
        ),
      ),
    )
    yield* s.llm.push(stream)
    const fiber = yield* Effect.forkChild(s.attempt(model, s.assistantMessageID))
    // The head has been consumed by SessionStep, including fallback.push.
    yield* Deferred.await(tailReached)
    yield* Effect.promise(() => Bun.sleep(120))
    yield* Deferred.succeed(gate, undefined)
    yield* Fiber.join(fiber)
    yield* s.awaitComplete()

    const measurements = s.completeMeasurements()
    expect(measurements.some((measurement) => measurement.metric === "prefill-progress")).toBe(true)
    expect(
      measurements.filter(
        (measurement) => measurement.metric === "decode-rate" && measurement.source === "provider-native",
      ),
    ).toEqual([])
    expect(
      measurements.some(
        (measurement) => measurement.metric === "decode-rate" && measurement.source === "estimated",
      ),
    ).toBe(true)
  }),
)

it.effect("permits decode estimation when repeated native terminal timing is invalid", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    const gate = yield* Deferred.make<void>()
    const tailReached = yield* Deferred.make<void>()
    const head = [
      LLMEvent.textStart({ id: "text" }),
      LLMEvent.textDelta({ id: "text", text: "x".repeat(400) }),
      terminalChunk(42),
      terminalChunk(41),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([LLMEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
          ),
        ),
      ),
    )
    yield* s.llm.push(stream)
    const fiber = yield* Effect.forkChild(s.attempt(model, s.assistantMessageID))
    // The head has been consumed by SessionStep, including fallback.push.
    yield* Deferred.await(tailReached)
    yield* Effect.promise(() => Bun.sleep(120))
    yield* Deferred.succeed(gate, undefined)
    yield* Fiber.join(fiber)
    yield* s.awaitComplete()

    const decode = s.completeMeasurements().filter((measurement) => measurement.metric === "decode-rate")
    expect(decode.some((measurement) => measurement.source === "provider-native")).toBe(false)
    expect(decode.some((measurement) => measurement.source === "estimated")).toBe(true)
  }),
)

it.effect("does not publish a discarded attempt's observations into its same-assistant replacement", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    type SplashObservation =
      | { readonly phase: "prefill"; readonly processed: number; readonly total: number }
      | { readonly phase: "decode"; readonly tokensPerSecond: number }
    // Scoped interception of the real Splash producer factory: captures the first attempt's registered
    // observe callback (delegating to the real implementation) so a late observation can be delivered
    // through it after discard. Restored in finally; no module-global callback state.
    const producerCallbacks: Array<(observation: SplashObservation) => void> = []
    let lateDeliveries = 0
    const originalCreateSplashObserver = SplashModule.createSplashObserver
    const spy = spyOn(SplashModule, "createSplashObserver").mockImplementation(((input: {
      readonly observe: (observation: SplashObservation) => void
    }) => {
      const observe = input.observe
      producerCallbacks.push((observation) => {
        if (observation.phase === "decode" && observation.tokensPerSecond === 999) lateDeliveries++
        observe(observation)
      })
      return originalCreateSplashObserver(input)
    }) as never)
    let discardedIDs = new Set<string>()
    let discardedSequences: number[] = []
    let discardedEventCount = 0
    try {
      const discarded = Stream.concat(
        Stream.fromIterable([
          terminalChunk(42),
          LLMEvent.textStart({ id: "text" }),
          LLMEvent.textDelta({ id: "text", text: "x".repeat(400) }),
        ]),
        Stream.fail(new AIError({ reason: new InvalidRequestError({ message: "attempt discarded" }) })),
      )
      const discardPublished = yield* Deferred.make<void>()
      yield* s.bus.listen((event) =>
        Effect.sync(() => {
          if (event.type !== "session.telemetry") return
          if ((event.data as TelemetryData).phase === "discard") Deferred.doneUnsafe(discardPublished, Effect.void)
        }),
      )
      yield* s.llm.push(discarded)
      yield* s.attempt(model, s.assistantMessageID).pipe(Effect.exit)
      yield* Deferred.await(discardPublished)
      expect(producerCallbacks).toHaveLength(1)
      discardedIDs = new Set(s.telemetry.map((event) => event.attemptID))
      discardedSequences = s.telemetry.map((event) => event.attemptSequence)
      discardedEventCount = s.telemetry.filter((event) => discardedIDs.has(event.attemptID)).length
      expect(s.telemetry.some((event) => event.phase === "complete")).toBe(false)

      // Replacement attempt (same assistant) held active on a gate so the late observation lands mid-attempt.
      const replacementActive = yield* Deferred.make<void>()
      yield* s.bus.listen((event) =>
        Effect.sync(() => {
          if (event.type !== "session.telemetry") return
          const data = event.data as TelemetryData
          if (data.generationState === "output-started" && !discardedIDs.has(data.attemptID))
            Deferred.doneUnsafe(replacementActive, Effect.void)
        }),
      )
      const gate = yield* Deferred.make<void>()
      const replacementStream = Stream.concat(
        Stream.fromIterable([
          LLMEvent.textStart({ id: "replacement-text" }),
          LLMEvent.textDelta({ id: "replacement-text", text: "Replacement answer" }),
        ]),
        Stream.unwrap(
          Deferred.await(gate).pipe(
            Effect.map(() =>
              Stream.fromIterable([
                LLMEvent.textEnd({ id: "replacement-text" }),
                LLMEvent.finish({ reason: "stop", usage: { outputTokens: 10 } }),
              ]),
            ),
          ),
        ),
      )
      yield* s.llm.push(replacementStream)
      const fiber = yield* Effect.forkChild(s.attempt(model, s.assistantMessageID))
      yield* Deferred.await(replacementActive)

      // Late observation through the discarded attempt's captured producer callback.
      producerCallbacks[0]!({ phase: "decode", tokensPerSecond: 999 })
      expect(lateDeliveries).toBe(1)

      yield* Deferred.succeed(gate, undefined)
      yield* Fiber.join(fiber)
      yield* s.awaitComplete()
    } finally {
      spy.mockRestore()
    }

    const completes = s.telemetry.filter((event) => event.phase === "complete")
    expect(completes).toHaveLength(1)
    expect(completes[0]).toBeDefined()
    expect(discardedIDs.has(completes[0]!.attemptID)).toBe(false)
    expect(completes[0]!.attemptSequence).toBeGreaterThan(Math.max(...discardedSequences))
    expect(
      completes[0]!.measurements.some(
        (measurement) => measurement.metric === "decode-rate" && measurement.source === "provider-native",
      ),
    ).toBe(false)
    expect(
      s.telemetry.some((event) => event.measurements.some((measurement) => measurement.tokensPerSecond === 999)),
    ).toBe(false)
    expect(s.telemetry.filter((event) => discardedIDs.has(event.attemptID))).toHaveLength(discardedEventCount)
  }),
)
