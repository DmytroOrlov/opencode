import { expect, spyOn } from "bun:test"
import * as SplashModule from "@opencode/ai/telemetry/splash"
import { AIError, ai, StreamEvent } from "@opencode/ai/effect"
import { ChatCompletions } from "@opencode/ai/apis"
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
import type { SessionModelRequest } from "@opencode/core/session/model-request"
import { SessionProjector } from "@opencode/core/session/projector"
import { SessionRunnerModel } from "@opencode/core/session/runner/model"
import { SessionStep } from "@opencode/core/session/runner/step"
import { SessionMessageTable, SessionTable } from "@opencode/core/session/sql"
import { SessionHistory } from "@opencode/core/session/history"
import { Snapshot } from "@opencode/core/snapshot"
import { Tool } from "@opencode/core/tool"
import { Permission } from "@opencode/core/permission"
import { QuestionTool } from "@opencode/core/tool/plugin/question"
import { ToolOutput } from "@opencode/core/tool-output"
import { Money } from "@opencode/schema/money"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { asc, eq } from "drizzle-orm"
import { Cause, Deferred, Duration, Effect, Exit, Fiber, Layer, Option, Stream } from "effect"
import { TestClock } from "effect/testing"
import { testEffect } from "./lib/effect"
import { languageModel } from "../../ai/test/lib/model"

const it = testEffect(
  Layer.merge(
    AppNodeBuilder.build(LayerNode.group([Database.node, Bus.node, SessionProjector.node, ToolOutput.node]), [
      Bus.node.replace(Bus.configured({ persist: true })),
    ]),
    TestLLM.layer(),
  ),
)

