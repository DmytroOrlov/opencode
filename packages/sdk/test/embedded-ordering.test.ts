import type { ResourceCoordination } from "@opencode/core/effect/resource-coordination"
import { filesystemInjection } from "../../server/test/fixture/config-fs"
import { filesystem as platformFilesystem } from "@opencode/util/effect/app-node-platform"
import fs from "fs/promises"
import path from "path"
import { expect } from "bun:test"
import { Layer, Deferred, Effect, Fiber, Schedule } from "effect"
import { withEmbedded, location, resourcePair, parkedHost, writerHost } from "./fixture/config-host"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(Layer.empty)

function staging(pair: ResourceCoordination.Pair) {
  // The staged selection this resource resolves right now, read from the intent owner itself: "none" when
  // nothing is staged, and the model ID of whatever value is.
  const staged = Effect.fnUntraced(function* () {
    const snapshot = yield* pair.fallbackIntent.current()
    return snapshot.override.type === "none" || snapshot.override.value === null
      ? "none"
      : snapshot.override.value.model
  })
  // A read starts before validation and staging. Wait for the owner to
  // publish the selection while a separate gate still prevents commit.
  const stagedAs = (want: string) =>
    staged().pipe(
      Effect.repeat({
        until: (value: string) => value === want,
        schedule: Schedule.spaced("10 millis"),
      }),
      Effect.timeoutOrElse({
        duration: "4 seconds",
        orElse: () => Effect.die(`${want} never became the staged intent`),
      }),
    )
  return { staged, stagedAs }
}

