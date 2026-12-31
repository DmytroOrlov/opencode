//! Apply picker choices and persist the session or draft selection.

use super::{PickerHost, ops};
use crate::pair::{
    ActionClaimEvent, ExchangeEvent, ExchangePair, ExchangePhase, PairEntry, PairIdentity,
    Slot, SlotVisibility, account_for_pair, admits_exchange, promotes_pair, swap_model_pair,
    transition_action_claim, transition_exchange,
};
use crate::{Choice, Effort, Kind, Selection, same_model};
use opencode_kit::client::{ConfigFallback, ConfigOutcome, ConfigWriteError};
use opencode_kit::model::ModelRef;

#[inline]
pub(super) fn apply(host: &mut impl PickerHost, kind: Kind, key: &str) -> bool {
    apply_ops(host, kind, key)
}

#[inline(never)]
fn apply_ops(host: &mut dyn ops::HostOps, kind: Kind, key: &str) -> bool {
    // The pair slots (primary model, fallback model) run through the exchange driver;
    // everything else keeps the direct apply below.
    match kind {
        Kind::Model => return apply_model(host, key),
        Kind::Fallback => return apply_fallback(host, key),
        Kind::FallbackEffort => {
            let pk = host.pickers();
            let ConfigFallback::Model(mut model) = pk.fallback_displayed() else { return false };
            if !host.picker_fallback_supported() || !pk.is_model_available(&model) { return false }
            let variant = if key == "default" { "" } else { key };
            if !variant.is_empty() && !variants_of(host, &PairIdentity::of(&model)).iter().any(|v| v == variant) {
                return false;
            }
            if crate::normalized_variant(&model.variant) == crate::normalized_variant(variant) { return true }
            model.variant = variant.to_owned();
            supersede_exchange(host);
            let session = host.picker_scope();
            return issue_fallback_write(host, &session, 0, Some(model));
        }
        _ => {}
    }
    let mut selected = host.selection();
    let session = host.picker_scope();
    let draft = host.picker_draft();
    // An open session's selection owns the effort it shows, whatever is saved or
    // configured later (`selection.tsx` `set`); a draft's goes on inheriting until one is
    // chosen (`composer/selection.ts` `set`).
    if !draft { selected.effort = Effort::Chosen; }
    // What an agent that names no model runs with (`composer/selection.ts` `key`).
    let fallback = (kind == Kind::Agent).then(|| host.picker_fallback_model()).flatten();
    let pk = host.pickers_mut();
    match kind {
        Kind::Model | Kind::Fallback | Kind::FallbackEffort => unreachable!("dispatched to the pair driver above"),
        Kind::Agent => {
            // Picking the agent already shown changes nothing (`selection-machine.ts`
            // `editSelection`).
            if selected.agent == key { return true; }
            supersede_in(pk);
            // In an open session the agent it leaves keeps the model and effort it showed,
            // for when it is picked again (`selection-machine.ts` `editSelection`). A draft
            // keeps only a model that was picked for the agent, which the pick remembered
            // (`composer/selection.ts`: the agent's `prompt.model`, none when nothing was).
            if !draft {
                let left = Choice { model: selected.model.clone(), effort: Effort::Chosen };
                pk.choices.entry(session.clone()).or_default().insert(selected.agent.clone(), left);
            }
            match pk.choices.get(&session).and_then(|c| c.get(key)).cloned() {
                // The model the agent last had here comes back as it was. One a draft
                // remembered has no effort of its own, also in the session the draft
                // started (`composer/selection.ts` `remembered`).
                Some(c) => {
                    selected.model = c.model;
                    selected.effort = if draft { Effort::Inherited } else { c.effort };
                }
                // An agent new here runs with its own model, else with the one a session
                // nobody chose a model for starts with: the config's, a recent one or the
                // first (`composer/selection.ts` `key`, `selection.tsx` `key`). The model
                // on screen was the other agent's, so it does not stay. No effort is chosen.
                None => {
                    let pk_ref: &crate::Pickers = pk;
                    if let Some(m) = pk_ref
                        .catalog
                        .agent_models
                        .get(key)
                        .filter(|m| !pk_ref.models_loaded() || pk_ref.is_model_available(m))
                        .cloned()
                        .map(|m| pk_ref.with_remembered_speed(m))
                        .or(fallback)
                    {
                        selected.model = m;
                        selected.effort = Effort::Inherited;
                    }
                }
            }
            selected.agent = key.into();
        }
        Kind::Effort => {
            selected.model.variant = if key == "default" { String::new() } else { key.into() };
            selected.effort = Effort::Chosen;
            let std_key = pk.standard_key(&selected.model.key());
            pk.prefs.set_variant(&std_key, &selected.model.variant);
        }
        Kind::Speed => {
            supersede_in(pk);
            let sp = (key != "standard").then_some(key);
            let Some(target) = pk.speed_model_key(&selected.model.key(), sp) else { return false };
            let Some(m) = pk.catalog.models.find_key(&target) else { return false };
            m.id().clone_into(&mut selected.model.id);
            m.provider().clone_into(&mut selected.model.provider);
            let std_key = pk.standard_key(&target);
            pk.prefs.set_speed(&std_key, sp);
        }
        Kind::Project => return false,
    }
    if kind == Kind::Effort {
        observe_variant(host, &selected, &session);
    }
    host.commit_selection(selected, kind);
    true
}

