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

