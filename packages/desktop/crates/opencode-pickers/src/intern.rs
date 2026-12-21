//! String tightening and model-group interning shared by the picker catalog builders.

use std::collections::HashMap;
use std::hash::BuildHasher;

use rustc_hash::FxHashMap;

use opencode_kit::model::Model;

pub(crate) fn tight_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    out.push_str(s);
    out
}

pub(crate) fn intern_group<S: BuildHasher>(
    cache: &mut HashMap<String, opencode_kit::model::ModelGroupName, S>,
    label: &str,
) -> opencode_kit::model::ModelGroupName {
    if let Some(shared) = cache.get(label) {
        return shared.clone();
    }
    let shared = opencode_kit::model::ModelGroupName::new(label);
    cache.insert(label.to_owned(), shared.clone());
    shared
}

pub(crate) fn intern_model_groups(models: &mut [Model], names: &HashMap<String, String>) {
    let mut cache: FxHashMap<String, opencode_kit::model::ModelGroupName> =
        FxHashMap::with_capacity_and_hasher(names.len().max(8), Default::default());
    for m in models {
        let label = names.get(m.provider()).map_or(m.provider(), String::as_str);
        m.group = intern_group(&mut cache, label);
    }
}
