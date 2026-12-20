//! HTTP transport abstraction, middleware chain, per-phase timeouts, and SSE/WebSocket seams.

#[cfg(feature = "amazon-bedrock")]
pub(crate) mod aws_eventstream;
pub(crate) mod continuation;
#[cfg(feature = "reqwest-transport")]
pub(crate) mod reqwest_transport;
pub(crate) mod sse;
pub(crate) mod websocket;
pub(crate) mod ws_trait;

use std::collections::BTreeMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use bytes::Bytes;
use futures_core::Stream;
use futures_util::StreamExt;
use tokio::time::Instant;

use crate::classify::{
    ProviderFailureInput, classify_provider_failure, parse_rate_limit_details,
    parse_retry_after_ms, provider_error_message,
};
use crate::error::{
    AiError, AiErrorReason, HttpContext, NetworkDelivery, NetworkPhase, Result, TimeoutScope,
    TransportOperation, TransportType,
};
use crate::schema::options::TimeoutConfig;

#[cfg(any(test, proto_anthropic_messages, feature = "openai-responses"))]
pub(crate) use continuation::ChannelCheckpoint;
pub(crate) use continuation::Continuation;
#[cfg(any(test, proto_anthropic_messages))]
pub(crate) use continuation::ContinuationAttempt;
#[cfg(all(test, feature = "anthropic"))]
pub(crate) use continuation::MemoryContinuation;
#[cfg(feature = "reqwest-transport")]
pub use reqwest_transport::ReqwestTransport;
#[cfg(feature = "websocket")]
pub use websocket::TungsteniteConnector;
pub(crate) use websocket::{WebSocketChannelDriver, WebSocketChannelExecution};
pub use websocket::{
    WebSocketEvent, WebSocketEventType, WebSocketFallback, WebSocketHookContext, WebSocketPool,
    WebSocketPoolSettings, WebSocketSource,
};
pub use ws_trait::{
    SplitWebSocketChannel, WebSocketChannel, WebSocketConnector, WebSocketFrame,
    WebSocketHandshake, WebSocketOptions, WebSocketSink, WebSocketStream, WsBoxFuture,
};

/// Boxed `Send` future returned across async trait boundaries.
pub type BoxFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// A physical-generation claim asked immediately before the actual selected send (the TS
/// `GenerationDispatch`): `true` credits this generation's dispatch, `false` rejects the send as
/// superseded before anything reaches the wire.
pub type GenerationDispatch = Arc<dyn Fn() -> BoxFuture<'static, bool> + Send + Sync + 'static>;

/// How an SSE stream ended, for the single terminal transport summary.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TerminalOutcome {
    /// The stream completed normally.
    Completed,
    /// A chunk or total deadline fired.
    Timeout,
    /// The consumer dropped the stream before it ended.
    ConsumerCancel,
    /// The stream failed for another transport reason.
    OtherError,
}

/// Which deadline governed the last pending read.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadDeadlineSource {
    /// The ordinary chunk default.
    FixedDefault,
    /// An explicitly configured chunk timeout.
    Explicit,
    /// Chunk timing disabled.
    Disabled,
    /// The adaptive initial deadline (300s) before calibration.
    AdaptiveInitial,
    /// A calibrated adaptive deadline.
    AdaptiveCalibrated,
}

/// Which timer fired, when one did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TimeoutSource {
    /// The per-read idle deadline.
    ReadIdle,
    /// The whole-request deadline.
    WholeRequest,
}

/// The one bounded terminal summary of an SSE response (completed, timeout, abort, consumer cancel, or
/// other transport failure), delivered exactly once by the adaptive tracker when a policy is present.
#[derive(Debug, Clone, PartialEq)]
pub struct SseTransportSummary {
    /// How the stream ended.
    pub terminal_outcome: TerminalOutcome,
    /// Milliseconds spent waiting for response headers.
    pub response_header_wait_ms: u64,
    /// Milliseconds from headers to the terminal observation.
    pub sse_stream_duration_ms: u64,
    /// Wait of the first read, when a read was attempted.
    pub first_read_wait_ms: Option<u64>,
    /// Longest successful read wait.
    pub max_successful_read_wait_ms: Option<u64>,
    /// Reads that completed (including the terminating empty read).
    pub successful_read_count: u64,
    /// Chunks delivered to the consumer.
    pub chunk_count: u64,
    /// Whether adaptive timing governed this stream.
    pub splash_adaptive_sse_timeout_eligible: bool,
    /// Qualifying calibration samples at termination.
    pub adaptive_sample_count: usize,
    /// Deadline source selected for the last pending read.
    pub read_deadline_source: Option<ReadDeadlineSource>,
    /// Deadline selected for the last pending read, in milliseconds.
    pub read_deadline_ms: Option<u64>,
    /// Calibration basis (second-largest sample) for a calibrated deadline.
    pub adaptive_basis_wait_ms: Option<u64>,
    /// Wait of the read a timeout interrupted.
    pub timeout_read_wait_ms: Option<u64>,
    /// Which timer fired, when one did.
    pub timeout_source: Option<TimeoutSource>,
}

/// Sink for the single terminal SSE summary. Observational only: it must never fail or delay the stream.
pub type SseSummarySink = Arc<dyn Fn(SseTransportSummary) + Send + Sync + 'static>;

/// Per-response adaptive SSE timing policy (the TS `SsePolicy`): opt-in timing scoped to a loopback
/// endpoint, with an optional terminal-summary sink. Present whenever a host asks for adaptive timing
/// or a terminal summary, so fixed-timing streams still report honestly (eligible = false).
#[derive(Clone, Default)]
pub struct AdaptiveSsePolicy {
    /// Whether adaptive timing may govern (the TS `splashAdaptiveSseTimeout` opt-in).
    pub adaptive: bool,
    /// The loopback endpoint adaptive timing is scoped to.
    pub endpoint: Option<String>,
    /// Receives the one terminal summary, when a host wants diagnostics.
    pub summary: Option<SseSummarySink>,
}

/// Calibrated adaptive deadline for five qualifying samples: ten times the second-largest sample
/// (the slowest is excluded), clamped to 30s..=300s.
pub fn adaptive_timeout(samples: &[Duration]) -> Duration {
    let mut ordered: Vec<Duration> = samples.to_vec();
    ordered.sort_by_key(|sample| std::cmp::Reverse(*sample));
    let basis = ordered.get(1).copied().unwrap_or(Duration::ZERO);
    (basis * 10).clamp(Duration::from_secs(30), Duration::from_secs(300))
}

fn loopback_host(hostname: &str) -> bool {
    hostname == "localhost"
        || hostname.ends_with(".localhost")
        || hostname == "::1"
        || hostname == "[::1]"
        || (hostname.starts_with("127.")
            && hostname.split('.').count() == 4
            && hostname.split('.').all(|part| {
                !part.is_empty()
                    && part.len() <= 3
                    && part.bytes().all(|b| b.is_ascii_digit())
                    && part.parse::<u16>().is_ok_and(|n| n <= 255)
            }))
}

/// Adaptive calibration applies only when the actual request URL shares the configured endpoint's
/// loopback origin (scheme + host + port, both loopback).
pub fn same_loopback_origin(configured: Option<&str>, actual: &str) -> bool {
    let Some(configured) = configured else {
        return false;
    };
    let (Ok(expected), Ok(request)) = (url::Url::parse(configured), url::Url::parse(actual)) else {
        return false;
    };
    (expected.scheme() == "http" || expected.scheme() == "https")
        && expected.origin() == request.origin()
        && expected.host_str().is_some_and(loopback_host)
        && request.host_str().is_some_and(loopback_host)
}

