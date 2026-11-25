/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop-effect/no-manual-tagged-construction, anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions -- Restored historical keepers construct wire-shaped failures and accept the owner `failed` callback verbatim. */
import { describe, expect, test } from "bun:test"
import { Schema } from "effect"
import { ConfigModel } from "@opencode/schema/config/model"
import { createRoot } from "solid-js"
import { classifyConfigFailure, ConfigConfirmationFailure } from "@/runtime/server/config-outcome"
import {
  IDLE_CLAIMS,
  accountForPair,
  admitsExchange,
  COMPOSER_EXCHANGE_IDLE,
  composerFallbackStatus,
  createExchangePhase,
  exchangeHoldsAttempt,
  exchangeHoldsModels,
  exchangeWroteExactly,
  pairVariant,
  promotesPair,
  resolveSessionComposerSelection,
  sameModelIdentity,
  swapModelPair,
  transitionActionClaim,
  transitionPairExchange,
  type ActionClaims,
  type ComposerFallbackStatus,
  type ComposerExchangePhase,
} from "./selection"
import { fallbackUpdateState } from "../../providers/models/fallback-update"
import type { ServerSync } from "@/runtime/server/sync"
import {
  createModelSelectionState,
  selectSession,
  transitionModelSelection,
  type ModelSelectionEffect,
  type ModelSelectionEvent,
} from "../../providers/models/selection-machine"

/** `ServerSync.refreshConfig` must be awaitable, not a fire-and-forget refetch: `fallback-update.ts` releases a committed
 *  override only once the authoritative GET it returns has finished, and a `() => void` callback would let that chain settle
 *  the display while the read is still in flight — or, on a failed read, release it at all. `import type` keeps this a
 *  compile-time pin, and the annotation is what fails to check if the callback ever loses its `Promise<void>`. The
 *  deferred-GET cases above are the runtime half of the same contract. */
const awaitableConfigRefresh: (sync: ServerSync) => Promise<void> = (sync) => sync.refreshConfig()

void awaitableConfigRefresh

describe("resolveSessionComposerSelection", () => {
  test("prefers durable Session state over historical message metadata", () => {
    expect(
      resolveSessionComposerSelection(
        { agent: "build", model: { id: "claude", providerID: "anthropic" } },
        { agent: "review", model: { modelID: "gpt", providerID: "openai" } },
      ),
    ).toEqual({
      agent: "build",
      model: { modelID: "claude", providerID: "anthropic", variant: undefined },
    })
  })

  test("falls back to historical metadata while durable state is unavailable", () => {
    expect(
      resolveSessionComposerSelection(undefined, {
        agent: "review",
        model: { modelID: "gpt", providerID: "openai", variant: "high" },
      }),
    ).toEqual({
      agent: "review",
      model: { modelID: "gpt", providerID: "openai", variant: "high" },
    })
  })
})

describe("swapModelPair", () => {
  test("swaps supported model variants symmetrically", () => {
    expect(
      swapModelPair({
        primary: { model: { providerID: "p1", modelID: "m1" }, variant: "high" },
        fallback: { model: { providerID: "p2", modelID: "m2" }, variant: "fast" },
        primaryVariants: ["high"],
        fallbackVariants: ["fast"],
      }),
    ).toEqual({
      primary: { model: { providerID: "p2", modelID: "m2" }, variant: "fast" },
      fallback: { model: { providerID: "p1", modelID: "m1" }, variant: "high" },
    })
  })

  test("clears variants unsupported by the destination and clears fallback without a primary", () => {
    expect(
      swapModelPair({
        fallback: { model: { providerID: "p2", modelID: "m2" }, variant: "fast" },
        primaryVariants: [],
        fallbackVariants: [],
      }),
    ).toEqual({
      primary: { model: { providerID: "p2", modelID: "m2" }, variant: undefined },
      fallback: null,
    })
  })

  test("keeps provider-default variants unset when swapping models", () => {
    expect(
      swapModelPair({
        primary: { model: { providerID: "p1", modelID: "m1" } },
        fallback: { model: { providerID: "p2", modelID: "m2" } },
        primaryVariants: ["high"],
        fallbackVariants: ["fast"],
      }),
    ).toEqual({
      primary: { model: { providerID: "p2", modelID: "m2" }, variant: undefined },
      fallback: { model: { providerID: "p1", modelID: "m1" }, variant: undefined },
    })
  })

  test("does nothing when no fallback is selected", () => {
    expect(swapModelPair({ primaryVariants: [], fallbackVariants: [] })).toBeUndefined()
  })
})

