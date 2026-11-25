import { batch, createEffect, createMemo, on, onCleanup } from "solid-js"
import { createStore } from "solid-js/store"
import { useParams } from "@solidjs/router"
import type { ComposerControls } from "./adapter"
import {
  createFallbackModelSelection,
  useLocal,
  type FallbackSelection,
  type ModelKey,
  type ModelSelection,
} from "@/providers/models/selection"
import { useWorkspaceLocation } from "@/workspaces/location"
import { useServerSDK } from "@/runtime/server/client"
import { useProviders } from "@/providers/catalog/providers"
import { useData } from "@/runtime/server/current"
import { normalizeAgentList, normalizeProviderList } from "@/runtime/server/global-sync/utils"
import { isFreeModel, useModels } from "@/providers/models/models"
import { modelBadge } from "@/usage/limits"
import { createUsageLimits } from "@/usage/model"
import {
  cycleModelVariant,
  durableVariantSelection,
  getConfiguredAgentVariant,
  INHERIT_VARIANT,
  resolveModelVariant,
  variantSelectionFrom,
} from "@/providers/models/variant"
import { cycleModelSpeed } from "@/providers/models/speed"
import type { AgentChoices } from "@/providers/models/selection-machine"
import { useComposerState } from "./persistence"
import { useConfiguredModel } from "@/providers/models/configured"
import { useGlobal } from "@/runtime/server/runtime"
import { composerModelLabelKey, composerModelLabels, composerProviderName } from "./model-label"
import { showToast } from "@/shell/notifications/toast"
import { formatServerError } from "@/runtime/server/errors"
import { useLanguage } from "@/runtime/i18n/language"
import {
  IDLE_CLAIMS,
  admitsExchange,
  accountForPair,
  createExchangePhase,
  composerFallbackStatus,
  pairVariant,
  promotesPair,
  sameModelIdentity,
  swapModelPair,
  transitionActionClaim,
  transitionPairExchange,
  type ActionClaimEvent,
  type ActionClaims,
  type ComposerExchangeEffect,
  type ComposerExchangeEvent,
  type ComposerExchangePhase,
  type ComposerExchangeSlot,
  type ExchangePair,
  type ExchangeSlotEntry,
} from "@/session/composer/selection"

type ExchangeWriteOptions = {
  recent?: boolean
  variant?: string | null
  failed?: (cause: unknown) => void
  exact?: boolean
}

type ExchangeSlotSelection = ModelSelection & {
  // `variant` is the fallback owner's own combined write: one save naming the model and the variant it carries.
  set: (item: ModelKey | undefined, options?: ExchangeWriteOptions) => void
  variant: ModelSelection["variant"] & {
    set: (value: string | undefined, failed?: (cause: unknown) => void) => void
  }
}