/// The identifiable superseded-generation transport failure (code `generation-superseded`).
pub fn generation_superseded() -> TransportError {
    TransportError::new("The prepared generation was superseded before its selected send")
        .with_code("generation-superseded")
}

/// The superseded-generation failure as an [`AiError`] for seams that fail before any transport exists
/// (custom/testing backends): a send-phase network failure that was definitively not sent.
pub(crate) fn generation_superseded_error(
    transport: TransportType,
    operation: TransportOperation,
    url: Option<&str>,
) -> AiError {
    AiError::new(
        AiErrorReason::Network {
            transport,
            operation,
            url: url.map(str::to_owned),
            phase: Some(NetworkPhase::Send),
            delivery: Some(NetworkDelivery::NotSent),
            recovery: None,
        },
        "The prepared generation was superseded before its selected send",
    )
    .with_code(Some("generation-superseded".to_owned()))
}
/// Boxed asynchronous byte stream for HTTP response bodies.
pub type BodyStream =
    Pin<Box<dyn Stream<Item = std::result::Result<Bytes, TransportError>> + Send>>;

/// Low-level transport failure before or during an HTTP exchange.
#[derive(Debug, Clone, thiserror::Error)]
#[error("{message}")]
pub struct TransportError {
    /// Human-readable message.
    pub message: String,
    /// Provider or transport error code, when reported.
    pub code: Option<String>,
    /// Is timeout.
    pub is_timeout: bool,
}

impl TransportError {
    /// Create a new `TransportError`.
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            code: None,
            is_timeout: false,
        }
    }

    /// Return a copy with updated code.
    pub fn with_code(mut self, code: impl Into<String>) -> Self {
        self.code = Some(code.into());
        self
    }

    /// Timeout.
    pub fn timeout(message: impl Into<String>) -> Self {
        Self {
            message: message.into(),
            code: None,
            is_timeout: true,
        }
    }
}

/// How a [`Transport`] treats `3xx` responses.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum RedirectMode {
    /// Follow redirects inside the transport.
    #[default]
    Follow,
    /// Return `3xx` responses as they are, so the caller decides which headers reach the next hop. Custom
    /// [`Transport`]s must honor it: one that follows redirects anyway sends the request's credentials to every hop.
    Manual,
}

/// Prepared outbound HTTP request.
#[derive(Clone)]
pub struct HttpRequest {
    /// Method.
    pub method: String,
    /// Target URL of the request or resource.
    pub url: String,
    /// Lowercase header names.
    pub headers: BTreeMap<String, String>,
    /// Raw response or request body payload, when available.
    pub body: Option<Bytes>,
    /// Whether the transport follows redirects or returns them to the caller.
    pub redirect: RedirectMode,
}

impl HttpRequest {
    /// Create a new `HttpRequest`.
    pub fn new(method: impl Into<String>, url: impl Into<String>) -> Self {
        Self {
            method: method.into(),
            url: url.into(),
            headers: BTreeMap::new(),
            body: None,
            redirect: RedirectMode::Follow,
        }
    }

    /// Set set header.
    pub fn set_header(&mut self, name: impl Into<String>, value: impl Into<String>) {
        self.headers
            .insert(name.into().to_ascii_lowercase(), value.into());
    }
}

impl std::fmt::Debug for HttpRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("HttpRequest")
            .field("method", &self.method)
            .field("url", &crate::secret::RedactedUrl(&self.url))
            .field("headers", &crate::secret::RedactedHeaders(&self.headers))
            .field("body", &self.body)
            .field("redirect", &self.redirect)
            .finish()
    }
}

/// Streaming HTTP response returned by a [`Transport`].
pub struct HttpResponse {
    /// HTTP status code or job state.
    pub status: u16,
    /// Lowercase header names.
    pub headers: BTreeMap<String, String>,
    /// Raw response or request body payload, when available.
    pub body: BodyStream,
}

impl HttpResponse {
    /// Return header.
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .get(&name.to_ascii_lowercase())
            .map(String::as_str)
    }

    /// Read the entire response body into memory.
    pub async fn bytes(mut self) -> std::result::Result<Bytes, TransportError> {
        let mut buf = Vec::new();
        while let Some(chunk) = self.body.next().await {
            buf.extend_from_slice(&chunk?);
        }
        Ok(Bytes::from(buf))
    }

    /// Read the entire response body as UTF-8 text.
    pub async fn text(self) -> std::result::Result<String, TransportError> {
        let bytes = self.bytes().await?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }
}

impl std::fmt::Debug for HttpResponse {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("HttpResponse")
            .field("status", &self.status)
            .field("headers", &crate::secret::RedactedHeaders(&self.headers))
            .finish_non_exhaustive()
    }
}

/// Pluggable HTTP transport seam. Production uses `ReqwestTransport`; tests use `opencode-ai-replay`.
pub trait Transport: Send + Sync {
    /// Return send.
    fn send(
        &self,
        request: HttpRequest,
    ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>>;

    /// Send and identify the final response URL for origin-scoped timing.
    /// Override to attest the final URL, forwarding it through wrappers.
    /// An empty URL means unknown and retains ordinary timeout policy.
    fn send_with_url(
        &self,
        request: HttpRequest,
    ) -> BoxFuture<'_, std::result::Result<(HttpResponse, String), TransportError>> {
        Box::pin(async move {
            self.send(request)
                .await
                .map(|response| (response, String::new()))
        })
    }
}

/// Composable HTTP middleware applied around every provider request.
pub trait HttpMiddleware: Send + Sync + 'static {
    /// Return handle.
    fn handle(
        &self,
        request: HttpRequest,
        next: Next,
    ) -> BoxFuture<'static, std::result::Result<HttpResponse, TransportError>>;
}

// Only the original stream from the selected sender may use adaptive timing.
// A weak lifetime token prevents a replacement body at a recycled address
// from acquiring the original response's provenance.
struct SentStream {
    url: String,
    body: usize,
    alive: std::sync::Weak<()>,
}

fn body_id(body: &BodyStream) -> usize {
    body.as_ref().get_ref() as *const _ as *const () as usize
}

fn is_sse(response: &HttpResponse) -> bool {
    if matches!(response.status, 101 | 204 | 205 | 304) {
        return false;
    }
    response.header("content-type").is_some_and(|value| {
        value
            .split(';')
            .next()
            .is_some_and(|mime| mime.trim().eq_ignore_ascii_case("text/event-stream"))
    })
}

/// Owned continuation handle passed to [`HttpMiddleware::handle`].
#[derive(Clone)]
pub struct Next {
    transport: Arc<dyn Transport>,
    middlewares: Arc<[Arc<dyn HttpMiddleware>]>,
    index: usize,
    dispatch: Option<GenerationDispatch>,
    sent: Option<Arc<std::sync::OnceLock<SentStream>>>,
}