describe("fallback update ordering", () => {
  test("a delayed older rejection from another composer cannot roll back newer client intent", async () => {
    const requests: { resolve: () => void; reject: (error: Error) => void }[] = []
    const writes: string[] = []
    const failures: unknown[] = []
    const key = {}

    const write = (value: string) => {
      writes.push(value)

      return new Promise<void>((resolve, reject) => requests.push({ resolve, reject }))
    }

    const firstComposer = fallbackUpdateState(key, write)
    const secondComposer = fallbackUpdateState(key, write)
    const failed = (error: unknown) => failures.push(error)

    firstComposer.save("older", failed)
    secondComposer.save("newer", failed)
    expect(firstComposer.optimistic()).toMatchObject({ revision: 2, value: "newer" })
    await new Promise((resolve) => setTimeout(resolve, 0))
    requests[0]!.reject(new Error("older update failed"))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(writes).toEqual(["older", "newer"])
    expect(secondComposer.optimistic()).toMatchObject({ revision: 2, value: "newer" })
    expect(failures).toEqual([])

    requests[1]!.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(firstComposer.optimistic()).toBeUndefined()
  })

  test("an older success does not clear a newer composer selection", async () => {
    const requests: { resolve: () => void; reject: (error: Error) => void }[] = []
    const key = {}

    const state = fallbackUpdateState(
      key,
      (value: string) => new Promise<void>((resolve, reject) => requests.push({ resolve, reject })),
    )

    state.save("older", () => {})
    state.save("newer", () => {})
    await new Promise((resolve) => setTimeout(resolve, 0))
    requests[0]!.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(state.optimistic()).toMatchObject({ revision: 2, value: "newer" })
    requests[1]!.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(state.optimistic()).toBeUndefined()
  })

  test("a rejection naming a durable commit re-reads the source instead of asserting the pre-write value", async () => {
    // The wire said this write's value IS the document: only publication or notification failed. Restoring the pre-write
    // value would display a document the server no longer holds, so the chain reports once, asks for a source read, and
    // holds the override until that read has landed. A rejection with no code keeps the rollback.
    const committed = {
      _tag: "UnknownError",
      message: "Committed /global/opencode.json without publishing it to protected readers",
      code: "CONFIG_COMMITTED_BUT_UNPUBLISHED",
    }

    const reported: unknown[] = []
    const reads: string[] = []
    let recorded = "before"

    let finishReconcile!: () => void

    const reconciled = new Promise<void>((resolve) => {
      finishReconcile = resolve
    })

    const chain = fallbackUpdateState<string>(
      {},
      () => {
        // The commit landed: the source holds this value now, and the outcome still failed.
        recorded = "after"

        return Promise.reject(committed)
      },
      () => {
        reads.push("get")

        return reconciled
      },
    )

    chain.save("after", (cause) => void reported.push(cause))
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(reported).toEqual([committed])
    expect(reads).toEqual(["get"])
    // The override still names the value the source holds, so nothing showed the pre-write document meanwhile.
    expect(chain.optimistic()).toMatchObject({ revision: 1, value: "after" })

    finishReconcile()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The re-read landed, so the display falls through to the source's own value: the committed one.
    expect(chain.optimistic()).toBeUndefined()
    expect(recorded).toBe("after")

    // No code establishes nothing about the document: an uncoded failure is ambiguous, so the source is read again
    // and the override stays visible as unconfirmed until that authoritative read finishes.
    const ordinaryReads: string[] = []
    let finishOrdinary!: () => void

    const ordinaryRead = new Promise<void>((resolve) => {
      finishOrdinary = resolve
    })

    const ordinary = fallbackUpdateState<string>(
      {},
      () => Promise.reject(new Error("network closed before a response")),
      () => {
        ordinaryReads.push("get")

        return ordinaryRead
      },
    )

    const ordinaryReported: unknown[] = []
    ordinary.save("zsh", (cause) => void ordinaryReported.push(cause))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ordinaryReported).toHaveLength(1)
    expect(ordinary.optimistic()).toMatchObject({ revision: 1, value: "zsh" })
    expect(ordinaryReads).toEqual(["get"])

    finishOrdinary()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ordinary.optimistic()).toBeUndefined()

    // A positively established precommit rejection is the only class that rolls back without reading: the old bytes
    // are still the authority there.
    const precommitReads: string[] = []

    const precommit = fallbackUpdateState<string>(
      {},
      () => Promise.reject({ _tag: "InvalidRequestError", message: "invalid fallback" }),
      () => {
        precommitReads.push("get")

        return Promise.resolve()
      },
    )

    const precommitReported: unknown[] = []
    precommit.save("zsh", (cause) => void precommitReported.push(cause))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(precommitReported).toHaveLength(1)
    expect(precommit.optimistic()).toBeUndefined()
    expect(precommitReads).toEqual([])
  })

  test("a committed failure of an explicit disable leaves the fallback disabled", async () => {
    // `null` is a value, not an absence: the write that disables answers with a committed code, and the source's own
    // answer is `null` too, so neither the override nor the re-read re-enables a fallback the user switched off.
    let recorded: string | null = "zsh"
    // Read through a closure so the assertion sees the source's declared type rather than what a callback assigned.
    const sourceValue = () => recorded
    let finishReconcile!: () => void

    const reconciled = new Promise<void>((resolve) => {
      finishReconcile = resolve
    })

    const chain = fallbackUpdateState<string | null>(
      {},
      () => {
        recorded = null

        return Promise.reject({
          _tag: "UnknownError",
          message: "Committed and published /global/opencode.json with an incomplete completion step",
          code: "CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE",
        })
      },
      () => reconciled,
    )

    chain.save(null, () => {})
    await new Promise((resolve) => setTimeout(resolve, 0))

    // The disable stays displayed while the source is being read again: the field is not treated as unset.
    expect(chain.optimistic()).toMatchObject({ revision: 1, value: null })

    finishReconcile()
    await new Promise((resolve) => setTimeout(resolve, 0))
    // The override yields to the re-read, and the re-read says the same thing: disabled.
    expect(chain.optimistic()).toBeUndefined()
    expect(sourceValue()).toBe(null)
  })

  test("a confirmation that failed after the write landed is not read as a rollback", async () => {
    // `sync.updateConfig` awaits its confirming re-read, so a rejection carrying `ConfigConfirmationFailure` says the
    // PATCH answered 204 and only the confirmation is unknown. Same handling as a committed code: read the source
    // again, never fall back to the value written over.
    const reads: string[] = []

    const chain = fallbackUpdateState<string>(
      {},
      () => Promise.reject(new ConfigConfirmationFailure(new Error("confirming GET failed"))),
      () => {
        reads.push("get")

        return Promise.resolve()
      },
    )

    chain.save("zsh", () => {})
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(reads).toEqual(["get"])
    expect(chain.optimistic()).toBeUndefined()
  })

  test("an older committed outcome arriving after a newer intent acts on nothing", async () => {
    // FR-018 read with the committed identities: B answers after C was issued, so it may neither clear C's override nor
    // start a re-read that would settle the display on B's document.
    const reads: string[] = []

    const chain = fallbackUpdateState<string>(
      {},
      (value: string) =>
        value === "B"
          ? Promise.reject({
              _tag: "UnknownError",
              message: "Committed and published with an incomplete completion step",
              code: "CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE",
            })
          : new Promise<never>(() => {}),
      () => {
        reads.push("get")

        return new Promise<void>(() => {})
      },
    )

    chain.save("B", () => {})
    chain.save("C", () => {})
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(chain.optimistic()).toMatchObject({ revision: 2, value: "C" })
    expect(reads).toEqual([])
  })

  // ── The reconciliation GET is awaited, not merely issued (T019: the caller's read decides when a committed override
  // releases) ────────────────────────────────────────────────────────────────────────────────────────────────────────
  //
  // These cases wait on real signals rather than a clock. `issued(n)` waits until the chain has STARTED its n-th write
  // (the callback records it, so no microtask count is guessed), and `answered(x)` waits for `x`'s outcome AS THE CHAIN
  // SEES IT: `fallback-update.ts:47-52` adopts `x` and attaches its own reaction before a test can attach one, so the
  // test's reaction is queued behind the chain's and its own follow-on work (`Promise.try`-style instant settles) drains
  // first. That ordering is what makes every "still holding" assertion below about settled state rather than a reaction
  // that has not run yet.

  type Pending = {
    readonly promise: Promise<void>
    readonly resolve: () => void
    readonly reject: (cause: unknown) => void
  }

  const pending = (): Pending => {
    let resolve!: () => void
    let reject!: (cause: unknown) => void

    const promise = new Promise<void>((ok, fail) => {
      resolve = ok
      reject = fail
    })

    return { promise, resolve, reject }
  }

  /** One chain's write queue, read as a signal: which values were sent, the n-th write once issued, its outcome once seen. */
  const writeQueue = () => {
    const written: string[] = []
    const started: Pending[] = []
    let waiting: Array<(write: Pending) => void> = []

    const write = (value: string) => {
      written.push(value)

      const request = pending()
      started.push(request)

      const resume = waiting
      waiting = []
      resume.forEach((ok) => void ok(request))

      return request.promise
    }

    return {
      written,
      write,
      issued: async (index: number): Promise<Pending> => {
        while (started.length <= index) await new Promise<Pending>((resume) => void waiting.push(resume))

        return started[index]!
      },
      answered: async (outcome: Pending) => {
        await outcome.promise.then(
          () => undefined,
          () => undefined,
        )
      },
    }
  }

  const committedFailure = {
    _tag: "UnknownError",
    message: "Committed /global/opencode.json without publishing it to protected readers",
    code: "CONFIG_COMMITTED_BUT_UNPUBLISHED",
  } as const

  test("an in-flight reconciliation GET holds the committed value, and the completed read settles the display", async () => {
    // A refetch is not a read: while the GET is in flight the display must keep naming the value the server committed,
    // and only a COMPLETED authoritative read may release the override. One report, one read, no write in between.
    const queue = writeQueue()
    const reads: string[] = []
    const reported: unknown[] = []
    // What the document holds, as the GET's own read writes it (`sync.refreshConfig` feeds `globalStore.config`).
    let document = "before"

    // The GET's completion, handed over by the chain rather than raced: `reconciling` says the read was issued.
    const get = pending()
    let getIssued!: () => void

    const reconciling = new Promise<void>((ok) => {
      getIssued = ok
    })

    const chain = fallbackUpdateState<string>(
      {},
      (value: string) => queue.write(value),
      () => {
        reads.push("get")
        getIssued()

        return get.promise
      },
    )

    chain.save("committed", (cause) => void reported.push(cause))
    const bWrite = await queue.issued(0)
    bWrite.reject(committedFailure)
    await queue.answered(bWrite)
    await reconciling

    expect(reported).toEqual([committedFailure])
    expect(reads).toEqual(["get"])
    // The GET has not landed, so the value on display is still the committed one, not the older document.
    expect(chain.optimistic()).toMatchObject({ revision: 1, value: "committed" })
    expect(document).toBe("before")

    // The authoritative read completes and reports the document it returned.
    document = "committed"
    get.resolve()
    await queue.answered(get)

    // Only now does the override release, into a source that agrees with it.
    expect(chain.optimistic()).toBeUndefined()
    expect(document).toBe("committed")
    expect(reads).toEqual(["get"])
    expect(queue.written).toEqual(["committed"])
  })

  test("a reconciliation GET that fails keeps the committed value visible rather than exposing the older one", async () => {
    // A failed GET is not a confirmed source: revealing what this write replaced would assert a durable commit was
    // undone. The value stays visible as unconfirmed, reported once, and nothing is written back or retried.
    const queue = writeQueue()
    const reads: string[] = []
    const reported: unknown[] = []

    const get = pending()
    let getIssued!: () => void

    const reconciling = new Promise<void>((ok) => {
      getIssued = ok
    })

    const chain = fallbackUpdateState<string>(
      {},
      (value: string) => queue.write(value),
      () => {
        reads.push("get")
        getIssued()

        return get.promise
      },
    )

    chain.save("committed", (cause) => void reported.push(cause))
    const bWrite = await queue.issued(0)
    bWrite.reject(committedFailure)
    await queue.answered(bWrite)
    await reconciling

    expect(chain.optimistic()).toMatchObject({ revision: 1, value: "committed" })

    get.reject(new Error("confirming GET failed"))
    await queue.answered(get)

    expect(chain.optimistic()).toMatchObject({ revision: 1, value: "committed" })
    // One report for the write, no second report for the failed read, and no compensation behind it.
    expect(reported).toEqual([committedFailure])
    expect(queue.written).toEqual(["committed"])
    expect(reads).toEqual(["get"])
  })

  test("a committed failure with no reconciliation read available does not release the override", async () => {
    // `Promise.try(() => state.reconcile?.())` used to settle instantly when the caller had no read at all, clearing
    // the override and showing the older cached document as though the source had confirmed it. No read is not a read.
    const queue = writeQueue()
    const reported: unknown[] = []

    const chain = fallbackUpdateState<string>({}, (value: string) => queue.write(value))
    chain.save("committed", (cause) => void reported.push(cause))

    const bWrite = await queue.issued(0)
    bWrite.reject(committedFailure)
    await queue.answered(bWrite)

    expect(reported).toEqual([committedFailure])
    expect(chain.optimistic()).toMatchObject({ revision: 1, value: "committed" })
    expect(queue.written).toEqual(["committed"])
  })

  test("a reconciliation GET landing after a newer intent cannot settle the display on the older document", async () => {
    // FR-018 read through the awaited GET: B's read is still in flight when C is issued, so B's completion may neither
    // clear C's override nor re-write or re-report C, whatever document its read happened to return.
    const queue = writeQueue()
    const reported: unknown[] = []
    const reads: string[] = []

    const get = pending()
    let getIssued!: () => void

    const reconciling = new Promise<void>((ok) => {
      getIssued = ok
    })

    const chain = fallbackUpdateState<string>(
      {},
      (value: string) => queue.write(value),
      () => {
        reads.push("get")
        getIssued()

        return get.promise
      },
    )

    chain.save("B", (cause) => void reported.push(cause))
    const bWrite = await queue.issued(0)
    bWrite.reject(committedFailure)
    await queue.answered(bWrite)
    await reconciling

    chain.save("C", (cause) => void reported.push(cause))
    expect(chain.optimistic()).toMatchObject({ revision: 2, value: "C" })

    // B's read lands now. Its own revision is no longer current, so it answers with nothing.
    get.resolve()
    await queue.answered(get)

    expect(chain.optimistic()).toMatchObject({ revision: 2, value: "C" })
    expect(reported).toEqual([committedFailure])
    expect(queue.written).toEqual(["B", "C"])
    expect(reads).toEqual(["get"])

    // C's own write then lands, and only that releases the override: the state is live rather than frozen.
    const cWrite = await queue.issued(1)
    cWrite.resolve()
    await queue.answered(cWrite)
    expect(chain.optimistic()).toBeUndefined()
  })

  test("a composer created after an earlier owner disposed still shares one optimistic override", () => {
    const key = {}
    const write = (value: string) => Promise.resolve(value)

    // One server sync keeps one override for every composer, and the composer that created it can go away with its tab.
    const first = createRoot((dispose) => {
      const composer = fallbackUpdateState(key, write)
      composer.save("older", () => {})

      return { override: composer.optimistic(), dispose }
    })

    expect(first.override).toMatchObject({ revision: 1, value: "older" })
    first.dispose()

    const second = createRoot((dispose) => {
      const composer = fallbackUpdateState(key, write)
      const left = composer.optimistic()
      composer.save("newer", () => {})

      return { left, override: composer.optimistic(), dispose }
    })

    // The later owner starts on the value the disposed owner left, and its own save still advances the shared state.
    expect(second.left).toMatchObject({ revision: 1, value: "older" })
    expect(second.override).toMatchObject({ revision: 2, value: "newer" })

    second.dispose()
  })

  // SC-008 with FR-015/FR-018/FR-019: ten consecutive selections whose writes are answered LATE — always after a
  // newer intent has been issued — nine of them rejected. The value on display stays the newest intent throughout,
  // because each machine drops only what its OWN token marks stale: the fallback chain's `revision`
  // (`fallback-update.ts:44-47`), the primary owner's commit `attempt` (`selection-machine.ts`), and the pair
  // phase's exchange `attempt`. Nothing here asserts a pair surviving a reload, which FR-019's honesty limit puts
  // outside these machines.
  test("ten consecutive selections answered late or failing suppress only inside their own layer", async () => {
    // The chain serializes its writes (`state.pending`), so one write starts only once the older one has answered:
    // every write below is answered AFTER the next selection was issued, which is the delay that makes a stale
    // outcome able to arrive at all. That queue is the test's clock, read off the chain rather than counted in
    // turns or slept through: `started` waits for the chain to ISSUE a save, and `answered` waits for that save's
    // own promise, behind which the chain's reaction to it — its revert and the caller's `failed` callback,
    // `fallback-update.ts:37-51` — has already run. Both helpers are used on the one write this table expects to
    // report (`reported` reaching 1 below), which is what stops the nine suppressed ones from passing vacuously.
    const key = {}
    const written: string[] = []

    type Save = {
      readonly value: string
      readonly promise: Promise<void>
      readonly resolve: () => void
      readonly reject: (cause: Error) => void
    }

    // The one save's answering pair, named so the queue hands it over as a contract rather than a shape repeated per
    // place it is written.
    type SaveToken = {
      readonly resolve: () => void
      readonly reject: (cause: Error) => void
    }

    const writes: Save[] = []
    let started: Array<(write: Save) => void> = []

    const chain = fallbackUpdateState(key, (value: string) => {
      written.push(value)

      let token!: SaveToken

      const promise = new Promise<void>((resolve, reject) => {
        token = { resolve, reject }
      })

      const write: Save = Object.freeze({ value, promise, ...token })

      writes.push(write)

      const waiting = started
      started = []
      waiting.forEach((resume) => resume(write))

      return promise
    })

    // The chain's `index`th save, once it has been issued. A queued waiter answers it, so a test can wait for a save
    // the chain has not started yet without guessing how many microtasks its own serialization takes.
    const issued = async (index: number): Promise<Save> => {
      while (writes.length <= index) await new Promise<Save>((resume) => void started.push(resume))

      return writes[index]!
    }

    // That save's outcome, as the chain sees it: awaiting the promise the chain was handed (through a derived one,
    // which is one queue slot behind the chain's own reaction) means its revert and its callback have run.
    const answered = async (index: number) => {
      await writes[index]!.promise.then(
        () => undefined,
        () => undefined,
      )
    }

    const reported: unknown[] = []
    const revisions: number[] = []

    // The pair phase and the driver's action claims, and the primary owner's machine, over the same ten intents.
    let phase: ComposerExchangePhase = createExchangePhase()
    let claims: ActionClaims = IDLE_CLAIMS
    let primaryState = createModelSelectionState({ status: "ready", sessions: {} })
    const primaryEffects: ModelSelectionEffect[] = []
    const slot = (modelID: string) => ({ model: { providerID: "provider", modelID }, variant: undefined })

    for (let index = 1; index <= 10; index += 1) {
      chain.save(`m${index}`, (cause) => void reported.push(cause))

      // The previous selection's write answers only now, so a newer revision is already current in the chain. The
      // chain is waited for, not slept through: its own reaction to that save has run when `answered` returns, which
      // is what makes the `reported` assertions below about suppression rather than about an outcome that has not
      // arrived yet.
      if (index > 1) {
        const previous = await issued(index - 2)

        if (index <= 9) previous.reject(new Error(`selection ${index - 1} rejected`))
        else previous.resolve()
        await answered(index - 2)
      }

      // The same intent in the other two machines: a tracked commit for the primary half, then the pair exchange this
      // selection's own write supersedes when the next one arrives.
      for (const event of [
        {
          type: "edited",
          sessionID: "ses_pair",
          edit: {
            type: "model",
            agent: "build",
            choice: { providerID: "provider", modelID: `m${index}`, variant: { type: "named", value: "high" } },
          },
        },
        {
          type: "commit.tracked",
          sessionID: "ses_pair",
          target: { agent: "build", model: { providerID: "provider", modelID: `m${index}` }, variant: "high" },
          visible: true,
          durable: undefined,
        },
      ] satisfies ModelSelectionEvent[]) {
        const next = transitionModelSelection(primaryState, event)

        primaryState = next.state
        primaryEffects.push(...next.effects)
      }

      phase = transitionPairExchange(phase, { type: "slot.changed" }).state
      claims = transitionActionClaim(claims, {
        type: "model.written",
        half: "fallback",
        sessionID: "ses_pair",
        model: { providerID: "provider", modelID: `m${index}` },
        value: undefined,
        named: false,
      }).claims
      phase = transitionPairExchange(phase, {
        type: "exchange.claimed",
        attempt: index,
        half: "fallback",
        restore: { primary: slot(`p${index}`), fallback: slot(`f${index}`) },
        visible: { primary: true, fallback: true },
      }).state
      revisions.push(chain.optimistic()!.revision)
      // This intent's own save is the chain's next queue slot: waiting for it to be ISSUED behind the older attempt's
      // outcome is what proves the chain ran every write in order instead of suppressing one, so the `written`
      // assertion at the end of this table cannot be a coincidence of timing (FR-015 read with FR-019).
      await issued(index - 1)
    }

    // Every write ran, in issue order, while the override the two owners show is the tenth intent: no older value is
    // ever offered while a newer one waits (FR-015).
    expect(written).toEqual(Array.from({ length: 10 }, (_, index) => `m${index + 1}`))
    expect(revisions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(chain.optimistic()).toMatchObject({ revision: 10, value: "m10" })

    // The chain reports none of the nine rejections that arrived: its own `revision` token says they are not the
    // current value, so no older save clears a newer override or reaches a caller (`fallback-update.ts:44-47`).
    expect(reported).toEqual([])

    // The pair machine drops the same nine for its own reason — the exchange attempt, not the chain's revision: a
    // `write.rejected` naming an attempt other than the one in flight reports and restores nothing (FR-018).
    for (let index = 1; index <= 9; index += 1)
      expect(
        transitionPairExchange(phase, {
          type: "write.rejected",
          side: "fallback",
          attempt: index,
          cause: new Error("stale"),
        }).effects,
        `attempt ${index}`,
      ).toEqual([])

    // The primary machine's token is its commit `attempt`, and nothing else substitutes for it: a cancel naming any
    // older attempt leaves the tenth commit waiting with its own ack timer armed, while each newer selection cleared
    // only the timer its own write replaced.
    for (let index = 1; index <= 9; index += 1)
      expect(
        transitionModelSelection(primaryState, { type: "commit.cancelled", sessionID: "ses_pair", attempt: index }),
      ).toEqual({ state: primaryState, effects: [] })
    expect(selectSession(primaryState, "ses_pair")).toMatchObject({ phase: "awaiting-ack", attempt: 10 })
    expect(primaryEffects.filter((effect) => effect.type === "ack-timer.start")).toHaveLength(10)
    expect(primaryEffects.filter((effect) => effect.type === "ack-timer.clear")).toHaveLength(9)

    // The tenth write answers while it is still the current one: the chain reverts its own override and reports once,
    // and the exchange still in flight issues its compensation, which carries the machine's single report.
    const current = await issued(9)
    const rejected = { _tag: "InvalidRequestError", message: "selection 10 rejected" }

    current.reject(rejected as unknown as Error)
    await answered(9)
    expect(reported).toHaveLength(1)
    expect(chain.optimistic()).toBeUndefined()

    const compensated = transitionPairExchange(phase, {
      type: "write.rejected",
      side: "fallback",
      attempt: 10,
      cause: rejected,
    })

    expect(compensated.effects.filter((effect) => effect.type === "report")).toHaveLength(1)
    // A rejected config write leaves that slot to its own revert, so only the primary half is put back (FR-032).
    expect(compensated.effects.filter((effect) => effect.type.startsWith("restore"))).toEqual([
      { type: "restore.primary", pair: slot("p10") },
    ])
    // The attempt is released as it compensates, so no later outcome of it can start a second one (FR-032's limit).
    expect(
      transitionPairExchange(compensated.state, {
        type: "write.rejected",
        side: "fallback",
        attempt: 10,
        cause: new Error("again"),
      }),
    ).toEqual({ state: compensated.state, effects: [] })
    // And the layer boundaries still hold afterwards: the chain's revert left the primary's ack wait alone, and
    // superseding nine exchanges never suppressed a chain revision.
    expect(selectSession(primaryState, "ses_pair")).toMatchObject({ phase: "awaiting-ack", attempt: 10 })
    expect(compensated.state.type).toBe("idle")
  })
})

