//! The composer model-pair exchange machine: a pure port of the former web owner's
//! `packages/app/src/session/composer/selection.ts` (fork keepers K-MP-01..03).
//!
//! Two owners write the pair independently — the primary is the session selection, the
//! fallback is the server config document (`opencode-kit`'s classified config write) —
//! and this machine is the only place that decides what an exchange action may do next:
//! claim before writing, absorb each owner's own revert at most once, compensate only on
//! the fallback owner's proven precommit rejection (putting back only the primary this
//! action displaced, and only while this exact attempt is still current), and report once
//! per attempt. A committed, confirmation-gap or ambiguous config outcome is reconciled
//! by the fallback owner against the authoritative document and authorizes no
//! compensating write here; a coalesced primary save failure is the primary owner's
//! business alone. The machine runs no I/O and reads no clock: the driver feeds it events
//! and runs the returned effects in order.

use opencode_kit::client::{ConfigFallback, ConfigOutcome};
use opencode_kit::model::ModelRef;

/// A model as the pair rule sees it: provider plus model, variant ignored. One model is
/// one model whatever its variant, and the same model ID under two providers is two
/// models: a variant-only fallback is never a second model, and an exchange is possible
/// between providers. Core states the same rule in its runner `modelKey`.
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct PairIdentity {
    pub provider: Box<str>,
    pub model: Box<str>,
}

impl PairIdentity {
    pub fn of(model: &ModelRef) -> Self {
        Self { provider: model.provider.as_str().into(), model: model.id.as_str().into() }
    }
}

/// The short `provider/model#variant` selection form; malformed names unset.
pub(crate) fn parse_short_selection(s: &str) -> ConfigFallback {
    let (head, variant) = match s.split_once('#') {
        Some((head, variant)) if !variant.is_empty() => (head, variant),
        Some(_) => return ConfigFallback::Unset,
        None => (s, ""),
    };
    match head.split_once('/') {
        Some((provider, model)) if !provider.is_empty() && !model.is_empty() => {
            ConfigFallback::Model(ModelRef { id: model.to_owned(), provider: provider.to_owned(), variant: variant.to_owned() })
        }
        _ => ConfigFallback::Unset,
    }
}

/// Whether two identities are the same model (variant ignored).
pub fn same_model_identity(a: Option<&PairIdentity>, b: Option<&PairIdentity>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => a.provider == b.provider && a.model == b.model,
        _ => a.is_none() && b.is_none(),
    }
}

/// Which variant a model carries when it lands in a slot: the one it held in the other
/// slot, but only where this model offers it, otherwise nothing, which lets that model's
/// own default apply. One rule, read both by the pair writes and by the picker's preview,
/// so a menu never previews one value and writes another.
pub fn pair_variant<'a>(variants: &[&'a str], variant: Option<&'a str>) -> Option<&'a str> {
    variant.filter(|variant| variants.contains(variant))
}

/// One slot's record: its model identity plus the variant it carries alongside.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairEntry {
    pub model: PairIdentity,
    pub variant: Option<Box<str>>,
}

impl PairEntry {
    pub fn of(model: &ModelRef) -> Self {
        Self {
            model: PairIdentity::of(model),
            variant: (!model.variant.is_empty()).then(|| model.variant.as_str().into()),
        }
    }
}

/// The pair across both slots.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ExchangePair {
    pub primary: Option<PairEntry>,
    pub fallback: Option<PairEntry>,
}

/// What an exchange writes into the two slots when a fallback exists to promote:
/// each model lands in the other slot carrying its variant only where the receiving
/// model offers it. `None` when there is no fallback to exchange with.
pub fn swap_model_pair(
    primary: Option<&PairEntry>,
    fallback: Option<&PairEntry>,
    primary_variants: &[&str],
    fallback_variants: &[&str],
) -> Option<ExchangePair> {
    let fallback = fallback?;
    Some(ExchangePair {
        primary: Some(PairEntry {
            model: fallback.model.clone(),
            variant: pair_variant(fallback_variants, fallback.variant.as_deref()).map(Box::from),
        }),
        fallback: primary.map(|primary| PairEntry {
            model: primary.model.clone(),
            variant: pair_variant(primary_variants, primary.variant.as_deref()).map(Box::from),
        }),
    })
}

