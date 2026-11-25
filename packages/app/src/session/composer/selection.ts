/* oxlint-disable anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- resolveSessionComposerSelection intentionally reads the historical arbitrary message-metadata record at this compatibility boundary. */
import { classifyConfigFailure } from "@/runtime/server/config-outcome"

export function resolveSessionComposerSelection(
  info: { agent?: string; model?: { id: string; providerID: string; variant?: string } } | undefined,
  metadata: Record<string, unknown> | undefined,
) {
  const model = metadata?.model

  const historical =
    model &&
    typeof model === "object" &&
    !Array.isArray(model) &&
    "providerID" in model &&
    "modelID" in model &&
    typeof model.providerID === "string" &&
    typeof model.modelID === "string"
      ? {
          providerID: model.providerID,
          modelID: model.modelID,
          variant: "variant" in model && typeof model.variant === "string" ? model.variant : undefined,
        }
      : undefined

  return {
    agent: info?.agent ?? (typeof metadata?.agent === "string" ? metadata.agent : undefined),
    model: info?.model
      ? { providerID: info.model.providerID, modelID: info.model.id, variant: info.model.variant }
      : historical,
  }
}

export type ComposerModelPair = {
  readonly model: { readonly providerID: string; readonly modelID: string }
  readonly variant?: string
}

/** A model as the pair rule sees it: provider plus model, variant ignored (FR-007). */
export type ComposerModelIdentity = { readonly providerID: string; readonly modelID: string }

/**
 * One model is one model whatever its variant, and the same modelID under two providers is two models: a variant-only
 * fallback is never a second model, and an exchange is always possible between providers. The core states the same rule
 * in `session/runner/llm.ts`'s `modelKey`; the browser cannot import that schema, so the two sides are pinned by paired
 * tests rather than one shared module (FR-031/FR-035).
 */
export function sameModelIdentity(a: ComposerModelIdentity | undefined, b: ComposerModelIdentity | undefined) {
  return !!a && !!b && a.providerID === b.providerID && a.modelID === b.modelID
}

/**
 * Which variant a model carries when it lands in a slot: the one it held in the other slot, but only where this model
 * offers it, otherwise nothing, which lets that model's own default apply (FR-009/FR-010). One rule, read both by the
 * pair writes and by the picker's preview, so a menu never previews one value and writes another (FR-036/FR-037).
 */
export function pairVariant(variants: readonly string[], variant: string | undefined) {
  return variant && variants.includes(variant) ? variant : undefined
}

export function swapModelPair(input: {
  readonly primary?: ComposerModelPair
  readonly fallback?: ComposerModelPair
  readonly primaryVariants: readonly string[]
  readonly fallbackVariants: readonly string[]
}) {
  if (!input.fallback) return

  return {
    primary: { model: input.fallback.model, variant: pairVariant(input.fallbackVariants, input.fallback.variant) },
    fallback: input.primary
      ? { model: input.primary.model, variant: pairVariant(input.primaryVariants, input.primary.variant) }
      : null,
  }
}

/**
 * The fallback slot's displayed state, recomputed from the two owners and never stored (FR-029/FR-030): `off` is an
 * explicit none, `inactive` is a fallback that would repeat the primary model, whose stored value must be left
 * untouched, and `model` is a fallback recovery could actually use.
 */
export type ComposerFallbackStatus = "model" | "off" | "inactive"

export function composerFallbackStatus(input: {
  readonly enabled: boolean
  readonly primary: ComposerModelIdentity | undefined
  readonly fallback: ComposerModelIdentity | undefined
}): ComposerFallbackStatus {
  // A fallback the config never names, or one disabled outright, leaves recovery nothing to use.
  if (!input.enabled || !input.fallback) return "off"

  return sameModelIdentity(input.primary, input.fallback) ? "inactive" : "model"
}

// The exchange phase. It holds one user action's pair and only the values that action would have to put back. The two
// owners keep their own machines, ordering and rollback; this phase issues none of its own values (FR-026).
export type ComposerExchangeSlot = "primary" | "fallback"

export type ExchangeSlotEntry = {
  readonly model: ComposerModelIdentity
  readonly variant: string | undefined
}

export type ExchangePair = {
  readonly primary: ExchangeSlotEntry | undefined
  readonly fallback: ExchangeSlotEntry | undefined
}

type ExchangeVisibility = {
  readonly primary: boolean
  readonly fallback: boolean
}

const IDLE_PHASE: ComposerExchangePhase = Object.freeze({ type: "idle" })