impl Next {
    /// Run.
    pub fn run(
        self,
        request: HttpRequest,
    ) -> BoxFuture<'static, std::result::Result<HttpResponse, TransportError>> {
        if let Some(current) = self.middlewares.get(self.index).cloned() {
            let next = Next {
                transport: self.transport,
                middlewares: self.middlewares,
                index: self.index + 1,
                dispatch: self.dispatch,
                sent: self.sent,
            };
            current.handle(request, next)
        } else {
            let transport = self.transport;
            let dispatch = self.dispatch;
            Box::pin(async move {
                // The claim is asked at the terminal sender, after every middleware has run its conversions:
                // preparation or middleware traffic alone never credits a physical dispatch.
                if let Some(dispatch) = dispatch
                    && !dispatch().await
                {
                    return Err(generation_superseded());
                }
                let Some(sent) = self.sent else {
                    return transport.send(request).await;
                };
                let request_url = request.url.clone();
                let (mut response, url) = transport.send_with_url(request).await?;
                if response.status < 400
                    && is_sse(&response)
                    && same_loopback_origin(Some(&request_url), &url)
                {
                    let token = Arc::new(());
                    let alive = Arc::downgrade(&token);
                    response.body = Box::pin(response.body.map(move |item| {
                        let _ = &token;
                        item
                    }));
                    let _ = sent.set(SentStream {
                        url,
                        body: body_id(&response.body),
                        alive,
                    });
                }
                Ok(response)
            })
        }
    }
}

/// Wrap an async closure as an [`HttpMiddleware`].
pub fn middleware_fn<F, Fut>(f: F) -> Arc<dyn HttpMiddleware>
where
    F: Fn(HttpRequest, Next) -> Fut + Send + Sync + 'static,
    Fut: Future<Output = std::result::Result<HttpResponse, TransportError>> + Send + 'static,
{
    struct FnMiddleware<F>(F);
    impl<F, Fut> HttpMiddleware for FnMiddleware<F>
    where
        F: Fn(HttpRequest, Next) -> Fut + Send + Sync + 'static,
        Fut: Future<Output = std::result::Result<HttpResponse, TransportError>> + Send + 'static,
    {
        fn handle(
            &self,
            request: HttpRequest,
            next: Next,
        ) -> BoxFuture<'static, std::result::Result<HttpResponse, TransportError>> {
            Box::pin((self.0)(request, next))
        }
    }
    Arc::new(FnMiddleware(f))
}

/// Response body stream with per-chunk and total timeouts enforced as [`AiError`].
pub type TimedBodyStream = Pin<Box<dyn Stream<Item = Result<Bytes>> + Send>>;

/// Checked HTTP response whose status is `< 400` and whose body enforces chunk/total timeouts.
pub(crate) struct ExecutedResponse {
    pub url: String,
    pub status: u16,
    pub headers: BTreeMap<String, String>,
    pub body: TimedBodyStream,
}

impl ExecutedResponse {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .get(&name.to_ascii_lowercase())
            .map(String::as_str)
    }

    #[cfg(any_media_modality)]
    pub fn http_context(&self) -> HttpContext {
        HttpContext {
            url: self.url.clone(),
            status: self.status,
            headers: self.headers.clone(),
        }
    }

    /// Consume the response body into owned bytes, enforcing chunk/total timeouts.
    pub async fn bytes(mut self) -> Result<Bytes> {
        let mut buf = Vec::new();
        while let Some(chunk) = self.body.next().await {
            buf.extend_from_slice(&chunk?);
        }
        Ok(Bytes::from(buf))
    }

    /// Consume the response body into a UTF-8 string, enforcing chunk/total timeouts.
    #[cfg(any(test, any_queued_media))]
    pub async fn text(self) -> Result<String> {
        let bytes = self.bytes().await?;
        Ok(String::from_utf8_lossy(&bytes).into_owned())
    }
}

impl std::fmt::Debug for ExecutedResponse {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ExecutedResponse")
            .field("url", &crate::secret::RedactedUrl(&self.url))
            .field("status", &self.status)
            .field("headers", &crate::secret::RedactedHeaders(&self.headers))
            .finish_non_exhaustive()
    }
}

/// Executes every HTTP request through one unified middleware + timeout + error-classification pipeline.
#[derive(Clone)]
pub(crate) struct RequestExecutor {
    transport: Arc<dyn Transport>,
    middlewares: Vec<Arc<dyn HttpMiddleware>>,
    dispatch: Option<GenerationDispatch>,
    adaptive: Option<AdaptiveSsePolicy>,
}

impl RequestExecutor {
    pub fn new(transport: Arc<dyn Transport>, middlewares: Vec<Arc<dyn HttpMiddleware>>) -> Self {
        Self {
            transport,
            middlewares,
            dispatch: None,
            adaptive: None,
        }
    }

    /// A copy of this executor claiming `dispatch` at its terminal sender for each call.
    pub fn with_dispatch(&self, dispatch: Option<GenerationDispatch>) -> Self {
        Self {
            transport: self.transport.clone(),
            middlewares: self.middlewares.clone(),
            dispatch,
            adaptive: self.adaptive.clone(),
        }
    }

    /// A copy of this executor applying `adaptive` SSE timing policy to each response.
    pub fn with_adaptive(&self, adaptive: Option<AdaptiveSsePolicy>) -> Self {
        Self {
            transport: self.transport.clone(),
            middlewares: self.middlewares.clone(),
            dispatch: self.dispatch.clone(),
            adaptive,
        }
    }

    /// The dispatch claim this executor carries, if any.
    pub fn dispatch(&self) -> Option<&GenerationDispatch> {
        self.dispatch.as_ref()
    }

    pub async fn execute(
        &self,
        request: HttpRequest,
        timeouts: TimeoutConfig,
        call_middlewares: &[Arc<dyn HttpMiddleware>],
    ) -> Result<ExecutedResponse> {
        let method = request.method.clone();
        let url = request.url.clone();

        let mut chain = Vec::with_capacity(self.middlewares.len() + call_middlewares.len());
        chain.extend(self.middlewares.iter().cloned());
        chain.extend(call_middlewares.iter().cloned());

        let started = Instant::now();
        let total_deadline = timeouts
            .effective_total()
            .and_then(|d| started.checked_add(d));
        let headers_timeout = timeouts.effective_headers();

        let sent = self
            .adaptive
            .as_ref()
            .filter(|p| p.adaptive)
            .map(|_| Arc::new(std::sync::OnceLock::new()));
        let send_fut = Next {
            sent: sent.clone(),
            transport: self.transport.clone(),
            middlewares: Arc::from(chain),
            index: 0,
            dispatch: self.dispatch.clone(),
        }
        .run(request);
        let response = await_with_phase_timeout(
            send_fut,
            headers_timeout,
            total_deadline,
            TimeoutScope::Headers,
            TransportOperation::Request,
            &url,
        )
        .await?;

        if response.status >= 400 {
            return Err(failed_response(
                response,
                &method,
                &url,
                total_deadline,
                timeouts.effective_chunk(),
            )
            .await);
        }

        // Adaptive eligibility mirrors the TS executor: opt-in policy present, a below-400 response, no
        // explicit chunk timeout (explicit or disabled chunk always wins), and the configured loopback
        // origin matching the actual request URL. The tracker exists whenever a policy is present so the
        // terminal summary observes fixed timing honestly when adaptive does not govern.
        let tracker = self
            .adaptive
            .as_ref()
            .filter(|_| is_sse(&response))
            .map(|policy| {
                let eligible = policy.adaptive
                    && timeouts.chunk.is_none()
                    && sent.as_ref().and_then(|s| s.get()).is_some_and(|source| {
                        source.alive.strong_count() > 0
                            && source.body == body_id(&response.body)
                            && same_loopback_origin(policy.endpoint.as_deref(), &source.url)
                    });
                let (fixed_source, fixed_ms) = match timeouts.chunk {
                    Some(crate::schema::options::Timeout::Disabled) => {
                        (ReadDeadlineSource::Disabled, 0)
                    }
                    Some(crate::schema::options::Timeout::Duration(d)) => {
                        (ReadDeadlineSource::Explicit, duration_ms(d))
                    }
                    None => (ReadDeadlineSource::FixedDefault, 900_000),
                };
                AdaptiveTracker::new(
                    eligible,
                    policy.summary.clone(),
                    started,
                    Instant::now(),
                    fixed_source,
                    fixed_ms,
                )
            });
        let timed_body = wrap_timed_body(
            response.body,
            timeouts.effective_chunk(),
            total_deadline,
            url.clone(),
            tracker,
        );
        Ok(ExecutedResponse {
            url,
            status: response.status,
            headers: response.headers,
            body: timed_body,
        })
    }
}