/// The fallback slot's displayed state, recomputed from the two owners and never stored:
/// `Off` is an explicit none, `Inactive` is a fallback that would repeat the primary
/// model (its stored value must be left untouched), and `Model` is a fallback recovery
/// could actually use.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FallbackStatus {
    Model,
    Off,
    Inactive,
}

pub fn fallback_status(
    enabled: bool,
    primary: Option<&PairIdentity>,
    fallback: Option<&PairIdentity>,
) -> FallbackStatus {
    if !enabled || fallback.is_none() {
        return FallbackStatus::Off;
    }
    if same_model_identity(primary, fallback) {
        FallbackStatus::Inactive
    } else {
        FallbackStatus::Model
    }
}

/// Which slot the user acted in: the half written first, and the half whose guard could
/// refuse the pair.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Slot {
    Primary,
    Fallback,
}

/// Per-slot visibility before the writes, so a model the user hid goes back to hidden.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct SlotVisibility {
    pub primary: bool,
    pub fallback: bool,
}

/// The exchange phase. It holds one user action's pair and only the values that action
/// would have to put back; the two owners keep their own machines, ordering and rollback,
/// and this phase issues none of its own values.
/// The in-flight exchange's held state (boxed inside [`ExchangePhase`] so the phase
/// enum stays small: the common `Idle` case is one tag byte).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeHeld {
    /// Which action this exchange belongs to, so an outcome arriving after a newer
    /// one cannot act.
    pub attempt: u64,
    /// Which slot the user acted in.
    pub half: Slot,
    /// What each slot held before the pair was written, used at most once.
    pub restore: ExchangePair,
    /// The pair this action displayed, once its writes land.
    pub applied: Option<ExchangePair>,
    /// Whether each target was visible before the writes.
    pub visible: SlotVisibility,
    /// A slot this attempt wrote into, whose owner may put its own recorded value
    /// back when it refuses that write. The display falling back to the pre-exchange
    /// model accounts for this attempt at most once per slot.
    pub reverts: SlotVisibility,
}

/// The exchange phase. It holds one user action's pair and only the values that action
/// would have to put back; the two owners keep their own machines, ordering and rollback,
/// and this phase issues none of its own values.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub enum ExchangePhase {
    #[default]
    Idle,
    Exchanging(Box<ExchangeHeld>),
}

impl ExchangePhase {
    pub fn held(&self) -> Option<&ExchangePair> {
        match self {
            ExchangePhase::Idle => None,
            ExchangePhase::Exchanging(held) => held.applied.as_ref(),
        }
    }

    fn exchange(&self) -> Option<&ExchangeHeld> {
        match self {
            ExchangePhase::Idle => None,
            ExchangePhase::Exchanging(held) => Some(held),
        }
    }
}

/// Events fed to [`transition_exchange`] by the driver. Runs no I/O, reads no clock.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExchangeEvent {
    /// The driver claims the action before it writes, so a second press cannot start a
    /// second exchange.
    Claimed { attempt: u64, half: Slot, restore: ExchangePair, visible: SlotVisibility },
    /// The exchange's own pair write landed, recorded as it lands so the driver can tell
    /// its own writes apart from a newer user action.
    PairWritten { attempt: u64, applied: ExchangePair },
    /// A variant the picker named for a model this exchange chose, which refines the pair
    /// this action wrote rather than starting a newer one.
    PairRefined { attempt: u64, applied: ExchangePair },
    /// The pair on display fell back to the model this attempt displaced in a slot; each
    /// absorption spends that slot's one-shot revert permission.
    RevertAbsorbed { primary: bool, fallback: bool },
    /// One slot's write was rejected, classified by the fallback owner's outcome. Only a
    /// fallback-side `Precommit` on the still-current attempt authorizes compensation.
    WriteRejected { side: Slot, attempt: u64, outcome: ConfigOutcome },
    /// Any newer write to either slot supersedes and drops the pending exchange.
    SlotChanged,
    /// A workspace or session change drops the pending exchange.
    TargetChanged,
    /// The composer went away; nothing pending may write into a newer world.
    Disposed,
}