#[inline]
pub(super) fn commit(host: &mut impl PickerHost, selected: Selection, kind: Kind) {
    commit_ops(host, selected, kind);
}

/// The pair gate every primary commit passes through (picker applies and preset
/// commits alike): a promotion-shaped choice exchanges or writes nothing, and any
/// other primary write supersedes an exchange still in flight. Returns true when the
/// gate handled the commit (exchange ran, or promotion refused) — the caller must not
/// commit again. The exchange's own primary commit is flagged and passes straight through.
fn pair_commit_gate(host: &mut dyn ops::HostOps, selected: &Selection, session: &str, draft: bool) -> bool {
    if !host.picker_fallback_supported() || host.pickers().catalog.pair.exchange_commit {
        return false;
    }
    let current = host.selection();
    let clicked = PairIdentity::of(&selected.model);
    let primary_id = PairIdentity::of(&current.model);
    let (fallback_id, enabled) = {
        let displayed = host.pickers().fallback_displayed();
        (
            match &displayed {
                ConfigFallback::Model(model) => Some(PairIdentity::of(model)),
                _ => None,
            },
            displayed != ConfigFallback::Disabled,
        )
    };
    if promotes_pair(Some(&primary_id), fallback_id.as_ref(), Slot::Primary, &clicked) {
        if !admits_exchange(Some(&primary_id), fallback_id.as_ref(), Slot::Primary, true, &clicked, enabled) {
            return true;
        }
        // Exchange entry derivation reads the pre-click pair: the commit selection may
        // already carry the clicked model (preset applies mutate it first), which would
        // record the target as its own restore point and write it into both slots.
        exchange_ops(host, current, session, draft, Slot::Primary, Some(selected.model.variant.clone()));
        return true;
    }
    supersede_exchange(host);
    false
}

#[inline(never)]
fn commit_ops(host: &mut dyn ops::HostOps, mut selected: Selection, kind: Kind) {
    let session = host.picker_scope();
    let draft = host.picker_draft();
    if kind == Kind::Model && pair_commit_gate(host, &selected, &session, draft) {
        return;
    }
    let pk = host.pickers_mut();
    if selected.effort == Effort::Inherited {
        selected.model.variant = pk.inherited_effort(&selected.agent, &selected.model.key());
        if !draft { selected.effort = Effort::Chosen; }
    }
    if draft && kind != Kind::Agent { pk.remember_draft_pick(&session, &selected); }
    let running = host.picker_running();
    let pk = host.pickers_mut();
    let matches_server = !draft
        && running.as_ref().is_some_and(|cur| {
            !cur.agent.is_empty()
                && cur.agent == selected.agent
                && !cur.model.id.is_empty()
                && same_model(&cur.model, &selected.model)
        })
        && !pk.last_switched.get(&session).is_some_and(|last| !same_model(last, &selected.model));
    if matches_server { pk.selections.remove(&session); } else { pk.selections.insert(session.clone(), selected); }
    host.picker_changed(&session);
}