async fn await_with_phase_timeout<T>(
    fut: impl Future<Output = std::result::Result<T, TransportError>>,
    phase_limit: Option<Duration>,
    total_deadline: Option<Instant>,
    phase_scope: TimeoutScope,
    operation: TransportOperation,
    url: &str,
) -> Result<T> {
    let total_remaining = total_deadline.map(|d| d.saturating_duration_since(Instant::now()));
    let (limit, scope) = match (phase_limit, total_remaining) {
        (Some(p), Some(t)) if t <= p => (Some(t), TimeoutScope::Total),
        (Some(p), _) => (Some(p), phase_scope),
        (None, Some(t)) => (Some(t), TimeoutScope::Total),
        (None, None) => (None, phase_scope),
    };

    let result = match limit.filter(|dur| Instant::now().checked_add(*dur).is_some()) {
        Some(dur) => match tokio::time::timeout(dur, fut).await {
            Ok(inner) => inner,
            Err(_) => {
                let timeout_ms = dur.as_millis().min(u128::from(u64::MAX)) as u64;
                let label = match scope {
                    TimeoutScope::Headers => "Response headers timed out",
                    TimeoutScope::Chunk => "Response chunk timed out",
                    TimeoutScope::Total => "Request timed out",
                    TimeoutScope::Poll => "Poll timed out",
                };
                return Err(AiError::new(
                    AiErrorReason::Timeout {
                        scope: Some(scope),
                        timeout: Some(std::time::Duration::from_millis(timeout_ms)),
                        operation: Some(operation),
                        url: Some(url.to_owned()),
                    },
                    format!("{label} after {timeout_ms}ms"),
                ));
            }
        },
        None => fut.await,
    };

    result.map_err(|err| map_transport_error(err, operation, url))
}

fn map_transport_error(err: TransportError, operation: TransportOperation, url: &str) -> AiError {
    if err.is_timeout {
        return AiError::new(
            AiErrorReason::Timeout {
                scope: None,
                timeout: None,
                operation: Some(operation),
                url: Some(url.to_owned()),
            },
            err.message,
        );
    }
    let superseded = err.code.as_deref() == Some("generation-superseded");
    AiError::new(
        AiErrorReason::Network {
            transport: TransportType::Http,
            operation,
            url: Some(url.to_owned()),
            phase: superseded.then_some(NetworkPhase::Send),
            delivery: superseded.then_some(NetworkDelivery::NotSent),
            recovery: None,
        },
        err.message,
    )
    .with_code(err.code)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TimedBodyState {
    Active,
    Done,
}

#[derive(Debug, Clone, Copy)]
struct ArmedDeadline {
    scope: TimeoutScope,
    timeout_ms: u64,
}

/// Streaming adapter that enforces per-chunk and total deadlines with a single lazily-armed
/// reusable `tokio::time::Sleep`, avoiding per-chunk timer allocations when data is ready.
struct TimedBody {
    inner: BodyStream,
    chunk_timeout: Option<Duration>,
    total_deadline: Option<Instant>,
    url: String,
    sleep: Option<Pin<Box<tokio::time::Sleep>>>,
    armed: Option<ArmedDeadline>,
    state: TimedBodyState,
    tracker: Option<AdaptiveTracker>,
}

fn duration_ms(d: Duration) -> u64 {
    d.as_millis().min(u128::from(u64::MAX)) as u64
}

fn adaptive_basis_ms(samples: &[Duration]) -> u64 {
    let mut ordered: Vec<Duration> = samples.to_vec();
    ordered.sort_by_key(|sample| std::cmp::Reverse(*sample));
    ordered.get(1).map_or(0, |d| duration_ms(*d))
}

/// Per-response adaptive observation: calibrates the idle deadline from qualifying reads and emits the
/// single terminal summary. Created per stream, so retries calibrate independently.
struct AdaptiveTracker {
    eligible: bool,
    fixed_source: ReadDeadlineSource,
    fixed_ms: u64,
    summary: Option<SseSummarySink>,
    started: Instant,
    established: Instant,
    samples: Vec<Duration>,
    current_ms: u64,
    read_started: Option<Instant>,
    selected: Option<(ReadDeadlineSource, u64, Option<u64>)>,
    first_read_wait_ms: Option<u64>,
    max_successful_read_wait_ms: Option<u64>,
    successful_reads: u64,
    chunks: u64,
    fired: bool,
}

impl AdaptiveTracker {
    fn new(
        eligible: bool,
        summary: Option<SseSummarySink>,
        started: Instant,
        established: Instant,
        fixed_source: ReadDeadlineSource,
        fixed_ms: u64,
    ) -> Self {
        Self {
            eligible,
            fixed_source,
            fixed_ms,
            summary,
            started,
            established,
            samples: Vec::new(),
            current_ms: 300_000,
            read_started: None,
            selected: None,
            first_read_wait_ms: None,
            max_successful_read_wait_ms: None,
            successful_reads: 0,
            chunks: 0,
            fired: false,
        }
    }

    fn begin_read(&mut self, now: Instant) {
        if self.read_started.is_some() {
            return;
        }
        self.read_started = Some(now);
        self.selected = Some(if self.eligible {
            if self.samples.len() == 5 {
                (
                    ReadDeadlineSource::AdaptiveCalibrated,
                    self.current_ms,
                    Some(adaptive_basis_ms(&self.samples)),
                )
            } else {
                (ReadDeadlineSource::AdaptiveInitial, self.current_ms, None)
            }
        } else if self.fixed_source == ReadDeadlineSource::Disabled {
            (ReadDeadlineSource::Disabled, 0, None)
        } else {
            (self.fixed_source, self.fixed_ms, None)
        });
    }

    fn finish_success(&mut self, now: Instant, nonempty: bool, count_chunk: bool) {
        let Some(started) = self.read_started.take() else {
            return;
        };
        let wait = now.duration_since(started);
        let ms = duration_ms(wait);
        if self.first_read_wait_ms.is_none() {
            self.first_read_wait_ms = Some(ms);
        }
        if self.max_successful_read_wait_ms.is_none_or(|max| ms > max) {
            self.max_successful_read_wait_ms = Some(ms);
        }
        self.successful_reads += 1;
        if count_chunk {
            self.chunks += 1;
        }
        if self.eligible && nonempty && wait >= Duration::from_millis(100) {
            self.samples.push(wait);
            if self.samples.len() > 5 {
                self.samples.remove(0);
            }
            if self.samples.len() == 5 {
                self.current_ms = duration_ms(adaptive_timeout(&self.samples));
            }
        }
    }

    /// A failed read ends the pending read without counting it as successful (TS `finishRead` failure path);
    /// its wait still establishes the first-read wait when it was the first read.
    fn finish_read_failure(&mut self, now: Instant) {
        if let Some(started) = self.read_started.take()
            && self.first_read_wait_ms.is_none()
        {
            self.first_read_wait_ms = Some(duration_ms(now.duration_since(started)));
        }
    }

    fn fire(
        &mut self,
        outcome: TerminalOutcome,
        at: Instant,
        timeout: Option<(TimeoutSource, u64)>,
    ) {
        if self.fired {
            return;
        }
        self.fired = true;
        let Some(sink) = &self.summary else { return };
        let (timeout_source, timeout_read_wait_ms) = match timeout {
            Some((source, wait)) => (Some(source), Some(wait)),
            None => (None, None),
        };
        // TS classify falls back to the pending read's wait for the first read when no read succeeded.
        let first_read_wait_ms = self.first_read_wait_ms.or_else(|| {
            timeout_read_wait_ms.or_else(|| {
                self.read_started
                    .map(|started| duration_ms(at.duration_since(started)))
            })
        });
        let summary = SseTransportSummary {
            terminal_outcome: outcome,
            response_header_wait_ms: duration_ms(self.established.duration_since(self.started)),
            sse_stream_duration_ms: duration_ms(at.duration_since(self.established)),
            first_read_wait_ms,
            max_successful_read_wait_ms: self.max_successful_read_wait_ms,
            successful_read_count: self.successful_reads,
            chunk_count: self.chunks,
            splash_adaptive_sse_timeout_eligible: self.eligible,
            adaptive_sample_count: self.samples.len(),
            read_deadline_source: self.selected.map(|(source, _, _)| source),
            read_deadline_ms: self.selected.map(|(_, ms, _)| ms),
            adaptive_basis_wait_ms: self.selected.and_then(|(_, _, basis)| basis),
            timeout_read_wait_ms,
            timeout_source,
        };
        let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| sink(summary)));
    }
}

