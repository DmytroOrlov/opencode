import { filesystemInjection } from "../../server/test/fixture/config-fs"
import { filesystem as platformFilesystem } from "@opencode/util/effect/app-node-platform"
import fs from "fs/promises"
import path from "path"
import { expect } from "bun:test"
import { Plugin } from "@opencode/plugin/effect"
import { Layer, Effect, Fiber } from "effect"
import {
  withEmbedded,
  location,
  fileFallback,
  resourcePair,
  parkedHost,
  writerHost,
  generationHost,
} from "./fixture/config-host"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(Layer.empty)

/**
 * Cross-host Config resource coordination, through the public SDK only.
 *
 * Two hosts over ONE config directory must share one admission and one fallback-intent owner, because both write the
 * same durable document. A parked generation in host A therefore withholds host B's durable commit, and nothing here
 * injects either owner: the sharing has to come from the route graph's own resource borrow. A/B/C ordering,
 * cancellation and disposal each get their own case below, and every wait is a Deferred or a recorded operation
 * the production path itself resolves.
 */
it.live(
  "withholds one host's durable config commit while another host on the same directory holds a generation lease",
  () =>
    withEmbedded("opencode-embedded-config-resource-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        // The real-filesystem recorder, injected the way the server's own wire tests do, so a rename is proof that
        // the production writer reached its commit boundary rather than a mock claiming to.
        const hostOverrides = [platformFilesystem.replace(injection.layer)]

        // Host A parks inside its own provider request, which runs in the drain that run-coordinator.ts:119 wraps
        // in `acquireShared`: the lease it holds is production's, and its terminal is what releases it.
        const a = yield* parkedHost(fixture, configDirectory, hostOverrides)
        const second = yield* writerHost(fixture, configDirectory, hostOverrides)

        // Both protected readers are warm BEFORE the competing write. A fresh GET after the commit alone cannot
        // prove cross-host reconciliation of an already-loaded Config owner, so these same two hosts read here.
        const beforeFirst = yield* a.opencode.config.get({ location: location(fixture) })
        const beforeSecond = yield* second.config.get({ location: location(fixture) })
        expect(fileFallback(beforeFirst, document)).toBeUndefined()
        expect(fileFallback(beforeSecond, document)).toBeUndefined()

        const renames = () => injection.calls.renames.filter(([, to]) => to === document).length
        const temps = () => injection.calls.writes.filter((write) => write.path.includes(".tmp")).length
        const renamesAt = renames()
        const tempsAt = temps()
        const readsAt = injection.readCount(document)
        // Production's own queue, read through the pair the route graph borrowed for this resource. A fresh pair
        // would report nothing here, so an unshared pair in either host makes the waits below time out instead of
        // passing quietly.
        const pair = yield* resourcePair(configDirectory, injection.layer)
        const enqueuedAt = (yield* pair.admission.observation).enqueuedExclusive
        expect((yield* pair.admission.observation).sharedReaders, "A holds no production shared lease").toBe(1)

        const queued = yield* Effect.forkScoped(
          second.experimental.config.update({
            fallback: { providerID: "test", model: "cross-host", variant: "high" },
          }),
        )
        // The candidate read is B's own validation, which precedes admission: reaching it proves B entered Config's
        // owner, and what follows is the only remaining gate before the rename.
        yield* injection.awaitedReads(document, readsAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never reached its config owner"),
          }),
        )
        expect(renames()).toBe(renamesAt)
        expect(temps()).toBe(tempsAt)
        expect(queued.pollUnsafe()).toBeUndefined()
        // One read only: the re-validation that follows the exclusive grant has not run, so B is queued at the
        // admission A still holds, not merely slow elsewhere.
        expect(injection.readCount(document)).toBe(readsAt + 1)
        // The queue itself, not an inference: production reports B parked in the exclusive queue with A's lease the
        // only live holder, and no exclusive grant handed out yet.
        yield* pair.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never entered production's exclusive queue"),
          }),
        )
        const parked = yield* pair.admission.observation
        // Authoritative enqueue, not an inference: production reports an exclusive acquisition entered THIS admission
        // with A's shared lease the only holder and no exclusive grant handed out yet.
        expect(parked.enqueuedExclusive).toBeGreaterThanOrEqual(enqueuedAt + 1)
        expect(parked.grantedExclusive).toBe(enqueuedAt)
        expect(parked.writer).toBe(false)
        expect(parked.sharedReaders).toBe(1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')

        // A's terminal releases its lease, so B's exclusive grant follows and its own re-validation runs.
        yield* a.gate.release
        yield* a.opencode.experimental.session.wait({ sessionID: a.session.id }).pipe(Effect.timeout("8 seconds"))
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("queued B never committed") }),
        )
        expect(renames()).toBe(renamesAt + 1)
        expect(temps()).toBe(tempsAt + 1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "cross-host"')
        // The queue is drained: the grant eventually reached the withheld writer, A's lease is gone, and no waiter
        // of the withheld window is left behind.
        const settled = yield* pair.admission.observation
        expect(settled.grantedExclusive).toBeGreaterThanOrEqual(enqueuedAt + 1)
        expect(settled.queuedExclusive).toBe(0)
        expect(settled.writer).toBe(false)
        expect(settled.sharedReaders).toBe(0)
        // The single rename consumed the single temp file: no orphan, no second writer.
        expect(injection.calls.renames.filter(([, to]) => to === document)[renamesAt]![0]).toBe(
          injection.calls.writes.filter((write) => write.path.includes(".tmp"))[tempsAt]!.path,
        )

        // Both hosts' warmed protected reads see the committed document, which is the shared intent owner's job:
        // neither graph was rebuilt for this.
        const inFirst = yield* a.opencode.config.get({ location: location(fixture) })
        const inSecond = yield* second.config.get({ location: location(fixture) })
        expect(fileFallback(inFirst, document)).toMatchObject({ model: "cross-host" })
        expect(fileFallback(inSecond, document)).toMatchObject({ model: "cross-host" })
      }),
    ),
  20_000,
)

