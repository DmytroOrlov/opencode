import { filesystemInjection } from "../../server/test/fixture/config-fs"
import { ConfigFallback } from "@opencode/core/config/fallback"
import { filesystem as platformFilesystem } from "@opencode/util/effect/app-node-platform"
import fs from "fs/promises"
import path from "path"
import { expect } from "bun:test"
import { AIError, type LLMRequest } from "@opencode/ai/effect"
import { TestLLM } from "@opencode/ai/testing"
import { Layer, Deferred, Effect, Exit, Fiber, Stream } from "effect"
import {
  withEmbedded,
  location,
  fileFallback,
  resourcePair,
  parkedHost,
  writerHost,
  type Fixture,
} from "./fixture/config-host"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(Layer.empty)

// Titles embed the same prompt in a wrapper. Count the exact foreground
// message and its tools, including on a later turn with retained history.
function lastUser(request: LLMRequest) {
  return request.messages
    .findLast((message) => message.role === "user")
    ?.content.flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("")
}

function isTitle(request: LLMRequest, prompt: string) {
  return request.tools.length === 0 && lastUser(request)?.includes(`<message>\n${prompt}\n</message>`) === true
}

function isTurn(request: LLMRequest, prompt: string) {
  return request.tools.length > 0 && lastUser(request) === prompt
}

const unavailable = () =>
  TestLLM.failAfter(
    new AIError({
      reason: new AIError.Network({ message: "Provider unavailable", transport: "http", operation: "request" }),
    }),
  )