impl TimedBody {
    fn timeout_error(&self, scope: TimeoutScope, timeout_ms: u64) -> AiError {
        AiError::new(
            AiErrorReason::Timeout {
                scope: Some(scope),
                timeout: Some(std::time::Duration::from_millis(timeout_ms)),
                operation: Some(TransportOperation::Read),
                url: Some(self.url.clone()),
            },
            format!("Stream timed out after {timeout_ms}ms"),
        )
    }

    fn next_deadline(&self) -> Option<(Instant, TimeoutScope, u64)> {
        let now = Instant::now();
        let total = self
            .total_deadline
            .map(|d| (d, d.saturating_duration_since(now)));
        // (instant, remaining, reported_ms): an eligible adaptive read keeps the deadline fixed from its
        // start for the calibrated duration, while the error still reports the fixed chunk limit (900s
        // default), mirroring the TS executor.
        let chunk: Option<(Instant, Duration, u64)> = match &self.tracker {
            Some(tracker) if tracker.eligible => match (tracker.read_started, tracker.selected) {
                (Some(started), Some((_, selected_ms, _))) => started
                    .checked_add(Duration::from_millis(selected_ms))
                    .map(|deadline| {
                        (
                            deadline,
                            deadline.saturating_duration_since(now),
                            tracker.fixed_ms,
                        )
                    }),
                _ => None,
            },
            _ => self.chunk_timeout.and_then(|c| {
                now.checked_add(c)
                    .map(|deadline| (deadline, c, duration_ms(c)))
            }),
        };
        match (chunk, total) {
            (Some((_, cr, _)), Some((td, tr))) if tr <= cr => {
                Some((td, TimeoutScope::Total, duration_ms(tr)))
            }
            (Some((cd_inst, _, reported_ms)), _) => {
                Some((cd_inst, TimeoutScope::Chunk, reported_ms))
            }
            (None, Some((td, tr))) => Some((td, TimeoutScope::Total, duration_ms(tr))),
            (None, None) => None,
        }
    }
}

impl Stream for TimedBody {
    type Item = Result<Bytes>;

    fn poll_next(
        mut self: Pin<&mut Self>,
        cx: &mut std::task::Context<'_>,
    ) -> std::task::Poll<Option<Self::Item>> {
        let this = self.as_mut().get_mut();
        if this.state == TimedBodyState::Done {
            return std::task::Poll::Ready(None);
        }

        if let Some(tracker) = &mut this.tracker {
            tracker.begin_read(Instant::now());
        }
        match this.inner.as_mut().poll_next(cx) {
            std::task::Poll::Ready(Some(Ok(bytes))) => {
                this.armed = None;
                if let Some(tracker) = &mut this.tracker {
                    tracker.finish_success(Instant::now(), !bytes.is_empty(), true);
                }
                std::task::Poll::Ready(Some(Ok(bytes)))
            }
            std::task::Poll::Ready(Some(Err(err))) => {
                this.state = TimedBodyState::Done;
                this.armed = None;
                if let Some(tracker) = &mut this.tracker {
                    tracker.finish_read_failure(Instant::now());
                    tracker.fire(TerminalOutcome::OtherError, Instant::now(), None);
                }
                let mapped = map_transport_error(err, TransportOperation::Read, &this.url);
                std::task::Poll::Ready(Some(Err(mapped)))
            }
            std::task::Poll::Ready(None) => {
                this.state = TimedBodyState::Done;
                this.armed = None;
                if let Some(tracker) = &mut this.tracker {
                    // The terminating empty read counts as a successful read, mirroring the TS observation.
                    tracker.finish_success(Instant::now(), false, false);
                    tracker.fire(TerminalOutcome::Completed, Instant::now(), None);
                }
                std::task::Poll::Ready(None)
            }
            std::task::Poll::Pending => {
                if this.armed.is_none() {
                    let Some((deadline, scope, timeout_ms)) = this.next_deadline() else {
                        return std::task::Poll::Pending;
                    };
                    match &mut this.sleep {
                        Some(sleep) => sleep.as_mut().reset(deadline),
                        None => this.sleep = Some(Box::pin(tokio::time::sleep_until(deadline))),
                    }
                    this.armed = Some(ArmedDeadline { scope, timeout_ms });
                }

                if let (Some(sleep), Some(armed)) = (this.sleep.as_mut(), this.armed)
                    && sleep.as_mut().poll(cx).is_ready()
                {
                    this.state = TimedBodyState::Done;
                    this.armed = None;
                    if let Some(tracker) = &mut this.tracker {
                        let now = Instant::now();
                        let wait = tracker
                            .read_started
                            .map_or(0, |started| duration_ms(now.duration_since(started)));
                        let source = if armed.scope == TimeoutScope::Total {
                            TimeoutSource::WholeRequest
                        } else {
                            TimeoutSource::ReadIdle
                        };
                        tracker.fire(TerminalOutcome::Timeout, now, Some((source, wait)));
                        tracker.read_started = None;
                    }
                    return std::task::Poll::Ready(Some(Err(
                        this.timeout_error(armed.scope, armed.timeout_ms)
                    )));
                }

                std::task::Poll::Pending
            }
        }
    }
}

fn wrap_timed_body(
    body: BodyStream,
    chunk_timeout: Option<Duration>,
    total_deadline: Option<Instant>,
    url: String,
    tracker: Option<AdaptiveTracker>,
) -> TimedBodyStream {
    Box::pin(TimedBody {
        inner: body,
        chunk_timeout,
        total_deadline,
        url,
        sleep: None,
        armed: None,
        state: TimedBodyState::Active,
        tracker,
    })
}