/// Effects the driver must run, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExchangeEffect {
    /// Put back the primary this action displaced (fallback precommit only).
    RestorePrimary { pair: PairEntry },
    /// One report per attempt, naming the failure that started it.
    Report { outcome: ConfigOutcome },
}

/// What one transition returns: the phase to move to and its effects.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExchangeTransition {
    pub state: ExchangePhase,
    pub effects: Vec<ExchangeEffect>,
}

fn same_entry(a: Option<&PairEntry>, b: Option<&PairEntry>) -> bool {
    match (a, b) {
        (Some(a), Some(b)) => a.model == b.model && a.variant == b.variant,
        _ => a.is_none() && b.is_none(),
    }
}

fn same_model_pair(a: &ExchangePair, b: &ExchangePair) -> bool {
    same_model_identity(a.primary.as_ref().map(|e| &e.model), b.primary.as_ref().map(|e| &e.model))
        && same_model_identity(a.fallback.as_ref().map(|e| &e.model), b.fallback.as_ref().map(|e| &e.model))
}

fn same_written_pair(a: &ExchangePair, b: &ExchangePair) -> bool {
    same_entry(a.primary.as_ref(), b.primary.as_ref()) && same_entry(a.fallback.as_ref(), b.fallback.as_ref())
}

/// Whether `attempt` is still the exchange in flight, which drops a late outcome.
pub fn exchange_holds_attempt(phase: &ExchangePhase, attempt: u64) -> bool {
    phase.exchange().is_some_and(|held| held.attempt == attempt)
}

/// Whether the pair on display still holds the two models this exchange wrote, variants aside.
pub fn exchange_holds_models(phase: &ExchangePhase, pair: &ExchangePair) -> bool {
    phase.exchange().and_then(|held| held.applied.as_ref()).is_some_and(|applied| same_model_pair(applied, pair))
}

/// Whether the pair on display is exactly the one this exchange wrote. A variant-only
/// change afterwards refines that action's pair rather than superseding it, while any
/// model change drops it.
pub fn exchange_wrote_exactly(phase: &ExchangePhase, pair: &ExchangePair) -> bool {
    phase.exchange().and_then(|held| held.applied.as_ref()).is_some_and(|applied| same_written_pair(applied, pair))
}

/// Whether the row a click names is the *shape* of a promotion: it names the model sitting
/// in the other slot, and this slot does not already hold it. Deliberately separable from
/// [`admits_exchange`], which adds the guards deciding whether the pair may move: the
/// driver has to know when a click *would* have promoted a pair, so a refused one writes
/// nothing at all instead of quietly becoming an ordinary write into one slot.
pub fn promotes_pair(
    held_primary: Option<&PairIdentity>,
    held_fallback: Option<&PairIdentity>,
    half: Slot,
    model: &PairIdentity,
) -> bool {
    let (current, opposite) = match half {
        Slot::Primary => (held_primary, held_fallback),
        Slot::Fallback => (held_fallback, held_primary),
    };
    same_model_identity(opposite, Some(model)) && !same_model_identity(current, Some(model))
}

/// Whether a click may exchange the pair: on top of the promotion shape, both slots must
/// hold a model (a slot with nothing recorded has no record to put the other half back
/// into, and promoting into it would write an explicit "no fallback" as a side effect),
/// the action must write a model at all (variant controls never promote a model), and the
/// fallback must be enabled. An off or inactive fallback never exchanges: choosing the
/// primary model in the fallback picker then writes nothing at all, and an inherited or
/// default A/A display is not two records to swap.
pub fn admits_exchange(
    held_primary: Option<&PairIdentity>,
    held_fallback: Option<&PairIdentity>,
    half: Slot,
    model_change: bool,
    model: &PairIdentity,
    enabled: bool,
) -> bool {
    held_primary.is_some()
        && held_fallback.is_some()
        && model_change
        && enabled
        && promotes_pair(held_primary, held_fallback, half, model)
}