describe("exchange pairing", () => {
  const model = (providerID: string, modelID: string) => ({ providerID, modelID })

  test("each model keeps its own variant in both directions, variant ignored for identity", () => {
    // FR-009/FR-007: the pair is (B with m2's variant, A with m1's variant) whichever slot the user acted in.
    expect(
      swapModelPair({
        primary: { model: model("p1", "m1"), variant: "high" },
        fallback: { model: model("p2", "m2"), variant: "fast" },
        primaryVariants: ["high", "low"],
        fallbackVariants: ["fast", "high"],
      }),
    ).toEqual({
      primary: { model: model("p2", "m2"), variant: "fast" },
      fallback: { model: model("p1", "m1"), variant: "high" },
    })

    expect(sameModelIdentity(model("p1", "m1"), { ...model("p1", "m1") })).toBe(true)
    expect(sameModelIdentity(model("p1", "m1"), model("p1", "m2"))).toBe(false)
  })

  test("a variant the destination does not offer lands on nothing, so that model's own default applies", () => {
    // FR-010: `pairVariant` is the one selector both the exchange's writes and the picker's preview read.
    expect(pairVariant(["low", "medium"], "high")).toBeUndefined()
    expect(pairVariant(["low", "medium"], "medium")).toBe("medium")
    expect(pairVariant([], "medium")).toBeUndefined()
    expect(pairVariant(["medium"], undefined)).toBeUndefined()
  })

  test("an off or inactive fallback exchanges nothing, and never empties the primary slot", () => {
    // FR-006: nothing to promote, so this is a no-op rather than a refusal.
    expect(
      swapModelPair({ primary: { model: model("p1", "m1") }, primaryVariants: ["high"], fallbackVariants: [] }),
    ).toBeUndefined()

    const status = composerFallbackStatus({
      enabled: true,
      primary: model("p1", "m1"),
      fallback: model("p1", "m1"),
    })

    expect(status).toBe("inactive")
  })

  test("the three displayed states come from the two owners, and a variant-only fallback is not a second model", () => {
    // FR-029/FR-030/FR-031: `off` is an explicit none, `inactive` repeats the primary model, `model` is usable.
    expect(composerFallbackStatus({ enabled: false, primary: model("p1", "m1"), fallback: model("p2", "m2") })).toBe(
      "off",
    )
    expect(composerFallbackStatus({ enabled: true, primary: undefined, fallback: undefined })).toBe("off")
    expect(composerFallbackStatus({ enabled: true, primary: model("p1", "m1"), fallback: model("p2", "m2") })).toBe(
      "model",
    )
  })

  // A recorded config fallback decoded through the schema the config owner reads
  // (`selection.tsx:812` `Schema.decodeUnknownOption(ConfigModel.Selection)`), so the values below are the wire
  // values core also reads (`fallback` in `config.entries()`), not a stand-in for them.
  const recorded = (short: string) => Schema.decodeUnknownSync(ConfigModel.Selection)(short)
  // The two readings the driver passes to `composerFallbackStatus` (`composer/selection.ts:701-705`), as LOCAL
  // projections of what the config owner publishes: `enabled()` is `raw() !== null` (`selection.tsx:893`) and `key()`
  // is provider + model with the variant dropped (`selection.tsx:814`). This table pins the PURE rule those readings
  // feed; the owner calling its own methods is exercised at owner level (`test-browser/fixtures/model-selection.ts`)
  // and by the e2e chip keepers, and is not claimed here. Recovery reads the recorded value itself, so the pair of
  // readings is where the two sides have to agree.
  const enabledOf = (value: ConfigModel.Selection | null) => value !== null

  // The brand types (`Provider.ID`/`Model.ID`) are string brands, and both owners hand plain `{providerID, modelID}`
  // pairs to the rule (`ModelKey`, `selection.tsx:814`), so the readings below are compared as plain strings.
  const keyOf = (value: ConfigModel.Selection | null) =>
    value ? { providerID: String(value.providerID), modelID: String(value.model) } : undefined

  const variantOf = (value: ConfigModel.Selection | null) =>
    value?.variant === undefined ? undefined : String(value.variant)

  test("identity rule, app pure rule (composerFallbackStatus) and core recovery (session/runner/llm.ts modelKey): a variant-only fallback is one model", () => {
    // FR-031/SC-013 as one rule read twice. Core decides with `modelKey` (`session/runner/llm.ts:277` = provider +
    // model, variant ignored) and answers the variant-only pair by continuing the retry on the model the Session
    // already serves, in the scenario named `does not treat a variant of the active model as a distinct fallback
    // model`; the composer answers the same pair with `inactive`, in `composerFallbackStatus`. Rows: [recorded
    // fallback, primary model, verdict].
    const rows: readonly [string, string | null, readonly [string, string], ComposerFallbackStatus][] = [
      // A fallback that repeats the primary's model under another variant: one model, so nothing to recover to.
      ["variant-only copy of the primary", "p1/m1#low", ["p1", "m1"], "inactive"],
      // The identical spelling is the same case, and stays inactive rather than becoming a usable pair.
      ["identical provider, model and variant", "p1/m1#high", ["p1", "m1"], "inactive"],
      // The same modelID under another provider is two models: recovery has somewhere to go, the chip shows a model.
      ["same modelID under another provider", "p2/m1#high", ["p1", "m1"], "model"],
      // A recorded fallback with no variant at all is still another model.
      ["recorded with no variant", "p2/m2", ["p1", "m1"], "model"],
      // An explicit "None" has no fallback value to name.
      ["explicit None", null, ["p1", "m1"], "off"],
    ]

    for (const [, short, [providerID, modelID], status] of rows) {
      const value = short === null ? null : recorded(short)
      expect(
        composerFallbackStatus({
          enabled: enabledOf(value),
          primary: model(providerID, modelID),
          fallback: keyOf(value),
        }),
      ).toBe(status)
    }

    // `inactive` and `off` are never interchangeable: the collision has a stored value this action must leave
    // untouched, and `off` has nothing stored, which is why the two render different copy and write different
    // amounts (FR-029/FR-030).
    const collision = model("p1", "m1")
    expect(
      composerFallbackStatus({
        enabled: enabledOf(recorded("p1/m1#low")),
        primary: collision,
        fallback: keyOf(recorded("p1/m1#low")),
      }),
    ).toBe("inactive")
    expect(composerFallbackStatus({ enabled: enabledOf(null), primary: collision, fallback: keyOf(null) })).toBe("off")
    expect(keyOf(recorded("p1/m1#low"))).toEqual(collision)
    expect(keyOf(null)).toBeUndefined()
  })

  test("value agreement on the recorded config value, app pure rule (composerFallbackStatus) and core's Config service (Config.latest entries fallback): provider, model and variant travel together", () => {
    // FR-035/FR-025 read narrowly and honestly. Four separate things prove this, and only two of them are here:
    //   1. HERE, the app's PURE rule applied to a value decoded through the schema the config owner reads.
    //   2. The config OWNER reading that recorded value: `test-browser/fixtures/model-selection.ts`.
    //   3. Core producing it from the real Config service with NO runtime retry intent staged: the scenario
    //      `serves the fallback the Config service records, with its variant, and keeps an explicit off apart from
    //      the legacy value` (`packages/core/test/session-runner.test.ts`) asserts the served model of the attempt
    //      that recorded value dispatches, variant included.
    //   4. The browser display against what `GET /api/config` answers: the e2e case
    //      `the fallback chip names the value the config endpoint answers, in a configured, a repeated, and a saved
    //      none`.
    // The variant is ignored only where identity is decided (`modelKey`, `key()`). The runtime-intent scenario
    // `serves the recorded fallback value with its variant as the attempt it dispatches` proves a DIFFERENT contract
    // — an accepted `FallbackRuntimeIntent` override — and is kept as independent evidence, not as this proof.
    const value = recorded("p1/m1#high")
    const shown = keyOf(value)!

    // Reassembling what the chip names (`key()` plus the variant offered beside it, `variant.configured()`) gives back
    // the recorded value with wire field names and all — the same `providerID`/`model`/`variant` triple core reads
    // through its Config service. `modelKey` drops the variant when it decides identity, and ONLY there.
    expect(keyOf(value)).toEqual({ providerID: "p1", modelID: "m1" })
    expect(variantOf(value)).toBe("high")
    expect({ providerID: String(value.providerID), model: String(value.model), variant: variantOf(value) }).toEqual({
      providerID: "p1",
      model: "m1",
      variant: "high",
    })

    // One recorded value serves both verdicts, unchanged: while the primary repeats it the chip is inactive, and a
    // primary change re-arms the same recorded value — variant and all — with no click (FR-029/FR-021).
    expect(composerFallbackStatus({ enabled: enabledOf(value), primary: model("p1", "m1"), fallback: shown })).toBe(
      "inactive",
    )
    expect(composerFallbackStatus({ enabled: enabledOf(value), primary: model("p2", "m9"), fallback: shown })).toBe(
      "model",
    )
    expect(value).toEqual(recorded("p1/m1#high"))
  })
})