impl Drop for TimedBody {
    fn drop(&mut self) {
        // A stream dropped before its terminal poll is a consumer cancel. Terminal states already fired
        // exactly once in poll_next, so this only observes an early abandonment.
        if self.state == TimedBodyState::Active
            && let Some(tracker) = &mut self.tracker
        {
            tracker.fire(TerminalOutcome::ConsumerCancel, Instant::now(), None);
        }
    }
}

const MAX_ERROR_BODY_CHARS: usize = 2000;

async fn failed_response(
    response: HttpResponse,
    method: &str,
    url: &str,
    total_deadline: Option<Instant>,
    chunk_timeout: Option<Duration>,
) -> AiError {
    let status = response.status;
    let headers = response.headers.clone();
    let raw_body = await_with_phase_timeout(
        response.text(),
        chunk_timeout,
        total_deadline,
        TimeoutScope::Chunk,
        TransportOperation::Read,
        url,
    )
    .await
    .ok();

    let message = format_provider_message(method, url, status, raw_body.as_deref());
    let retry_after_ms = parse_retry_after_ms(&headers);
    let rate_limit = parse_rate_limit_details(&headers);
    let http = Some(HttpContext {
        url: url.to_owned(),
        status,
        headers,
    });

    classify_provider_failure(ProviderFailureInput {
        message,
        status: Some(status),
        raw_body,
        data: None,
        http,
        retry_after_ms,
        rate_limit,
    })
}

