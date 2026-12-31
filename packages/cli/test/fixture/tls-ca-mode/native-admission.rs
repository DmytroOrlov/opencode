// External observation of the shipping native probe. Link against the candidate kit,
// servers and rune-core together. See docs/fork/validation.md for the build boundary.
use opencode_kit::async_task::block_on_fast;
use opencode_kit::client::{AdmissionEpoch, Server};
use opencode_kit::servers::probe::{ProbeResult, TlsCaMode};
use opencode_kit::wire_error::WireKind;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

#[path = "../../../../desktop/apps/desktop/src/workspace/servers"]
mod workspace {
    #[path = "health"]
    pub mod servers {
        use opencode_kit::servers::probe::PROBE_TIMEOUT as HEALTH_PROBE_TIMEOUT;
        mod probe;
        pub fn check(
            server: &opencode_kit::client::Server,
        ) -> Option<(opencode_servers::health::ProbeResult, Option<u32>)> {
            probe::probe_builtin(server)
        }
    }
}

fn client(listener: &TcpListener, password: &str) -> Server {
    Server::anonymous(&format!("http://{}", listener.local_addr().unwrap()))
        .with_password(password)
        .with_admission(Arc::new(AdmissionEpoch::new()))
}

fn request(listener: &TcpListener, server: &Server, path: &str) -> TcpStream {
    let stream = accept(listener, || false).unwrap();
    check_request(stream, server, path)
}

// A bounded wait for wire activity. Never use elapsed time to infer the probe result.
fn accept(listener: &TcpListener, finished: impl Fn() -> bool) -> Option<TcpStream> {
    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    listener.set_nonblocking(true).unwrap();
    loop {
        match listener.accept() {
            Ok((socket, _)) => {
                socket.set_nonblocking(false).unwrap();
                return Some(socket);
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if finished() {
                    return None;
                }
                assert!(
                    std::time::Instant::now() < deadline,
                    "timed out waiting for request"
                );
                thread::sleep(Duration::from_millis(5));
            }
            Err(e) => panic!("{e}"),
        }
    }
}

fn check_request(stream: TcpStream, server: &Server, path: &str) -> TcpStream {
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let mut lines = BufReader::new(&stream).lines().map(Result::unwrap);
    assert_eq!(lines.next().unwrap(), format!("GET {path} HTTP/1.1"));
    let headers: Vec<_> = lines.take_while(|line| !line.is_empty()).collect();
    let auth: Vec<_> = headers
        .iter()
        .filter_map(|line| line.split_once(':'))
        .filter(|(k, _)| k.eq_ignore_ascii_case("authorization"))
        .map(|(_, v)| v.trim())
        .collect();
    assert_eq!(auth, [server.auth_header().unwrap()]);
    stream
}

fn reply(mut stream: TcpStream, body: &str) {
    write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len()).unwrap();
}

fn healthy() -> String {
    format!(
        r#"{{"version":"fixture","pid":{},"tlsCaMode":"bundled"}}"#,
        std::process::id()
    )
}

fn no_more(listener: &TcpListener) {
    listener.set_nonblocking(true).unwrap();
    assert_eq!(
        listener.accept().unwrap_err().kind(),
        std::io::ErrorKind::WouldBlock
    );
}

fn observe(case: &str) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "first");
    let probe = server.clone();
    let result = thread::spawn(move || workspace::servers::check(&probe));
    let mut first = request(&listener, &server, "/api/info");
    let mut requests = 1;
    match case {
        "healthy" => reply(first, &healthy()),
        "silent" | "stall" | "cut" => {
            if case != "silent" {
                first.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 100\r\nConnection: close\r\n\r\n{\"v").unwrap();
                first.flush().unwrap();
            }
            // Keep the socket open past the actual client deadline unless testing EOF.
            // Answer a retry even in the refusal cases so an erroneous retry cannot hide.
            let _held = (case != "cut").then_some(first);
            while let Some(socket) = accept(&listener, || result.is_finished()) {
                requests += 1;
                reply(check_request(socket, &server, "/api/info"), &healthy());
            }
        }
        _ => unreachable!(),
    }
    let outcome = result.join().unwrap();
    eprintln!("{case}: {requests} request(s), {outcome:?}");
    no_more(&listener);
    if matches!(case, "silent" | "healthy") {
        assert_eq!(
            outcome,
            Some((
                ProbeResult::Healthy {
                    version: Some("fixture".into()),
                    hostname: None,
                    tls_ca_mode: Some(TlsCaMode::Bundled)
                },
                Some(std::process::id())
            ))
        );
        assert_eq!(requests, if case == "silent" { 2 } else { 1 });
        if case == "silent" {
            println!("kit silent recovered requests=2");
        }
    } else {
        assert_eq!(outcome, Some((ProbeResult::Unreachable, None)));
        assert_eq!(requests, 1);
        if case == "stall" {
            println!("kit stall refused requests=1 spare=unused");
        }
    }
}

fn retire(password: &str) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let a = client(&listener, "first");
    let b = client(&listener, password);
    let queued = a.get_within("/queued", Duration::from_secs(2));
    let old = a.clone();
    let in_flight =
        thread::spawn(move || block_on_fast(old.get_within("/held", Duration::from_secs(10))));
    let held = request(&listener, &a, "/held");
    a.admission_epoch().unwrap().retire();
    let fresh = b.clone();
    let read =
        thread::spawn(move || block_on_fast(fresh.get_within("/fresh", Duration::from_secs(3))));
    reply(request(&listener, &b, "/fresh"), r#"{"fresh":true}"#);
    assert_eq!(read.join().unwrap().unwrap()["fresh"], true);
    reply(held, r#"{"old":true}"#);
    for result in [
        in_flight.join().unwrap(),
        block_on_fast(queued),
        block_on_fast(a.get_within("/new", Duration::from_secs(2))),
    ] {
        let error = result.unwrap_err();
        assert!(
            matches!(error.kind, WireKind::AuthorityRetired),
            "{error:?}"
        );
    }
    no_more(&listener);
    println!(
        "kit {} retired held=queued=new=AuthorityRetired fresh=ok",
        if password == "first" {
            "same"
        } else {
            "rotate"
        }
    );
}

#[path = "native-channels.rs"]
mod channels;

#[path = "native-transfers.rs"]
mod transfers;

fn main() {
    for case in ["healthy", "silent", "stall", "cut"] {
        observe(case);
    }
    retire("first");
    retire("second");
    let channels = channels::check();
    transfers::check();
    assert!(channels);
}