describe("exchange phase", () => {
  const A = { providerID: "provider", modelID: "a" }
  const B = { providerID: "provider", modelID: "b" }
  const C = { providerID: "provider", modelID: "c" }

  const entry = (modelID: string, variant?: string) => ({
    model: { providerID: "provider", modelID },
    variant,
  })

  const claim = (attempt: number, half: "primary" | "fallback" = "primary") => ({
    type: "exchange.claimed" as const,
    attempt,
    half,
    restore: { primary: entry("a", "high"), fallback: entry("b", "fast") },
    visible: { primary: true, fallback: true },
  })

  const written = (attempt: number, half: "primary" | "fallback" = "primary") => ({
    type: "pair.written" as const,
    attempt,
    applied:
      half === "primary"
        ? { primary: entry("b", "fast"), fallback: entry("a", "high") }
        : { primary: entry("b", "fast"), fallback: entry("a", "high") },
  })

  const exchanging = (attempt = 1, half: "primary" | "fallback" = "primary") =>
    transitionPairExchange(createExchangePhase(), claim(attempt, half)).state

  const precommit = { _tag: "InvalidRequestError", message: "Selected model is unavailable" }

  const committed = {
    _tag: "UnknownError",
    message: "Committed /global/opencode.json without publishing it to protected readers",
    code: "CONFIG_COMMITTED_BUT_UNPUBLISHED",
  } as const

  test("a refusal never claims: the phase stays the idle singleton and no owner is asked for anything", () => {
    const held = { primary: A, fallback: B }

    expect(admitsExchange(held, { half: "primary", modelChange: true, model: C, enabled: true })).toBe(false)
    expect(admitsExchange(held, { half: "primary", modelChange: true, model: C, enabled: false })).toBe(false)
    expect(
      admitsExchange(
        { primary: A, fallback: undefined },
        { half: "primary", modelChange: true, model: B, enabled: true },
      ),
    ).toBe(false)
    expect(admitsExchange(held, { half: "primary", modelChange: false, model: B, enabled: true })).toBe(false)
    expect(createExchangePhase()).toBe(COMPOSER_EXCHANGE_IDLE)
  })

  test("the claim carries only the pre-exchange pair and both targets' visibility", () => {
    const state = exchanging()

    expect(state).toEqual({
      type: "exchanging",
      attempt: 1,
      half: "primary",
      restore: { primary: entry("a", "high"), fallback: entry("b", "fast") },
      applied: undefined,
      visible: { primary: true, fallback: true },
      reverts: { primary: true, fallback: true },
    })
  })

  test("a proven fallback-precommit rejection reports once and re-writes only the primary it displaced", () => {
    const result = transitionPairExchange(exchanging(), {
      type: "write.rejected",
      side: "fallback",
      attempt: 1,
      cause: precommit,
    })

    expect(result.state).toBe(COMPOSER_EXCHANGE_IDLE)
    expect(result.effects).toEqual([
      { type: "report", cause: precommit },
      { type: "restore.primary", pair: entry("a", "high") },
    ])
  })

  test("a committed failure reports once and writes nothing back", () => {
    const result = transitionPairExchange(exchanging(), {
      type: "write.rejected",
      side: "fallback",
      attempt: 1,
      cause: committed,
    })

    expect(result.state).toBe(COMPOSER_EXCHANGE_IDLE)
    expect(result.effects).toEqual([{ type: "report", cause: committed }])
  })

  test("a confirmation that failed after the write landed reports once and writes nothing back", () => {
    const failure = new ConfigConfirmationFailure(new Error("confirming GET failed"))

    const result = transitionPairExchange(exchanging(), {
      type: "write.rejected",
      side: "fallback",
      attempt: 1,
      cause: failure,
    })

    expect(result.state).toBe(COMPOSER_EXCHANGE_IDLE)
    expect(result.effects).toEqual([{ type: "report", cause: failure }])
  })

  test("an uncoded rejection or cancellation is ambiguous, so it never authorizes a rollback", () => {
    for (const cause of [new Error("network closed before a response"), { _tag: "AbortError", message: "cancelled" }]) {
      const result = transitionPairExchange(exchanging(), {
        type: "write.rejected",
        side: "fallback",
        attempt: 1,
        cause,
      })

      expect(result.state).toBe(COMPOSER_EXCHANGE_IDLE)
      expect(result.effects).toEqual([{ type: "report", cause }])
    }
  })

  test("a superseded attempt writes and reports nothing", () => {
    const result = transitionPairExchange(exchanging(2), {
      type: "write.rejected",
      side: "fallback",
      attempt: 1,
      cause: precommit,
    })

    expect(result.state).toEqual(exchanging(2))
    expect(result.effects).toEqual([])
  })

  test("any newer write to either slot drops the pending exchange without compensating", () => {
    expect(transitionPairExchange(exchanging(), { type: "slot.changed" })).toEqual({
      state: COMPOSER_EXCHANGE_IDLE,
      effects: [],
    })

    const superseded = transitionPairExchange(exchanging(), { type: "slot.changed" }).state

    expect(
      transitionPairExchange(superseded, {
        type: "write.rejected",
        side: "fallback",
        attempt: 1,
        cause: precommit,
      }),
    ).toEqual({ state: COMPOSER_EXCHANGE_IDLE, effects: [] })
  })

  test("the exact race: A/B, exchange to B/A, select C, then an older fallback precommit rejection writes no primary", () => {
    const applied = transitionPairExchange(exchanging(), written(1)).state

    expect(exchangeWroteExactly(applied, { primary: entry("b", "fast"), fallback: entry("a", "high") })).toBe(true)

    // Selecting C in the primary is a newer user action: the exchange is no longer current.
    const afterC = transitionPairExchange(applied, { type: "slot.changed" }).state

    expect(
      transitionPairExchange(afterC, {
        type: "write.rejected",
        side: "fallback",
        attempt: 1,
        cause: precommit,
      }),
    ).toEqual({ state: COMPOSER_EXCHANGE_IDLE, effects: [] })
  })

  test("the exchange's own writes are its own: the pair on display releases the attempt, and a variant in between refines it", () => {
    const applied = transitionPairExchange(exchanging(), written(1)).state

    expect(exchangeHoldsModels(applied, { primary: entry("b"), fallback: entry("a") })).toBe(true)
    expect(exchangeWroteExactly(applied, { primary: entry("b", "fast"), fallback: entry("a", "high") })).toBe(true)

    const renamed = transitionPairExchange(applied, {
      type: "pair.refined",
      attempt: 1,
      applied: { primary: entry("b", "xhigh"), fallback: entry("a", "high") },
    })

    expect(exchangeWroteExactly(renamed.state, { primary: entry("b", "xhigh"), fallback: entry("a", "high") })).toBe(
      true,
    )
    expect(exchangeHoldsAttempt(renamed.state, 1)).toBe(true)
  })

  test("an owner's revert is accounted for once, and a newer write naming that model again supersedes", () => {
    const applied = transitionPairExchange(exchanging(), written(1)).state

    if (applied.type !== "exchanging") throw new Error("expected the exchange to be in flight")

    const claims: ActionClaims = {
      primary: { sessionID: "session-1", model: B, value: "fast", named: true },
      fallback: { sessionID: "session-1", model: A, value: "high", named: true },
    }

    // The fallback owner reverted its own rejected write, showing the model this exchange displaced there.
    const reverted = accountForPair(applied, claims, { primary: entry("b", "fast"), fallback: entry("a", "high") })
    expect(reverted).toEqual({ accounted: true, reverts: { primary: false, fallback: false } })

    const absorb = transitionPairExchange(applied, {
      type: "revert.absorbed",
      primary: false,
      fallback: true,
    })

    expect(absorb.state).toMatchObject({ type: "exchanging", reverts: { primary: true, fallback: false } })
  })

  test("the row clicked is only an exchange candidate when it names the other slot's model of an active pair", () => {
    expect(promotesPair({ primary: A, fallback: B }, { half: "primary", model: B })).toBe(true)
    expect(promotesPair({ primary: A, fallback: B }, { half: "primary", model: A })).toBe(false)
    expect(promotesPair({ primary: A, fallback: B }, { half: "primary", model: C })).toBe(false)
    expect(promotesPair({ primary: undefined, fallback: B }, { half: "primary", model: B })).toBe(true)
  })

  test("a refused promotion is separated from an ordinary selection, so the driver can write nothing at all", () => {
    expect(promotesPair({ primary: A, fallback: undefined }, { half: "primary", model: B })).toBe(false)
    expect(
      admitsExchange(
        { primary: A, fallback: undefined },
        { half: "primary", modelChange: true, model: B, enabled: true },
      ),
    ).toBe(false)
    expect(
      admitsExchange({ primary: A, fallback: A }, { half: "primary", modelChange: true, model: A, enabled: true }),
    ).toBe(false)
    expect(
      admitsExchange({ primary: A, fallback: B }, { half: "fallback", modelChange: true, model: A, enabled: true }),
    ).toBe(true)
  })
})