for (const fixture of [
  { finish: "stop", lastStep: false, toolChoice: undefined },
  { finish: "content-filter", lastStep: false, toolChoice: undefined },
  { finish: "stop", lastStep: true, toolChoice: undefined },
  { finish: "stop", lastStep: false, toolChoice: "none" },
] as const) {
  it.effect(`settles ${fixture.finish} on ${fixture.lastStep ? "last" : "regular"} step with tool choice ${fixture.toolChoice ?? "default"}`, () =>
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
        languageModel({
          id: "test-model",
          provider: "test",
          api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
        }),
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
          StreamEvent.toolCall({ id: "call-test", name: "test", input: {} }),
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
            retry: () => Effect.void,
            request: ai.request({ model: model.model, prompt: "Run one tool", toolChoice: fixture.toolChoice }),
            options: {},
            executeTool: () =>
              Effect.sync(() => {
                executions++
                return { content: [{ type: "text", text: "Completed tool" }] }
              }),
          },
          lastStep: fixture.lastStep,
          retry: (_cause, _error, retry) =>
            Effect.succeed(retry ? { retry: true, attempt: 2, delay: 0 } : { retry: false }),
          recoverContinuation: true,
          recoverOverflow: Effect.succeed(false),
          recoverSignature: Effect.succeed(false),
        })
        .pipe(Effect.exit)
      expect(Exit.isSuccess(result)).toBe(fixture.finish === "stop")
      expect(executions).toBe(fixture.lastStep || fixture.toolChoice === "none" ? 0 : 1)
      if (Exit.isSuccess(result))
        expect(result.value).toEqual(
          SessionStep.Outcome.Completed({
            needsContinuation: !fixture.lastStep && fixture.toolChoice !== "none",
            cache: { started: 0, ttl: undefined },
          }),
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
        content: [{ type: "tool", state: { status: fixture.lastStep || fixture.toolChoice === "none" ? "error" : "completed" } }],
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
      expect(types.indexOf(fixture.lastStep || fixture.toolChoice === "none" ? "session.tool.failed.2" : "session.tool.success.2")).toBeLessThan(
        types.indexOf(terminal),
      )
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
      languageModel({ id: "test-model", provider: "test", api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }) }),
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
      recoverSignature: Effect.succeed(false),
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
      languageModel({ id: "test-model", provider: "test", api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }) }),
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
      recoverSignature: Effect.succeed(false),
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
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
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
        usage: { inputTokens: 10, outputTokens: 4, nonCachedInputTokens: 10, cost: { usd: 0, source: "provider" } },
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
      recoverSignature: Effect.succeed(false),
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
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    yield* llm.push(
      TestLLM.complete(
        { reason: "tool-calls", usage: { inputTokens: 1, outputTokens: 1 } },
        StreamEvent.toolCall({ id: "call-cooperative", name: "test", input: {} }),
        StreamEvent.toolCall({ id: "call-stuck", name: "test", input: {} }),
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
        recoverSignature: Effect.succeed(false),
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

// A permission decline must stop the tools still running beside it, not wait for them to finish on their own.
it.live("stops a running sibling tool when another tool's permission is declined", () =>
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
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    yield* llm.push(
      TestLLM.complete(
        { reason: "tool-calls", usage: { inputTokens: 1, outputTokens: 1 } },
        StreamEvent.toolCall({ id: "call-running", name: "test", input: {} }),
        StreamEvent.toolCall({ id: "call-declined", name: "test", input: {} }),
      ),
    )
    const running = yield* Deferred.make<void>()
    let interrupted = false
    const outcome = yield* steps
      .attempt({
        isLocationClosed: () => false,
        sessionID,
        assistantMessageID,
        agent: Agent.defaultID,
        model,
        prepared: {
          retry: () => Effect.void,
          request: ai.request({ model: model.model, prompt: "Run two tools" }),
          options: {},
          // Like a shell command the user approved: it runs until something stops it.
          executeTool: (input) =>
            input.call.id === "call-running"
              ? Deferred.succeed(running, undefined).pipe(
                  Effect.andThen(Effect.never),
                  Effect.onInterrupt(() =>
                    Effect.sync(() => {
                      interrupted = true
                    }),
                  ),
                )
              : Deferred.await(running).pipe(Effect.andThen(Effect.fail(new Permission.DeclinedError()))),
        },
        retry: () => Effect.succeed({ retry: false }),
        recoverContinuation: true,
        recoverOverflow: Effect.succeed(false),
        recoverSignature: Effect.succeed(false),
      })
      .pipe(Effect.exit, Effect.timeoutOption("2 seconds"))
    // The decline arrives while the sibling runs, so the step must stop it instead of waiting for it.
    expect(Option.isSome(outcome)).toBe(true)
    expect(interrupted).toBe(true)
    expect(outcome.pipe(Option.match({ onNone: () => false, onSome: Exit.hasInterrupts }))).toBe(true)
    const [message] = yield* SessionHistory.withParts(
      db,
      yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id, assistantMessageID)).all(),
    )
    expect(message?.data).toMatchObject({
      error: { type: "aborted", message: "Step interrupted" },
      content: [
        {
          type: "tool",
          id: "call-running",
          state: { status: "error", error: { type: "aborted", message: "Tool execution interrupted" } },
        },
        {
          type: "tool",
          id: "call-declined",
          state: { status: "error", error: { type: "aborted", message: "The user declined this tool call" } },
        },
      ],
    })
  }),
)

