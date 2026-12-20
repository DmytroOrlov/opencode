//! Server configuration-document writes with honest outcome classification
//! (`PATCH /api/experimental/config`, fork contract model-pair substrate).
//!
//! The server answers 500 for both an ordinary precommit rejection and a failure that
//! happened *after* a durable commit; only the second carries a `code`
//! (`CONFIG_COMMITTED_BUT_UNPUBLISHED` / `CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE`),
//! read off the error body, never the status or message. So a failed write is one of
//! exactly three things (the former web `config-outcome.ts` classification):
//!
//! - `Precommit`: positively refused before any commit — the wire carries this only as a
//!   typed declared response (invalid request / unauthorized / forbidden / location not
//!   found, i.e. a 400/401/403/404 status refusal). The only outcome that justifies an
//!   immediate owner-local rollback.
//! - `Committed`: a durable commit is attributed to this request (committed code on the
//!   error), or the PATCH answered and only the confirming re-read failed. The pre-write
//!   value is not the authority; reconcile from the source.
//! - `Ambiguous`: anything else — an uncoded 500, a transport failure, a timeout, a
//!   cancellation. Nothing is known about disk state; reconcile, never assert rollback.

use serde_json::{Value, json};

use crate::integration::location_query;
use crate::model::ModelRef;
use crate::wire_error::WireError;

use super::Server;

/// The effective `fallback` selection across a location's config documents, lowest to
/// highest priority: the last document that names the field wins, and an explicit `null`
/// in a higher document disables fallback outright.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum ConfigFallback {
    /// No valid config projection is available yet.
    #[default]
    Unset,
    /// A document sets `fallback: null`: fallback is disabled.
    Disabled,
    /// The recovery model a retryable provider failure falls back to.
    Model(ModelRef),
}

impl ConfigFallback {
    /// Core's recovery default applies only after reading a valid document list.
    pub fn inherited() -> Self {
        Self::Model(ModelRef {
            provider: "mlx".into(),
            id: "qwen3.8-27b".into(),
            variant: "xhigh".into(),
        })
    }
}

/// Parse one wire selection (`ConfigModel.Selection`): the short `provider/model#variant`
/// string or the explicit `{providerID, model, variant?}` object. `None` when malformed.
fn parse_selection(value: &Value) -> Option<ModelRef> {
    if let Some(short) = value.as_str() {
        let (head, variant) = match short.split_once('#') {
            Some((head, variant)) if !variant.is_empty() => (head, variant),
            Some(_) => return None,
            None => (short, ""),
        };
        let (provider, model) = head.split_once('/')?;
        if provider.is_empty() || model.is_empty() {
            return None;
        }
        return Some(ModelRef { id: model.to_owned(), provider: provider.to_owned(), variant: variant.to_owned() });
    }
    let object = value.as_object()?;
    let provider = object.get("providerID")?.as_str()?;
    let model = object.get("model")?.as_str()?;
    if provider.is_empty() || model.is_empty() {
        return None;
    }
    Some(ModelRef {
        id: model.to_owned(),
        provider: provider.to_owned(),
        variant: object.get("variant").and_then(Value::as_str).unwrap_or("").to_owned(),
    })
}

/// The effective `fallback` across `GET /api/config` entries (documents in ascending
/// priority; directory entries carry no document and never name fields).
pub fn effective_config_fallback(entries: &[Value]) -> ConfigFallback {
    let mut effective = ConfigFallback::inherited();
    for entry in entries {
        if entry["type"].as_str() != Some("document") {
            continue;
        }
        let Some(info) = entry["info"].as_object() else { continue };
        let Some(fallback) = info.get("fallback") else { continue };
        effective = if fallback.is_null() {
            ConfigFallback::Disabled
        } else {
            parse_selection(fallback).map_or(ConfigFallback::Unset, ConfigFallback::Model)
        };
    }
    effective
}

/// What one config-write failure actually says about the document on disk.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ConfigOutcome {
    /// Positively refused before any commit; the only rollback-justifying outcome.
    Precommit,
    /// A durable commit is attributed to this request, or confirmation is the only gap.
    Committed,
    /// Nothing is known about disk state; reconcile from the source instead.
    Ambiguous,
}

/// The committed-state codes the server attaches when a durable commit is attributed to
/// the request (protocol `ConfigUpdateFailure.code`).
const COMMITTED_CODES: [&str; 2] = ["CONFIG_COMMITTED_BUT_UNPUBLISHED", "CONFIG_COMMITTED_WITH_POSTPUBLICATION_FAILURE"];