describe("action claims", () => {
  const model = { providerID: "p1", modelID: "m1" }
  const other = { providerID: "p2", modelID: "m2" }
  const C = { providerID: "p3", modelID: "m3" }

  const modelWrite = (
    value: string | undefined,
    options: { half?: "primary" | "fallback"; named?: boolean; sessionID?: string } = {},
  ) => ({
    type: "model.written" as const,
    half: options.half ?? "primary",
    sessionID: options.sessionID ?? "session-1",
    model,
    value,
    // Whether this one call NAMED a variant: the boundary the driver reads off the call (`Object.hasOwn` on its
    // `variant` option), never from a later callback.
    named: options.named ?? value !== undefined,
  })

  const variantWrite = (
    value: string | undefined,
    options: { half?: "primary" | "fallback"; model?: typeof model; sessionID?: string } = {},
  ) => ({
    type: "variant.observed" as const,
    half: options.half ?? "primary",
    sessionID: options.sessionID ?? "session-1",
    model: options.model ?? model,
    value,
  })

  test("one model write claims the intent, and the follow-up the pickers do belongs to that same action", () => {
    // A row click that names no variant leaves the variant unnamed, so the follow-up the picker does for that same
    // row (`select-dialog.tsx:536`) is the one this claim invited (FR-036/T014). The model write is itself a fresh
    // action, and the follow-up is the one that left the variant open.
    const after = transitionActionClaim(IDLE_CLAIMS, modelWrite(undefined))

    expect(after.intent).toBe(false)
    expect(after.claims.primary?.named).toBe(false)
    expect(after.claims.fallback).toBeUndefined()

    const followUp = transitionActionClaim(after.claims, variantWrite("high"))
    expect(followUp.intent).toBe(true)
    expect(followUp.claims.primary?.value).toBe("high")

    // The same value named again is deduplicated, not treated as a new action.
    expect(transitionActionClaim(followUp.claims, variantWrite("high")).intent).toBe(true)

    // A different variant after the action already named one is a separate, later action, which supersedes: T015's
    // asymmetry, and what keeps a variant-only action from being swallowed by a pending exchange it has no part in.
    const later = transitionActionClaim(followUp.claims, variantWrite("fast"))
    expect(later.intent).toBe(false)
    expect(later.claims.primary).toBeUndefined()
  })

  test("an intent that named its variant has no follow-up, so any later variant write supersedes it", () => {
    // This is A2's boundary, and why an exchange cannot swallow a later variant-only action: a pair exchange names the
    // variant the pair rule carried (`composer/selection.ts`'s claims), as does a row click whose flyout named one.
    // Nothing about the model, the Session or the ordering has to be guessed: the write that NAMED a value has said
    // its piece, and a further variant value for the same slot in the same model is a newer action (FR-018) even
    // when no model identity changes (T015).
    const exchangeClaim = transitionActionClaim(IDLE_CLAIMS, modelWrite("fast", { named: true }))

    expect(exchangeClaim.claims.primary?.named).toBe(true)
    // The value it named again: the same intent, deduplicated.
    expect(transitionActionClaim(exchangeClaim.claims, variantWrite("fast")).intent).toBe(true)

    // A different value, in the same slot, for the same model, in the same Session: a newer action.
    for (const value of ["high", "xhigh", undefined])
      expect(transitionActionClaim(exchangeClaim.claims, variantWrite(value)).intent, String(value)).toBe(false)
    // And the intent that left the variant unnamed still accepts its own follow-up, which is the asymmetry.
    const unnamed = transitionActionClaim(IDLE_CLAIMS, modelWrite(undefined, { named: false }))
    expect(transitionActionClaim(unnamed.claims, variantWrite("high")).intent).toBe(true)
  })

  test("a variant write for a model this action did not write is a newer action in both slots", () => {
    // The claim is scoped to the slot's exact model, so a flyout value for another model — the case where a stale
    // per-model preference would otherwise contradict the pair on display — cannot be absorbed by the action in
    // flight (FR-037 read with FR-018).
    const after = transitionActionClaim(IDLE_CLAIMS, modelWrite(undefined))

    for (const options of [
      { model: other },
      { model: C },
      { half: "fallback" as const },
      { sessionID: "session-2" } as const,
    ])
      expect(transitionActionClaim(after.claims, variantWrite("high", options)).intent, JSON.stringify(options)).toBe(
        false,
      )
  })

  test("a variant-only action with no model write of its own supersedes the exchange in flight", () => {
    // T015: choosing a variant alone is a newer intent than an exchange still in flight, in either slot.
    for (const half of ["primary", "fallback"] as const)
      expect(transitionActionClaim(IDLE_CLAIMS, variantWrite("high", { half })).intent, half).toBe(false)

    // A claim recorded in one slot does not answer a write in the other.
    const primary = transitionActionClaim(IDLE_CLAIMS, modelWrite(undefined))
    expect(transitionActionClaim(primary.claims, variantWrite("high", { half: "fallback" })).intent).toBe(false)
  })

  test("an outcome of another Session's write claims nothing", () => {
    // FR-014/T027: the claim is keyed by the Session this composer belongs to, so a value arriving for a different
    // Session's entry is a newer action and the phase drops with its target.
    const after = transitionActionClaim(IDLE_CLAIMS, modelWrite(undefined, { sessionID: "session-1" }))

    expect(transitionActionClaim(after.claims, variantWrite("high", { sessionID: "session-2" })).intent).toBe(false)
    expect(transitionActionClaim(after.claims, variantWrite("high")).intent).toBe(true)
  })
})