/// One action's claim on one slot: which writes belong to the action already in flight.
/// model write always replaces its slot's claim; a variant-only follow-up counts as the
/// same intent only while the slot still holds the claimed model in the same session and
/// the action left the variant unnamed (or named the same value again).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActionClaim {
    pub session: Box<str>,
    pub model: PairIdentity,
    pub value: Option<Box<str>>,
    pub named: bool,
}

/// Both slots' claims.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ActionClaims {
    pub primary: Option<ActionClaim>,
    pub fallback: Option<ActionClaim>,
}

impl ActionClaims {
    fn slot(&self, half: Slot) -> &Option<ActionClaim> {
        match half {
            Slot::Primary => &self.primary,
            Slot::Fallback => &self.fallback,
        }
    }

    fn with_claim(&self, half: Slot, claim: Option<ActionClaim>) -> Self {
        match half {
            Slot::Primary => Self { primary: claim, fallback: self.fallback.clone() },
            Slot::Fallback => Self { primary: self.primary.clone(), fallback: claim },
        }
    }
}

/// One write an action makes, per slot.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ActionClaimEvent {
    ModelWritten { half: Slot, session: Box<str>, model: PairIdentity, value: Option<Box<str>>, named: bool },
    VariantObserved { half: Slot, session: Box<str>, model: Option<PairIdentity>, value: Option<Box<str>> },
}

/// What a claim transition returns: the claims afterwards and whether the write was the
/// action in flight (`true` → the driver tells the pair machine `PairRefined`; `false`
/// → it tells it `SlotChanged` and the pending exchange is dropped without writing back).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ActionClaimTransition {
    pub claims: ActionClaims,
    pub intent: bool,
}

pub fn transition_action_claim(claims: &ActionClaims, event: &ActionClaimEvent) -> ActionClaimTransition {
    match event {
        ActionClaimEvent::ModelWritten { half, session, model, value, named } => ActionClaimTransition {
            claims: claims.with_claim(
                *half,
                Some(ActionClaim { session: session.clone(), model: model.clone(), value: value.clone(), named: *named }),
            ),
            intent: false,
        },
        ActionClaimEvent::VariantObserved { half, session, model, value } => {
            let held = claims.slot(*half);
            let Some(held) = held else {
                return ActionClaimTransition { claims: claims.with_claim(*half, None), intent: false };
            };
            if held.session != *session || !same_model_identity(Some(&held.model), model.as_ref()) {
                return ActionClaimTransition { claims: claims.with_claim(*half, None), intent: false };
            }
            if held.named && held.value != *value {
                return ActionClaimTransition { claims: claims.with_claim(*half, None), intent: false };
            }
            ActionClaimTransition {
                claims: claims.with_claim(
                    *half,
                    Some(ActionClaim { session: held.session.clone(), model: held.model.clone(), value: value.clone(), named: true }),
                ),
                intent: true,
            }
        }
    }
}

/// One slot's coverage under a pending exchange: whether the pair it displays still
/// belongs to this attempt, and whether that slot spent its revert permission.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PairAccounting {
    pub accounted: bool,
    /// Which slots used the revert permission, so the driver can spend it.
    pub reverts: SlotVisibility,
}