// A tool that ends interrupted on its own is not a step failure while a handoff is saving its work: its siblings keep
// running, so a saved call doesn't take the other calls in its step down with it.
const interruptOneOfTwoTools = (how: { handoff: boolean }) =>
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
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    yield* llm.push(
      TestLLM.complete(
        { reason: "tool-calls", usage: { inputTokens: 1, outputTokens: 1 } },
        StreamEvent.toolCall({ id: "call-exits", name: "test", input: {} }),
        StreamEvent.toolCall({ id: "call-sibling", name: "test", input: {} }),
      ),
    )
    const exit = yield* Deferred.make<void>()
    const siblingStarted = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    const stopped = yield* Deferred.make<void>()
    const attempt = yield* steps
      .attempt({
        isLocationClosed: () => false,
        interruption: () => undefined,
        handoffPrepared: () => how.handoff,
        sessionID,
        assistantMessageID,
        agent: Agent.defaultID,
        model,
        prepared: {
          retry: () => Effect.void,
          request: ai.request({ model: model.model, prompt: "Run two tools" }),
          options: {},
          executeTool: (input) =>
            input.call.id === "call-exits"
              ? Deferred.await(exit).pipe(Effect.andThen(Effect.interrupt))
              : Deferred.succeed(siblingStarted, undefined).pipe(
                  Effect.andThen(Deferred.await(release)),
                  Effect.as({ content: [{ type: "text" as const, text: "done" }] }),
                  Effect.onInterrupt(() => Deferred.succeed(stopped, undefined)),
                ),
        },
        retry: () => Effect.succeed({ retry: false }),
        recoverContinuation: true,
        recoverOverflow: Effect.succeed(false),
        recoverSignature: Effect.succeed(false),
      })
      .pipe(Effect.forkChild({ startImmediately: true }))
    yield* Deferred.await(siblingStarted)
    yield* Deferred.succeed(exit, undefined)
    let stoppedWhileWaiting = false
    if (how.handoff) {
      // Nothing should stop the sibling during a handoff, so a moment later it is still waiting.
      yield* Effect.sleep(20)
      stoppedWhileWaiting = yield* Deferred.isDone(stopped)
    } else {
      // The step's failure watch stops the sibling; wait for it, bounded so a regression fails instead of hanging.
      yield* Deferred.await(stopped).pipe(Effect.timeoutOption(Duration.seconds(2)))
    }
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.await(attempt)
    return { stoppedWhileWaiting, stopped: yield* Deferred.isDone(stopped) }
  })

it.live("does not stop a sibling when a call ends interrupted during a Code Mode handoff", () =>
  Effect.gen(function* () {
    const { stoppedWhileWaiting, stopped } = yield* interruptOneOfTwoTools({ handoff: true })
    expect(stoppedWhileWaiting).toBe(false)
    expect(stopped).toBe(false)
  }),
)

// Without that handoff an interrupt-only exit fails the step as it always has, and stops the rest.
it.live("stops a sibling when a call ends interrupted outside a handoff", () =>
  Effect.gen(function* () {
    const { stopped } = yield* interruptOneOfTwoTools({ handoff: false })
    expect(stopped).toBe(true)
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

const failTools = (locationClosed: boolean, ...errors: SessionModelRequest.ExecuteError[]) =>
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
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )
    yield* llm.push(
      TestLLM.complete(
        { reason: "tool-calls", usage: { inputTokens: 1, outputTokens: 1 } },
        ...errors.map((_, index) => StreamEvent.toolCall({ id: String(index), name: "test", input: {} })),
      ),
    )
    const stops: string[] = []
    const ready = yield* Deferred.make<void>()
    const exit = yield* steps
      .attempt({
        isLocationClosed: () => locationClosed,
        interruption: () => undefined,
        stopReason: (reason) => Effect.sync(() => void stops.push(reason)),
        sessionID,
        assistantMessageID,
        agent: Agent.defaultID,
        model,
        prepared: {
          retry: () => Effect.void,
          request: ai.request({ model: model.model, prompt: "Run a tool" }),
          options: {},
          // Both decisions have been made by the time either tool can interrupt its sibling.
          executeTool: ({ call }) =>
            Effect.uninterruptible(
              Effect.gen(function* () {
                const index = Number(call.id)
                yield* index === errors.length - 1 ? Deferred.succeed(ready, undefined) : Deferred.await(ready)
                return yield* Effect.fail(errors[index])
              }),
            ),
        },
        retry: () => Effect.succeed({ retry: false }),
        recoverContinuation: true,
        recoverOverflow: Effect.succeed(false),
        recoverSignature: Effect.succeed(false),
      })
      .pipe(Effect.exit)
    const [message] = yield* SessionHistory.withParts(
      db,
      yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id, assistantMessageID)).all(),
    )
    return { exit, stops, data: message?.data }
  })

it.live("cuts a failed tool's message to the tool output limits", () =>
  Effect.gen(function* () {
    const lines = Array.from({ length: 2_400 }, (_, index) => `line ${index + 1}`)
    const { data } = yield* failTools(false, new Tool.Error({ message: lines.join("\n") }))
    expect(data).toMatchObject({
      content: [
        {
          type: "tool",
          state: {
            status: "error",
            error: {
              message: expect.stringMatching(
                /\nline 1000\n\n\[lines 1001-1400 of 2400 cut \(.+\); full output saved to .+\]\n\nline 1401\n[\s\S]+\nline 2400$/,
              ),
            },
          },
        },
      ],
    })
  }),
)