it.live(
  "orders three hosts on one resource so the earlier entry commits first and the newest intent survives",
  () =>
    withEmbedded("opencode-embedded-config-entry-order-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]
        const pair = yield* resourcePair(configDirectory, injection.layer)
        const temps = () => injection.calls.writes.filter((write) => write.path.includes(".tmp"))
        const renames = () => injection.calls.renames.filter(([, to]) => to === document)
        const enqueuedAt = (yield* pair.admission.observation).enqueuedExclusive

        // A holds the generation lease, so no writer can reach its commit boundary yet.
        const a = yield* parkedHost(fixture, configDirectory, hostOverrides)

        // B enters Config's owner first: it validates, stages its value, and parks at the lease A still holds.
        const b = yield* writerHost(fixture, configDirectory, hostOverrides)
        const queuedB = yield* Effect.forkScoped(
          b.experimental.config.update({ shell: "zsh", fallback: { providerID: "test", model: "earlier-entry" } }),
        )
        yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never entered production's exclusive queue"),
          }),
        )
        const stagedByB = yield* pair.fallbackIntent.current()
        expect(stagedByB.override.type).toBe("some")
        expect((stagedByB.override as { readonly value?: { readonly model?: string } }).value?.model).toBe(
          "earlier-entry",
        )
        expect(renames().length).toBe(0)
        expect(temps().length).toBe(0)

        // Delay C's first read to reproduce a slow filesystem. Observing that
        // read alone used to let B commit before C had staged anything.
        const { staged, stagedAs } = staging(pair)
        const readsAfterB = injection.readCount(document)
        const c = yield* writerHost(fixture, configDirectory, hostOverrides)
        const delayed = yield* Deferred.make<void>()
        injection.armReadGate(document, delayed, readsAfterB)
        const queuedC = yield* Effect.forkScoped(
          c.experimental.config.update({ shell: "fish", fallback: { providerID: "test", model: "newest-intent" } }),
        )
        yield* Effect.addFinalizer(() => Deferred.succeed(delayed, undefined))
        yield* injection.awaitedReads(document, readsAfterB + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("C never reached its first read"),
          }),
        )
        expect(yield* staged()).toBe("earlier-entry")
        yield* Deferred.succeed(delayed, undefined)
        yield* stagedAs("newest-intent")
        expect(yield* staged()).toBe("newest-intent")
        // C has reached validation but not the queue: it waits at its own commit boundary for the earlier entry to
        // retire, so exactly one exclusive acquisition has entered this admission so far, and nothing is durable.
        const waitingC = yield* pair.admission.observation
        expect(waitingC.enqueuedExclusive).toBe(enqueuedAt + 1)
        expect(waitingC.sharedReaders).toBe(1)
        expect(waitingC.writer).toBe(false)
        expect(temps().length).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')

        // The rename gate parks the FIRST durable replacement attempt, so the ordering snapshot below is taken while
        // B is mid-commit and C has not started its own.
        const parkedRename = yield* Deferred.make<void>()
        injection.armRenameGate(parkedRename)
        yield* Effect.addFinalizer(() => Deferred.succeed(parkedRename, undefined))
        yield* a.gate.release
        yield* a.opencode.experimental.session
          .wait({ sessionID: a.session.id })
          .pipe(
            Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("A's generation never settled") }),
          )
        yield* injection
          .awaitedRenames(1)
          .pipe(Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("B never reached its rename") }))
        expect(renames().length).toBe(1)
        expect(temps().length).toBe(1)
        // B's temporary document is its own patch over the bytes it validated, carrying none of C's choice: a newer
        // host's staged intent cannot leak backwards into an earlier commit.
        expect(temps()[0]!.content).toContain('"shell": "zsh"')
        expect(temps()[0]!.content).toContain("earlier-entry")
        expect(temps()[0]!.content).not.toContain("fish")
        // C's intent is still the newest staged value while B's rename is parked, and the parked attempt is not a
        // commit: the document on disk is still the seeded one, and C has written nothing.
        const parked = yield* pair.fallbackIntent.current()
        expect((parked.override as { readonly value?: { readonly model?: string } }).value?.model).toBe("newest-intent")
        expect(yield* pair.fallbackIntent.committedRevision(), "a rename parked mid-commit is not a commit").toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')
        expect(temps().length).toBe(1)

        // B's rename lands, and only then does C's commit boundary open: C re-applies its patch on top of B's
        // committed bytes rather than the bytes it validated, and B never revisits a document C already replaced.
        yield* Deferred.succeed(parkedRename, undefined)
        yield* Fiber.join(queuedB).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("B never committed") }),
        )
        yield* Fiber.join(queuedC).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("C never committed") }),
        )
        const temporary = temps()
        expect(renames().length).toBe(2)
        expect(temporary.length).toBe(2)
        // The first temporary document is B's: its own patch over the seeded bytes, with none of C's choice in it.
        expect(temporary[0]!.content).toContain('"shell": "zsh"')
        expect(temporary[0]!.content).toContain("earlier-entry")
        expect(temporary[0]!.content).not.toContain("fish")
        // The second is C's, applied on top of B's commit: the newest patch wins where they touch, and B's unrelated
        // change stays durable, so C never rewrote B's document from a stale snapshot.
        expect(temporary[1]!.content).toContain('"shell": "fish"')
        expect(temporary[1]!.content).toContain("newest-intent")
        expect(temporary[1]!.content).not.toContain("earlier-entry")
        const bytes = yield* Effect.promise(() => fs.readFile(document, "utf8"))
        expect(bytes).toContain('"shell": "fish"')
        expect(bytes).toContain('"model": "newest-intent"')
        expect(yield* pair.fallbackIntent.committedRevision()).toBe(2)
        const finalIntent = yield* pair.fallbackIntent.current()
        // A committed document retires the staged intent it carried, so the newest value is durable rather than staged,
        // and the earlier entry's value is gone from both the document and the queue of intents.
        expect(finalIntent.override.type).toBe("none")
        // Nothing of the withheld window is stranded. A queue position that is retired and re-entered keeps its entry
        // count, so the grants are read directionally.
        const drained = yield* pair.admission.observation
        expect(drained.queuedExclusive).toBe(0)
        expect(drained.sharedReaders).toBe(0)
        expect(drained.writer).toBe(false)
        expect(drained.enqueuedExclusive).toBeGreaterThanOrEqual(enqueuedAt + 2)
        expect(drained.grantedExclusive).toBeGreaterThanOrEqual(enqueuedAt + 2)
        expect(
          (yield* Effect.promise(() => fs.readdir(configDirectory))).filter((name) => name.startsWith(".")),
        ).toEqual([])
      }),
    ),
  30_000,
)