/// Whether the pair on display is still accounted for by this attempt across both slots:
/// each slot's model is the claim's, the applied pair's, or (spending its one-shot
/// permission) the restore pair's.
pub fn account_for_pair(
    phase: &ExchangePhase,
    claims: &ActionClaims,
    pair: &ExchangePair,
) -> Option<PairAccounting> {
    let held = phase.exchange()?;
    let (applied, restore, reverts) = (&held.applied, &held.restore, &held.reverts);
    let covered = |half: Slot| -> (bool, bool) {
        let (shown, claim, applied_entry, restore_entry, revert_left) = match half {
            Slot::Primary => (
                pair.primary.as_ref(),
                claims.primary.as_ref(),
                applied.as_ref().and_then(|a| a.primary.as_ref()),
                restore.primary.as_ref(),
                reverts.primary,
            ),
            Slot::Fallback => (
                pair.fallback.as_ref(),
                claims.fallback.as_ref(),
                applied.as_ref().and_then(|a| a.fallback.as_ref()),
                restore.fallback.as_ref(),
                reverts.fallback,
            ),
        };
        let shown_model = shown.map(|e| &e.model);
        if same_model_identity(shown_model, claim.map(|c| &c.model))
            || same_model_identity(shown_model, applied_entry.map(|e| &e.model))
        {
            return (true, false);
        }
        (revert_left && same_model_identity(shown_model, restore_entry.map(|e| &e.model)), true)
    };
    let (primary_accounted, primary_revert) = covered(Slot::Primary);
    let (fallback_accounted, fallback_revert) = covered(Slot::Fallback);
    Some(PairAccounting {
        accounted: primary_accounted && fallback_accounted,
        reverts: SlotVisibility { primary: primary_revert, fallback: fallback_revert },
    })
}

/// One pure transition over the closed event union. It runs no I/O and reads no clock: it
/// decides what the two owners are then asked for, and drops anything that no longer
/// belongs to the exchange in flight.
///
/// Compensation is narrowed to the fallback owner's positively proven precommit
/// rejection: the fallback owner puts its own slot back from its own optimistic revision;
/// the exchange may then put back only the primary it displaced, and only while this
/// exact attempt is still current. A committed, confirmation-gap or ambiguous outcome is
/// reconciled by the fallback owner against the authoritative config and authorizes no
/// compensating write here. A coalesced primary workspace save failure is the primary
/// owner's business alone; there is no record-document observation branch.
pub fn transition_exchange(phase: &ExchangePhase, event: &ExchangeEvent) -> ExchangeTransition {
    let idle = |state: ExchangePhase| ExchangeTransition { state, effects: Vec::new() };
    match event {
        ExchangeEvent::Claimed { attempt, half, restore, visible } => ExchangeTransition {
            state: ExchangePhase::Exchanging(Box::new(ExchangeHeld {
                attempt: *attempt,
                half: *half,
                restore: restore.clone(),
                applied: None,
                visible: *visible,
                // Every half this attempt writes into may be reverted by its own owner once.
                reverts: SlotVisibility { primary: true, fallback: true },
            })),
            effects: Vec::new(),
        },
        ExchangeEvent::RevertAbsorbed { primary, fallback } => {
            // The driver saw a slot fall back to the model this attempt displaced and used
            // the phase's one-shot permission for it, so the permission is spent: a later
            // write naming that model again is a newer action and supersedes.
            let Some(held) = phase.exchange() else {
                return idle(phase.clone());
            };
            let ExchangeHeld { attempt, half, restore, applied, visible, reverts } = held;
            let next_reverts = SlotVisibility { primary: reverts.primary && !primary, fallback: reverts.fallback && !fallback };
            if next_reverts == *reverts {
                return idle(phase.clone());
            }
            idle(ExchangePhase::Exchanging(Box::new(ExchangeHeld {
                attempt: *attempt,
                half: *half,
                restore: restore.clone(),
                applied: applied.clone(),
                visible: *visible,
                reverts: next_reverts,
            })))
        }
        ExchangeEvent::PairWritten { attempt, applied } => {
            // The exchange's own pair write is recorded as it lands, which is what lets
            // the driver tell its own writes apart from a newer user action: the pair on
            // display matching `applied` is this exchange finishing, not a supersession.
            if !exchange_holds_attempt(phase, *attempt) {
                return idle(phase.clone());
            }
            let Some(held) = phase.exchange() else {
                return idle(phase.clone());
            };
            idle(ExchangePhase::Exchanging(Box::new(ExchangeHeld {
                attempt: *attempt,
                half: held.half,
                restore: held.restore.clone(),
                applied: Some(applied.clone()),
                visible: held.visible,
                reverts: held.reverts,
            })))
        }
        ExchangeEvent::PairRefined { attempt, applied } => {
            // A variant the picker named for a model this exchange chose refines the pair
            // this action wrote rather than starting a newer one. Only the models may
            // stay identical, and `restore` keeps the models and variants each slot
            // actually held before the exchange, untouched.
            if !exchange_holds_attempt(phase, *attempt) {
                return idle(phase.clone());
            }
            let Some(held) = phase.exchange() else {
                return idle(phase.clone());
            };
            let Some(previous) = held.applied.as_ref() else {
                return idle(phase.clone());
            };
            if !same_model_pair(previous, applied) || same_written_pair(previous, applied) {
                return idle(phase.clone());
            }
            idle(ExchangePhase::Exchanging(Box::new(ExchangeHeld {
                attempt: *attempt,
                half: held.half,
                restore: held.restore.clone(),
                applied: Some(applied.clone()),
                visible: held.visible,
                reverts: held.reverts,
            })))
        }
        ExchangeEvent::WriteRejected { side, attempt, outcome } => {
            // A rejection the phase no longer holds — an older action's, or one this
            // exchange already released — writes and reports nothing: a compensation is
            // issued at most once.
            if !exchange_holds_attempt(phase, *attempt) {
                return idle(phase.clone());
            }
            let Some(held) = phase.exchange() else {
                return idle(phase.clone());
            };
            let restore = &held.restore;
            let mut effects = vec![ExchangeEffect::Report { outcome: *outcome }];
            if *side == Slot::Fallback
                && *outcome == ConfigOutcome::Precommit
                && let Some(pair) = restore.primary.clone()
            {
                effects.push(ExchangeEffect::RestorePrimary { pair });
            }
            ExchangeTransition { state: ExchangePhase::Idle, effects }
        }
        ExchangeEvent::SlotChanged | ExchangeEvent::TargetChanged | ExchangeEvent::Disposed => {
            ExchangeTransition { state: ExchangePhase::Idle, effects: Vec::new() }
        }
    }
}