/// Classify one failed config PATCH by its wire outcome (see module docs). Text-round-
/// tripped errors carry no `code`, so a committed 500 read back from text classifies
/// `Ambiguous` — the safe direction: it forces reconciliation, never a false rollback.
pub fn classify_config_failure(error: &WireError) -> ConfigOutcome {
    let crate::wire_error::WireKind::Status { status, tag: Some(tag), .. } = &error.kind else {
        return ConfigOutcome::Ambiguous;
    };
    match (*status, tag.as_str()) {
        (500, "UnknownError") if error.code().is_some_and(|code| COMMITTED_CODES.contains(&code)) => ConfigOutcome::Committed,
        (400, "InvalidRequestError") | (401, "UnauthorizedError") | (403, "ForbiddenError")
        | (404, "LocationNotFoundError") => ConfigOutcome::Precommit,
        _ => ConfigOutcome::Ambiguous,
    }
}

/// A failed [`Server::update_config_fallback`], keeping the outcome distinct from the
/// transport error that carried it.
#[derive(Debug)]
pub enum ConfigWriteError {
    /// Refused before any commit: an owner-local rollback is justified.
    Precommit(WireError),
    /// The write committed (its error carries a committed code); reconcile from source.
    Committed(WireError),
    /// The PATCH answered but the confirming re-read failed: the write landed, only the
    /// confirmation is unknown. Nothing may be written back on top of it.
    Unconfirmed(WireError),
    /// Nothing is known about disk state; reconcile from the source.
    Ambiguous(WireError),
}

impl ConfigWriteError {
    pub fn outcome(&self) -> ConfigOutcome {
        match self {
            ConfigWriteError::Precommit(_) => ConfigOutcome::Precommit,
            ConfigWriteError::Committed(_) | ConfigWriteError::Unconfirmed(_) => ConfigOutcome::Committed,
            ConfigWriteError::Ambiguous(_) => ConfigOutcome::Ambiguous,
        }
    }

    pub fn error(&self) -> &WireError {
        match self {
            ConfigWriteError::Precommit(error)
            | ConfigWriteError::Committed(error)
            | ConfigWriteError::Unconfirmed(error)
            | ConfigWriteError::Ambiguous(error) => error,
        }
    }
}

impl std::fmt::Display for ConfigWriteError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.error())
    }
}

impl std::error::Error for ConfigWriteError {}

impl From<WireError> for ConfigWriteError {
    fn from(error: WireError) -> Self {
        match classify_config_failure(&error) {
            ConfigOutcome::Precommit => ConfigWriteError::Precommit(error),
            ConfigOutcome::Committed => ConfigWriteError::Committed(error),
            ConfigOutcome::Ambiguous => ConfigWriteError::Ambiguous(error),
        }
    }
}

impl Server {
    /// The effective config `fallback` for `dir`'s location (`GET /api/config` entries,
    /// lowest to highest priority).
    pub async fn config_fallback(&self, dir: Option<&str>) -> Result<ConfigFallback, WireError> {
        let path = format!("/api/config{}", location_query(dir));
        let entries = self.get(&path).await?;
        let Some(entries) = entries.as_array() else {
            return Err(WireError::new("GET", &path, crate::wire_error::WireKind::Shape("config entries without an array".to_owned())));
        };
        Ok(effective_config_fallback(entries))
    }

    /// Patch the global config document's `fallback` (`PATCH /api/experimental/config`:
    /// `Some(model)` sets it, `None` writes `fallback: null` to disable), then await a
    /// confirming re-read before resolving — a landed write whose confirmation was never
    /// seen resolves as [`ConfigWriteError::Unconfirmed`], never as success or rollback.
    pub async fn update_config_fallback(
        &self,
        dir: Option<&str>,
        fallback: Option<&ModelRef>,
    ) -> Result<ConfigFallback, ConfigWriteError> {
        let value = match fallback {
            Some(model) => {
                let mut object = json!({ "providerID": model.provider, "model": model.id });
                if !model.variant.is_empty() {
                    object["variant"] = json!(model.variant);
                }
                Value::Object(object.as_object().cloned().unwrap_or_default())
            }
            None => Value::Null,
        };
        self.write("PATCH", "/api/experimental/config", Some(json!({ "fallback": value })))
            .await
            .map_err(ConfigWriteError::from)?;
        self.config_fallback(dir)
            .await
            .map_err(ConfigWriteError::Unconfirmed)
    }
}