export type ComposerExchangePhase =
  | { readonly type: "idle" }
  | {
      readonly type: "exchanging"
      /** Which action this exchange belongs to, so an outcome arriving after a newer one cannot act (FR-018). */
      readonly attempt: number
      /** Which slot the user acted in: the half written first, and the half whose guard could refuse the pair. */
      readonly half: ComposerExchangeSlot
      /** What each slot held before the pair was written, used at most once (FR-032). */
      readonly restore: ExchangePair
      /** The pair this action displayed, once its writes land, and whether the exchange may still compensate (FR-015). */
      readonly applied: ExchangePair | undefined
      /** Whether each target was visible before the writes, so a model the user hid goes back to hidden (FR-033). */
      readonly visible: ExchangeVisibility
      /** A slot this attempt wrote into, whose owner may put its own recorded value back when it refuses that write
       *  (`fallback-update.ts` clears the optimistic override). The display falling back to the pre-exchange model
       *  accounts for this attempt AT MOST ONCE per slot. */
      readonly reverts: ExchangeVisibility
    }

export type ComposerExchangeEvent =
  | {
      type: "exchange.claimed"
      attempt: number
      half: ComposerExchangeSlot
      restore: ExchangePair
      visible: ExchangeVisibility
    }
  | { type: "pair.written"; attempt: number; applied: ExchangePair }
  /** A variant the picker named for a model this exchange chose, which refines the pair this action wrote (FR-036). */
  | { type: "pair.refined"; attempt: number; applied: ExchangePair }
  /** The pair the two owners now display, watched by the driver: this attempt's own write, one of its owners' reverts
   *  (which the attempt absorbs once per slot), or a write this action never made. */
  | { type: "revert.absorbed"; primary: boolean; fallback: boolean }
  | { type: "write.rejected"; side: ComposerExchangeSlot; attempt: number; cause: unknown }
  | { type: "slot.changed" }
  | { type: "target.changed" }
  | { type: "disposed" }

export type ComposerExchangeEffect =
  | { type: "restore.primary"; pair: ExchangeSlotEntry }
  /** One report per attempt, naming the failure that started it. */
  | { type: "report"; cause: unknown }

/** What a pair transition returns: the phase to move to and the effects the driver must run, in order. */
export type ComposerExchangeTransition = {
  state: ComposerExchangePhase
  effects: ComposerExchangeEffect[]
}

export const COMPOSER_EXCHANGE_IDLE: ComposerExchangePhase = IDLE_PHASE

export const createExchangePhase = (): ComposerExchangePhase => IDLE_PHASE

/** The phase while an exchange is in flight, which is what the driver's checks and effects read. */
export type ComposerExchangeHeld = Extract<ComposerExchangePhase, { type: "exchanging" }>

/** Whether `attempt` is still the exchange in flight, which is what drops a late outcome (FR-018/FR-032). */
export const exchangeHoldsAttempt = (phase: ComposerExchangePhase, attempt: number) =>
  phase.type === "exchanging" && phase.attempt === attempt

/** Whether the pair on display still holds the two models this exchange wrote, variants aside (FR-015). */
export const exchangeHoldsModels = (phase: ComposerExchangePhase, pair: ExchangePair) =>
  phase.type === "exchanging" && !!phase.applied && sameModelPair(phase.applied, pair)

const sameEntry = (a: ExchangeSlotEntry | undefined, b: ExchangeSlotEntry | undefined) => {
  if (!a || !b) return a === undefined && b === undefined

  return a.model.providerID === b.model.providerID && a.model.modelID === b.model.modelID && a.variant === b.variant
}

const sameModelPair = (a: ExchangePair, b: ExchangePair) =>
  sameModelIdentity(a.primary?.model, b.primary?.model) && sameModelIdentity(a.fallback?.model, b.fallback?.model)

const sameWrittenPair = (a: ExchangePair, b: ExchangePair) =>
  sameEntry(a.primary, b.primary) && sameEntry(a.fallback, b.fallback)

/**
 * Whether the pair on display is exactly the one this exchange wrote. A variant-only change afterwards refines that
 * action's pair rather than superseding it, so the pending exchange survives a variant the picker named for a model
 * this very action chose (FR-036), while any model change drops it (FR-018).
 */
export const exchangeWroteExactly = (phase: ComposerExchangePhase, pair: ExchangePair) =>
  phase.type === "exchanging" && !!phase.applied && sameWrittenPair(phase.applied, pair)