it.live(
  "coordinates only the same config resource: a host on another directory commits while the first holds its lease",
  () =>
    withEmbedded("opencode-embedded-config-resource-isolation-", (fixture) =>
      Effect.gen(function* () {
        const firstDirectory = path.join(fixture.directory, "config-a")
        const secondDirectory = path.join(fixture.directory, "config-b")
        const firstDocument = path.join(firstDirectory, "opencode.jsonc")
        const secondDocument = path.join(secondDirectory, "opencode.jsonc")
        yield* Effect.promise(() =>
          Promise.all([fs.mkdir(firstDirectory, { recursive: true }), fs.mkdir(secondDirectory, { recursive: true })]),
        )
        yield* Effect.promise(() =>
          Promise.all([
            fs.writeFile(firstDocument, `{ "shell": "bash" }\n`),
            fs.writeFile(secondDocument, `{ "shell": "bash" }\n`),
          ]),
        )
        const injection = filesystemInjection()
        const hostOverrides = [platformFilesystem.replace(injection.layer)]
        // A parks in its own provider request, in the OTHER config resource.
        const a = yield* parkedHost(fixture, firstDirectory, hostOverrides)
        const second = yield* writerHost(fixture, secondDirectory, hostOverrides)

        const renames = () => injection.calls.renames.filter(([, to]) => to === secondDocument).length
        // A's generation is still in flight: its terminal has not been reached, so its shared lease is still open
        // while this other resource's writer commits.
        const holding = yield* Effect.forkScoped(a.opencode.experimental.session.wait({ sessionID: a.session.id }))
        yield* second.experimental.config.update({
          fallback: { providerID: "test", model: "other-resource", variant: "high" },
        })
        expect(holding.pollUnsafe(), "A's generation settled early").toBeUndefined()
        // Coordination is keyed by resource, never process-wide: a lease in one config resource cannot withhold
        // a writer of another one.
        expect(renames(), JSON.stringify(injection.calls.renames)).toBe(1)
        expect(yield* Effect.promise(() => fs.readFile(secondDocument, "utf8"))).toContain('"model": "other-resource"')
        // The other resource's document was never touched, and its host's config view carries no leaked intent.
        expect(injection.calls.renames.filter(([, to]) => to === firstDocument).length).toBe(0)
        const inFirst = yield* a.opencode.config.get({ location: location(fixture) })
        expect(fileFallback(inFirst, firstDocument)).toBeUndefined()
        expect(yield* Effect.promise(() => fs.readFile(firstDocument, "utf8"))).toContain('"shell": "bash"')
      }),
    ),
  20_000,
)