// ── Model-pair exchange driver ──────────────────────────────────────────────────────────
//
// The two pair owners are the session selection (primary, local) and the server config
// `fallback` document (fallback, written through the host's classified kit write). This
// driver feeds the pure machine in `crate::pair`: a promotion-shaped click either
// exchanges (claim, both writes, `PairWritten`), writes nothing (refused promotion), or
// is an ordinary direct write that supersedes any exchange in flight. Config-write
// completions arrive through `complete_fallback_write`; only a fallback-side precommit
// rejection on the still-current attempt compensates (restore the displaced primary),
// exactly once, with one report.

fn feed_exchange(host: &mut dyn ops::HostOps, event: ExchangeEvent) -> Vec<crate::pair::ExchangeEffect> {
    let pk = host.pickers_mut();
    let transition = transition_exchange(&pk.catalog.pair.phase, &event);
    pk.catalog.pair.phase = transition.state;
    transition.effects
}

fn feed_claim(host: &mut dyn ops::HostOps, event: ActionClaimEvent) -> bool {
    let pk = host.pickers_mut();
    let transition = transition_action_claim(&pk.catalog.pair.claims, &event);
    pk.catalog.pair.claims = transition.claims;
    transition.intent
}

fn exchanging(host: &dyn ops::HostOps) -> bool {
    matches!(host.pickers().catalog.pair.phase, ExchangePhase::Exchanging(_))
}

/// A newer write supersedes any exchange in flight: drop the phase without writing back.
fn supersede_exchange(host: &mut dyn ops::HostOps) {
    if exchanging(host) {
        feed_exchange(host, ExchangeEvent::SlotChanged);
    }
}

/// The same supersession inline where `pk` is already borrowed (agent/speed applies):
/// `SlotChanged` never carries effects.
fn supersede_in(pk: &mut crate::Pickers) {
    if matches!(pk.catalog.pair.phase, ExchangePhase::Exchanging(_)) {
        let transition = transition_exchange(&pk.catalog.pair.phase, &ExchangeEvent::SlotChanged);
        pk.catalog.pair.phase = transition.state;
    }
}

fn displayed_entry(model: &ModelRef) -> PairEntry {
    PairEntry::of(model)
}

fn visible_of(host: &dyn ops::HostOps, model: &ModelRef) -> bool {
    let pk = host.pickers();
    pk.catalog
        .models
        .iter()
        .find(|m| m.key.as_ref() == model.key().as_str())
        .is_none_or(|m| pk.visible(m))
}

fn variants_of(host: &dyn ops::HostOps, identity: &PairIdentity) -> Vec<String> {
    host.pickers()
        .catalog
        .models
        .iter()
        .find(|m| m.provider() == &*identity.provider && m.id() == &*identity.model)
        .map_or_else(Vec::new, |m| m.variants.iter().cloned().collect())
}

/// Resolve a picker item key to its catalog `(id, provider)` plus the standard key.
fn resolve_clicked(host: &dyn ops::HostOps, key: &str) -> Option<(String, String, String)> {
    let pk = host.pickers();
    let resolved = pk.remembered_speed_key(key);
    let model = pk.catalog.models.find_key(&resolved)?;
    let (id, provider) = (model.id().to_owned(), model.provider().to_owned());
    Some((id, provider, pk.standard_key(&resolved)))
}

fn identity_of(id: &str, provider: &str) -> PairIdentity {
    PairIdentity { provider: provider.into(), model: id.into() }
}

