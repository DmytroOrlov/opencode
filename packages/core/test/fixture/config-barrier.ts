import type { FallbackRuntimeIntent } from "@opencode/core/config/fallback-runtime-intent"
import { Deferred, Effect } from "effect"

// Arm before forking the writer. Only the operation consuming this gate can
// satisfy entered. Earlier validations may have read the same file already.
export function configGate() {
  const entered = Deferred.makeUnsafe<void>()
  const release = Deferred.makeUnsafe<void>()
  return {
    entered: Deferred.await(entered),
    park: Deferred.succeed(entered, undefined).pipe(Effect.andThen(Deferred.await(release))),
    release: Deferred.succeed(release, undefined),
  }
}

export function configReads() {
  const pending = new Map<string, ReturnType<typeof configGate>>()
  return {
    arm(target: string) {
      if (pending.has(target)) throw new Error("Config read already armed for " + target)
      const gate = configGate()
      pending.set(target, gate)
      return gate
    },
    take(target: string) {
      const gate = pending.get(target)
      pending.delete(target)
      return gate
    },
  }
}

// Intent and coordinator snapshots have no notification API. Observe the
// real owner without replacing it or moving TestClock. A fiber yield alone
// can spend the entire polling budget before a pending I/O callback runs.
export const awaitConfigState = (label: string, observed: Effect.Effect<boolean>) =>
  Effect.gen(function* () {
    const deadline = performance.now() + 15_000
    while (!(yield* observed)) {
      if (performance.now() >= deadline) return yield* Effect.die(new Error("Missing config state " + label))
      yield* Effect.promise(() => new Promise<void>((resolve) => setImmediate(resolve)))
    }
  })

export const stagedModel = (intent: FallbackRuntimeIntent.Interface) =>
  intent
    .current()
    .pipe(
      Effect.map((snapshot) =>
        snapshot.override.type === "some" && snapshot.override.value !== null
          ? String(snapshot.override.value.model)
          : undefined,
      ),
    )

export const awaitStaged = (intent: FallbackRuntimeIntent.Interface, expected: string) =>
  awaitConfigState(expected, stagedModel(intent).pipe(Effect.map((model) => model === expected)))
