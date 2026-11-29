#![cfg(feature = "openai")]

use opencode_ai::providers::openai;
use opencode_ai::transport::BoxFuture;
use opencode_ai::{
    Client, HttpRequest, HttpResponse, Message, Request, RunOptions, Transport, TransportError,
};
use opencode_ai_replay::{CassetteTransport, ReplayOptions};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};

#[derive(Debug, Default)]
struct Count(AtomicUsize);

impl Transport for Count {
    fn send(&self, _: HttpRequest) -> BoxFuture<'_, Result<HttpResponse, TransportError>> {
        self.0.fetch_add(1, Ordering::SeqCst);
        Box::pin(async { Err(TransportError::new("unexpected send")) })
    }
}

fn request() -> Request {
    let provider = openai::OpenAi::from_env().api_key("fixture");
    Request::messages(
        provider.model("gpt-5.4-mini"),
        vec![
            Message::user("My name is Ada and I am planning a trip to Lisbon in May."),
            Message::assistant_text("Great choice! Lisbon in May is warm and sunny."),
            Message::user("I like seafood and old trams."),
        ],
    )
    .reasoning_effort(opencode_ai::ReasoningEffort::Low)
}

#[tokio::test]
async fn veto_is_at_each_selected_sender() {
    let count = Arc::new(Count::default());
    let client = Client::builder().transport(count.clone()).build().unwrap();
    let claims = Arc::new(AtomicUsize::new(0));
    let calls = claims.clone();
    let options = RunOptions::default().dispatch(Arc::new(move || {
        calls.fetch_add(1, Ordering::SeqCst);
        Box::pin(async { false })
    }));
    let errors = [
        client
            .generate(request())
            .run_options(options.clone())
            .await
            .unwrap_err(),
        client
            .compact_checkpoint(request())
            .run_options(options.clone())
            .await
            .unwrap_err(),
        client
            .compact(request())
            .run_options(options)
            .await
            .unwrap_err(),
    ];
    assert_eq!(
        (
            claims.load(Ordering::SeqCst),
            count.0.load(Ordering::SeqCst)
        ),
        (3, 0)
    );
    for error in errors {
        assert_eq!(error.code(), Some("generation-superseded"));
    }
}

#[tokio::test]
async fn checkpoint_reports_one_stream() {
    let cassette =
        CassetteTransport::load("examples/compaction/checkpoint", ReplayOptions::default())
            .unwrap();
    let client = Client::builder()
        .transport(Arc::new(cassette))
        .build()
        .unwrap();
    let summaries = Arc::new(AtomicUsize::new(0));
    let seen = summaries.clone();
    let claims = Arc::new(AtomicUsize::new(0));
    let calls = claims.clone();
    let options = RunOptions::default()
        .dispatch(Arc::new(move || {
            calls.fetch_add(1, Ordering::SeqCst);
            Box::pin(async { true })
        }))
        .sse_summary(Arc::new(move |_| {
            seen.fetch_add(1, Ordering::SeqCst);
        }));
    let response = client
        .compact_checkpoint(request())
        .run_options(options)
        .await
        .unwrap();
    assert!(!response.response_id.is_empty());
    assert_eq!(claims.load(Ordering::SeqCst), 1);
    assert_eq!(summaries.load(Ordering::SeqCst), 1);
}