/// Run the exchange effects a transition produced: one report per attempt, and the
/// primary restore when the machine compensates. `visible` is the primary's pre-write
/// visibility, read before the transition dropped the phase.
fn run_effects(
    host: &mut dyn ops::HostOps,
    effects: Vec<crate::pair::ExchangeEffect>,
    restore_visible_primary: bool,
    message: &str,
) {
    for effect in effects {
        match effect {
            crate::pair::ExchangeEffect::Report { outcome } => host.picker_pair_report(outcome, message),
            crate::pair::ExchangeEffect::RestorePrimary { pair } => restore_primary(host, &pair, restore_visible_primary),
        }
    }
}

fn restore_primary(host: &mut dyn ops::HostOps, entry: &PairEntry, visible: bool) {
    let mut selected = host.selection();
    selected.model.id = entry.model.model.to_string();
    selected.model.provider = entry.model.provider.to_string();
    selected.model.variant = entry.variant.as_deref().unwrap_or("").to_owned();
    selected.effort = Effort::Chosen;
    if !visible {
        let key = selected.model.key();
        host.pickers_mut().prefs.set_visibility([key.as_str()], false);
    }
    host.pickers_mut().catalog.pair.exchange_commit = true;
    host.commit_selection(selected, Kind::Model);
    host.pickers_mut().catalog.pair.exchange_commit = false;
}

/// Feed the displayed pair through the accounting watch: absorb each slot's revert at
/// most once, supersede when the display no longer belongs to the attempt, and release
/// a settled, accounted exchange.
pub(super) fn observe_pair(host: &mut dyn ops::HostOps) {
    observe_pair_inner(host, true);
}

fn observe_pair_inner(host: &mut dyn ops::HostOps, release_settled: bool) {
    let selected = host.selection();
    let (accounting, phase) = {
        let pk = host.pickers();
        let displayed = pk.displayed_pair(&selected.model);
        match account_for_pair(&pk.catalog.pair.phase, &pk.catalog.pair.claims, &displayed) {
            Some(accounting) => (accounting, pk.catalog.pair.phase.clone()),
            None => return,
        }
    };
    let ExchangePhase::Exchanging(held) = &phase else { return };
    let absorb_primary = accounting.reverts.primary && held.reverts.primary;
    let absorb_fallback = accounting.reverts.fallback && held.reverts.fallback;
    if absorb_primary || absorb_fallback {
        feed_exchange(
            host,
            ExchangeEvent::RevertAbsorbed { primary: absorb_primary, fallback: absorb_fallback },
        );
    }
    let pending = !host.pickers().catalog.pair.pending.is_empty();
    if !accounting.accounted || (release_settled && !pending) {
        feed_exchange(host, ExchangeEvent::SlotChanged);
    }
}

/// A variant-only write on the primary slot while an exchange is in flight: it refines
/// the exchange's pair only when it belongs to the claimed action.
fn observe_variant(host: &mut dyn ops::HostOps, selected: &Selection, session: &str) {
    if !exchanging(host) {
        return;
    }
    let attempt = {
        let pk = host.pickers();
        match &pk.catalog.pair.phase {
            ExchangePhase::Exchanging(held) => held.attempt,
            ExchangePhase::Idle => return,
        }
    };
    let value = (!selected.model.variant.is_empty()).then(|| -> Box<str> { selected.model.variant.as_str().into() });
    let intent = feed_claim(
        host,
        ActionClaimEvent::VariantObserved {
            half: Slot::Primary,
            session: session.to_owned().into(),
            model: Some(PairIdentity::of(&selected.model)),
            value,
        },
    );
    if intent {
        let applied = host.pickers().displayed_pair(&selected.model);
        feed_exchange(host, ExchangeEvent::PairRefined { attempt, applied });
    } else {
        feed_exchange(host, ExchangeEvent::SlotChanged);
    }
}

