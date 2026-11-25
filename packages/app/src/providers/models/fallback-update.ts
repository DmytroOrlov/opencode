/* oxlint-disable anti-slop/no-unknown-returns, anti-slop/no-object-parameters, anti-slop/no-unknown-parameters, anti-slop/require-safety-comment-for-type-assertion -- The historical fallback chain is keyed by the server sync owner object and returns the owner write promise; callers report an untrusted transport rejection through the same callback. */
import { createSignal, type Accessor } from "solid-js"
import { classifyConfigFailure } from "@/runtime/server/config-outcome"

export type FallbackUpdate<Value> = { readonly revision: number; readonly value: Value }

type State<Value> = {
  readonly optimistic: Accessor<FallbackUpdate<Value> | undefined>
  readonly publish: (value: FallbackUpdate<Value> | undefined) => void
  readonly write: (value: Value) => Promise<unknown>
  /** Reads the source again, so a durable-but-unconfirmed write is answered from disk, not from what preceded it.
   * Reconciliation is only complete when the read itself has finished, so a caller MUST return the Promise of its
   * GET: the chain releases this revision's optimistic value when that Promise resolves, and keeps the value
   * visible as unconfirmed when it rejects. An absent callback means no authoritative read is available at all. */
  readonly reconcile?: () => Promise<void>
  revision: number
  pending: Promise<void>
}

const states = new WeakMap<object, object>()

export function fallbackUpdateState<Value>(
  key: object,
  write: (value: Value) => Promise<unknown>,
  reconcile?: () => Promise<void>,
) {
  const existing = states.get(key) as State<Value> | undefined

  if (existing) return api(existing)

  const [optimistic, setOptimistic] = createSignal<FallbackUpdate<Value> | undefined>()

  const state: State<Value> = {
    optimistic,
    publish: setOptimistic,
    write,
    reconcile,
    revision: 0,
    pending: Promise.resolve(),
  }

  states.set(key, state)

  return api(state)
}

function api<Value>(state: State<Value>) {
  return {
    optimistic: state.optimistic,
    save(value: Value, failed: (error: unknown) => void) {
      const revision = ++state.revision
      state.publish({ revision, value })
      const request = state.pending.then(() => state.write(value))
      state.pending = request.then(
        () => undefined,
        () => undefined,
      )
      void request.then(
        () => {
          if (state.revision === revision) state.publish(undefined)
        },
        (error) => {
          if (state.revision !== revision) return

          const outcome = classifyConfigFailure(error)

          // A positively established precommit rejection is the only class where the old bytes are known to still be
          // the authority: drop this revision's optimistic value so the owner's own recorded value shows again.
          if (outcome === "precommit") {
            state.publish(undefined)
            failed(error)

            return
          }

          // A committed-state code, a confirmation gap, or an ambiguous outcome (uncoded network rejection,
          // cancellation) says nothing that authorizes a rollback. Report this write exactly once and read the source
          // again. The override stays until that read completes, so the display never falls back to a stale value the
          // server may no longer hold.
          failed(error)

          const reconcile = state.reconcile

          if (!reconcile) return

          void Promise.resolve()
            .then(reconcile)
            .then(
              () => {
                // Only an actually completed authoritative read may release this revision's optimistic value.
                if (state.revision === revision) state.publish(undefined)
              },
              () => {
                // The GET failed. The source is not confirmed, so keep this revision visible as unconfirmed instead
                // of exposing the stale value it replaced.
                //
                // Do not report the same write again, retry indefinitely, or compensate with another PATCH.
              },
            )
        },
      )
    },
  }
}
