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

use super::Server;

impl Server {
    /// A managed slot exists before acquisition, but cannot issue requests.
    pub fn pending_admission(self) -> Self {
        let epoch = std::sync::Arc::new(AdmissionEpoch::new());
        epoch.retire();
        self.with_admission(epoch)
    }

    /// Bind this client and its connection pool to one admission.
    pub fn with_admission(mut self, epoch: std::sync::Arc<AdmissionEpoch>) -> Self {
        self.agent = Default::default();
        self.transport = Default::default();
        self.admission = Some(epoch);
        self
    }

    /// The managed admission epoch this client was minted under, if any (attach loops
    /// that outlive their minting request carry it to their per-frame send guard).
    pub fn admission_epoch(&self) -> Option<std::sync::Arc<AdmissionEpoch>> { self.admission.clone() }

    pub fn admission_retired(&self) -> bool {
        self.admission.as_ref().is_some_and(|epoch| epoch.is_retired())
    }

}