/// Issue the fallback owner's config write for `target`, carrying the optimistic
/// override until settlement. `attempt` is the exchange attempt (0 for a direct pick).
fn issue_fallback_write(
    host: &mut dyn ops::HostOps,
    session: &str,
    attempt: u64,
    target: Option<ModelRef>,
) -> bool {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let operation = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let pending = &mut host.pickers_mut().catalog.pair.pending;
    pending.push_back(crate::pair::PendingFallbackWrite {
        operation, attempt, session: session.into(), target: target.clone(),
    });
    if pending.len() == 1 && !host.picker_write_fallback(operation, target.clone()) {
        host.pickers_mut().catalog.pair.pending.pop_front();
        return false;
    }
    if let Some(model) = &target {
        let named = !model.variant.is_empty();
        feed_claim(
            host,
            ActionClaimEvent::ModelWritten {
                half: Slot::Fallback,
                session: session.to_owned().into(),
                model: PairIdentity::of(model),
                value: named.then(|| model.variant.as_str().into()),
                named,
            },
        );
    }
    true
}

/// The exchange itself: claim first (so a second press cannot start a second exchange),
/// write the primary through the ordinary commit, write the fallback through the config
/// owner, then record the pair as written.
#[allow(clippy::too_many_arguments)]
fn exchange_ops(
    host: &mut dyn ops::HostOps,
    mut selected: Selection,
    session: &str,
    draft: bool,
    half: Slot,
    variant: Option<String>,
) -> bool {
    let (restore, visible, mut swapped) = {
        let pk = host.pickers();
        let primary_entry = displayed_entry(&selected.model.clone());
        let fallback_entry = match pk.fallback_displayed() {
            ConfigFallback::Model(model) if pk.is_model_available(&model) && pk.is_model_available(&selected.model) =>
                Some(PairEntry::of(&model)),
            _ => return true,
        };
        // Each model's own offered variants, so the swap keeps a named variant exactly
        // when the model carrying it into its new slot offers it (F0 swapModelPair).
        let primary_variants: Vec<String> = variants_of(host, &primary_entry.model);
        let fallback_variants: Vec<String> = fallback_entry
            .as_ref()
            .map_or_else(Vec::new, |e| variants_of(host, &e.model));
        let p_refs: Vec<&str> = primary_variants.iter().map(String::as_str).collect();
        let f_refs: Vec<&str> = fallback_variants.iter().map(String::as_str).collect();
        let Some(swapped) = swap_model_pair(
            Some(&primary_entry),
            fallback_entry.as_ref(),
            &p_refs,
            &f_refs,
        ) else {
            return true;
        };
        let visible = SlotVisibility {
            primary: visible_of(host, &selected.model.clone()),
            fallback: fallback_entry.as_ref().is_some_and(|e| {
                let m = ModelRef {
                    id: e.model.model.to_string(),
                    provider: e.model.provider.to_string(),
                    variant: String::new(),
                };
                visible_of(host, &m)
            }),
        };
        (
            ExchangePair { primary: Some(primary_entry), fallback: fallback_entry },
            visible,
            swapped,
        )
    };
    if let Some(named) = variant {
        let target = match half { Slot::Primary => &mut swapped.primary, Slot::Fallback => &mut swapped.fallback };
        if let Some(entry) = target { entry.variant = (!named.is_empty()).then(|| named.into()); }
    }
    let attempt = {
        let pk = host.pickers_mut();
        pk.catalog.pair.next_attempt += 1;
        pk.catalog.pair.next_attempt
    };
    feed_exchange(
        host,
        ExchangeEvent::Claimed { attempt, half, restore: restore.clone(), visible },
    );
    // An empty carried variant is an explicit model-only choice.
    if let Some(primary) = &swapped.primary {
        selected.model.id = primary.model.model.to_string();
        selected.model.provider = primary.model.provider.to_string();
        selected.model.variant = primary.variant.as_deref().unwrap_or_default().to_owned();
        selected.effort = Effort::Chosen;
    }
    let _ = draft;
    host.pickers_mut().catalog.pair.exchange_commit = true;
    host.commit_selection(selected.clone(), Kind::Model);
    host.pickers_mut().catalog.pair.exchange_commit = false;
    feed_claim(
        host,
        ActionClaimEvent::ModelWritten {
            half: Slot::Primary,
            session: session.to_owned().into(),
            model: PairIdentity::of(&selected.model),
            value: swapped.primary.as_ref().and_then(|e| e.variant.clone()),
            named: swapped.primary.as_ref().is_some_and(|e| e.variant.is_some()),
        },
    );
    // Fallback half: optimistic override plus the classified config write.
    let target = swapped.fallback.as_ref().map(|entry| ModelRef {
        id: entry.model.model.to_string(),
        provider: entry.model.provider.to_string(),
        variant: entry.variant.as_deref().unwrap_or("").to_owned(),
    });
    if !issue_fallback_write(host, session, attempt, target) {
        feed_exchange(host, ExchangeEvent::SlotChanged);
        return true;
    }
    feed_exchange(host, ExchangeEvent::PairWritten { attempt, applied: swapped });
    true
}

