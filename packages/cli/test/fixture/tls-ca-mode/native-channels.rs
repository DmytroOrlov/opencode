// Test the shipping alternate POST agent and both native WebSocket clients.
// Loopback only. The server proves exactly which credentials and frames arrived.
use super::{accept, client, no_more, reply};
use opencode_kit::client::Server;
use opencode_kit::client::browser_rpc::{
    AbortHandle, BROWSER_TUNNEL_PATH, LocationRef, RpcCallErrorKind, STREAM_PROTOCOL_VERSION,
    TunnelTicket, open_authenticated_websocket, rpc_path,
};
use opencode_kit::client::mcp::{ClientMcpOptions, ClientMcpStatus};
use std::io::{BufRead, BufReader, Read};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, mpsc};
use std::thread;
use std::time::{Duration, Instant};
use tungstenite::{
    Message, accept_hdr,
    handshake::server::{Request, Response},
};

fn rpc(listener: &TcpListener, server: &Server, abort: &AbortHandle, when: &'static str) -> bool {
    let owner = server.clone();
    let handle = abort.clone();
    let location = LocationRef::new("/project", None);
    let path = rpc_path("tunnel.write", &location);
    let job = thread::spawn(move || {
        owner.browser_rpc_tunnel_write_abortable(
            &location, "s", "c", "t", b"payload", false, &handle,
        )
    });
    let mut sent = false;
    if let Some(stream) = accept(listener, || job.is_finished()) {
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut reader = BufReader::new(&stream);
        let mut lines = reader.by_ref().lines().map(Result::unwrap);
        assert_eq!(lines.next().unwrap(), format!("POST {path} HTTP/1.1"));
        let headers: Vec<_> = lines
            .take_while(|line| !line.is_empty())
            .map(|line| {
                let (k, v) = line.split_once(": ").unwrap();
                (k.to_ascii_lowercase(), v.to_owned())
            })
            .collect();
        let field = |key| headers.iter().find(|(k, _)| k == key).unwrap().1.as_str();
        assert_eq!(field("authorization"), server.auth_header().unwrap());
        let mut body = vec![0; field("content-length").parse().unwrap()];
        reader.read_exact(&mut body).unwrap();
        assert!(String::from_utf8(body).unwrap().contains("cGF5bG9hZA=="));
        sent = true;
        if when == "held" {
            server.admission_epoch().unwrap().retire();
        }
        reply(stream, r#"{"output":{}}"#);
    }
    let result = job.join().unwrap();
    no_more(listener);
    eprintln!("browser tunnel.write {when} sent={sent} result={result:?}");
    if when == "fresh" {
        return sent && result.is_ok();
    }
    sent == (when == "held")
        && result.is_err_and(
            |err| matches!(err.kind(),RpcCallErrorKind::Transport(w) if w.is_authority_retired()),
        )
}

fn handshake(
    stream: TcpStream,
    server: &Server,
    browser: bool,
) -> tungstenite::WebSocket<TcpStream> {
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    accept_hdr(stream, |req: &Request, res: Response| {
        assert_eq!(
            req.headers()["authorization"],
            server.auth_header().unwrap()
        );
        if browser {
            assert_eq!(req.uri().path(), BROWSER_TUNNEL_PATH);
            assert_eq!(req.headers()["x-opencode-browser-ticket"], "issued");
            assert!(!req.uri().to_string().contains("issued"));
        } else {
            assert_eq!(req.uri().path(), "/api/experimental/client-mcp");
            assert!(req.uri().query().unwrap().contains("name=observer"));
        }
        Ok(res)
    })
    .unwrap()
}

fn browser(when: &str) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "websocket");
    if when == "queued" {
        server.admission_epoch().unwrap().retire();
    }
    let owner = server.clone();
    let opening = thread::spawn(move || {
        let ticket = TunnelTicket {
            ticket: "issued".into(),
            expires_in: 30,
            protocol: STREAM_PROTOCOL_VERSION,
            path: BROWSER_TUNNEL_PATH.into(),
        };
        open_authenticated_websocket(
            &owner,
            &LocationRef::new("/project", None),
            "s",
            "c",
            &ticket,
        )
    });
    let Some(stream) = accept(&listener, || opening.is_finished()) else {
        let result = opening.join().unwrap();
        no_more(&listener);
        return when == "queued"
            && result.is_err_and(|e| e.message.contains("MANAGED_CLIENT_AUTHORITY_RETIRED"));
    };
    let mut peer = handshake(stream, &server, true);
    let mut socket = opening.join().unwrap().unwrap();
    if when == "queued" {
        eprintln!("queued browser upgrade reached server");
        return false;
    }
    socket.send(Message::binary(b"first".to_vec())).unwrap();
    assert_eq!(peer.read().unwrap().into_data().as_ref(), b"first");
    if when == "held" {
        server.admission_epoch().unwrap().retire();
    }
    let result = socket.send(Message::binary(b"last".to_vec()));
    drop(socket);
    let last = peer.read();
    no_more(&listener);
    eprintln!("browser {when} send={result:?} frame={last:?}");
    if when == "held" {
        result.is_err() && last.is_err()
    } else {
        result.is_ok() && last.unwrap().into_data().as_ref() == b"last"
    }
}