export function createComposerControls(input: { model?: ModelSelection; sessionID?: () => string | undefined } = {}) {
  const local = useLocal()
  const sdk = useWorkspaceLocation()
  const serverSDK = useServerSDK()
  const data = useData()
  const language = useLanguage()
  const providers = useProviders(() => sdk().directory)
  const models = useGlobal().models
  const catalog = useModels()
  const params = useParams<{ serverKey?: string; id?: string }>()
  // An explicit draft owner is not the Session in the surrounding route.
  const sessionID = () => (input.sessionID ? input.sessionID() : input.model ? undefined : params.id)
  const targetSignature = () => `${sdk().directory}\u001f${sessionID() ?? ""}\u001f${params.serverKey ?? ""}`
  const usage = createUsageLimits({ model: () => (input.model ?? local.model).current(), sessionID })

  const modelLabels = createMemo(() =>
    composerModelLabels(
      providers.all(),
      providers.connected().map((provider) => provider.id),
    ),
  )

  const loading = () => {
    const selection = input.model ?? local.model

    return (
      !selection.ready() || data.location.agent.list({ directory: sdk().directory }) === undefined || !providers.ready()
    )
  }

  // Until this Location's catalog loads, the default Location's or one visited earlier nearly always lists the same
  // model, so it names the chips; the loaded names then replace them in place.
  const preview = createMemo(() => {
    if (!loading()) return
    const expected = (input.model ?? local.model).preview?.()

    if (!expected) return

    const catalogs = providers.ready()
      ? [
          {
            all: providers.all(),
            connected: providers.connected().map((provider) => provider.id),
          },
        ]
      : [undefined, ...data.session.list().map((item) => item.location)].map((location) => {
          const provider = data.location.provider.list(location)
          const catalog = data.location.model.list(location)

          if (!provider || !catalog) return
          const normalized = normalizeProviderList(provider, catalog)

          return { all: normalized.all, connected: normalized.connected }
        })

    const match = catalogs
      .map(
        (catalog) =>
          catalog && {
            ...catalog,
            model: catalog.all.get(expected.model.providerID)?.models[expected.model.modelID],
          },
      )
      .find((item) => !!item?.model)

    if (!match?.model) return
    const variants = Object.keys(match.model.variants ?? {})

    return {
      provider: composerProviderName(expected.model.providerID, match.all, match.connected),
      model: match.model.name.replace("(latest)", "").trim(),
      label: composerModelLabels(match.all, match.connected).get(
        composerModelLabelKey(expected.model.providerID, expected.model.modelID),
      ),
      // Usage limits aren't known yet, but a free model reads as free from the first frame.
      badge: isFreeModel({ provider: { id: expected.model.providerID }, cost: match.model.cost })
        ? ({ kind: "free" } as const)
        : undefined,
      variants,
      variant:
        resolveModelVariant({
          variants,
          selected: expected.selected,
          configured: undefined,
          preferred: models.store.variant?.[`${expected.model.providerID}/${expected.model.modelID}`],
        }) ?? "default",
    }
  })

  // Every composer write path goes through these wrapped slots: the callers that read `controls().model.selection`
  // directly (submission, the unpaid dialog, the pickers) obey the pair rule through them. Only `set` and
  // `variant.set`/`variant.current` are replaced; every other member stays the owner's.
  const primary: ModelSelection = input.model ?? local.model
  const backup = createFallbackModelSelection()

  const variantsOf = (item: ModelKey) =>
    Object.keys(providers.all().get(item.providerID)?.models[item.modelID]?.variants ?? {})

  let phase: ComposerExchangePhase = createExchangePhase()
  let claimed = 0
  // At most one report per attempt (FR-032). Counted at the edge, not stored in the phase, which holds only the pair
  // and the values needed to put it back (FR-026).
  let reported = false

  const reportOnce = (cause: unknown) => {
    if (reported) return

    reported = true
    showToast({
      title: language.t("common.requestFailed"),
      description: formatServerError(cause, language.t),
    })
  }

  const dispatch = (event: ComposerExchangeEvent) => {
    const next = transitionPairExchange(phase, event)

    if (next.state === phase && next.effects.length === 0) return

    phase = next.state
    next.effects.forEach(runEffect)
  }

  // A pair write and its compensation go to the owners themselves. The wrapped setters are the entry point a user
  // action comes through, and writing through them would re-enter the pair rule inside the exchange it started.
  // SAFETY: both owners expose the same ModelSelection members; the pair's extra `set`/`variant.set` shapes are added
  // by `wrapSlot` below and are not read here. The fallback owner already declares the combined set variant.
  const ownerOf = (half: ComposerExchangeSlot): ExchangeSlotSelection =>
    half === "primary" ? (primary as ExchangeSlotSelection) : (backup as ExchangeSlotSelection)

  const slotEntry = (slot: ExchangeSlotSelection) => {
    const item = slot.key()

    return item
      ? { model: { providerID: item.providerID, modelID: item.modelID }, variant: slot.variant.current() }
      : undefined
  }

  const displayedPair = (): ExchangePair => ({ primary: slotEntry(primarySlot), fallback: slotEntry(fallbackSlot) })

  /**
   * Which write a user action owns, per slot: the driver's second machine, beside the pair phase. A picker writes twice
   * for one intent and a pair exchange writes across both slots, so the driver has to know which writes belong to the
   * action already in flight.
   */
  let claims: ActionClaims = IDLE_CLAIMS

  const claimAction = (event: ActionClaimEvent) => {
    const next = transitionActionClaim(claims, event)

    claims = next.claims

    return next.intent
  }

  const slotOf = (half: ComposerExchangeSlot): ExchangeSlotSelection =>
    half === "primary" ? primarySlot : fallbackSlot

  /**
   * One slot's pair identity, read at the moment a write lands: the exact model and variant its picker wrote, never a
   * per-model preference.
   */
  const slotSignature = (half: ComposerExchangeSlot) => {
    const slot = slotOf(half)
    const item = slot.key()

    return `${item?.providerID ?? ""}\u001f${item?.modelID ?? ""}\u001f${slot.variant.current() ?? ""}`
  }

  const pairSignature = () => `${slotSignature("primary")}\u001e${slotSignature("fallback")}`

  const runEffect = (effect: ComposerExchangeEffect) => {
    if (effect.type === "report") return void reportOnce(effect.cause)

    if (effect.type === "restore.primary") return void restorePrimary(effect.pair)
  }

  // A compensation re-uses the exchange's own primary writer, so it goes back through the owner with the same
  // visibility bookkeeping. It writes the pair the machine decided rather than re-entering the wrapped setter: a
  // compensation is decided state, not a new user action, so it must never start another exchange.
  const restorePrimary = (entry: ExchangeSlotEntry | undefined) => {
    const slot = ownerOf("primary")
    const item = entry ? { providerID: entry.model.providerID, modelID: entry.model.modelID } : undefined
    const visible = item ? slot.visible(item) : true

    writeSlot("primary", entry, { recent: false, onRejected: () => {} })

    if (item && visible === false) slot.setVisibility(item, false)
  }

  // One slot's half of a pair write: the model first, then the variant, because `variant.set` resolves from `current()`,
  // so a variant can only land on the model already in that slot. `recent` moves only for the model the user clicked.
  const writeSlot = (
    half: ComposerExchangeSlot,
    entry: ExchangeSlotEntry | undefined,
    options: { recent: boolean; onRejected: (cause: unknown) => void },
  ) => {
    const slot = ownerOf(half)
    const item = entry ? { providerID: entry.model.providerID, modelID: entry.model.modelID } : undefined

    const rejected = (cause: unknown) => options.onRejected(cause)

    if (half === "fallback") {
      slot.set(item, {
        recent: options.recent,
        variant: entry?.variant ?? null,
        failed: rejected,
      })

      return
    }

    // The session owner has no combined form of its own in the exchange's hands, so its half names the variant the pair
    // rule carried WITH the model. Naming it outright is what makes the write this action's own intent.
    slot.set(item, { recent: options.recent, variant: entry?.variant ?? undefined, exact: true })
  }

  // Wrapping is structural: the owner's own members are copied, so submission and the pickers keep working, while the
  // writes below are the only ones the pair rule governs.
  const wrapSlot = <O extends ExchangeSlotSelection>(
    owner: O,
    half: ComposerExchangeSlot,
  ): O & ExchangeSlotSelection => {
    const other = (): ExchangeSlotSelection => (half === "primary" ? fallbackSlot : primarySlot)

    const resolveTarget = (requested: ModelKey | undefined, exact?: boolean) => {
      // One resolved target is used for the pair check, preview, claim and write. An ordinary primary picker row may
      // stand for a remembered speed sibling; an explicitly offered opposite-slot identity and an already-resolved
      // exact target are never substituted again.
      const opposite = other().key()
      const explicitOpposite = !!requested && !!opposite && sameModelIdentity(requested, opposite)

      return requested && half === "primary" && !exact && !explicitOpposite
        ? catalog.speed.remembered(requested)
        : requested
    }

    const write = (requested: ModelKey | undefined, options?: ExchangeWriteOptions) => {
      const item = resolveTarget(requested, options?.exact)

      if (item && !(owner.valid?.(item) ?? true)) return

      // A second "None" on a fallback that is already off has nothing to write: the config field already holds an
      // explicit `null`. It is not a newer intent either, so it must neither reach the owner nor supersede an
      // exchange that has nothing to do with it.
      if (half === "fallback" && item === undefined && !backup.enabled()) return

      const named = options !== undefined && Object.hasOwn(options, "variant")
      // The pair on display before this write, which is what the machine reads.
      const held = { primary: primarySlot.key(), fallback: fallbackSlot.key() }

      // Selecting the model that sits in the other slot is one promotion of the pair, not a write into one slot.
      if (item && promotesPair(held, { half, model: item })) {
        if (admitsExchange(held, { half, modelChange: true, model: item, enabled: backup.enabled() }))
          exchange(item, half, named ? { value: options?.variant ?? undefined } : undefined)

        return
      }

      // A click naming the model this slot already holds, wearing the variant it already wears, has nothing to write.
      const current = half === "primary" ? held.primary : held.fallback

      if (
        item &&
        current &&
        sameModelIdentity(current, item) &&
        (!named || (options?.variant ?? undefined) === (slotOf(half).variant.current() ?? undefined))
      )
        return

      owner.set(
        item,
        named
          ? { recent: options?.recent, variant: options?.variant ?? undefined, exact: true }
          : { recent: options?.recent, exact: true },
      )

      if (item)
        claimAction({
          type: "model.written",
          half,
          sessionID: sessionID() ?? "",
          model: { providerID: item.providerID, modelID: item.modelID },
          value: named ? (options?.variant ?? undefined) : undefined,
          named,
        })

      dispatch({ type: "slot.changed" })
    }

    // SAFETY: the returned object spreads every owner member unchanged and replaces only `set`, `speed.set` and the
    // two variant members with the pair rule's own writes, which is exactly the declared intersection.
    return {
      ...owner,
      set: write,
      speed: owner.speed
        ? {
            ...owner.speed,
            set(value) {
              const key = owner.key()
              const target = key && catalog.speed.model(key, value)

              if (!target) return

              catalog.speed.remember(target, value)
              write(target, { exact: true })
            },
          }
        : owner.speed,
      variant: {
        ...owner.variant,
        set: (value, failed) => {
          owner.variant.set(value, failed)

          // One intent, two writes: this variant write belongs to the action that wrote the model now in this slot.
          if (
            claimAction({
              type: "variant.observed",
              half,
              sessionID: sessionID() ?? "",
              model: slotOf(half).key() ?? undefined,
              value,
            })
          ) {
            if (phase.type === "exchanging")
              dispatch({ type: "pair.refined", attempt: phase.attempt, applied: displayedPair() })
          } else dispatch({ type: "slot.changed" })
        },
        // A picker previewing the model that sits in the other slot answers with the pair rule and nothing else: the
        // name it carries, or that model's OWN Default when the pair carries no name. Falling back to the owner's answer
        // here would preview the variant remembered for that model while the exchange writes Default.
        current: (item) => {
          const target = resolveTarget(item)
          const held = other().key()

          if (target && held && sameModelIdentity(target, held))
            return pairVariant(variantsOf(target), other().variant.current())

          return owner.variant.current(target)
        },
      },
      // SAFETY: every owner member is spread unchanged; only `set`, `speed.set` and the two variant members are
      // replaced with the pair rule's own writes, which is exactly the declared intersection.
    } as O & ExchangeSlotSelection
  }

  // SAFETY: `primary` may be the plain session owner or a draft's owner; both expose ModelSelection and `wrapSlot`
  // supplies the pair's extra write shapes synchronously.
  const primarySlot: ModelSelection & ExchangeSlotSelection = wrapSlot(primary as ExchangeSlotSelection, "primary")
  const fallbackSlot: FallbackSelection & ExchangeSlotSelection = wrapSlot(backup, "fallback")

  // Any newer write to either slot supersedes a pending exchange, including paths that never pass through these objects
  // (an agent change, another window's write): the pair is watched, not the call sites, and superseding writes nothing.
  {
    let lastSignature = ""

    createEffect(() => {
      const signature = pairSignature()

      if (signature === lastSignature) return

      lastSignature = signature

      if (phase.type !== "exchanging") return

      const accounting = accountForPair(phase, claims, displayedPair())

      if (accounting.accounted) {
        if (accounting.reverts.primary || accounting.reverts.fallback)
          dispatch({
            type: "revert.absorbed",
            primary: accounting.reverts.primary,
            fallback: accounting.reverts.fallback,
          })

        return
      }

      dispatch({ type: "slot.changed" })
    })
  }

  // A change of workspace, route Session or server is a new target: its exchanges start a new phase, and no outcome of
  // the old one can compensate or report into the new one (FR-014).
  {
    let lastTarget = ""

    createEffect(() => {
      const target = targetSignature()

      if (target === lastTarget) return

      lastTarget = target
      claims = IDLE_CLAIMS

      dispatch({ type: "target.changed" })
    })
  }

  // A Session being deleted is a change of this composer's target of the same kind as the route moving to another
  // Session: whatever the deleted Session's action owned is dropped, not written back into a Session no longer here.
  onCleanup(
    serverSDK.event.on("session.deleted", (event) => {
      if (event.data.sessionID !== sessionID()) return

      claims = IDLE_CLAIMS

      dispatch({ type: "target.changed" })
    }),
  )

  // The composer going away dispatches rather than leaving a flag behind, so a pending exchange is dropped instead of
  // being written into a session that is no longer here.
  onCleanup(() => dispatch({ type: "disposed" }))

  /**
   * One model row in either slot promotes the other slot's model into the clicked one (FR-001/FR-002), exchanging the
   * pair. The pair is claimed before anything is written, so a second press cannot start a second exchange (FR-026),
   * and a refusal writes nothing at all (FR-020).
   */
  const exchange = (item: ModelKey, from: ComposerExchangeSlot, named?: { value: string | undefined }) => {
    const half = from === "primary" ? "fallback" : "primary"

    const held = { primary: primarySlot.key(), fallback: fallbackSlot.key() }

    if (!item || !admitsExchange(held, { half: from, modelChange: true, model: item, enabled: backup.enabled() }))
      return false

    // What it computes here is the pair the rule decided, once, so the writes and the phase's record of them cannot
    // disagree with what the row displayed.
    const pair = swapModelPair({
      primary: slotEntry(primarySlot),
      fallback: slotEntry(fallbackSlot),
      primaryVariants: primarySlot.variant.list(),
      fallbackVariants: fallbackSlot.variant.list(),
    })

    // An off or empty fallback has nothing to promote: a no-op, never a refusal, and never a write (FR-006).
    if (!pair) return false

    const primaryKey = { providerID: pair.primary.model.providerID, modelID: pair.primary.model.modelID }

    const fallbackKey = pair.fallback
      ? { providerID: pair.fallback.model.providerID, modelID: pair.fallback.model.modelID }
      : undefined

    // Refusal is pre-flight against the guard of each slot the model is moving into.
    if (!(primarySlot.valid?.(primaryKey) ?? true)) return false

    if (fallbackKey && !(fallbackSlot.valid?.(fallbackKey) ?? true)) return false

    const restore = { primary: slotEntry(primarySlot), fallback: slotEntry(fallbackSlot) }

    const visible = {
      primary: primarySlot.visible(primaryKey),
      fallback: fallbackKey ? fallbackSlot.visible(fallbackKey) : true,
    }

    const attempt = ++claimed

    reported = false

    const carriedPrimary: ExchangeSlotEntry = { model: primaryKey, variant: pair.primary.variant }

    const carriedFallback: ExchangeSlotEntry | undefined = pair.fallback
      ? { model: fallbackKey ?? primaryKey, variant: pair.fallback.variant }
      : undefined

    // The variant this same click named for the model it chose wins over the one the pair rule carried (FR-036), and
    // still lands on nothing where that destination does not offer it (FR-010) — the same `pairVariant` the picker's
    // preview read, so the menu never previews one value and writes another (FR-037).
    const asked = named
      ? pairVariant(variantsOf(from === "primary" ? primaryKey : (fallbackKey ?? primaryKey)), named.value)
      : undefined

    const primaryEntry: ExchangeSlotEntry =
      from === "primary" && named ? { model: primaryKey, variant: asked } : carriedPrimary

    const fallbackEntry: ExchangeSlotEntry | undefined =
      from === "fallback" && named && carriedFallback ? { ...carriedFallback, variant: asked } : carriedFallback

    batch(() => {
      // Both slots' intents are claimed before the writes, each naming the variant it will write: the pair on display
      // is then this action's own, and a later variant-only write is a newer action that supersedes this attempt.
      claimAction({
        type: "model.written",
        half: "primary",
        sessionID: sessionID() ?? "",
        model: primaryKey,
        value: primaryEntry.variant,
        named: true,
      })

      if (fallbackKey)
        claimAction({
          type: "model.written",
          half: "fallback",
          sessionID: sessionID() ?? "",
          model: fallbackKey,
          value: fallbackEntry?.variant,
          named: true,
        })

      dispatch({ type: "exchange.claimed", attempt, half: from, restore, visible })

      // The claim names the pair this action will display BEFORE either owner writes, which is what lets the driver
      // recognise its own writes. The click's own variant is then recorded as a refinement of the same attempt.
      dispatch({ type: "pair.written", attempt, applied: { primary: carriedPrimary, fallback: carriedFallback } })

      if (named)
        dispatch({ type: "pair.refined", attempt, applied: { primary: primaryEntry, fallback: fallbackEntry } })

      // The slot the user acted in is written first, so its model never passes through a state where its own variant
      // was already moved (FR-011: one intent, and no intermediate pair is ever offered to a picker).
      writeSlot(from, from === "primary" ? primaryEntry : fallbackEntry, {
        recent: true,
        onRejected: (cause) => dispatch({ type: "write.rejected", side: from, attempt, cause }),
      })
      writeSlot(half, half === "primary" ? primaryEntry : fallbackEntry, {
        recent: false,
        onRejected: (cause) => dispatch({ type: "write.rejected", side: half, attempt, cause }),
      })
    })

    // The exchange makes both targets visible because a selection owns its record, so a model the user hid, or one the
    // catalog did not know before the writes, goes back to hidden (FR-033).
    if (!visible.primary && primarySlot.visible(primaryKey)) primarySlot.setVisibility(primaryKey, false)

    if (fallbackKey && !visible.fallback && fallbackSlot.visible(fallbackKey))
      fallbackSlot.setVisibility(fallbackKey, false)

    return true
  }

  return createMemo<ComposerControls>(() => {
    const key = primarySlot.key()
    const current = primarySlot.current()

    return {
      agents: {
        available: normalizeAgentList(data.location.agent.list({ directory: sdk().directory }) ?? []),
        options: local.agent.list().map((agent) => agent.name),
        current: local.agent.current()?.name ?? "",
        visible: local.agent.visible(),
        select: local.agent.set,
      },
      model: {
        selection: primarySlot,
        fallback: fallbackSlot,
        // Recomputed from the two owners, never stored: what the fallback chip names (FR-029/FR-030).
        fallbackStatus: composerFallbackStatus({
          enabled: backup.enabled(),
          primary: primarySlot.key(),
          fallback: fallbackSlot.key(),
        }),
        exchange,
        providerName:
          key &&
          composerProviderName(
            key.providerID,
            providers.all(),
            providers.connected().map((provider) => provider.id),
          ),
        label: key && modelLabels().get(composerModelLabelKey(key.providerID, key.modelID)),
        paid: providers.paid().length > 0,
        badge: modelBadge(current, { free: !!current && isFreeModel(current), info: usage() }),
        // The session's model applies only to its agent, so resolve agents before showing a model.
        loading: loading(),
        preview: preview(),
      },
    }
  })
}