fn format_provider_message(method: &str, url: &str, status: u16, body: Option<&str>) -> String {
    let fallback = format!("Provider request failed with HTTP {status}");
    let text = body.map(str::trim).unwrap_or("");
    if let Some(extracted) = provider_error_message(text) {
        return extracted;
    }
    let lower_prefix = text.get(..16).unwrap_or(text).to_ascii_lowercase();
    if text.is_empty() || lower_prefix.starts_with("<!doctype") || lower_prefix.starts_with("<html")
    {
        let target = url::Url::parse(url)
            .map(|u| format!("{}{}", u.origin().ascii_serialization(), u.path()))
            .unwrap_or_else(|_| url.split(['?', '#']).next().unwrap_or(url).to_owned());
        return format!("{fallback} ({method} {target})");
    }
    match text.char_indices().nth(MAX_ERROR_BODY_CHARS) {
        Some((idx, _)) => format!("{fallback}: {}…", &text[..idx]),
        None => format!("{fallback}: {text}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct SlowTransport {
        delay: Duration,
    }

    impl Transport for SlowTransport {
        fn send(
            &self,
            _request: HttpRequest,
        ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
            let delay = self.delay;
            Box::pin(async move {
                tokio::time::sleep(delay).await;
                Ok(HttpResponse {
                    status: 200,
                    headers: BTreeMap::new(),
                    body: Box::pin(futures_util::stream::empty()),
                })
            })
        }
    }

    #[tokio::test]
    async fn enforces_headers_timeout_and_middleware_order() {
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_mw = hits.clone();
        let mw = middleware_fn(move |mut req, next| {
            let hits_mw = hits_mw.clone();
            async move {
                hits_mw.fetch_add(1, Ordering::SeqCst);
                req.set_header("x-test", "1");
                next.run(req).await
            }
        });
        let exec = RequestExecutor::new(
            Arc::new(SlowTransport {
                delay: Duration::from_millis(200),
            }),
            vec![mw],
        );
        let timeouts = TimeoutConfig {
            headers: Some(crate::schema::options::Timeout::Duration(
                Duration::from_millis(20),
            )),
            ..TimeoutConfig::default()
        };
        let err = exec
            .execute(
                HttpRequest::new("POST", "https://example.test/v1"),
                timeouts,
                &[],
            )
            .await
            .unwrap_err();
        assert_eq!(hits.load(Ordering::SeqCst), 1);
        assert!(matches!(
            err.reason(),
            AiErrorReason::Timeout {
                scope: Some(TimeoutScope::Headers),
                ..
            }
        ));
        assert!(err.is_retryable());
    }

    #[tokio::test]
    async fn dispatch_claim_gates_the_terminal_send() {
        struct CountingTransport {
            hits: Arc<AtomicUsize>,
        }
        impl Transport for CountingTransport {
            fn send(
                &self,
                _request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
                let hits = self.hits.clone();
                Box::pin(async move {
                    hits.fetch_add(1, Ordering::SeqCst);
                    Ok(HttpResponse {
                        status: 200,
                        headers: BTreeMap::new(),
                        body: Box::pin(futures_util::stream::empty()),
                    })
                })
            }
        }

        for accepted in [false, true] {
            let hits = Arc::new(AtomicUsize::new(0));
            let accepts = Arc::new(AtomicUsize::new(0));
            let accept_counter = accepts.clone();
            let dispatch: GenerationDispatch = Arc::new(move || {
                let accept_counter = accept_counter.clone();
                Box::pin(async move {
                    accept_counter.fetch_add(1, Ordering::SeqCst);
                    accepted
                })
            });
            let exec =
                RequestExecutor::new(Arc::new(CountingTransport { hits: hits.clone() }), vec![])
                    .with_dispatch(Some(dispatch));
            let result = exec
                .execute(
                    HttpRequest::new("POST", "https://example.test/v1"),
                    TimeoutConfig::default(),
                    &[],
                )
                .await;
            assert_eq!(accepts.load(Ordering::SeqCst), 1);
            if accepted {
                assert!(result.is_ok());
                assert_eq!(hits.load(Ordering::SeqCst), 1);
            } else {
                let err = result.unwrap_err();
                assert_eq!(err.code(), Some("generation-superseded"));
                assert_eq!(hits.load(Ordering::SeqCst), 0);
            }
        }
    }

    #[tokio::test]
    async fn audit_duration_max_total_timeout_does_not_panic() {
        let exec = RequestExecutor::new(
            Arc::new(SlowTransport {
                delay: Duration::from_millis(1),
            }),
            vec![],
        );
        let timeouts = TimeoutConfig {
            total: Some(crate::schema::options::Timeout::Duration(Duration::MAX)),
            ..TimeoutConfig::default()
        };
        let resp = exec
            .execute(
                HttpRequest::new("GET", "https://example.test/v1"),
                timeouts,
                &[],
            )
            .await;
        assert!(resp.is_ok());
    }

    #[tokio::test]
    async fn duration_max_chunk_and_headers_timeout_do_not_panic() {
        struct PendingOnceTransport;
        impl Transport for PendingOnceTransport {
            fn send(
                &self,
                _request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
                Box::pin(async {
                    let body = futures_util::stream::unfold(0u8, |state| async move {
                        match state {
                            0 => {
                                tokio::task::yield_now().await;
                                Some((Ok(Bytes::from_static(b"ok")), 1))
                            }
                            _ => None,
                        }
                    });
                    Ok(HttpResponse {
                        status: 200,
                        headers: BTreeMap::new(),
                        body: Box::pin(body),
                    })
                })
            }
        }

        let exec = RequestExecutor::new(Arc::new(PendingOnceTransport), vec![]);
        let timeouts = TimeoutConfig {
            headers: Some(crate::schema::options::Timeout::Duration(Duration::MAX)),
            chunk: Some(crate::schema::options::Timeout::Duration(Duration::MAX)),
            total: Some(crate::schema::options::Timeout::Duration(Duration::MAX)),
        };
        let resp = exec
            .execute(
                HttpRequest::new("GET", "https://example.test/v1"),
                timeouts,
                &[],
            )
            .await
            .unwrap();
        let body = resp.text().await.unwrap();
        assert_eq!(body, "ok");
    }
    #[test]
    fn adaptive_timeout_matches_ts_calibration() {
        let ms = |values: &[u64]| {
            values
                .iter()
                .map(|v| Duration::from_millis(*v))
                .collect::<Vec<_>>()
        };
        // TS witnesses: basis is the second-largest sample, clamped 30s..=300s.
        assert_eq!(
            adaptive_timeout(&ms(&[1_000, 2_000, 3_000, 4_200, 30_000])),
            Duration::from_millis(42_000)
        );
        assert_eq!(
            adaptive_timeout(&ms(&[100, 200, 300, 400, 500])),
            Duration::from_secs(30)
        );
        assert_eq!(
            adaptive_timeout(&ms(&[40_000, 41_000, 42_000, 50_000, 90_000])),
            Duration::from_secs(300)
        );
        assert_eq!(
            adaptive_basis_ms(&ms(&[1_000, 2_000, 3_000, 4_200, 30_000])),
            4_200
        );
    }

    #[test]
    fn same_loopback_origin_requires_shared_loopback_origin() {
        assert!(same_loopback_origin(
            Some("http://127.0.0.1:3000/v1"),
            "http://127.0.0.1:3000/v1/chat"
        ));
        assert!(same_loopback_origin(
            Some("http://localhost:3000/"),
            "http://localhost:3000/x"
        ));
        assert!(same_loopback_origin(
            Some("http://[::1]:3000/"),
            "http://[::1]:3000/x"
        ));
        assert!(!same_loopback_origin(
            Some("http://127.0.0.1:3000/v1"),
            "http://127.0.0.1:4000/v1/chat"
        ));
        assert!(!same_loopback_origin(
            Some("https://example.test/v1"),
            "https://example.test/v1/chat"
        ));
        assert!(!same_loopback_origin(
            Some("http://127.0.0.1:3000/v1"),
            "https://example.test/x"
        ));
        assert!(!same_loopback_origin(None, "http://127.0.0.1:3000/x"));
        assert!(!same_loopback_origin(
            Some("not a url"),
            "http://127.0.0.1:3000/x"
        ));
        assert!(!same_loopback_origin(
            Some("http://127.0.0.1.5:3000/"),
            "http://127.0.0.1.5:3000/x"
        ));
    }

    #[test]
    fn tracker_calibrates_after_five_qualifying_reads_and_shifts_window() {
        let t0 = Instant::now();
        let mut tracker = AdaptiveTracker::new(
            true,
            None,
            t0,
            t0,
            ReadDeadlineSource::FixedDefault,
            900_000,
        );
        // Non-qualifying reads: too fast, and empty.
        tracker.begin_read(t0);
        assert_eq!(
            tracker.selected,
            Some((ReadDeadlineSource::AdaptiveInitial, 300_000, None))
        );
        tracker.finish_success(t0 + Duration::from_millis(50), true, true);
        tracker.begin_read(t0);
        tracker.finish_success(t0 + Duration::from_millis(5_000), false, true);
        assert_eq!(tracker.samples.len(), 0);
        // Five qualifying reads: 1s, 2s, 3s, 4.2s, 30s -> sixth read is calibrated at 42s, basis 4.2s.
        for wait_ms in [1_000u64, 2_000, 3_000, 4_200, 30_000] {
            let start = t0 + Duration::from_millis(wait_ms * 10);
            tracker.begin_read(start);
            tracker.finish_success(start + Duration::from_millis(wait_ms), true, true);
        }
        assert_eq!(tracker.samples.len(), 5);
        let sixth = t0 + Duration::from_millis(1_000_000);
        tracker.begin_read(sixth);
        assert_eq!(
            tracker.selected,
            Some((ReadDeadlineSource::AdaptiveCalibrated, 42_000, Some(4_200)))
        );
        // A sixth qualifying sample shifts the window: samples become 2s,3s,4.2s,30s,5s -> basis 5s -> 50s.
        tracker.finish_success(sixth + Duration::from_millis(5_000), true, true);
        let seventh = sixth + Duration::from_millis(600_000);
        tracker.begin_read(seventh);
        assert_eq!(
            tracker.selected,
            Some((ReadDeadlineSource::AdaptiveCalibrated, 50_000, Some(5_000)))
        );
    }

    #[test]
    fn tracker_fixed_source_wins_when_not_eligible() {
        let t0 = Instant::now();
        for (fixed_source, fixed_ms, expected_ms) in [
            (ReadDeadlineSource::Explicit, 7_500u64, 7_500u64),
            (ReadDeadlineSource::Disabled, 0, 0),
            (ReadDeadlineSource::FixedDefault, 900_000, 900_000),
        ] {
            let mut tracker = AdaptiveTracker::new(false, None, t0, t0, fixed_source, fixed_ms);
            tracker.begin_read(t0);
            assert_eq!(tracker.selected, Some((fixed_source, expected_ms, None)));
        }
    }

    fn one_chunk_transport() -> Arc<dyn Transport> {
        struct OneChunk;
        impl Transport for OneChunk {
            fn send_with_url(
                &self,
                request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<(HttpResponse, String), TransportError>>
            {
                let url = request.url.clone();
                Box::pin(async move { self.send(request).await.map(|response| (response, url)) })
            }

            fn send(
                &self,
                _request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
                Box::pin(async {
                    let body =
                        futures_util::stream::once(async { Ok(Bytes::from_static(b"hello")) });
                    Ok(HttpResponse {
                        status: 200,
                        headers: BTreeMap::from([(
                            "content-type".into(),
                            "text/event-stream".into(),
                        )]),
                        body: Box::pin(body),
                    })
                })
            }
        }
        Arc::new(OneChunk)
    }

    #[tokio::test]
    async fn adaptive_requires_sender_origin_and_original_sse_body() {
        struct SendOnly(Arc<dyn Transport>);
        impl Transport for SendOnly {
            fn send(
                &self,
                request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
                self.0.send(request)
            }
        }
        for (host, substitute, json, status, expected) in [
            ("127.0.0.1:8888", false, false, 200, Some(true)),
            ("127.0.0.1:8889", false, false, 200, Some(false)),
            ("remote.invalid:8888", false, false, 200, Some(false)),
            ("wrapper", false, false, 200, Some(false)),
            ("127.0.0.1:8888", true, false, 200, Some(false)),
            ("127.0.0.1:8888", false, true, 200, None),
            ("127.0.0.1:8888", false, false, 204, None),
        ] {
            let (seen, sink) = summary_recorder();
            let transport: Arc<dyn Transport> = if host == "wrapper" {
                Arc::new(SendOnly(one_chunk_transport()))
            } else {
                one_chunk_transport()
            };
            let host = if host == "wrapper" {
                "127.0.0.1:8888"
            } else {
                host
            };
            let middleware = middleware_fn(move |mut request, next| async move {
                request.url = format!("http://{host}/v1");
                let mut response = next.run(request).await?;
                response.status = status;
                if substitute {
                    response.body = Box::pin(futures_util::stream::empty());
                }
                if json {
                    response
                        .headers
                        .insert("content-type".into(), "application/json".into());
                }
                Ok(response)
            });
            let exec = RequestExecutor::new(transport, vec![middleware]).with_adaptive(Some(
                AdaptiveSsePolicy {
                    adaptive: true,
                    endpoint: Some("http://127.0.0.1:8888".into()),
                    summary: Some(sink),
                },
            ));
            exec.execute(
                HttpRequest::new("POST", "http://127.0.0.1:8888/v1"),
                TimeoutConfig::default(),
                &[],
            )
            .await
            .unwrap()
            .bytes()
            .await
            .unwrap();
            let reports = seen.lock().unwrap();
            assert_eq!(reports.len(), usize::from(expected.is_some()));
            assert_eq!(
                reports
                    .first()
                    .map(|r| r.splash_adaptive_sse_timeout_eligible),
                expected
            );
        }
    }

    #[tokio::test]
    async fn failed_sse_read_reports_once_even_if_the_sink_panics() {
        let (seen, record) = summary_recorder();
        let broken = middleware_fn(|request, next| async move {
            let mut response = next.run(request).await?;
            response.body = Box::pin(futures_util::stream::once(async {
                Err(TransportError::new("stream interrupted"))
            }));
            Ok(response)
        });
        let exec = RequestExecutor::new(one_chunk_transport(), vec![broken]).with_adaptive(Some(
            AdaptiveSsePolicy {
                adaptive: true,
                endpoint: Some("http://127.0.0.1:8888".into()),
                summary: Some(Arc::new(move |summary| {
                    record(summary);
                    panic!("observer failed");
                })),
            },
        ));
        let mut response = exec
            .execute(
                HttpRequest::new("POST", "http://127.0.0.1:8888/v1"),
                TimeoutConfig {
                    chunk: Some(crate::schema::options::Timeout::Disabled),
                    ..TimeoutConfig::default()
                },
                &[],
            )
            .await
            .unwrap();
        assert!(response.body.next().await.unwrap().is_err());
        assert!(response.body.next().await.is_none());
        drop(response);
        let reports = seen.lock().unwrap();
        assert_eq!(reports.len(), 1);
        assert_eq!(reports[0].terminal_outcome, TerminalOutcome::OtherError);
        assert_eq!(
            reports[0].read_deadline_source,
            Some(ReadDeadlineSource::Disabled)
        );
    }

    fn summary_recorder() -> (
        Arc<std::sync::Mutex<Vec<SseTransportSummary>>>,
        SseSummarySink,
    ) {
        let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
        let sink_seen = seen.clone();
        (
            seen,
            Arc::new(move |summary| {
                sink_seen.lock().unwrap().push(summary);
            }),
        )
    }

    #[tokio::test]
    async fn eligible_loopback_stream_reports_adaptive_initial_summary_once() {
        let (seen, sink) = summary_recorder();
        let exec = RequestExecutor::new(one_chunk_transport(), vec![]).with_adaptive(Some(
            AdaptiveSsePolicy {
                adaptive: true,
                endpoint: Some("http://127.0.0.1:3000/v1".to_owned()),
                summary: Some(sink),
            },
        ));
        let resp = exec
            .execute(
                HttpRequest::new("POST", "http://127.0.0.1:3000/v1/chat/completions"),
                TimeoutConfig::default(),
                &[],
            )
            .await
            .unwrap();
        let bytes = resp.bytes().await.unwrap();
        assert_eq!(&bytes[..], b"hello");
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 1);
        let summary = &seen[0];
        assert_eq!(summary.terminal_outcome, TerminalOutcome::Completed);
        assert!(summary.splash_adaptive_sse_timeout_eligible);
        assert_eq!(
            summary.read_deadline_source,
            Some(ReadDeadlineSource::AdaptiveInitial)
        );
        assert_eq!(summary.read_deadline_ms, Some(300_000));
        assert_eq!(summary.adaptive_basis_wait_ms, None);
        assert_eq!(summary.successful_read_count, 2);
        assert_eq!(summary.chunk_count, 1);
        assert_eq!(summary.adaptive_sample_count, 0);
    }

    #[tokio::test]
    async fn non_loopback_stream_reports_fixed_default_summary() {
        let (seen, sink) = summary_recorder();
        let exec = RequestExecutor::new(one_chunk_transport(), vec![]).with_adaptive(Some(
            AdaptiveSsePolicy {
                adaptive: true,
                endpoint: Some("http://127.0.0.1:3000/v1".to_owned()),
                summary: Some(sink),
            },
        ));
        let resp = exec
            .execute(
                HttpRequest::new("POST", "https://example.test/v1/chat/completions"),
                TimeoutConfig::default(),
                &[],
            )
            .await
            .unwrap();
        let _ = resp.bytes().await.unwrap();
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 1);
        assert!(!seen[0].splash_adaptive_sse_timeout_eligible);
        assert_eq!(
            seen[0].read_deadline_source,
            Some(ReadDeadlineSource::FixedDefault)
        );
        assert_eq!(seen[0].read_deadline_ms, Some(900_000));
    }

    #[tokio::test]
    async fn explicit_chunk_timeout_wins_and_reports_timeout_summary() {
        struct PendingTransport;
        impl Transport for PendingTransport {
            fn send(
                &self,
                _request: HttpRequest,
            ) -> BoxFuture<'_, std::result::Result<HttpResponse, TransportError>> {
                Box::pin(async {
                    Ok(HttpResponse {
                        status: 200,
                        headers: BTreeMap::from([(
                            "content-type".into(),
                            "text/event-stream".into(),
                        )]),
                        body: Box::pin(futures_util::stream::pending()),
                    })
                })
            }
        }
        let (seen, sink) = summary_recorder();
        let exec = RequestExecutor::new(Arc::new(PendingTransport), vec![]).with_adaptive(Some(
            AdaptiveSsePolicy {
                adaptive: true,
                endpoint: Some("http://127.0.0.1:3000/v1".to_owned()),
                summary: Some(sink),
            },
        ));
        let timeouts = TimeoutConfig {
            chunk: Some(crate::schema::options::Timeout::Duration(
                Duration::from_millis(50),
            )),
            ..TimeoutConfig::default()
        };
        let mut resp = exec
            .execute(
                HttpRequest::new("POST", "http://127.0.0.1:3000/v1/chat/completions"),
                timeouts,
                &[],
            )
            .await
            .unwrap();
        let err = resp.body.next().await.unwrap().unwrap_err();
        assert!(matches!(
            err.reason(),
            AiErrorReason::Timeout {
                scope: Some(TimeoutScope::Chunk),
                ..
            }
        ));
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].terminal_outcome, TerminalOutcome::Timeout);
        assert!(!seen[0].splash_adaptive_sse_timeout_eligible);
        assert_eq!(
            seen[0].read_deadline_source,
            Some(ReadDeadlineSource::Explicit)
        );
        assert_eq!(seen[0].read_deadline_ms, Some(50));
        assert_eq!(seen[0].timeout_source, Some(TimeoutSource::ReadIdle));
        assert!(seen[0].timeout_read_wait_ms.is_some_and(|wait| wait >= 50));
        assert!(seen[0].first_read_wait_ms.is_some_and(|wait| wait >= 50));
    }

    #[tokio::test]
    async fn dropped_stream_reports_consumer_cancel_exactly_once() {
        let (seen, sink) = summary_recorder();
        let exec = RequestExecutor::new(one_chunk_transport(), vec![]).with_adaptive(Some(
            AdaptiveSsePolicy {
                adaptive: false,
                endpoint: None,
                summary: Some(sink),
            },
        ));
        let resp = exec
            .execute(
                HttpRequest::new("POST", "https://example.test/v1/chat/completions"),
                TimeoutConfig::default(),
                &[],
            )
            .await
            .unwrap();
        drop(resp);
        let seen = seen.lock().unwrap();
        assert_eq!(seen.len(), 1);
        assert_eq!(seen[0].terminal_outcome, TerminalOutcome::ConsumerCancel);
    }
}
