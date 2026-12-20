//! Compaction messages: the server summarises the conversation, and the summary replaces the
//! history before it in later requests. Parsed from `type: "compaction"` messages and kept
//! current by `session.compaction.*` events, as OpenCode's message updater does.

use serde_json::Value;

use super::{Message, Tokens, i, s};

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum CompactionStatus {
    #[default]
    Running,
    Completed,
    Failed,
}

/// Only a durable legacy row or an exact published pair can reset usage.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub enum Checkpoint {
    #[default]
    Unproven,
    Legacy,
    Candidate,
    Pending(Box<str>),
    Published(Box<str>),
}

impl Checkpoint {
    pub(super) fn project(id: &str, m: &Value) -> Self {
        if m["metadata"]["checkpointEvidence"] == "legacy-replay-unproven" {
            return Self::Unproven;
        }
        if ["candidateID", "summaryID", "published"].iter().all(|key| m.get(*key).is_none()) {
            return Self::Legacy;
        }
        if id.is_empty() || m["candidateID"] != id { return Self::Unproven; }
        // Started carries only candidateID. The running row returned on reload
        // also carries published=false, before a summary identity exists.
        if m.get("summaryID").is_none()
            && (m.get("published").is_none() || m["published"] == false)
        {
            return Self::Candidate;
        }
        let Some(summary) = m["summaryID"].as_str().filter(|s| !s.is_empty() && *s != id) else {
            return Self::Unproven;
        };
        match m["published"].as_bool() {
            Some(true) => Self::Published(summary.into()),
            Some(false) => Self::Pending(summary.into()),
            None => Self::Unproven,
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Compaction {
    pub id: String,
    pub checkpoint: Checkpoint,
    pub status: CompactionStatus,
    /// Asked for by a person (`/compact`) rather than started automatically.
    pub manual: bool,
    pub summary: String,
    /// Usage of the compaction request itself, once it ends.
    pub tokens: Option<Tokens>,
    /// The provider compacted it (`native.messages`) instead of a summary.
    pub native: bool,
    /// The failure's `type` and `message`.
    pub error: Option<Box<(String, String)>>,
    pub created: i64,
}

impl Compaction {
    pub fn authoritative(&self) -> bool {
        self.status == CompactionStatus::Completed
            && matches!(self.checkpoint, Checkpoint::Legacy | Checkpoint::Published(_))
    }

    pub(super) fn would_rewind(&self, new: &Self) -> bool {
        if self.status != CompactionStatus::Running && new.status == CompactionStatus::Running { return true; }
        match (&self.checkpoint, &new.checkpoint) {
            (Checkpoint::Published(a), Checkpoint::Published(b)) => a != b,
            (Checkpoint::Published(_), _) => true,
            (Checkpoint::Candidate | Checkpoint::Pending(_), Checkpoint::Legacy) => true,
            _ => false,
        }
    }

    pub(super) fn parse(m: &Value) -> Compaction {
        Compaction {
            checkpoint: Checkpoint::project(m["id"].as_str().unwrap_or_default(), m),
            id: s(&m["id"]),
            status: match m["status"].as_str() {
                Some("completed") => CompactionStatus::Completed,
                Some("failed") => CompactionStatus::Failed,
                _ => CompactionStatus::Running,
            },
            manual: m["reason"] == "manual",
            summary: s(&m["summary"]),
            tokens: m["tokens"].is_object().then(|| Tokens::parse(&m["tokens"])),
            native: !m["native"]["messages"].is_null(),
            error: m["error"].is_object().then(|| Box::new((s(&m["error"]["type"]), s(&m["error"]["message"])))),
            created: i(&m["time"]["created"]),
        }
    }

    /// Ends it as a `session.compaction.ended` or `.failed` payload says.
    fn end(&mut self, ty: &str, d: &Value) {
        // A marker-free live event cannot prove legacy history. Wait for the stored row.
        if self.checkpoint == Checkpoint::Legacy { self.checkpoint = Checkpoint::Unproven; }
        self.manual = d["reason"] == "manual";
        self.tokens = d["tokens"].is_object().then(|| Tokens::parse(&d["tokens"]));
        if ty == "session.compaction.failed" {
            self.status = CompactionStatus::Failed;
            self.error = Some(Box::new((s(&d["error"]["type"]), s(&d["error"]["message"]))));
            super::shrink_string_slack(&mut self.summary);
        } else {
            self.status = CompactionStatus::Completed;
            self.summary = s(&d["text"]);
            self.native = !d["native"]["messages"].is_null();
        }
    }
}

/// Applies one `session.compaction.*` event; returns whether anything changed. A start appends a
/// running compaction, a delta streams its summary, and an end or failure settles the running one
/// (or appends a settled one when none is running).
pub(super) fn apply(messages: &mut Vec<Message>, ty: &str, d: &Value, now: i64) -> bool {
    let candidate = d["candidateID"].as_str().filter(|id| !id.is_empty());
    if d.get("candidateID").is_some() && candidate.is_none() { return false; }
    if ty == "session.compaction.delta" {
        let Some(Message::Compaction(c)) = messages.iter_mut().rev().find(|m| matches!(m, Message::Compaction(_))) else { return false };
        if c.status != CompactionStatus::Running { return false; }
        c.summary.push_str(d["text"].as_str().unwrap_or(""));
        return true;
    }
    if ty != "session.compaction.started" {
        if let Some(id) = candidate {
            let Some(Message::Compaction(c)) = messages.iter_mut().find(|m| m.id() == id) else { return false };
            if ty == "session.compaction.published" {
                let Checkpoint::Pending(summary) = &c.checkpoint else { return false };
                if c.status != CompactionStatus::Completed || d["summaryID"] != summary.as_ref() { return false; }
                c.checkpoint = Checkpoint::Published(summary.clone());
                return true;
            }
            if c.status != CompactionStatus::Running || c.checkpoint != Checkpoint::Candidate { return false; }
            if ty == "session.compaction.ended" {
                let Some(summary) = d["summaryID"].as_str().filter(|s| !s.is_empty() && *s != id) else { return false };
                if !d["checkpointMetadata"].is_object()
                    || d["checkpointMetadata"]["checkpointEvidence"] == "legacy-replay-unproven" { return false; }
                c.checkpoint = Checkpoint::Pending(summary.into());
            }
            c.end(ty, d);
            return true;
        }
        if ty == "session.compaction.published" || d.get("summaryID").is_some() { return false; }
        if let Some(Message::Compaction(c)) = messages.iter_mut().rev().find(|m| {
            matches!(m, Message::Compaction(c) if c.status == CompactionStatus::Running && c.checkpoint == Checkpoint::Legacy)
        }) {
            c.end(ty, d);
            return true;
        }
        if settled_already(messages, ty, d) { return false; }
    }
    let id = candidate.or_else(|| d["inputID"].as_str()).map_or_else(|| event_message_id(d, now), str::to_owned);
    if messages.iter().any(|m| m.id() == id) {
        return false;
    }
    let checkpoint = Checkpoint::project(&id, d);
    let mut c = Compaction { id, checkpoint, manual: d["reason"] == "manual", created: now, ..Default::default() };
    if ty != "session.compaction.started" {
        c.end(ty, d);
    }
    messages.push(Message::Compaction(c));
    true
}

/// Whether the last compaction already ended as this end or failure says: a read of the latest
/// page landed before the event, holding it settled under its start's id. Without this the end
/// adds the same compaction again under its own id.
fn settled_already(messages: &[Message], ty: &str, d: &Value) -> bool {
    let Some(last) = messages.iter().rev().find_map(|m| if let Message::Compaction(c) = m { Some(c) } else { None }) else { return false };
    let mut ended = Compaction::default();
    ended.end(ty, d);
    (last.status, &last.summary, last.native, &last.error, &last.tokens) == (ended.status, &ended.summary, ended.native, &ended.error, &ended.tokens)
}

/// The id the server gives a message an event created: the event's id (`eventID`, which the
/// client stamps on) with `msg_` for `evt_`.
fn event_message_id(d: &Value, now: i64) -> String {
    d["eventID"].as_str().map_or_else(|| format!("msg_compaction_{now}"), |e| format!("msg_{}", e.strip_prefix("evt_").unwrap_or(e)))
}