fn mcp(when: &str) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "mcp");
    if when == "queued" {
        server.admission_epoch().unwrap().retire();
    }
    let (out, rx) = mpsc::channel();
    let handle = server.connect_client_mcp_with(
        ClientMcpOptions::new("observer", "/project", vec![]),
        out,
        Arc::new(|| {}),
    );
    let Some(stream) = accept(&listener, || handle.status() == ClientMcpStatus::Closed) else {
        no_more(&listener);
        return when == "queued" && handle.status() == ClientMcpStatus::Closed;
    };
    let mut peer = handshake(stream, &server, false);
    if when == "queued" {
        eprintln!("queued MCP upgrade reached server");
        return false;
    }
    let ping = |id| Message::text(format!(r#"{{"jsonrpc":"2.0","method":"ping","id":{id}}}"#));
    peer.send(ping(1)).unwrap();
    assert!(
        peer.read()
            .unwrap()
            .into_text()
            .unwrap()
            .contains("\"id\":1")
    );
    if when == "held" {
        server.admission_epoch().unwrap().retire();
    }
    peer.send(ping(2)).unwrap();
    let next = peer.read();
    eprintln!("MCP {when} received {next:?}");
    assert!(rx.try_recv().is_err());
    if when == "fresh" {
        return next.unwrap().into_text().unwrap().contains("\"id\":2");
    }
    if next.is_ok() {
        return false;
    }
    let deadline = Instant::now() + Duration::from_secs(3);
    while handle.status() != ClientMcpStatus::Closed {
        assert!(Instant::now() < deadline, "retired MCP still reconnecting");
        thread::sleep(Duration::from_millis(5));
    }
    no_more(&listener);
    true
}

fn wake() -> bool {
    use opencode_kit::client::{EventHub, Incoming, verify_streams};
    use std::io::Write;
    // Both probes have actually sent their headers. Only A retires before
    // the invalid answers. B must report the outage and open a new stream.
    let open = || {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let owner = client(&listener, "wake");
        let hub = EventHub::start(owner.clone(), Duration::from_secs(60));
        let rx = hub.subscribe(Arc::new(|| {}));
        let mut stream = super::request(&listener, &owner, "/api/event");
        stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n: alive\n\n").unwrap();
        writeln!(
            stream,
            r#"data: {{"id":"one","type":"server.connected","data":{{"stream":"first"}}}}

data: {{"id":"two","type":"observer.ready","data":{{}}}}
"#
        )
        .unwrap();
        let deadline = Instant::now() + Duration::from_secs(3);
        while !rx
            .try_iter()
            .any(|ev| matches!(ev, Incoming::Event { ty, .. } if ty == "observer.ready"))
        {
            assert!(Instant::now() < deadline, "missing stream handshake");
            thread::sleep(Duration::from_millis(5));
        }
        (listener, owner, hub, rx, stream)
    };
    let (a, old, _hub_a, rx_a, _stream_a) = open();
    let (b, fresh, _hub_b, rx_b, _stream_b) = open();
    verify_streams();
    let mut first = super::request(&a, &old, "/api/info");
    let mut second = super::request(&b, &fresh, "/api/info");
    old.admission_epoch().unwrap().retire();
    first.write_all(b"invalid\r\n\r\n").unwrap();
    first.shutdown(std::net::Shutdown::Write).unwrap();
    assert_eq!(first.read(&mut [0]).unwrap(), 0);
    second.write_all(b"invalid\r\n\r\n").unwrap();
    drop(second);
    let replacement = super::request(&b, &fresh, "/api/event");
    let deadline = Instant::now() + Duration::from_secs(3);
    while !rx_b.try_iter().any(|ev| match ev {
        Incoming::Unanswered(_) => true,
        Incoming::StreamDown(e) => panic!("unexpected stream failure {e}"),
        _ => {
            eprintln!("wake event {:?}", std::mem::discriminant(&ev));
            false
        }
    }) {
        assert!(Instant::now() < deadline, "missing valid wake failure");
        thread::sleep(Duration::from_millis(5));
    }
    let stale = rx_a
        .try_iter()
        .filter(|ev| matches!(ev, Incoming::Unanswered(_)))
        .count();
    no_more(&a);
    eprintln!("wake old failures={stale} fresh failures=1");
    drop(replacement);
    stale == 0
}

pub fn check() -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let a = client(&listener, "same");
    let b = client(&listener, "same");
    let pool = AbortHandle::new();
    let mut observed = vec![
        rpc(&listener, &a, &pool, "fresh"),
        rpc(&listener, &a, &pool, "held"),
        rpc(&listener, &a, &pool, "queued"),
        rpc(&listener, &b, &pool, "fresh"),
    ];
    for when in ["fresh", "queued", "held"] {
        observed.push(browser(when));
        observed.push(mcp(when));
    }
    observed.push(wake());
    eprintln!("alternate channels: {observed:?}");
    if observed != [true; 11] {
        return false;
    }
    println!("kit retired rpc=AuthorityRetired browser=MCP=closed upgrades=0 frames=0 fresh=ok");
    true
}
