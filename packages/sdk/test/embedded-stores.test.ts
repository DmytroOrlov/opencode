import { filesystemInjection } from "../../server/test/fixture/config-fs"
import { backingNamespace, withNamespace } from "@opencode/util/filesystem-provenance"
import { filesystem as platformFilesystem, localFilesystemLayer } from "@opencode/util/effect/app-node-platform"
import fs from "fs/promises"
import path from "path"
import { expect } from "bun:test"
import { TestAI, TestLLM } from "@opencode/ai/testing"
import { aiClient } from "@opencode/core/effect/app-node-platform"
import { Plugin } from "@opencode/plugin/effect"
import { Effect, Exit, Fiber, FileSystem, Layer, Scope, Stream } from "effect"
import { withEmbedded, location, resourcePair, modelContent, parkedHost, writerHost } from "./fixture/config-host"
import { testEffect } from "../../core/test/lib/effect"

const it = testEffect(Layer.empty)

const storeLayer = (
  physical: string,
  exposed: string,
  probe: string,
  token: object,
  injection: ReturnType<typeof filesystemInjection>,
) =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.map(FileSystem.FileSystem, (fs) => {
      const relocate = (target: string) =>
        target === exposed || target.startsWith(exposed + path.sep)
          ? path.join(physical, path.relative(exposed, target))
          : target
      // Uniform translation, so no operation can leak the shared spelling into this store or read the other one.
      // Only arguments that spell the exposed directory move, in any position, which leaves content untouched.
      const translated = Object.fromEntries(
        Object.entries(fs).map(([method, value]) => [
          method,
          typeof value === "function"
            ? (...args: readonly unknown[]) =>
                (value as (...parameters: readonly unknown[]) => unknown)(
                  ...args.map((argument) =>
                    typeof argument === "string" && (argument === exposed || argument.startsWith(exposed + path.sep))
                      ? relocate(argument)
                      : argument,
                  ),
                )
            : value,
        ]),
      ) as unknown as FileSystem.FileSystem
      return withNamespace(
        {
          ...translated,
          // The store asserts its directory identity rather than inheriting what its own root's inode happens to be:
          // the exposed directory is answered from one shared probe, which is how two separate stores come to hand
          // out identical device and inode data.
          stat: (target: string) => (target === exposed ? fs.stat(probe) : fs.stat(relocate(target))),
          realPath: (target: string) => fs.realPath(relocate(target)).pipe(Effect.map(() => exposed)),
        },
        token,
      )
    }),
  ).pipe(Layer.provide(injection.layer))