it.live(
  "interrupting a live host's active session releases its lease so the queued writer commits, then it generates again",
  () =>
    withEmbedded("opencode-embedded-config-resource-interrupt-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]

        const a = yield* parkedHost(fixture, configDirectory, hostOverrides)
        const b = yield* writerHost(fixture, configDirectory, hostOverrides)

        const renames = () => injection.calls.renames.filter(([, to]) => to === document).length
        const temps = () => injection.calls.writes.filter((write) => write.path.includes(".tmp")).length
        const renamesAt = renames()
        const tempsAt = temps()
        const readsAt = injection.readCount(document)

        const queued = yield* Effect.forkScoped(
          b.experimental.config.update({ fallback: { providerID: "test", model: "interrupted-release" } }),
        )
        yield* injection.awaitedReads(document, readsAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never reached its config owner"),
          }),
        )
        expect(renames()).toBe(renamesAt)
        expect(temps()).toBe(tempsAt)
        expect(queued.pollUnsafe()).toBeUndefined()

        // Cancellation of the SESSION, not the host: A stays live and reports its own interruption.
        const interrupt = yield* a.opencode.sessions.interrupt({ sessionID: a.session.id })
        expect(interrupt.interrupted).toBe(true)

        // A's terminal settlement releases the lease, and B's queued exclusive grant follows in the same resource.
        // Opening the gate also lets any later request through; the interrupted request never resumes.
        yield* a.gate.release
        yield* a.opencode.experimental.session.wait({ sessionID: a.session.id }).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("A's interrupted generation never settled"),
          }),
        )
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("queued B never committed"),
          }),
        )
        expect(renames()).toBe(renamesAt + 1)
        expect(temps()).toBe(tempsAt + 1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "interrupted-release"')

        // A is still a working host: a second generation reaches a terminal and reaches the provider.
        yield* a.opencode.sessions.prompt({ sessionID: a.session.id, text: "Generate again" })
        yield* a.opencode.experimental.session.wait({ sessionID: a.session.id }).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("A's second generation never settled"),
          }),
        )
        const requests = yield* a.llm.requests()
        expect(requests.length).toBeGreaterThan(0)
        expect(
          (yield* Effect.promise(() => fs.readdir(configDirectory))).filter((name) => name.startsWith(".")),
        ).toEqual([])
      }),
    ),
  25_000,
)

it.live(
  "closing host A's own scope releases only its borrowed reference, so the queued writer commits and stays usable",
  () =>
    withEmbedded("opencode-embedded-config-dispose-a-", (fixture) =>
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

        const writer = yield* writerHost(fixture, configDirectory, hostOverrides)
        const readsAt = injection.readCount(document)

        // A's generation is parked at its provider request inside the scope below: its lease is open and its terminal
        // is never reached. The writer's update runs DETACHED, so leaving this scope disposes only A's own host and
        // cannot cancel the writer's request.
        const queued = yield* Effect.scoped(
          Effect.gen(function* () {
            yield* parkedHost(fixture, configDirectory, hostOverrides)
            const inFlight = yield* Effect.forkDetach(
              writer.experimental.config.update({
                fallback: { providerID: "test", model: "disposed-holder", variant: "high" },
              }),
            )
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
            expect(renames()).toBe(0)
            expect(temps()).toBe(0)
            expect(inFlight.pollUnsafe()).toBeUndefined()
            return inFlight
          }),
        )

        // A's borrow retired, so the queued grant went to the writer: its post-grant re-validation read, then its
        // own single rename, and the writer's host is still usable afterwards.
        yield* injection.awaitedReads(document, readsAt + 2).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("queued writer never resumed after A's disposal"),
          }),
        )
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("queued writer never committed") }),
        )
        expect(renames()).toBe(1)
        expect(temps()).toBe(1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "disposed-holder"')
        yield* writer.experimental.config.update({
          fallback: { providerID: "test", model: "second-writer", variant: "high" },
        })
        expect(renames()).toBe(2)
        expect(temps()).toBe(2)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "second-writer"')
        // Nothing of the disposed host's window is stranded: the parked waiter was granted, the later writer's
        // acquisition entered and was granted, and no holder or waiter is left behind.
        const drained = yield* pair.admission.observation
        expect(drained.queuedExclusive).toBe(0)
        expect(drained.enqueuedExclusive).toBe(enqueuedAt + 2)
        expect(drained.grantedExclusive).toBe(enqueuedAt + 2)
        expect(drained.sharedReaders).toBe(0)
        expect(
          (yield* Effect.promise(() => fs.readdir(configDirectory))).filter((name) => name.startsWith(".")),
        ).toEqual([])
      }),
    ),
  30_000,
)