/**
 * Whether the row a click names is the SHAPE of a promotion: it names the model sitting in the OTHER slot, and this
 * slot does not already hold it. This is deliberately separable from `admitsExchange`, which adds the guards that decide
 * whether the pair may move: the driver has to know when a click WOULD have promoted a pair, so that a REFUSED one
 * writes nothing at all instead of quietly becoming an ordinary write into one slot (FR-006/FR-017/FR-029/FR-030).
 */
export const promotesPair = (
  held: {
    readonly primary: ComposerModelIdentity | undefined
    readonly fallback: ComposerModelIdentity | undefined
  },
  action: {
    /** Which slot the user acted in, and therefore which model is being displaced. */
    readonly half: ComposerExchangeSlot
    /** The model the click names. */
    readonly model: ComposerModelIdentity
  },
) => {
  const current = action.half === "primary" ? held.primary : held.fallback
  const opposite = action.half === "primary" ? held.fallback : held.primary

  return (
    // The click names the OTHER slot's model, and is not the model this slot already holds. A slot holding nothing
    // still makes a click on the other slot's model promotion-SHAPED, which is what an off fallback's picker naming
    // the primary model looks like: `admitsExchange` then refuses it, and the driver writes nothing at all.
    sameModelIdentity(opposite, action.model) && !sameModelIdentity(current, action.model)
  )
}

/**
 * The row a picker click names, read against the pair on display. It must name the model sitting in the OTHER slot,
 * that pair must be an exchange candidate, and the slot the user acted in must not already hold that model. An off
 * fallback (`enabled` false) and an inactive one (the same model in both slots, or nothing in either) never exchange:
 * choosing the primary model in the fallback picker then writes nothing at all (FR-006/FR-029/FR-030), and an inherited
 * or default A/A display is not two records to swap. A variant-only write (`modelChange` false) is never an exchange
 * (FR-003: variant controls never promote a model).
 */
export const admitsExchange = (
  held: {
    readonly primary: ComposerModelIdentity | undefined
    readonly fallback: ComposerModelIdentity | undefined
  },
  action: {
    /** Which slot the user acted in, and therefore which model is being displaced. */
    readonly half: ComposerExchangeSlot
    /** Whether this action writes a model at all, rather than only naming a variant. */
    readonly modelChange: boolean
    /** The model the click names. */
    readonly model: ComposerModelIdentity
    /** Whether the fallback config is enabled. */
    readonly enabled: boolean
  },
) =>
  // On top of the promotion shape (`promotesPair`): both slots must hold a model — a slot with nothing recorded has
  // no record to put the other half back into, and promoting into it would write an explicit "no fallback" as a
  // side effect, which FR-017 reserves for the dedicated control; the action must write a model at all (FR-003:
  // variant controls never promote a model); and the fallback must be enabled (FR-006/FR-017). An inactive pair —
  // the same model in both slots, which is what an inherited or default A/A display records — is not even
  // promotion-shaped, so it never gets this far in either direction (FR-029/FR-030/FR-034).
  !!held.primary &&
  !!held.fallback &&
  action.modelChange &&
  action.enabled &&
  promotesPair(held, { half: action.half, model: action.model })

/**
 * Which write a user action owns, per slot: the driver's second machine, beside the pair phase. A picker writes twice
 * for one intent (the model row, then the variant its flyout names) and a pair exchange writes across both slots, so
 * the driver has to know which writes belong to the action already in flight. A variant named as part of a model
 * choice refines that action's intent (FR-036); a later variant-only action, or a variant that contradicts what the
 * action claimed, is a newer action (FR-018). Model and variant are compared exactly: the row a picker clicked names
 * both, and a per-model preference is a different value from the selection this action wrote.
 */
export type ComposerActionClaim = {
  /** The Session this write was for; an outcome of another Session's write claims nothing (FR-014). */
  readonly sessionID: string
  /** The model this action put in the slot, which a follow-up's model must still equal. */
  readonly model: ComposerModelIdentity
  /** The variant this action named for that model, or `undefined` when it named `Default` or left the variant to a
   *  follow-up or to the model's own default. */
  readonly value: string | undefined
  /** Whether this intent NAMED a variant outright: the action boundary the driver read off the call, not inferred from
   *  a later callback. */
  readonly named: boolean
}

export type ActionClaims = {
  readonly primary: ComposerActionClaim | undefined
  readonly fallback: ComposerActionClaim | undefined
}

export const IDLE_CLAIMS: ActionClaims = Object.freeze({ primary: undefined, fallback: undefined })

/** What a claim transition returns: the claims after this write and whether the write was the action in flight. */
export type ActionClaimTransition = {
  claims: ActionClaims
  intent: boolean
}

