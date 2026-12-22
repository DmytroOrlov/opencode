//! Shared pair controls for the ordinary and docked composer.

use super::{agent_icon, model_trigger, model_trigger_badge, speed_trigger, trigger_button, wrap};
use crate::{Kind, PickerHost, presets};
use opencode_kit::model::{ModelRef, capitalize, effort_label, is_default_effort};
use opencode_ui::palette::Pal;
use rune::El;

/// The docked toolbar uses the same slot order with a compact agent button.
pub fn triggers<S: PickerHost>(s: &S, p: &Pal) -> Vec<El> {
    let selected = s.selection();
    let mut out = Vec::new();
    if s.picker_show_agent() {
        out.push(agent_icon(s, p, &capitalize(&selected.agent)));
    }
    out.extend(pair_triggers(s, p, &selected.model, true));
    out
}

/// Keep each slot's variant adjacent to its model, even in the touch toolbar.
pub fn pair_triggers<S: PickerHost>(s: &S, p: &Pal, model: &ModelRef, compact: bool) -> Vec<El> {
    let control = |kind: Kind, label: &str| {
        let open = s.pickers().open() == Some(kind);
        let face = trigger_button(p, kind, label, p.muted, false, open).px(if compact { 3.0 } else { 6.0 });
        wrap(s, p, kind, label, face).shrink().min_w(if compact { 22.0 } else { 32.0 })
    };
    let variant = |kind, value: &str| {
        let label = if is_default_effort(value) {
            opencode_i18n::t!("common.default").to_owned()
        } else { effort_label(value) };
        control(kind, &label)
    };
    let pk = s.pickers();
    let mut out = Vec::new();
    if s.picker_model_presets() {
        out.push(presets::view::trigger(s, p, !compact).shrink().min_w(0.0));
    } else {
        let name = pk.model_name(model);
        if compact {
            out.push(control(Kind::Model, &name));
        } else {
            let badge = model_trigger_badge(s, &model.key());
            out.push(model_trigger(s, p, model, presets::view::composer_provider(pk, model), &name,
                badge.as_ref().map(|(l, d)| (l.as_str(), *d)), false).shrink().min_w(32.0));
        }
    }
    if s.has_effort() { out.push(variant(Kind::Effort, &model.variant)); }
    if s.picker_fallback_supported() {
        let fallback = pk.fallback_displayed();
        let mut button = control(Kind::Fallback, &pk.fallback_label(model));
        if let opencode_kit::client::ConfigFallback::Model(other) = &fallback
            && other.id == model.id && other.provider == model.provider
        {
            button = button.description(opencode_i18n::t!("ui.sessionTurn.status.fallback.inactiveDescription"));
        }
        out.push(button);
        if let opencode_kit::client::ConfigFallback::Model(other) = fallback
            && pk.is_model_available(&other)
            && pk.catalog.models.find_ref(&other.provider, &other.id).is_some_and(|m| !m.variants.is_empty())
        {
            out.push(variant(Kind::FallbackEffort, &other.variant));
        }
    }
    if !s.picker_model_presets() {
        if let Some(sp) = speed_trigger(s, p, !compact) { out.push(sp); }
    }
    out
}