it.live(
  "dispatches a sibling host's staged fallback physically while its commit is still unrenamed",
  () =>
    withEmbedded("opencode-embedded-config-fallback-dispatch-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]
        const pair = yield* resourcePair(configDirectory, injection.layer)
        const renames = () => injection.calls.renames.filter(([, to]) => to === document).length
        const temps = () => injection.calls.writes.filter((write) => write.path.includes(".tmp")).length
        const enqueuedAt = (yield* pair.admission.observation).enqueuedExclusive

        const prompt = "Dispatch the staged fallback marker"
        const title = yield* Deferred.make<void>()
        const fallback = yield* Deferred.make<void>()
        const finish = yield* Deferred.make<void>()
        const a = yield* parkedHost(fixture, configDirectory, hostOverrides, {
          prompt,
          foregroundFirst: true,
          respond: (request) => {
            if (isTitle(request, prompt))
              return Stream.unwrap(
                Effect.gen(function* () {
                  yield* Deferred.succeed(title, undefined)
                  yield* Deferred.await(finish)
                  return Stream.fromIterable(TestLLM.text("Dispatch title", "title"))
                }),
              )
            if (!isTurn(request, prompt)) throw Error("Unexpected request")
            if (request.model.id === "fictional-chat") {
              return Stream.unwrap(Deferred.await(title).pipe(Effect.as(unavailable())))
            }
            // TestLLM enters this stream only after the sender accepted the
            // generation. Hold it while we check the wire and durable document.
            return Stream.unwrap(
              Effect.gen(function* () {
                yield* Deferred.succeed(fallback, undefined)
                yield* Deferred.await(finish)
                return Stream.fromIterable(TestLLM.text("answer", "answer"))
              }),
            )
          },
        })
        yield* a.llm.wait(2).pipe(Effect.timeout("4 seconds"))
        const started = yield* a.llm.requests()
        expect(isTurn(started[0]!, prompt)).toBe(true)
        expect(isTitle(started[1]!, prompt)).toBe(true)
        const writer = yield* writerHost(fixture, configDirectory, hostOverrides)
        const readsAt = injection.readCount(document)
        const queued = yield* Effect.forkScoped(
          writer.experimental.config.update({
            fallback: { providerID: "custom", model: "fallback-chat", variant: "high" },
          }),
        )
        // The sibling's intent is staged and parked at A's lease: staging follows validation and precedes admission,
        // so its value is effective to this resource while its document is still untouched.
        yield* injection.awaitedReads(document, readsAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("writer never reached its config owner"),
          }),
        )
        yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("writer never entered production's exclusive queue"),
          }),
        )
        const staged = yield* pair.fallbackIntent.current()
        expect(staged.override.type).toBe("some")
        expect(yield* pair.fallbackIntent.committedRevision(), "a staged intent must not look committed").toBe(0)
        expect(renames()).toBe(0)
        expect(temps()).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).not.toContain("fallback-chat")

        // The retry's physical request arrives while that commit is still unmade, and it is attributed to the staged
        // fallback rather than to the primary the request began on.
        yield* a.gate.release
        // The retried attempt arrives, counted as an arrival of this host rather than waited on as a duration: a third
        // request has been sent.
        yield* a.llm.wait(3).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the retry never reached its request"),
          }),
        )
        yield* Deferred.await(fallback).pipe(Effect.timeout("8 seconds"))
        const dispatched = yield* a.llm.requests()
        expect(dispatched.length).toBe(3)
        // The variant a staged selection carries has to reach the physical request, not just the model ID: this
        // provider model declares `variants: [{ id: "high", settings: { temperature } }]`, and the resolver applies
        // those settings to the model it dispatches (`model-resolver.ts` `withVariant`). The failed attempt ran on
        // the primary the request began on and carries no such setting; the retry carries it.
        const variantSetting = (request: LLMRequest | undefined) =>
          (request?.model.options?.native as { readonly temperature?: unknown } | undefined)?.temperature
        const attempts = dispatched.filter((request) => isTurn(request, prompt))
        expect(attempts.length).toBe(2)
        expect(attempts[0]?.model).toMatchObject({ provider: "custom", id: "fictional-chat" })
        expect(variantSetting(attempts[0]), "the primary attempt carried the staged variant's setting").toBeUndefined()
        expect(attempts[1]?.model).toMatchObject({ provider: "custom", id: "fallback-chat" })
        expect(variantSetting(attempts[1]), "the retry was not physically dispatched on the staged variant").toBe(0.317)
        // At this same instant the staging writer has committed nothing: the retry outran the rename, the temp write
        // and the durable bytes of the selection it was dispatched on.
        expect(renames(), "the retry outran the staging writer's rename").toBe(0)
        expect(temps()).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).not.toContain("fallback-chat")

        // A's generation settles, its lease releases, and only then does the staging writer's rename land.
        yield* Deferred.succeed(finish, undefined)
        yield* a.opencode.experimental.session
          .wait({ sessionID: a.session.id })
          .pipe(
            Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("A's generation never settled") }),
          )
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the staging writer never committed"),
          }),
        )
        expect(renames()).toBe(1)
        expect(temps()).toBe(1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "fallback-chat"')
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"variant": "high"')
        expect(yield* pair.fallbackIntent.committedRevision()).toBe(1)
        // Already-dispatched attempts keep their attribution: the retry is never relabelled by the later commit,
        // and neither its model nor the variant setting that model was dispatched with changes afterwards.
        const finalRequests = yield* a.llm.requests()
        expect(finalRequests.length).toBe(3)
        expect(isTurn(finalRequests[2]!, prompt)).toBe(true)
        expect(finalRequests[2]?.model).toMatchObject({ provider: "custom", id: "fallback-chat" })
        expect(variantSetting(finalRequests[2]), "a committed document relabelled an already-dispatched attempt").toBe(
          0.317,
        )
      }),
    ),
  30_000,
)