/** One pure transition over the two writes an action makes, per slot. */
export type ActionClaimEvent =
  | {
      type: "model.written"
      half: ComposerExchangeSlot
      sessionID: string
      model: ComposerModelIdentity
      /** The variant this one call named for that model, and whether it named one at all. */
      value: string | undefined
      named: boolean
    }
  | {
      type: "variant.observed"
      half: ComposerExchangeSlot
      sessionID: string
      model: ComposerModelIdentity | undefined
      value: string | undefined
    }

/**
 * `intent` is whether the write belongs to the action already in flight: `true` means the driver tells the pair machine
 * `pair.refined`; `false` means it tells it `slot.changed` and the pending exchange is dropped without writing anything
 * back (FR-018). A model write always replaces its slot's claim.
 */
export function transitionActionClaim(claims: ActionClaims, event: ActionClaimEvent): ActionClaimTransition {
  const held = claims[event.half]

  // One slot's claim replaced with the other carried unchanged: the two halves are never half-updated.
  const withClaim = (half: ComposerExchangeSlot, claim: ComposerActionClaim | undefined): ActionClaims =>
    Object.freeze(
      half === "primary" ? { primary: claim, fallback: claims.fallback } : { primary: claims.primary, fallback: claim },
    )

  // A model write is always a fresh intent: it replaces this slot's claim with the model the row clicked, the variant
  // its `variant` option named, and whether it named one at all.
  if (event.type === "model.written") {
    return {
      claims: withClaim(
        event.half,
        Object.freeze({
          sessionID: event.sessionID,
          model: event.model,
          value: event.value,
          named: event.named,
        }),
      ),
      intent: false,
    }
  }

  // A variant-only write counts as the action in flight only while the slot still holds the model that action wrote,
  // in the same Session, and only when that action left the variant unnamed. Anything else is a newer action.
  if (!held || held.sessionID !== event.sessionID || !sameModelIdentity(held.model, event.model))
    return { claims: withClaim(event.half, undefined), intent: false }

  if (held.named && held.value !== event.value) {
    // The action already named the variant this slot's model carries, so a different value is a separate, later action,
    // which supersedes: that is the asymmetry that keeps a variant-only action from being swallowed by a pending
    // exchange it has no part in (FR-018).
    return { claims: withClaim(event.half, undefined), intent: false }
  }

  // The follow-up this action's own model write invited, or the same value named again: one intent, and the repeated
  // write is deduplicated rather than treated as new (FR-036: the named variant wins over the one the pair carried).
  return {
    claims: withClaim(event.half, Object.freeze({ ...held, value: event.value, named: true })),
    intent: true,
  }
}

/** One slot's coverage: whether the pair it displays still belongs to this attempt, and whether that slot spent the
 *  revert permission. Named so `accountForPair` combines two answers of the same contract. */
type PairCoverage = {
  readonly accounted: boolean
  readonly revert: boolean
}

export type ComposerPairAccounting = {
  readonly accounted: boolean
  /** Which slots used the revert permission, so the driver can spend it. */
  readonly reverts: ExchangeVisibility
}

export const accountForPair = (
  held: ComposerExchangeHeld,
  claims: ActionClaims,
  pair: ExchangePair,
): ComposerPairAccounting => {
  const covered = (half: ComposerExchangeSlot): PairCoverage => {
    const model = (half === "primary" ? pair.primary : pair.fallback)?.model
    const claim = half === "primary" ? claims.primary : claims.fallback
    const applied = half === "primary" ? held.applied?.primary : held.applied?.fallback

    if (sameModelIdentity(model, claim?.model) || sameModelIdentity(model, applied?.model))
      return { accounted: true, revert: false }

    const restore = half === "primary" ? held.restore.primary : held.restore.fallback

    return { accounted: held.reverts[half] && sameModelIdentity(model, restore?.model), revert: true }
  }

  const primary = covered("primary")
  const fallback = covered("fallback")

  return {
    accounted: primary.accounted && fallback.accounted,
    reverts: { primary: primary.revert, fallback: fallback.revert },
  }
}

/**
 * One pure transition over the closed event union. It runs no I/O and reads no clock: it decides what the two owners
 * are then asked for, and drops anything that no longer belongs to the exchange in flight.
 *
 * D-M narrows compensation to the fallback owner's positively proven precommit rejection. The fallback owner puts its
 * own slot back from its own optimistic revision; the exchange may then put back only the primary it displaced, and
 * only while this exact attempt is still current. A committed, confirmation-gap or ambiguous outcome is reconciled by
 * the fallback owner against the authoritative config and authorizes no compensating write here. A coalesced primary
 * workspace save failure is the primary owner's business alone; there is no record-document observation branch.
 */
