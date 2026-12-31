//! Native PTY, browser tunnel and client MCP share the same grant beneath TLS.
use std::net::TcpStream;
use std::sync::Arc;
use tungstenite::stream::MaybeTlsStream;

pub type Socket = tungstenite::WebSocket<MaybeTlsStream<AttachmentStream>>;

pub(crate) fn attachment(ws: &Socket) -> &AttachmentStream {
    match ws.get_ref() {
        MaybeTlsStream::Plain(stream) => stream,
        MaybeTlsStream::Rustls(tls) => tls.get_ref(),
        _ => unreachable!("tungstenite connects plain or rustls streams"),
    }
}

/// The poller and timeout setup need the native source. All I/O uses the wrapper.
pub fn tcp_ref(ws: &Socket) -> &TcpStream {
    &attachment(ws).tcp
}

// Cover the upgrade after TLS negotiation, partial frames, buffered retries and
// automatic pong/close writes that do not pass through the worker's send arm.
#[derive(Debug)]
pub struct AttachmentStream {
    tcp: TcpStream,
    epoch: Option<Arc<super::AdmissionEpoch>>,
}

impl AttachmentStream {
    pub fn new(tcp: TcpStream, server: &crate::client::Server) -> Self {
        Self { tcp, epoch: server.admission_epoch() }
    }

    pub(crate) fn check(&self) -> std::io::Result<()> {
        if self.epoch.as_ref().is_some_and(|epoch| epoch.is_retired()) {
            return Err(std::io::ErrorKind::PermissionDenied.into());
        }
        Ok(())
    }
}

impl std::io::Read for AttachmentStream {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        self.check()?;
        let n = self.tcp.read(buf)?;
        self.check()?;
        Ok(n)
    }
}

impl std::io::Write for AttachmentStream {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.check()?;
        self.tcp.write(buf)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        self.check()?;
        self.tcp.flush()
    }
}