it.live(
  "refuses a late validation's intent when a newer entry already staged, and keeps durable writes in entry order",
  () =>
    withEmbedded("opencode-embedded-config-late-validation-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]
        const pair = yield* resourcePair(configDirectory, injection.layer)
        const temps = () => injection.calls.writes.filter((write) => write.path.includes(".tmp"))
        const renames = () => injection.calls.renames.filter(([, to]) => to === document)
        const enqueuedAt = (yield* pair.admission.observation).enqueuedExclusive
        const { staged, stagedAs } = staging(pair)

        // The test holds a SHARED lease of the resource itself, so neither writer can pass its commit boundary while
        // the validation window below is open. Both still reach their boundaries and queue there, which is what turns
        // the queue counters into readable evidence instead of a timing assumption.
        const lease = yield* pair.admission.acquireShared
        const b = yield* writerHost(fixture, configDirectory, hostOverrides)
        const c = yield* writerHost(fixture, configDirectory, hostOverrides)
        // Both writers' protected readers are warmed first, so their config owners have already read the document
        // and the next reads of it can only be updates' own candidate reads.
        yield* b.config.get({ location: location(fixture) })
        yield* c.config.get({ location: location(fixture) })
        // The update's own flow reads the document twice before it can stage: once on the way into the update owner
        // and once as its candidate read, AFTER reserving its entry position. Arming after `readsAt + 1` therefore
        // lets the first of these through and parks exactly the candidate read, which is the point the ordering
        // hinges on: the entry position is already reserved and open while B is suspended.
        const readsAt = injection.readCount(document)
        const validation = yield* Deferred.make<void>()
        injection.armReadGate(document, validation, readsAt + 1)

        // B enters the update owner FIRST: it reserves its entry position and then pauses inside candidate validation.
        const queuedB = yield* Effect.forkScoped(
          b.experimental.config.update({ shell: "zsh", fallback: { providerID: "test", model: "late-validation" } }),
        )
        yield* injection.awaitedReads(document, readsAt + 2).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never reached its own candidate read"),
          }),
        )
        // B is the ONLY update in flight, so the read this gate parked can only be B's own candidate read: its entry
        // position is reserved and open, and staging follows validation, so this resource still carries no intent and
        // no writer has reached its commit boundary.
        expect(yield* staged()).toBe("none")
        expect(renames().length).toBe(0)
        expect(temps().length).toBe(0)
        expect((yield* pair.admission.observation).enqueuedExclusive).toBe(enqueuedAt)

        // C enters LATER, validates unimpeded and stages its newer intent while B is still inside validation. Its
        // patch touches only `fallback`, so whatever it commits must carry the other writer's change.
        const queuedC = yield* Effect.forkScoped(
          c.experimental.config.update({ fallback: { providerID: "test", model: "newer-intent" } }),
        )
        // Two more reads of the document: C's way-in read and its own candidate read, both unimpeded because the
        // gate armed above parks exactly one read and disarms as it does.
        yield* injection.awaitedReads(document, readsAt + 4).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("C never reached its own candidate read"),
          }),
        )
        yield* stagedAs("newer-intent")
        const newer = yield* pair.fallbackIntent.current()
        expect(yield* staged()).toBe("newer-intent")
        expect(newer.revision).toBeGreaterThan(0)
        // Decisive ordering, and not a timing assumption: neither writer has reached its commit boundary at all (no
        // entry and no grant), so B's update is still suspended on the read gate this test has not opened — B had
        // NOT finished validating at the instant C's intent became effective — while C is held at `awaitPredecessors`
        // by B's still-open entry position. B forked first and is the first fiber to read, so the gated read is its
        // own candidate read.
        const boundary = yield* pair.admission.observation
        expect(boundary.enqueuedExclusive).toBe(enqueuedAt)
        expect(boundary.queuedExclusive).toBe(0)
        expect(boundary.writer).toBe(false)
        expect(boundary.grantedExclusive).toBe(enqueuedAt)
        expect(boundary.sharedReaders).toBe(1)
        expect(renames().length).toBe(0)
        expect(temps().length).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')

        // The negative that matters: B's validation resumes AFTER C staged, it completes normally, and its late
        // stage is REFUSED — the effective intent stays C's, at C's revision, rather than being replaced by the
        // older entry's value. `stageValidated` refuses a position at or below the current revision, so that refusal
        // is itself the entry-order proof. B's first durable replacement is parked as it reaches it, so the
        // snapshots below cannot race with each other.
        const parkedFirst = yield* Deferred.make<void>()
        injection.armRenameGate(parkedFirst)
        yield* Deferred.succeed(validation, undefined)
        yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never reached its commit boundary after its late validation"),
          }),
        )
        const late = yield* pair.fallbackIntent.current()
        expect(yield* staged()).toBe("newer-intent")
        expect(late.revision).toBe(newer.revision)
        const queued = yield* pair.admission.observation
        // B is the only entry at that boundary and the test's shared lease withholds its grant; C has still not
        // entered it, and B wrote nothing durable yet, so neither the document nor the committed revision moved.
        expect(queued.queuedExclusive).toBe(1)
        expect(queued.writer).toBe(false)
        expect(queued.grantedExclusive).toBe(enqueuedAt)
        expect(queued.sharedReaders).toBe(1)
        expect(temps().length).toBe(0)
        expect(yield* pair.fallbackIntent.committedRevision(), "an entry position is not a commit").toBe(0)
        // The lease goes, so the earlier entry is admitted first and commits first.
        yield* lease.release
        yield* injection
          .awaitedRenames(1)
          .pipe(Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("B never reached its rename") }))
        // B's entry, being the earlier one, commits FIRST, and it re-applies its own candidate over the bytes it
        // reads at commit time — the seeded ones — so C's intent stays staged and uncommitted under B's write.
        expect(renames().length).toBe(1)
        expect(temps()[0]!.content).toContain('"shell": "zsh"')
        expect(temps()[0]!.content).toContain("late-validation")
        expect(temps()[0]!.content).not.toContain("newer-intent")
        expect(yield* pair.fallbackIntent.committedRevision(), "a rename parked mid-commit is not a commit").toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')

        // B then retires its own position and clears only if it were current — it is not, so the newer staged intent
        // survives B's retirement instead of being erased by it. C's boundary opens at that point, and its patch is
        // re-applied against B's COMMITTED bytes, so B's unrelated key survives underneath C's newer choice.
        const parkedSecond = yield* Deferred.make<void>()
        injection.armRenameGate(parkedSecond)
        yield* Deferred.succeed(parkedFirst, undefined)
        yield* Fiber.join(queuedB).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("B never committed") }),
        )
        expect(yield* pair.fallbackIntent.committedRevision()).toBe(1)
        expect(yield* staged()).toBe("newer-intent")
        const afterB = yield* pair.fallbackIntent.current()
        expect(afterB.revision).toBe(newer.revision)
        const bytesB = yield* Effect.promise(() => fs.readFile(document, "utf8"))
        expect(bytesB).toContain('"shell": "zsh"')
        expect(bytesB).toContain("late-validation")
        expect(bytesB).not.toContain("newer-intent")
        yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 2).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("C never reached its commit boundary after the earlier entry retired"),
          }),
        )
        yield* injection
          .awaitedRenames(2)
          .pipe(Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("C never reached its rename") }))
        expect(temps().length).toBe(2)
        expect(temps()[1]!.content).toContain('"shell": "zsh"')
        expect(temps()[1]!.content).toContain("newer-intent")
        expect(temps()[1]!.content).not.toContain("late-validation")
        expect(temps()[1]!.content).not.toContain('"shell": "bash"')
        yield* Deferred.succeed(parkedSecond, undefined)
        yield* Fiber.join(queuedC).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("C never committed") }),
        )
        const bytes = yield* Effect.promise(() => fs.readFile(document, "utf8"))
        expect(bytes).toContain('"shell": "zsh"')
        expect(bytes).toContain('"model": "newer-intent"')
        expect(bytes).not.toContain("late-validation")
        expect(yield* pair.fallbackIntent.committedRevision()).toBe(2)
        // C's own commit retires the intent it carried, so the newest value is durable rather than staged.
        expect(yield* staged()).toBe("none")
        const drained = yield* pair.admission.observation
        expect(drained.queuedExclusive).toBe(0)
        expect(drained.sharedReaders).toBe(0)
        expect(drained.writer).toBe(false)
        expect(drained.enqueuedExclusive).toBe(enqueuedAt + 2)
        expect(drained.grantedExclusive).toBe(enqueuedAt + 2)
        expect(
          (yield* Effect.promise(() => fs.readdir(configDirectory))).filter((name) => name.startsWith(".")),
        ).toEqual([])
      }),
    ),
  30_000,
)