export function transitionPairExchange(
  phase: ComposerExchangePhase,
  event: ComposerExchangeEvent,
): ComposerExchangeTransition {
  // The driver claims the action before it writes, so a second press cannot start a second exchange (FR-026).
  if (event.type === "exchange.claimed")
    return {
      state: Object.freeze({
        type: "exchanging",
        attempt: event.attempt,
        half: event.half,
        restore: event.restore,
        applied: undefined,
        visible: event.visible,
        // Every half this attempt writes into may be reverted by its own owner once.
        reverts: { primary: true, fallback: true },
      }),
      effects: [],
    }

  if (event.type === "revert.absorbed") {
    // The driver saw a slot fall back to the model this attempt displaced and used the phase's one-shot permission for
    // it, so the permission is spent: a later write naming that model again is a newer action and supersedes.
    if (phase.type !== "exchanging") return { state: phase, effects: [] }

    const reverts = {
      primary: phase.reverts.primary && !event.primary,
      fallback: phase.reverts.fallback && !event.fallback,
    }

    if (reverts.primary === phase.reverts.primary && reverts.fallback === phase.reverts.fallback)
      return { state: phase, effects: [] }

    return { state: Object.freeze({ ...phase, reverts }), effects: [] }
  }

  if (event.type === "pair.written") {
    // The exchange's own pair write is recorded as it lands, which is what lets the driver tell its own writes apart
    // from a newer user action: the pair on display matching `applied` is this exchange finishing (FR-015), not a
    // supersession.
    if (phase.type !== "exchanging" || phase.attempt !== event.attempt) return { state: phase, effects: [] }

    return { state: Object.freeze({ ...phase, applied: event.applied }), effects: [] }
  }

  if (event.type === "pair.refined") {
    // A variant the picker named for a model this exchange chose refines the pair this action wrote rather than
    // starting a newer one, so the pending exchange survives to compensate for it (FR-036 read with FR-032). Only
    // the models may stay identical.
    if (phase.type !== "exchanging" || phase.attempt !== event.attempt) return { state: phase, effects: [] }

    if (!phase.applied || !sameModelPair(phase.applied, event.applied)) return { state: phase, effects: [] }

    // The same value named twice refines nothing: the phase is returned unchanged.
    if (sameWrittenPair(phase.applied, event.applied)) return { state: phase, effects: [] }

    // Only what this action displayed is refined. `restore` keeps the models AND the variants each slot actually held
    // before the exchange, untouched: that pair is what the two owners had recorded, and it is what a rejection of
    // this action's own write has to put back (FR-032).
    return { state: Object.freeze({ ...phase, applied: event.applied }), effects: [] }
  }

  if (event.type === "write.rejected") {
    // A rejection the phase no longer holds — an older action's, or one this exchange already released — writes and
    // reports nothing: a compensation is issued at most once (FR-018/FR-032).
    if (phase.type !== "exchanging" || phase.attempt !== event.attempt) return { state: phase, effects: [] }

    // One report per attempt, naming the failure that started it.
    const effects: ComposerExchangeEffect[] = [{ type: "report", cause: event.cause }]

    // Only the fallback owner supplies a per-write outcome, and only a positively established precommit rejection
    // lets this still-current exchange put back the primary it displaced. A committed/confirmation-gap or ambiguous
    // outcome is reconciled by the fallback owner from the authoritative document: writing the primary back would
    // assert that a durable commit was undone. A direct fallback failure never reaches here because no exchange is in
    // flight; a superseded one fails the attempt check above.
    if (event.side === "fallback" && classifyConfigFailure(event.cause) === "precommit" && phase.restore.primary)
      effects.push({ type: "restore.primary", pair: phase.restore.primary })

    return { state: IDLE_PHASE, effects }
  }

  // Any newer write to either slot, a workspace or Session change, or the composer going away leaves nothing pending:
  // a discarded `restore` is never written into a newer world (FR-014/FR-018).
  if (event.type === "slot.changed" || event.type === "target.changed" || event.type === "disposed")
    return phase.type === "idle" ? { state: phase, effects: [] } : { state: IDLE_PHASE, effects: [] }

  return { state: phase, effects: [] }
}

/** The pair identity both slots currently display, which the driver compares against a pending exchange. */
export const exchangePairOf = (primary: ExchangeSlotEntry | undefined, fallback: ExchangeSlotEntry | undefined) => ({
  primary,
  fallback,
})
