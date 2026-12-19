export * as ConfigFallback from "./fallback.js"

import { Effect } from "effect"
import type { FallbackRuntimeIntent } from "./fallback-runtime-intent.js"
import { Model } from "@opencode/schema/model"
import { ConfigModel } from "@opencode/schema/config/model"
import { Provider } from "@opencode/schema/provider"

export const LEGACY_MODEL_FALLBACK: ConfigModel.Selection = {
  providerID: Provider.ID.make("mlx"),
  model: Model.ID.make("qwen3.8-27b"),
  variant: Model.VariantID.make("xhigh"),
}

export function resolve(value: ConfigModel.Selection | null | undefined) {
  if (value === undefined) return LEGACY_MODEL_FALLBACK
  return value
}

/** Resolve recovery intent against a fresh protected Config read and retain its revision tokens. */
export const resolveRuntime = Effect.fn("ConfigFallback.resolveRuntime")(function* <E, R>(
  intent: FallbackRuntimeIntent.Interface,
  readCommitted: Effect.Effect<ConfigModel.Selection | null | undefined, E, R>,
) {
  while (true) {
    const before = yield* intent.current()
    if (before.override.type === "some") {
      return { selection: before.override.value, staged: true, revision: before.revision } as const
    }

    const committedRevision = yield* intent.committedRevision()
    const selection = resolve(yield* readCommitted)
    const after = yield* intent.current()
    if (after.revision === before.revision && after.override.type === "none") {
      return { selection, staged: false, revision: before.revision, committedRevision } as const
    }
  }
})

export type RecoveryObservation = {
  readonly selection: ConfigModel.Selection | null
  readonly isCurrent: Effect.Effect<boolean>
  readonly preparationKey: string
}

/** Resolve once; recheck the same observation at each later preparation/send boundary. */
export const observeRuntime = Effect.fn("ConfigFallback.observeRuntime")(function* <E, R>(
  intent: FallbackRuntimeIntent.Interface,
  readCommitted: Effect.Effect<ConfigModel.Selection | null | undefined, E, R>,
) {
  const resolved = yield* resolveRuntime(intent, readCommitted)
  const selection = resolved.selection === null ? null : { ...resolved.selection }
  // Preserve the existing runner's identity equivalence, including its variant normalization.
  const modelKey = (value: ConfigModel.Selection) => `${value.providerID}/${value.model}`
  const preparationKey = JSON.stringify([
    resolved.revision,
    !resolved.staged
      ? ["committed", resolved.committedRevision]
      : selection === null
        ? ["staged-disabled"]
        : ["staged", modelKey(selection), selection.variant ?? null],
  ])
  const isCurrent = Effect.gen(function* () {
    const current = yield* intent.current()
    if (current.revision !== resolved.revision) return false
    if (!resolved.staged) {
      return current.override.type === "none" &&
        (yield* intent.committedRevision()) === resolved.committedRevision
    }
    if (current.override.type !== "some") return false
    const value = current.override.value
    if (selection === null || value === null) return value === selection
    return modelKey(value) === modelKey(selection) && value.variant === selection.variant
  })
  return { selection, isCurrent, preparationKey } satisfies RecoveryObservation
})