for (const closed of [false, true]) {
  it.live(`records a permission decline as a user stop (location closed: ${closed})`, () =>
    Effect.gen(function* () {
      const { exit, stops, data } = yield* failTools(closed, new Permission.DeclinedError())
      expect(Exit.hasInterrupts(exit)).toBe(true)
      expect(stops).toEqual(["user"])
      expect(data).toMatchObject({ content: [{ state: { error: { message: "The user declined this tool call" } } }] })
    }),
  )

  it.live(`continues a cancelled permission only after reload (location closed: ${closed})`, () =>
    Effect.gen(function* () {
      const { exit, stops } = yield* failTools(closed, new Permission.CancelledError())
      expect(stops).toEqual([])
      if (closed) return expect(exit).toMatchObject({ value: { _tag: "Completed", needsContinuation: true } })
      expect(Exit.hasInterrupts(exit)).toBe(true)
    }),
  )

  it.live(`distinguishes question dismissal from reload (location closed: ${closed})`, () =>
    Effect.gen(function* () {
      const { exit, stops, data } = yield* failTools(closed, new QuestionTool.CancelledError())
      expect(stops).toEqual(closed ? [] : ["user"])
      expect(Exit.hasInterrupts(exit)).toBe(!closed)
      const message = closed
        ? "Interaction cancelled because the location shut down"
        : "The user dismissed this question"
      expect(data).toMatchObject({ content: [{ state: { error: { message } } }] })
    }),
  )
}