export function createComposerModelSelection(input: {
  agent: () => { name: string; model?: ModelKey; variant?: string } | undefined
}) {
  const sdk = useWorkspaceLocation()
  const models = useModels()
  const local = useLocal()
  const prompt = useComposerState()
  const configuredModel = useConfiguredModel()
  const [remembered, setRemembered] = createStore<Record<string, ModelKey | undefined>>({})
  createEffect(
    on(
      () => input.agent()?.name,
      (name, previous) => {
        if (!name || !previous || name === previous) return
        batch(() => {
          const model = prompt.model.current()
          setRemembered(previous, model ? { providerID: model.providerID, modelID: model.modelID } : undefined)
          prompt.model.set(remembered[name] ? { ...remembered[name] } : undefined)
        })
      },
    ),
  )
  const providers = useProviders(() => sdk().directory)
  const connected = createMemo(() => new Set(providers.connected().map((item) => item.id)))

  const valid = (model: Pick<ModelKey, "providerID" | "modelID">) => {
    const provider = providers.all().get(model.providerID)

    return !!provider?.models[model.modelID] && connected().has(model.providerID)
  }

  const recent = () => models.recent.list().find(valid)

  const fallback = () =>
    providers.connected().flatMap((provider) => {
      const modelID = Object.values(provider.models)[0]?.id

      return modelID ? [{ providerID: provider.id, modelID }] : []
    })[0]

  const key = () => {
    if (!configuredModel.ready()) return

    return [prompt.model.current(), input.agent()?.model, configuredModel(), recent(), fallback()].find(
      (item): item is ModelKey => !!item && valid(item),
    )
  }

  const current = () => {
    const item = key()

    return item ? models.find(item) : undefined
  }

  const recentModels = createMemo(() =>
    models.recent
      .list()
      .map(models.find)
      .filter((item): item is NonNullable<typeof item> => !!item),
  )

  const favoriteModels = createMemo(() =>
    models.favorite
      .list()
      .map(models.find)
      .filter((item): item is NonNullable<typeof item> => !!item),
  )

  const currentKey = () => {
    const item = current()

    return item && { providerID: item.provider.id, modelID: item.id }
  }

  const selection = {
    trackSessionCommit: local.model.trackSessionCommit,
    remembered: (): AgentChoices =>
      Object.fromEntries(
        Object.entries(remembered).flatMap(([name, model]) =>
          model ? [[name, { providerID: model.providerID, modelID: model.modelID, variant: INHERIT_VARIANT }]] : [],
        ),
      ),
    ready: Object.assign(() => models.ready() && configuredModel.ready(), { promise: models.ready.promise }),
    key,
    current,
    valid,
    find: models.find,
    standard() {
      const item = currentKey()

      return item && models.find(models.standard(item))
    },
    recent: recentModels,
    favorite: { list: favoriteModels, toggle: models.favorite.toggle },
    list: models.listed,
    speed: {
      list() {
        const item = currentKey()

        return item ? models.speed.list(item) : []
      },
      current() {
        const item = currentKey()

        return item && models.speed.of(item)
      },
      set(value: string | undefined) {
        batch(() => {
          const item = currentKey()
          const target = item && models.speed.model(item, value)

          if (!target) return
          models.speed.remember(target, value)
          selection.set(target)
        })
      },
      cycle() {
        const items = selection.speed.list()

        if (items.length === 0) return
        selection.speed.set(cycleModelSpeed(selection.speed.current(), items))
      },
    },
    cycle(direction: 1 | -1) {
      const items = recentModels()
      const item = selection.standard()

      if (!item) return
      const index = items.findIndex((entry) => entry.provider.id === item.provider.id && entry.id === item.id)

      const next =
        items[
          index === -1 ? (direction === 1 ? 0 : items.length - 1) : (index + direction + items.length) % items.length
        ]

      if (next) selection.set({ providerID: next.provider.id, modelID: next.id })
    },
    set(picked: ModelKey | undefined, options?: { recent?: boolean; variant?: string | null; exact?: boolean }) {
      batch(() => {
        if (picked && !valid(picked)) return
        // A model runs at the speed last used with it, unless the caller already resolved an exact pair target.
        const item = picked && (options?.exact ? picked : models.speed.remembered(picked))
        const previous = currentKey()
        const prompted = prompt.model.current()
        const named = options !== undefined && Object.hasOwn(options, "variant")

        // Keep explicit choices across speeds, but resolve inherited variants for the target.
        const same =
          item &&
          previous &&
          models.standard(previous).modelID === models.standard(item).modelID &&
          previous.providerID === item.providerID

        prompt.model.set(
          item
            ? {
                ...item,
                variant: named
                  ? (options.variant ?? null)
                  : same && prompted && valid(prompted)
                    ? prompted.variant
                    : undefined,
              }
            : undefined,
        )

        if (!item) return

        if (named) models.variant.set(item, options.variant ?? undefined)
        models.setVisibility(item, true)

        if (options?.recent) models.recent.push(item)
      })
    },
    visible: models.visible,
    setVisibility: models.setVisibility,
    variant: {
      configured(model = current()) {
        if (!model) return

        const key = { providerID: model.provider.id, modelID: model.id }
        const target = { ...key, baseModelID: models.standard(key).modelID, variants: model.variants }
        const global = configuredModel()

        return (
          getConfiguredAgentVariant({ agent: input.agent(), model: target }) ??
          getConfiguredAgentVariant({ agent: { model: global, variant: global?.variant }, model: target })
        )
      },
      current(item?: ModelKey) {
        const model = item ? models.find(item) : current()
        const same = !item || (current()?.provider.id === item.providerID && current()?.id === item.modelID)
        const prompted = prompt.model.current()
        const configured = this.configured(model)

        return resolveModelVariant({
          variants: Object.keys(model?.variants ?? {}),
          selected: same && prompted && valid(prompted) ? variantSelectionFrom(prompted.variant) : INHERIT_VARIANT,
          configured,
          preferred: model
            ? models.variant.get(
                { providerID: model.provider.id, modelID: model.id },
                { siblingFallback: configured === undefined },
              )
            : undefined,
        })
      },
      list() {
        return Object.keys(current()?.variants ?? {})
      },
      set(value: string | undefined) {
        batch(() => {
          const model = current()

          if (!model) return
          prompt.model.set({ providerID: model.provider.id, modelID: model.id, variant: value ?? null })
          models.variant.set({ providerID: model.provider.id, modelID: model.id }, value)
        })
      },
      cycle() {
        const variants = this.list()

        if (variants.length === 0) return
        this.set(
          cycleModelVariant({
            variants,
            selected: durableVariantSelection(this.current()),
            configured: undefined,
          }),
        )
      },
    },
  }

  return selection satisfies ModelSelection
}