it.live(
  "keeps two independently owned stores apart when they expose one path and one inode pair",
  () =>
    withEmbedded("opencode-embedded-config-independent-stores-", (fixture) =>
      Effect.gen(function* () {
        // Two separately rooted stores, each recorded on its own, each asserting its own backing-store token. They
        // expose the SAME spelled directory and report the SAME dev/ino data, so the token is all that distinguishes
        // them, and each writes to its own physical directory.
        const storeA = filesystemInjection()
        const storeB = filesystemInjection()
        const physicalA = path.join(fixture.directory, "store-a")
        const physicalB = path.join(fixture.directory, "store-b")
        const exposed = path.join(fixture.directory, "exposed-config")
        const probe = path.join(fixture.directory, "identity-probe")
        const documentA = path.join(physicalA, "opencode.jsonc")
        const documentB = path.join(physicalB, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(physicalA, { recursive: true }))
        yield* Effect.promise(() => fs.mkdir(physicalB, { recursive: true }))
        yield* Effect.promise(() => fs.mkdir(probe, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(documentA, `{ "shell": "bash" }\n`))
        yield* Effect.promise(() => fs.writeFile(documentB, `{ "shell": "bash" }\n`))
        const layerA = storeLayer(physicalA, exposed, probe, { token: "store-a" }, storeA)
        const layerB = storeLayer(physicalB, exposed, probe, { token: "store-b" }, storeB)

        const a = yield* parkedHost(fixture, exposed, [platformFilesystem.replace(layerA)])
        const writer = yield* writerHost(fixture, exposed, [platformFilesystem.replace(layerB)])
        const queued = yield* Effect.forkScoped(
          writer.experimental.config.update({ fallback: { providerID: "test", model: "foreign-store" } }),
        )

        // The identity each store proves: one exposed path, one inode pair, different tokens, therefore different
        // resources, and each host's own pair is the one the borrowed registry hands back.
        const pairA = yield* resourcePair(exposed, layerA)
        const pairB = yield* resourcePair(exposed, layerB)
        expect(pairA === pairB).toBe(false)
        const heldA = yield* pairA.admission.observation
        expect(heldA.sharedReaders, "A's lease is not in its own store's admission").toBe(1)
        const heldB = yield* pairB.admission.observation
        expect(heldB.sharedReaders).toBe(0)
        expect(heldB.enqueuedShared).toBe(0)

        // Independent stores never queue behind each other and never touch each other's document: B commits once, in
        // its own store, while A still holds its lease and its own document stays as seeded.
        yield* storeB.awaitedRenames(1).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the independent store's writer never committed while the other held its lease"),
          }),
        )
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the independent writer never finished"),
          }),
        )
        expect(storeB.calls.renames.length).toBe(1)
        expect(storeB.calls.writes.filter((write) => write.path.includes(".tmp")).length).toBe(1)
        expect(storeA.calls.renames.length).toBe(0)
        expect(storeA.calls.writes.length).toBe(0)
        expect(yield* Effect.promise(() => fs.readFile(documentB, "utf8"))).toContain('"model": "foreign-store"')
        expect(yield* Effect.promise(() => fs.readFile(documentA, "utf8"))).not.toContain("foreign-store")
        expect(yield* Effect.promise(() => fs.readFile(documentA, "utf8"))).toContain('"shell": "bash"')

        // A is unaffected by the other store's commit and finishes its own generation.
        yield* a.gate.release
        yield* a.opencode.experimental.session
          .wait({ sessionID: a.session.id })
          .pipe(
            Effect.timeoutOrElse({ duration: "8 seconds", orElse: () => Effect.die("A's generation never settled") }),
          )
        expect((yield* a.llm.requests()).length).toBeGreaterThan(0)
        expect(storeA.calls.renames.length).toBe(0)
      }),
    ),
  30_000,
)

it.live(
  "shares one pair across transparent wrappers of one store, so one host's lease withholds the other's writer",
  () =>
    withEmbedded("opencode-embedded-config-transparent-wrappers-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        // Two independently constructed wrappers over the same recorded store. Neither adds a token, and both keep the
        // store's provenance capability, which is exactly what a spread of the delegate must not destroy.
        const wrapperOne = Layer.effect(
          FileSystem.FileSystem,
          Effect.map(FileSystem.FileSystem, (fs) => ({ ...fs })),
        ).pipe(Layer.provide(injection.layer))
        const wrapperTwo = Layer.effect(
          FileSystem.FileSystem,
          Effect.map(FileSystem.FileSystem, (fs) => Object.assign({}, fs)),
        ).pipe(Layer.provide(injection.layer))

        const a = yield* parkedHost(fixture, configDirectory, [platformFilesystem.replace(wrapperOne)])
        // Same spelled path, same inode data, wrapper-proven same store: the registry hands back ONE live pair.
        const first = yield* resourcePair(configDirectory, wrapperOne)
        const second = yield* resourcePair(configDirectory, wrapperTwo)
        expect(first === second).toBe(true)
        const enqueuedAt = (yield* first.admission.observation).enqueuedExclusive
        expect((yield* first.admission.observation).sharedReaders, "the wrapped host's lease is not in this pair").toBe(
          1,
        )

        const writer = yield* writerHost(fixture, configDirectory, [platformFilesystem.replace(wrapperTwo)])
        const readsAt = injection.readCount(document)
        const queued = yield* Effect.forkScoped(
          writer.experimental.config.update({
            fallback: { providerID: "test", model: "wrapper-shared", variant: "high" },
          }),
        )
        yield* injection.awaitedReads(document, readsAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("writer never reached its config owner"),
          }),
        )
        yield* first.admission.awaitedEnqueued("exclusive", enqueuedAt + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("the wrapped writer never entered the shared pair's queue"),
          }),
        )
        expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(0)
        expect(queued.pollUnsafe()).toBeUndefined()
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).not.toContain("wrapper-shared")

        // A's lease, taken through one wrapper, is what the other wrapper's writer waits behind.
        yield* a.gate.release
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("the wrapped writer never committed"),
          }),
        )
        expect(injection.calls.renames.filter(([, to]) => to === document).length).toBe(1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "wrapper-shared"')
      }),
    ),
  30_000,
)