/// One fallback config write in flight: which attempt it belongs to (0 for a direct
/// fallback pick, which no exchange machine watches) and the model it carries, so a
/// confirmed write can settle the catalog mirror without another read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingFallbackWrite {
    pub operation: u64,
    pub attempt: u64,
    pub session: Box<str>,
    pub target: Option<ModelRef>,
}

/// The pair driver's server-scoped state: the exchange phase, both slots' action
/// claims, the next attempt number, the fallback owner's optimistic override over the
/// catalog mirror, and the config write currently in flight.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct PairState {
    pub phase: ExchangePhase,
    pub claims: ActionClaims,
    pub next_attempt: u64,
    /// Only the front is sent. The back is the most recent visible intent.
    pub pending: std::collections::VecDeque<PendingFallbackWrite>,
    /// True only while the exchange's own primary commit runs, so the commit gate does
    /// not re-dispatch the promotion it is already executing.
    pub exchange_commit: bool,
}

impl crate::Pickers {
    /// The fallback the composer displays: the fallback owner's optimistic override when
    /// one is in flight, else the catalog mirror of the server config document.
    pub fn fallback_displayed(&self) -> opencode_kit::client::ConfigFallback {
        use opencode_kit::client::ConfigFallback;
        match self.catalog.pair.pending.back() {
            Some(write) => write.target.clone().map_or(ConfigFallback::Disabled, ConfigFallback::Model),
            None => self.catalog.fallback.clone(),
        }
    }

    /// The pair identity the fallback slot currently displays, if it holds a model.
    pub fn fallback_identity(&self) -> Option<PairIdentity> {
        match self.fallback_displayed() {
            opencode_kit::client::ConfigFallback::Model(model) => Some(PairIdentity::of(&model)),
            _ => None,
        }
    }

    /// The pair the two owners currently display for `primary`: the primary entry from
    /// the selection, the fallback entry from the displayed fallback slot.
    pub fn displayed_pair(&self, primary: &ModelRef) -> ExchangePair {
        let fallback = match self.fallback_displayed() {
            opencode_kit::client::ConfigFallback::Model(model) => Some(PairEntry::of(&model)),
            _ => None,
        };
        ExchangePair { primary: Some(PairEntry::of(primary)), fallback }
    }
}