it.live("a user rejection takes precedence over a sibling cancelled by reload", () =>
  Effect.gen(function* () {
    const { exit, stops, data } = yield* failTools(
      true,
      new Permission.CancelledError(),
      new Permission.DeclinedError(),
    )
    expect(Exit.hasInterrupts(exit)).toBe(true)
    expect(stops).toEqual(["user"])
    expect(data).toMatchObject({
      content: [
        { state: { error: { message: expect.stringContaining("location shut down") } } },
        { state: { error: { message: "The user declined this tool call" } } },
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

for (const finish of ["stop", "content-filter"] as const) {
  it.effect(
    `persists context-sized tokens and billed cost onto the assistant message when a step settles with ${finish}`,
    () =>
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
          .values({
            id: sessionID,
            project_id: Project.ID.global,
            slug: "step",
            directory: "/project",
            version: "test",
          })
          .run()
        const model = SessionRunnerModel.resolved(
          languageModel({
            id: "test-model",
            provider: "test",
            api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
          }),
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
          TestLLM.complete({
            reason: finish,
            usage: {
              inputTokens: 180_650,
              nonCachedInputTokens: 150,
              cacheReadInputTokens: 180_000,
              cacheWriteInputTokens: 500,
              outputTokens: 220,
              contextTokens: 90_050,
            },
          }),
        )
        const result = yield* steps
          .attempt({
            isLocationClosed: () => false,
            sessionID,
            assistantMessageID,
            agent: Agent.defaultID,
            model,
            prepared: {
              retry: () => Effect.void,
              request: ai.request({ model: model.model, prompt: "hello" }),
              options: {},
              executeTool: () => Effect.succeed({ content: [{ type: "text", text: "ok" }] }),
            },
            retry: () => Effect.succeed({ retry: false }),
            recoverContinuation: true,
            recoverOverflow: Effect.succeed(false),
            recoverSignature: Effect.succeed(false),
          })
          .pipe(Effect.exit)
        expect(Exit.isSuccess(result)).toBe(finish === "stop")
        const [message] = yield* SessionHistory.withParts(
          db,
          yield* db.select().from(SessionMessageTable).where(eq(SessionMessageTable.id, assistantMessageID)).all(),
        )
        expect(message?.data).toMatchObject({
          tokens: { input: 75, output: 220, reasoning: 0, cache: { read: 89_726, write: 249 } },
        })
        expect(message?.data).not.toHaveProperty("contextTokens")
        // Billed cost uses full billed tokens: (150 * 1 + 220 * 2 + 180_000 * 0.1 + 500 * 0.5) / 1_000_000 = 0.01884
        expect((message?.data as { cost?: number } | undefined)?.cost).toBeCloseTo(0.01884, 10)
      }),
  )

}

it.effect("returns Outcome.EmptyResponse for a stop response without visible text or tool calls", () =>
  Effect.gen(function* () {
    const db = (yield* Database.Service).db
    const llm = yield* TestLLM.Test
    const sessionID = Session.ID.create()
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
      .values({
        id: sessionID,
        project_id: Project.ID.global,
        slug: "step",
        directory: "/project",
        version: "test",
      })
      .run()
    const model = SessionRunnerModel.resolved(
      languageModel({
        id: "test-model",
        provider: "test",
        api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }),
      }),
      {
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        limit: { context: 100_000, output: 1_000 },
        cost: [],
      },
    )

    const runAttempt = (events: readonly StreamEvent[]) =>
      Effect.gen(function* () {
        yield* llm.push(events)
        return yield* steps.attempt({
          isLocationClosed: () => false,
          sessionID,
          assistantMessageID: SessionMessage.ID.create(),
          agent: Agent.defaultID,
          model,
          prepared: {
            retry: () => Effect.void,
            request: ai.request({ model: model.model, prompt: "hello" }),
            options: {},
            executeTool: () => Effect.die("no tools"),
          },
          retry: () => Effect.succeed({ retry: false }),
          recoverContinuation: true,
          recoverOverflow: Effect.succeed(false),
          recoverSignature: Effect.succeed(false),
        })
      })

    expect(
      yield* runAttempt(
        TestLLM.stop(
          StreamEvent.reasoningStart({ id: "r" }),
          StreamEvent.reasoningDelta({ id: "r", text: "thinking" }),
          StreamEvent.reasoningEnd({ id: "r" }),
        ),
      ),
    ).toMatchObject({ _tag: "EmptyResponse" })

    expect(
      yield* runAttempt(
        TestLLM.stop(
          StreamEvent.toolCall({ id: "hosted-1", name: "web_search", input: { query: "q" }, providerExecuted: true }),
          StreamEvent.toolResult({
            id: "hosted-1",
            name: "web_search",
            providerExecuted: true,
            result: { type: "json", value: [] },
          }),
        ),
      ),
    ).toMatchObject({ _tag: "Completed", needsContinuation: false })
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
    languageModel({ id: "test-model", provider: "test", api: ChatCompletions.with({ baseURL: "https://api.openai.com/v1", metadataKey: "openai" }) }),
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
      recoverSignature: Effect.succeed(false),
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
  StreamEvent.raw({ data: { object: "chat.completion.chunk", choices: [{}], ...extra } })
const terminalChunk = (rate: number) =>
  rawChunk({ choices: [{ finish_reason: "stop" }], timings: { predicted_per_second: rate } })

const openSplash = SplashModule.createSplashObserver

for (const fault of ["none", "open", "observeFrame", "finalize"] as const) {
  it.effect(`settles once with a Splash observer fault at ${fault}`, () =>
    Effect.gen(function* () {
      const s = yield* telemetryFixture
      let failures = 0
      const fail = () => {
        failures++
        throw new Error(`observer failed at ${fault}`)
      }
      const spy = spyOn(SplashModule, "createSplashObserver").mockImplementation((input) => {
        if (fault === "open") fail()
        const observer = openSplash(input)
        return fault === "none" ? observer : { ...observer, [fault]: fail }
      })
      yield* Effect.addFinalizer(() => Effect.sync(() => spy.mockRestore()))
      yield* s.llm.push([
        StreamEvent.textStart({ id: "text" }),
        StreamEvent.textDelta({ id: "text", text: "Accepted" }),
        terminalChunk(42),
        StreamEvent.textEnd({ id: "text" }),
        StreamEvent.finish({ reason: "stop", usage: { outputTokens: 2 } }),
      ])
      const outcome = yield* s.attempt({ ...s.base, splashTelemetry: true }, s.assistantMessageID)
      expect(outcome._tag).toBe("Completed")
      const complete = yield* s.awaitComplete()
      expect(failures).toBe(fault === "none" ? 0 : 1)
      expect(yield* s.llm.requests()).toHaveLength(1)
      expect(s.telemetry.filter((event) => event.phase === "complete")).toEqual([complete])
      expect(s.telemetry.some((event) => event.phase === "discard")).toBe(false)
      const rates = complete.measurements.filter((m) => m.metric === "decode-rate" && m.source === "provider-native")
      expect(rates.map((m) => m.tokensPerSecond)).toEqual(fault === "none" ? [42] : [])
    }),
  )
}

for (const stalled of [false, true]) {
  it.effect(`bounds telemetry behind a ${stalled ? "stalled" : "slow"} listener without blocking settlement`, () =>
    Effect.gen(function* () {
      const s = yield* telemetryFixture
      const held = yield* Deferred.make<void>()
      const resume = yield* Deferred.make<void>()
      const released = yield* Deferred.make<void>()
      yield* s.bus.listen((event) => {
        if (event.type !== "session.telemetry" || (event.data as TelemetryData).phase !== "prefill") return Effect.void
        if (Deferred.isDoneUnsafe(held)) return Effect.void
        return Deferred.succeed(held, undefined).pipe(
          Effect.andThen(Deferred.await(resume)),
          Effect.ensuring(Deferred.succeed(released, undefined)),
        )
      })
      // A real Splash frame every 250 ms. The first one is held at the bus while 100 more arrive.
      let now = 0
      const spy = spyOn(SplashModule, "createSplashObserver").mockImplementation((input) =>
        openSplash({ ...input, now: () => (now += 250) }),
      )
      yield* Effect.addFinalizer(() => Effect.sync(() => spy.mockRestore()))
      const progress = (processed: number) =>
        rawChunk({ prompt_progress: { total: 200, cache: 0, processed, time_ms: processed * 250 } })
      yield* s.llm.push(
        Stream.concat(
          Stream.make(progress(1)),
          Stream.unwrap(
            Deferred.await(held).pipe(
              Effect.as(
                Stream.fromIterable([
                  ...Array.from({ length: 100 }, (_, i) => progress(i + 2)),
                  StreamEvent.textStart({ id: "text" }),
                  StreamEvent.textDelta({ id: "text", text: "Finished" }),
                  terminalChunk(42),
                  StreamEvent.textEnd({ id: "text" }),
                  StreamEvent.finish({ reason: "stop", usage: { outputTokens: 2 } }),
                ]),
              ),
            ),
          ),
        ),
      )
      const outcome = yield* s.attempt({ ...s.base, splashTelemetry: true }, s.assistantMessageID)
      expect(outcome._tag).toBe("Completed")
      expect(yield* s.llm.requests()).toHaveLength(1)
      expect(yield* Deferred.isDone(released)).toBe(false)
      if (stalled) yield* TestClock.adjust("15 seconds")
      const interrupted = yield* Deferred.isDone(released)
      yield* Deferred.succeed(resume, undefined)
      const complete = yield* s.awaitComplete()
      expect(interrupted).toBe(stalled)
      const prefill = s.telemetry.filter((event) => event.phase === "prefill")
      expect(prefill).toHaveLength(stalled ? 1 : 2)
      if (stalled) expect(s.telemetry.map((event) => event.phase)).toEqual(["start", "prefill", "complete"])
      else expect(prefill.at(-1)?.measurements[0]).toMatchObject({ processed: 101, total: 200 })
      expect(complete.measurements).toEqual([
        expect.objectContaining({ metric: "prefill-progress", processed: 101, total: 200 }),
        expect.objectContaining({ metric: "decode-rate", tokensPerSecond: 42, source: "provider-native" }),
      ])
      expect(s.telemetry.at(-1)).toBe(complete)
    }),
  )
}

it.effect("accepts Splash native decode at finalize and does not let a later estimate override it", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    const gate = yield* Deferred.make<void>()
    const tailReached = yield* Deferred.make<void>()
    const head = [
      StreamEvent.textStart({ id: "text" }),
      StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }),
      terminalChunk(42),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([StreamEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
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
      StreamEvent.textStart({ id: "text" }),
      StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([StreamEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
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
      StreamEvent.textStart({ id: "text" }),
      StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }),
      terminalChunk(42),
      terminalChunk(41),
    ]
    const stream = Stream.concat(
      Stream.fromIterable(head),
      Stream.unwrap(
        Deferred.succeed(tailReached, undefined).pipe(
          Effect.andThen(Deferred.await(gate)),
          Effect.map(() =>
            Stream.fromIterable([StreamEvent.finish({ reason: "stop", usage: { outputTokens: 120 } })]),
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
          StreamEvent.textStart({ id: "text" }),
          StreamEvent.textDelta({ id: "text", text: "x".repeat(400) }),
        ]),
        Stream.fail(new AIError({ reason: new AIError.InvalidRequest({ message: "attempt discarded" }) })),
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
          StreamEvent.textStart({ id: "replacement-text" }),
          StreamEvent.textDelta({ id: "replacement-text", text: "Replacement answer" }),
        ]),
        Stream.unwrap(
          Deferred.await(gate).pipe(
            Effect.map(() =>
              Stream.fromIterable([
                StreamEvent.textEnd({ id: "replacement-text" }),
                StreamEvent.finish({ reason: "stop", usage: { outputTokens: 10 } }),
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

it.effect("discards provisional native timing on interruption and completes only the replacement attempt", () =>
  Effect.gen(function* () {
    const s = yield* telemetryFixture
    const model = { ...s.base, splashTelemetry: true }
    const consumed = yield* Deferred.make<void>()
    const discarded = yield* Deferred.make<TelemetryData>()
    yield* s.bus.listen((event) =>
      Effect.sync(() => {
        if (event.type !== "session.telemetry") return
        const data = event.data as TelemetryData
        if (data.phase === "discard") Deferred.doneUnsafe(discarded, Effect.succeed(data))
      }),
    )

    // The parser saw a terminal candidate, but the provider stream has not settled.
    yield* s.llm.push(
      Stream.concat(
        Stream.fromIterable([StreamEvent.textStart({ id: "partial" }), terminalChunk(91)]),
        Stream.unwrap(Deferred.succeed(consumed, undefined).pipe(Effect.as(Stream.never))),
      ),
    )
    const first = yield* Effect.forkChild(s.attempt(model, s.assistantMessageID))
    yield* Deferred.await(consumed)
    yield* Fiber.interrupt(first)
    expect(Exit.hasInterrupts(yield* Fiber.await(first))).toBe(true)
    const aborted = yield* Deferred.await(discarded)
    expect(aborted).toMatchObject({ generationState: "stream-ended", measurements: [] })
    expect(s.telemetry.some((event) => event.phase === "complete")).toBe(false)

    yield* s.llm.push([
      StreamEvent.textStart({ id: "next" }),
      StreamEvent.textDelta({ id: "next", text: "Recovered" }),
      StreamEvent.textEnd({ id: "next" }),
      terminalChunk(37),
      StreamEvent.finish({ reason: "stop", usage: { outputTokens: 10 } }),
    ])
    yield* s.attempt(model, s.assistantMessageID)
    const next = yield* s.awaitComplete()
    expect(next.attemptID).not.toBe(aborted.attemptID)
    expect(next.attemptSequence).toBeGreaterThan(aborted.attemptSequence)
    expect(s.telemetry.filter((event) => event.phase === "complete")).toEqual([next])
    expect(s.telemetry.flatMap((event) => event.measurements).some((m) => m.tokensPerSecond === 91)).toBe(false)
    expect(next.measurements.filter((m) => m.metric === "decode-rate")).toEqual([
      expect.objectContaining({ source: "provider-native", tokensPerSecond: 37 }),
    ])
    console.log("same assistant: interrupted timing 91 discarded, replacement alone completed at 37 tok/s")
  }),
)