it.live(
  "one borrowed pair is what the SDK's private instance and ordinary location graphs both honour",
  () =>
    withEmbedded("opencode-embedded-config-private-selector-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]
        const pair = yield* resourcePair(configDirectory, injection.layer)

        // A writer holds the EXCLUSIVE grant through the borrowed pair the route graph took. Any graph of any host
        // that starts a generation must be withheld by it, which is only true if they resolve the same pair.
        const held = yield* pair.admission.acquireExclusive
        const observed = yield* pair.admission.observation
        expect(observed.writer).toBe(true)
        const sharedAt = observed.enqueuedShared
        const grantedSharedAt = observed.grantedShared

        // The ordinary location graph: a freshly created host with no selector at all.
        const ordinary = yield* generationHost(fixture, configDirectory, hostOverrides)
        // The SDK's private selector, built for real: `key` is deterministic, `configure` records that it ran and
        // reconstructs an instance whose plugin rewrites the prompt. Only that instance's plugin can put the marker
        // into a physical request, so the marker is the proof the session operation ran in the instance graph.
        const marker = "sdk-private-instance"
        const configured: string[] = []
        const selected = yield* generationHost(fixture, configDirectory, hostOverrides, {
          key: () => marker,
          configure: (key) =>
            Effect.gen(function* () {
              configured.push(key)
              return {
                plugins: [
                  Plugin.define({
                    id: "sdk-private-selector-marker",
                    effect: Effect.fnUntraced(function* (ctx: Plugin.Context) {
                      yield* ctx.session.hook("prompt", (event) =>
                        Effect.sync(() => {
                          event.prompt.text = `${marker}: ${event.prompt.text}`
                        }),
                      )
                    }),
                  }),
                ],
              }
            }),
        })

        yield* pair.admission.awaitedEnqueued("shared", sharedAt + 2).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("a new host's generation never reached the borrowed pair's admission"),
          }),
        )
        const withheld = yield* pair.admission.observation
        // Both graphs are withheld by the ONE grant: two shared acquisitions entered this admission, none granted.
        expect(withheld.writer).toBe(true)
        expect(withheld.queuedShared).toBe(2)
        expect(withheld.grantedShared).toBe(grantedSharedAt)
        expect(withheld.sharedReaders).toBe(0)
        expect(ordinary.started.pollUnsafe(), "the held grant did not withhold the ordinary graph").toBeUndefined()
        expect(selected.started.pollUnsafe(), "the held grant did not withhold the selected instance").toBeUndefined()
        expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"shell": "bash"')

        // Releasing the borrowed grant admits both generations, so that grant really was in both paths.
        yield* held.release
        for (const host of [ordinary, selected]) {
          yield* host.entered.pipe(
            Effect.timeoutOrElse({
              duration: "8 seconds",
              orElse: () => Effect.die("a withheld generation never entered its provider request"),
            }),
          )
          yield* host.gate.release
          yield* host.opencode.experimental.session.wait({ sessionID: host.session.id }).pipe(
            Effect.timeoutOrElse({
              duration: "8 seconds",
              orElse: () => Effect.die("a released generation never settled"),
            }),
          )
        }

        // The selector ran, exactly once, for the session operation that its generation performed.
        expect(configured, "the private selector never configured the instance that ran the session").toEqual([marker])
        const selectedRequests = yield* selected.llm.requests()
        expect(selectedRequests.length, "the selected instance reached no provider").toBeGreaterThan(0)
        expect(
          JSON.stringify(selectedRequests.map((request) => request.messages)),
          "the prompt never passed through the SDK's private instance",
        ).toContain(marker)
        // The ordinary graph ran its own session in its own location graph, unmarked, and both reached the provider.
        const ordinaryRequests = yield* ordinary.llm.requests()
        expect(ordinaryRequests.length).toBeGreaterThan(0)
        expect(JSON.stringify(ordinaryRequests.map((request) => request.messages))).not.toContain(marker)
        const settled = yield* pair.admission.observation
        expect(settled.grantedShared).toBeGreaterThanOrEqual(grantedSharedAt + 2)
        expect(settled.queuedShared).toBe(0)
        expect(settled.writer).toBe(false)
        expect(settled.sharedReaders).toBe(0)
      }),
    ),
  30_000,
)
