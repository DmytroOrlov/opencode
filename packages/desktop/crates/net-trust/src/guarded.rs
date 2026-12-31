//! Check the grant after connection setup and on every pooled or retried write.
use std::sync::Arc;
use ureq::unversioned::transport::{Buffers, ConnectionDetails, Connector, NextTimeout, Transport};

type Grant = Arc<dyn Fn() -> bool + Send + Sync>;

pub fn guarded_agent(config: ureq::config::Config, connector: crate::AgentConnector, grant: impl Fn() -> bool + Send + Sync + 'static) -> ureq::Agent {
    guarded_agent_with_resolver(config, connector, crate::resolver::DualStackResolver::default(), grant)
}

pub fn guarded_agent_with_resolver(
    config: ureq::config::Config,
    connector: crate::AgentConnector,
    resolver: impl ureq::unversioned::resolver::Resolver + 'static,
    grant: impl Fn() -> bool + Send + Sync + 'static,
) -> ureq::Agent {
    ureq::Agent::with_parts(config, Guarded(connector, Arc::new(grant)), resolver)
}

struct Guarded<T>(T, Grant);

impl<T> std::fmt::Debug for Guarded<T> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Guarded")
    }
}

impl<T> Guarded<T> {
    fn check(&self) -> Result<(), ureq::Error> {
        if (self.1)() { Ok(()) } else { Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied).into()) }
    }
}

impl Connector<()> for Guarded<crate::AgentConnector> {
    type Out = Guarded<Box<dyn Transport>>;
    fn connect(&self, details: &ConnectionDetails, chained: Option<()>) -> Result<Option<Self::Out>, ureq::Error> {
        self.check()?;
        Ok(self.0.connect(details, chained)?.map(|t| Guarded(t, self.1.clone())))
    }
}

impl Transport for Guarded<Box<dyn Transport>> {
    fn buffers(&mut self) -> &mut dyn Buffers { self.0.buffers() }
    fn transmit_output(&mut self, amount: usize, timeout: NextTimeout) -> Result<(), ureq::Error> {
        self.check()?;
        self.0.transmit_output(amount, timeout)
    }
    fn await_input(&mut self, timeout: NextTimeout) -> Result<bool, ureq::Error> {
        self.check()?;
        let read = self.0.await_input(timeout)?;
        self.check()?;
        Ok(read)
    }
    fn is_open(&mut self) -> bool { (self.1)() && self.0.is_open() }
    fn is_tls(&self) -> bool { self.0.is_tls() }
}