fn apply_model(host: &mut dyn ops::HostOps, key: &str) -> bool {
    let mut selected = host.selection();
    let session = host.picker_scope();
    let draft = host.picker_draft();
    if !draft {
        selected.effort = Effort::Chosen;
    }
    let Some((id, provider, std_key)) = resolve_clicked(host, key) else { return false };
    let clicked = identity_of(&id, &provider);
    let primary_id = PairIdentity::of(&selected.model);
    let (fallback_id, enabled, supported) = {
        let pk = host.pickers();
        let displayed = pk.fallback_displayed();
        (
            match &displayed {
                ConfigFallback::Model(model) => Some(PairIdentity::of(model)),
                _ => None,
            },
            displayed != ConfigFallback::Disabled,
            host.picker_fallback_supported(),
        )
    };
    if supported && promotes_pair(Some(&primary_id), fallback_id.as_ref(), Slot::Primary, &clicked) {
        if !admits_exchange(Some(&primary_id), fallback_id.as_ref(), Slot::Primary, true, &clicked, enabled) {
            // A refused promotion writes nothing at all.
            return true;
        }
        let variant = host.pickers().staged.get(key).cloned();
        return exchange_ops(host, selected, &session, draft, Slot::Primary, variant);
    }
    supersede_exchange(host);
    let same = {
        let pk = host.pickers();
        pk.standard_key(&selected.model.key()) == std_key
    };
    selected.model.id = id.clone();
    selected.model.provider = provider.clone();
    host.pickers_mut().prefs.picked(&std_key);
    let staged = host.pickers().staged.get(key).cloned();
    let mut named_variant: Option<Box<str>> = None;
    match staged {
        Some(staged) => {
            host.pickers_mut().prefs.set_variant(&std_key, &staged);
            selected.model.variant = staged.clone();
            selected.effort = Effort::Chosen;
            named_variant = Some(staged.into());
        }
        None if same => {}
        None => {
            selected.model.variant.clear();
            selected.effort = Effort::Chosen;
        }
    }
    host.commit_selection(selected, Kind::Model);
    let named = named_variant.is_some();
    feed_claim(
        host,
        ActionClaimEvent::ModelWritten {
            half: Slot::Primary,
            session: session.clone().into(),
            model: clicked,
            value: named_variant,
            named,
        },
    );
    true
}


