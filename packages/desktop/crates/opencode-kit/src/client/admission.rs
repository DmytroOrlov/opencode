/// One managed admission generation: a shared retirement flag minted per accepted
/// sidecar publication. Retiring it permanently stops every server minted from it;
/// a later accepted generation mints a fresh epoch, so recovery never reactivates them.
#[derive(Debug, Default)]
pub struct AdmissionEpoch {
    retired: std::sync::atomic::AtomicBool,
}

impl AdmissionEpoch {
    pub fn new() -> Self { Self::default() }
    /// Permanently retire this generation (denied or superseded). Idempotent.
    pub fn retire(&self) { self.retired.store(true, std::sync::atomic::Ordering::Release); }
    pub fn is_retired(&self) -> bool { self.retired.load(std::sync::atomic::Ordering::Acquire) }
}

impl super::Server {
    /// Check again after blocking work, including failed reads. A revoked grant
    /// takes priority over a generic transport error or a buffered success.
    pub(super) fn check_admission(&self, method: &'static str, path: &str) -> Result<(), crate::wire_error::WireError> {
        if self.admission_retired() {
            return Err(crate::wire_error::WireError::new(method, path, crate::wire_error::WireKind::AuthorityRetired));
        }
        Ok(())
    }

    /// Special-purpose pools (wake, RPC) have their own timeouts and reuse
    /// policy but must carry the same epoch all the way to the transport.
    #[cfg(not(target_arch = "wasm32"))]
    pub(super) fn native_agent(&self, config: ureq::config::Config, connector: net_trust::AgentConnector) -> ureq::Agent {
        let epoch = self.admission_epoch();
        net_trust::guarded::guarded_agent(config, connector, move || !epoch.as_ref().is_some_and(|e| e.is_retired()))
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod socket;
#[cfg(not(target_arch = "wasm32"))]
pub use socket::{AttachmentStream, Socket, tcp_ref};
#[cfg(not(target_arch = "wasm32"))]
pub(crate) use socket::attachment;