describe("config failure classification (D-M)", () => {
  test.each([
    {
      name: "a declared invalid request",
      cause: { _tag: "InvalidRequestError", message: "invalid" },
      expected: "precommit",
    },
    { name: "an unauthenticated request", cause: { _tag: "UnauthorizedError", message: "no" }, expected: "precommit" },
    { name: "a forbidden request", cause: { _tag: "ForbiddenError", message: "no" }, expected: "precommit" },
    {
      name: "an unknown location",
      cause: { _tag: "LocationNotFoundError", location: { directory: "/x" }, message: "no" },
      expected: "precommit",
    },
    {
      name: "a committed-but-unpublished write",
      cause: { _tag: "UnknownError", message: "committed", code: "CONFIG_COMMITTED_BUT_UNPUBLISHED" },
      expected: "committed",
    },
    {
      name: "a post-publication failure",
      cause: { _tag: "UnknownError", message: "committed", code: "CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE" },
      expected: "committed",
    },
    {
      name: "a confirmation gap",
      cause: new ConfigConfirmationFailure(new Error("read failed")),
      expected: "committed",
    },
    {
      name: "an uncoded server failure",
      cause: { _tag: "UnknownError", message: "writer failed" },
      expected: "ambiguous",
    },
    { name: "a network rejection", cause: new TypeError("fetch failed"), expected: "ambiguous" },
    { name: "a client cancellation", cause: { _tag: "AbortError", message: "cancelled" }, expected: "ambiguous" },
  ])("classifies $name as $expected", ({ cause, expected }) => {
    expect(classifyConfigFailure(cause)).toBe(expected)
  })

  test("a direct primary-side rejection never writes the fallback", () => {
    const phase = transitionPairExchange(createExchangePhase(), {
      type: "exchange.claimed",
      attempt: 1,
      half: "primary",
      restore: {
        primary: { model: { providerID: "p", modelID: "a" }, variant: undefined },
        fallback: { model: { providerID: "p", modelID: "b" }, variant: undefined },
      },
      visible: { primary: true, fallback: true },
    }).state

    const result = transitionPairExchange(phase, {
      type: "write.rejected",
      side: "primary",
      attempt: 1,
      cause: { _tag: "InvalidRequestError", message: "primary rejected" },
    })

    expect(result.state).toBe(COMPOSER_EXCHANGE_IDLE)
    expect(result.effects.filter((effect) => effect.type.startsWith("restore"))).toEqual([])
  })

  test("a coalesced primary workspace save failure supersedes locally and never restores the fallback", () => {
    const phase = transitionPairExchange(createExchangePhase(), {
      type: "exchange.claimed",
      attempt: 1,
      half: "primary",
      restore: {
        primary: { model: { providerID: "p", modelID: "a" }, variant: undefined },
        fallback: { model: { providerID: "p", modelID: "b" }, variant: undefined },
      },
      visible: { primary: true, fallback: true },
    }).state

    // The primary owner's own async save fails after a newer valid pair is on display. The pair watcher sees the
    // primary's value change and supersedes the exchange; the fallback is the fallback owner's business alone.
    const superseded = transitionPairExchange(phase, { type: "slot.changed" })

    expect(superseded).toEqual({ state: COMPOSER_EXCHANGE_IDLE, effects: [] })
    expect(
      transitionPairExchange(superseded.state, {
        type: "write.rejected",
        side: "primary",
        attempt: 1,
        cause: { _tag: "InvalidRequestError", message: "coalesced primary save failed" },
      }),
    ).toEqual({ state: COMPOSER_EXCHANGE_IDLE, effects: [] })
  })
})