// The same production queue and cancellation checks run independently
// for the config reader and for a later physical dispatch.
const cancelWriter = Effect.fnUntraced(function* (fixture: Fixture, respond?: TestLLM.Responder) {
  const injection = filesystemInjection()
  const configDirectory = path.join(fixture.directory, "config")
  const document = path.join(configDirectory, "opencode.jsonc")
  yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
  yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
  const hostOverrides = [platformFilesystem.replace(injection.layer)]
  const pair = yield* resourcePair(configDirectory, injection.layer)
  const enqueuedAt = (yield* pair.admission.observation).enqueuedExclusive

  const a = yield* parkedHost(fixture, configDirectory, hostOverrides, respond && { respond })
  const writer = yield* writerHost(fixture, configDirectory, hostOverrides)
  const readsAt = injection.readCount(document)
  const queued = yield* Effect.forkScoped(
    writer.experimental.config.update({
      fallback: { providerID: "test", model: "cancelled-writer", variant: "high" },
    }),
  )
  // Cancel AFTER production reports the writer staged and parked at the exclusive grant, so what follows
  // distinguishes a cancelled owner from one that never started.
  yield* injection.awaitedReads(document, readsAt + 1).pipe(
    Effect.timeoutOrElse({
      duration: "4 seconds",
      orElse: () => Effect.die("writer never reached its config owner"),
    }),
  )
  yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
    Effect.timeoutOrElse({
      duration: "4 seconds",
      orElse: () => Effect.die("writer never entered the exclusive queue"),
    }),
  )
  expect((yield* pair.fallbackIntent.current()).override.type).toBe("some")

  // The REQUEST is cancelled while host B stays open: the client call returns, and the assertions below are
  // about the OWNER, exactly as the server's wire keepers phrase them.
  yield* Fiber.interrupt(queued)
  const outcome = yield* Fiber.await(queued)
  // The cancelled request's OWN termination read straight off the fiber: an interruption, not a completion.
  // Wrapping the read in `Effect.exit` would report success for any outcome, including a request that never
  // stopped, so it is not evidence at all.
  expect(Exit.hasInterrupts(outcome)).toBe(true)
  expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(0)
  expect(injection.calls.writes.filter((write) => write.path.includes(".tmp")).length).toBe(0)
  // A's lease is untouched by another host's cancellation: it is still the only holder.
  const cancelled = yield* pair.admission.observation
  expect(cancelled.sharedReaders).toBe(1)
  expect(cancelled.writer).toBe(false)
  // A settles, and the cancelled owner's queue position and staged override are both gone: nothing was granted
  // to it, nothing of it is still waiting, and its override was retired rather than left effective.
  yield* a.gate.release
  yield* a.opencode.experimental.session.wait({ sessionID: a.session.id }).pipe(Effect.timeout("8 seconds"))
  const settled = yield* pair.admission.observation
  expect(settled.queuedExclusive).toBe(0)
  expect(settled.grantedExclusive).toBe(enqueuedAt)
  expect((yield* pair.fallbackIntent.current()).override.type).toBe("none")
  // The cancelled host is still open, and a later writer of the same resource commits exactly once. Its
  // selection is one this host can actually dispatch, so the recovery below has a real fallback to resolve.
  yield* writer.experimental.config.update({ fallback: { providerID: "custom", model: "fallback-chat" } })
  expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(1)
  expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "fallback-chat"')

  return { a, pair, injection, document }
})

it.live(
  "cancelling the queued writer's request with its host open retires only its own position and override",
  () =>
    withEmbedded("opencode-embedded-config-cancel-request-", (fixture) =>
      Effect.gen(function* () {
        const { a, pair, document } = yield* cancelWriter(fixture)
        const current = yield* ConfigFallback.resolveRuntime(
          pair.fallbackIntent,
          a.opencode.config
            .get({ location: location(fixture) })
            .pipe(Effect.map((entries) => fileFallback(entries, document))),
        )
        expect(current.selection).toMatchObject({ providerID: "custom", model: "fallback-chat" })
        expect(current.staged).toBe(false)
      }),
    ),
  30_000,
)

it.live(
  "recovers with the committed fallback after cancelling a queued writer",
  () =>
    withEmbedded("opencode-embedded-recover-after-cancel-", (fixture) =>
      Effect.gen(function* () {
        const prompt = "Recover after the abandoned intent"
        const { a, pair, injection, document } = yield* cancelWriter(fixture, (request) => {
          if (isTurn(request, prompt) && request.model.id === "fictional-chat") return unavailable()
          return TestLLM.text("answer", "answer")
        })
        yield* a.opencode.sessions.prompt({ sessionID: a.session.id, text: prompt })
        yield* a.llm.wait(4).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the recovery retry never reached its request"),
          }),
        )
        const recovered = yield* a.llm.requests()
        expect(recovered.length).toBe(4)
        expect(recovered.filter((request) => isTitle(request, "Hold the lease")).length).toBe(1)
        expect(recovered.filter((request) => isTurn(request, "Hold the lease")).length).toBe(1)
        expect(isTurn(recovered[2]!, prompt)).toBe(true)
        expect(isTurn(recovered[3]!, prompt)).toBe(true)
        expect(recovered[2]?.model).toMatchObject({ provider: "custom", id: "fictional-chat" })
        expect(recovered[3]?.model).toMatchObject({ provider: "custom", id: "fallback-chat" })
        const dispatchedModels = recovered.map((request) => `${request.model.provider}/${request.model.id}`)
        expect(dispatchedModels, "the abandoned selection reached the provider").not.toContain("test/cancelled-writer")
        yield* a.opencode.experimental.session
          .wait({ sessionID: a.session.id })
          .pipe(Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("A's recovery never settled") }))
        expect((yield* pair.fallbackIntent.current()).override.type).toBe("none")
        expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(1)
      }),
    ),
  30_000,
)