it.live(
  "closing a host releases only its own borrow: a queued writer's host may close, and a new sibling still shares",
  () =>
    withEmbedded("opencode-embedded-config-resource-dispose-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]

        const a = yield* parkedHost(fixture, configDirectory, hostOverrides)
        const renames = () => injection.calls.renames.filter(([, to]) => to === document).length
        const renamesAt = renames()

        // A writer host that closes while its update is queued at A's lease. Its own reservation and lease retire,
        // and the abandoned request contributes no rename.
        yield* Effect.scoped(
          Effect.gen(function* () {
            const b = yield* writerHost(fixture, configDirectory, hostOverrides)
            // Counted from B's own post-load reads, so the wait below can only be satisfied by B's candidate read.
            const bReads = injection.readCount(document)
            const queued = yield* Effect.forkScoped(
              b.experimental.config.update({ fallback: { providerID: "test", model: "closed-writer" } }),
            )
            yield* injection.awaitedReads(document, bReads + 1).pipe(
              Effect.timeoutOrElse({
                duration: "4 seconds",
                orElse: () => Effect.die("B never reached its config owner"),
              }),
            )
            expect(renames()).toBe(renamesAt)
            expect(queued.pollUnsafe()).toBeUndefined()
          }),
        )
        expect(renames()).toBe(renamesAt)

        // A new sibling on the same directory is withheld by A's still-open lease, which proves the pair survived
        // the closed host instead of being evicted with it.
        const c = yield* writerHost(fixture, configDirectory, hostOverrides)
        const cReads = injection.readCount(document)
        const sibling = yield* Effect.forkScoped(
          c.experimental.config.update({ fallback: { providerID: "test", model: "surviving-pair" } }),
        )
        yield* injection.awaitedReads(document, cReads + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("C never reached its config owner"),
          }),
        )
        expect(renames()).toBe(renamesAt)
        expect(sibling.pollUnsafe()).toBeUndefined()

        // Releasing A's lease lets the sibling commit exactly once, and A itself completes its own generation.
        yield* a.gate.release
        yield* Fiber.join(sibling).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("sibling C never committed"),
          }),
        )
        expect(renames()).toBe(renamesAt + 1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "surviving-pair"')
        yield* a.opencode.experimental.session.wait({ sessionID: a.session.id }).pipe(Effect.timeout("8 seconds"))
        const requests = yield* a.llm.requests()
        expect(requests.length).toBeGreaterThan(0)
      }),
    ),
  25_000,
)