fn apply_fallback(host: &mut dyn ops::HostOps, key: &str) -> bool {
    if !host.picker_fallback_supported() {
        return false;
    }
    let selected = host.selection();
    let session = host.picker_scope();
    let draft = host.picker_draft();
    if key == "none" {
        if host.pickers().fallback_displayed() == ConfigFallback::Disabled { return true }
        // The dedicated off control: a direct fallback-slot write, never an exchange.
        supersede_exchange(host);
        return issue_fallback_write(host, &session, 0, None);
    }
    if let ConfigFallback::Model(saved) = host.pickers().fallback_displayed()
        && crate::model_key_eq(&saved, key)
        && host.pickers().staged.get(key).is_none_or(|v| crate::normalized_variant(v) == crate::normalized_variant(&saved.variant))
    {
        return true;
    }
    let Some((id, provider, _std_key)) = resolve_clicked(host, key) else { return false };
    let clicked = identity_of(&id, &provider);
    let primary_id = PairIdentity::of(&selected.model);
    let (fallback_id, enabled) = {
        let pk = host.pickers();
        let displayed = pk.fallback_displayed();
        (
            match &displayed {
                ConfigFallback::Model(model) => Some(PairIdentity::of(model)),
                _ => None,
            },
            displayed != ConfigFallback::Disabled,
        )
    };
    if promotes_pair(Some(&primary_id), fallback_id.as_ref(), Slot::Fallback, &clicked) {
        if !admits_exchange(Some(&primary_id), fallback_id.as_ref(), Slot::Fallback, true, &clicked, enabled) {
            return true;
        }
        let variant = host.pickers().staged.get(key).cloned();
        return exchange_ops(host, selected, &session, draft, Slot::Fallback, variant);
    }
    supersede_exchange(host);
    let variant = host
        .pickers()
        .staged
        .get(key)
        .cloned()
        .filter(|v| !v.is_empty())
        .unwrap_or_default();
    let target = ModelRef { id, provider, variant };
    issue_fallback_write(host, &session, 0, Some(target))
}

/// Server jobs return through the checked-out server's mailbox. Only its
/// matching head may settle, including when a catalog was retired and rebuilt.
pub(super) fn complete_fallback_write(
    host: &mut dyn ops::HostOps,
    operation: u64,
    result: Result<ConfigFallback, ConfigWriteError>,
    readback: Option<ConfigFallback>,
) {
    let Some(write) = host.pickers().catalog.pair.pending.front().cloned() else { return };
    if write.operation != operation { return }
    let current = host.picker_scope() == &*write.session;
    let selected = host.selection();
    let pk = host.pickers();
    let exact = current && pk.catalog.pair.pending.len() == 1
        && crate::pair::exchange_holds_attempt(&pk.catalog.pair.phase, write.attempt)
        && crate::pair::exchange_wrote_exactly(&pk.catalog.pair.phase, &pk.displayed_pair(&selected.model));
    // With back-to-back exchanges the displaced fallback may have been
    // optimistic itself. Never restore a primary against a different owner value.
    let confirmed_restore = match &pk.catalog.pair.phase {
        ExchangePhase::Exchanging(held) => match readback.as_ref().unwrap_or(&pk.catalog.fallback) {
            ConfigFallback::Model(model) => held.restore.fallback.as_ref() == Some(&PairEntry::of(model)),
            _ => false,
        },
        ExchangePhase::Idle => false,
    };
    let cat = &mut *host.pickers_mut().catalog;
    cat.pair.pending.pop_front();
    let next = cat.pair.pending.front().cloned();
    // Never cache a new value under the previous document's content ID.
    cat.cache.active_config = 0;
    if current {
        if let Some(value) = result.as_ref().ok().cloned().or(readback) {
            cat.fallback = value;
        } else if result.as_ref().is_err_and(|e| e.outcome() != ConfigOutcome::Precommit) {
            // No read proved what is on disk. Keep showing the last intent until
            // the owner's refresh lands. Never write compensation on this basis.
            cat.fallback = write.target.map_or(ConfigFallback::Disabled, ConfigFallback::Model);
        }
    }
    // A queued fallback supersedes this notification. Primary changes alone do not.
    if let Err(error) = result && next.is_none() {
        let outcome = error.outcome();
        if exact && confirmed_restore {
            let visible = match &host.pickers().catalog.pair.phase {
                ExchangePhase::Exchanging(held) => held.visible.primary,
                ExchangePhase::Idle => true,
            };
            let effects = feed_exchange(host, ExchangeEvent::WriteRejected {
                side: Slot::Fallback, attempt: write.attempt, outcome,
            });
            run_effects(host, effects, visible, &error.to_string());
        } else {
            host.picker_pair_report(outcome, &error.to_string());
        }
    }
    if let Some(next) = next {
        if host.picker_write_fallback(next.operation, next.target) { return }
        host.pickers_mut().catalog.pair.pending.clear();
    }
    feed_exchange(host, ExchangeEvent::SlotChanged);
    host.picker_refresh_fallback();
}