it.live(
  "shares one pair across alias spellings of one directory, because identity comes from the host's own writer",
  () =>
    withEmbedded("opencode-embedded-config-resource-alias-", (fixture) =>
      Effect.gen(function* () {
        const injection = filesystemInjection()
        const configDirectory = path.join(fixture.directory, "config")
        const document = path.join(configDirectory, "opencode.jsonc")
        yield* Effect.promise(() => fs.mkdir(configDirectory, { recursive: true }))
        yield* Effect.promise(() => fs.writeFile(document, `{ "shell": "bash" }\n`))
        // An alias that names the same native directory through a symlink AND through a `..` step.
        const link = path.join(fixture.directory, "config-link")
        yield* Effect.promise(() => fs.symlink(configDirectory, link, "dir"))
        const alias = path.join(link, "..", path.basename(link))
        const hostOverrides = [platformFilesystem.replace(injection.layer)]

        const a = yield* parkedHost(fixture, configDirectory, hostOverrides)
        const b = yield* writerHost(fixture, alias, hostOverrides)

        const renames = () => injection.calls.renames.filter(([, to]) => to === document).length
        const renamesAt = renames()
        // Counted from B's post-load reads: B's proven directory is the canonical path it rebound, so its own
        // candidate read is recorded against A's document path rather than an alias spelling.
        const bReads = injection.readCount(document)
        const queued = yield* Effect.forkScoped(
          b.experimental.config.update({ fallback: { providerID: "test", model: "alias-shared" } }),
        )
        yield* injection.awaitedReads(document, bReads + 1).pipe(
          Effect.timeoutOrElse({
            duration: "4 seconds",
            orElse: () => Effect.die("B never reached its config owner"),
          }),
        )
        expect(renames(), JSON.stringify(injection.calls.renames)).toBe(renamesAt)
        expect(queued.pollUnsafe()).toBeUndefined()

        yield* a.gate.release
        yield* Fiber.join(queued).pipe(
          Effect.timeoutOrElse({
            duration: "8 seconds",
            orElse: () => Effect.die("alias B never committed"),
          }),
        )
        expect(renames()).toBe(renamesAt + 1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toContain('"model": "alias-shared"')
      }),
    ),
  25_000,
)

it.live(
  "public Promise and Effect SDKs coordinate an accepted V2 prompt and a PATCH across native aliases",
  () =>
    withEmbedded("opencode-embedded-v2-resource-", (fixture) =>
      Effect.gen(function* () {
        const config = path.join(fixture.directory, "config")
        const alias = path.join(fixture.directory, "alias")
        const document = path.join(config, "opencode.jsonc")
        yield* Effect.promise(async () => {
          await fs.mkdir(config)
          await fs.writeFile(document, '{"shell":"old"}')
          await fs.symlink(config, alias, "dir")
        })
        const { OpenCode } = yield* Effect.promise(() => import("../src/index"))
        const writer = yield* Effect.acquireRelease(
          Effect.promise(() => OpenCode.create({ config: { directory: alias }, models: { fetch: false } })),
          (sdk) => Effect.promise(() => sdk.close()),
        )
        const pair = yield* resourcePair(config, localFilesystemLayer)
        const held = yield* pair.admission.acquireExclusive
        const llm = yield* TestLLM.Test.pipe(
          Effect.provide(TestLLM.testLayer({ fallback: TestLLM.text("ready", "answer") })),
        )
        const reader = yield* fixture.sdk.OpenCode.create(
          {
            config: { directory: config, project: false, content: modelContent },
            models: { fetch: false },
            events: { persist: true },
          },
          { overrides: [aiClient.replace(TestAI.layer(llm))] },
        )
        const parked = yield* reader.sessions.create({ location: location(fixture) })
        const baseline = yield* pair.admission.observation
        const input = yield* reader.sessions.prompt({ sessionID: parked.id, text: "Keep pending", resume: false })
        expect((yield* reader.sessions.inbox.list({ sessionID: parked.id })).map((item) => item.id)).toContain(input.id)
        expect((yield* pair.admission.observation).enqueuedShared).toBe(baseline.enqueuedShared)

        const canceled = yield* reader.sessions.create({ location: location(fixture) })
        const canceledInput = yield* reader.sessions.prompt({ sessionID: canceled.id, text: "Cancel before grant" })
        expect(canceledInput.id).toBeTruthy()
        yield* pair.admission.awaitedEnqueued("shared", baseline.enqueuedShared + 1)
        expect((yield* reader.sessions.interrupt({ sessionID: canceled.id })).interrupted).toBe(true)
        expect((yield* pair.admission.observation).queuedShared).toBe(0)

        const running = yield* reader.sessions.create({ location: location(fixture) })
        const accepted = yield* Effect.scoped(reader.sessions.prompt({ sessionID: running.id, text: "Process once" }))
        expect(accepted.id).toBeTruthy()
        yield* pair.admission.awaitedEnqueued("shared", baseline.enqueuedShared + 2)
        const writerQueued = yield* Effect.forkScoped(
          Effect.promise(() => writer.experimental.config.update({ shell: "new" })),
        )
        yield* pair.admission.awaitedEnqueued("exclusive", baseline.enqueuedExclusive + 1)
        expect(yield* Effect.promise(() => fs.readFile(document, "utf8"))).toBe('{"shell":"old"}')

        yield* held.release
        yield* reader.experimental.session.wait({ sessionID: running.id })
        yield* Fiber.join(writerQueued)
        const requests = yield* llm.requests()
        expect(JSON.stringify(requests)).toContain("Process once")
        const delivered = yield* reader.experimental.session.log({ sessionID: running.id }).pipe(
          Stream.filter((event) => event.type === "session.inbox.delivered" && event.data.inboxID === accepted.id),
          Stream.runCollect,
        )
        expect(delivered).toHaveLength(1)
        expect(JSON.stringify(requests)).not.toContain("Cancel before grant")
        expect((yield* reader.sessions.inbox.list({ sessionID: running.id })).map((item) => item.id)).not.toContain(
          accepted.id,
        )
        expect((yield* pair.admission.observation).grantedShared).toBe(baseline.grantedShared + 1)
        expect((yield* pair.admission.observation).sharedReaders).toBe(0)
        expect(JSON.parse(yield* Effect.promise(() => fs.readFile(document, "utf8")))).toEqual({ shell: "new" })
      }),
    ),
  15_000,
)

for (const profile of ["inline", "read-only", "injected"] as const) {
  it.live(`keeps ${profile} SDK inference usable without exposing a stock config writer`, () =>
    withEmbedded("opencode-config-profile-", (fixture) =>
      Effect.gen(function* () {
        const configDirectory = path.join(fixture.directory, "config")
        yield* Effect.promise(() => fs.mkdir(configDirectory))
        const llm = yield* TestLLM.Test.pipe(
          Effect.provide(TestLLM.testLayer({ fallback: TestLLM.text("ready", "answer") })),
        )
        const sdk = yield* fixture.sdk.OpenCode.create(
          {
            config: {
              ...(profile === "inline" ? {} : { directory: configDirectory }),
              ...(profile === "read-only" ? { writable: false } : {}),
              content: modelContent,
              project: false,
            },
            models: { fetch: false },
            fs: { filewatcher: false },
          },
          {
            overrides: [
              aiClient.replace(TestAI.layer(llm)),
              ...(profile !== "injected"
                ? []
                : [
                    platformFilesystem.replace(
                      Layer.effect(
                        FileSystem.FileSystem,
                        Effect.map(FileSystem.FileSystem, (delegate) => {
                          const unproven: FileSystem.FileSystem & { [backingNamespace]?: object } = { ...delegate }
                          delete unproven[backingNamespace]
                          return unproven
                        }),
                      ).pipe(Layer.provide(localFilesystemLayer)),
                    ),
                  ]),
            ],
          },
        )
        const update = yield* Effect.exit(sdk.experimental.config.update({ shell: "forbidden" }))
        expect(Exit.isFailure(update)).toBe(true)
        expect(yield* Effect.promise(() => fs.readdir(configDirectory))).toEqual([])
        const session = yield* sdk.sessions.create({ location: location(fixture) })
        yield* sdk.sessions.prompt({ sessionID: session.id, text: "Say ready" })
        yield* sdk.experimental.session.wait({ sessionID: session.id })
        const requests = yield* llm.requests()
        expect(
          requests.some((request) => request.model.provider === "custom" && request.model.id === "fictional-chat"),
        ).toBe(true)
        expect(JSON.stringify(requests)).toContain("Say ready")
      }),
    ),
  )
}

it.live("keeps the resource borrow alive through private SDK instance shutdown", () =>
  withEmbedded("opencode-private-resource-release-", (fixture) =>
    Effect.gen(function* () {
      const config = path.join(fixture.directory, "config")
      const observedRevisions: number[] = []
      const scope = yield* Scope.fork(yield* Effect.scope)
      const sdk = yield* fixture.sdk.OpenCode.create({
        config: { directory: config, project: false, content: modelContent },
        models: { fetch: false },
        fs: { filewatcher: false },
        instances: {
          key: () => "private",
          configure: () =>
            Effect.succeed({
              plugins: [
                Plugin.define({
                  id: "sdk-resource-release-order",
                  effect: () =>
                    Effect.addFinalizer(() =>
                      Effect.scoped(
                        Effect.gen(function* () {
                          const pair = yield* resourcePair(config, localFilesystemLayer)
                          observedRevisions.push(yield* pair.fallbackIntent.committedRevision())
                        }),
                      ).pipe(Effect.orDie),
                    ),
                }),
              ],
            }),
        },
      }).pipe(Effect.provideService(Scope.Scope, scope))
      yield* sdk.experimental.config.update({ shell: "bash" })
      const session = yield* sdk.sessions.create({ location: location(fixture) })
      yield* sdk.sessions.prompt({ sessionID: session.id, text: "Initialize private instance", resume: false })
      const before = yield* Effect.scoped(
        resourcePair(config, localFilesystemLayer).pipe(
          Effect.flatMap((pair) => pair.fallbackIntent.committedRevision()),
        ),
      )
      expect(before).toBeGreaterThan(0)
      expect(observedRevisions).toEqual([])
      yield* Scope.close(scope, Exit.void)
      expect(observedRevisions).toEqual([before])
      const after = yield* resourcePair(config, localFilesystemLayer)
      expect(yield* after.fallbackIntent.committedRevision()).toBe(0)
    }),
  ),
)
