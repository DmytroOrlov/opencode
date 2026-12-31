// These APIs bypass the buffered exchange. Observe their actual socket and file effects.
use super::{accept, block_on_fast, client, no_more, reply, request};
use opencode_kit::client::{DownloadError, PreviewAbort, Server, UploadError, set_download_dir};
use std::fs;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;
use std::time::{Duration, Instant};

const RETIRED: &str = "MANAGED_CLIENT_AUTHORITY_RETIRED";
const ROUTE: &str = "/transfer.mp4";

fn partial_file(directory: &Path, media: bool) -> PathBuf {
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        let folders = if media {
            fs::read_dir(std::env::temp_dir())
                .unwrap()
                .map(|entry| entry.unwrap().path())
                .filter(|p| {
                    p.file_name()
                        .unwrap()
                        .to_string_lossy()
                        .starts_with("opencode-media-cache-")
                })
                .collect()
        } else {
            vec![directory.to_owned()]
        };
        for folder in folders {
            for file in fs::read_dir(folder).unwrap() {
                let path = file.unwrap().path();
                if fs::read(&path).is_ok_and(|bytes| bytes == b"abc") {
                    return path;
                }
            }
        }
        assert!(Instant::now() < deadline, "did not observe a staged prefix");
        thread::sleep(Duration::from_millis(5));
    }
}

fn download(server: Server, kind: &str) -> Result<Vec<u8>, String> {
    let wire = |error: DownloadError| match error {
        DownloadError::Wire(err) if err.is_authority_retired() => RETIRED.to_owned(),
        other => format!("{other:?}"),
    };
    match kind {
        "file" => server
            .download_file(ROUTE, "result.bin", 100)
            .map(|name| fs::read(name).unwrap())
            .map_err(wire),
        "bytes" => block_on_fast(server.download_bytes(ROUTE, 100)).map_err(wire),
        "media" => server
            .download_media_temp(ROUTE, "mp4")
            .map(|file| fs::read(file.path()).unwrap()),
        _ => unreachable!(),
    }
}

fn receive(directory: &Path, kind: &'static str) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let a = client(&listener, "same");
    let b = client(&listener, "same");
    let old = a.clone();
    let held = thread::spawn(move || download(old, kind));
    let mut socket = request(&listener, &a, ROUTE);
    let headers = b"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nContent-Length: 6\r\nConnection: close\r\n\r\n";
    socket.write_all(headers).unwrap();
    socket.write_all(b"abc").unwrap();
    let part = (kind != "bytes").then(|| partial_file(directory, kind == "media"));
    a.admission_epoch().unwrap().retire();
    let new = b.clone();
    let fresh = thread::spawn(move || download(new, kind));
    let mut good = request(&listener, &b, ROUTE);
    good.write_all(headers).unwrap();
    good.write_all(b"fresh!").unwrap();
    assert_eq!(fresh.join().unwrap().unwrap(), b"fresh!");
    let _ = socket.write_all(b"def");
    drop(socket);
    let result = held.join().unwrap();
    eprintln!("held {kind}: {result:?}");
    if let Some(part) = part {
        assert!(!part.exists(), "leaked {}", part.display());
    }
    if kind == "file" {
        assert_eq!(fs::read(directory.join("result.bin")).unwrap(), b"fresh!");
        assert_eq!(fs::read_dir(directory).unwrap().count(), 1);
    }
    no_more(&listener);
    result.is_err_and(|e| e.contains(RETIRED))
}

fn upload(retire: bool) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "sender");
    let sending = server.clone();
    let responded = Arc::new(AtomicBool::new(false));
    let received = responded.clone();
    let handle = thread::spawn(move || {
        let mut bytes = &b"payload"[..];
        block_on_fast(
            sending.upload("/project", "test.bin", &mut bytes, 7, &mut |sent| {
                // The response reader reports progress after the server consumed the upload.
                if retire && sent == 7 && received.load(Ordering::Acquire) {
                    sending.admission_epoch().unwrap().retire();
                }
                true
            }),
        )
    });
    reply(
        request(&listener, &server, "/api/info"),
        r#"{"paths":{"tmp":"/private"}}"#,
    );
    let stream = accept(&listener, || handle.is_finished()).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    let mut reader = BufReader::new(&stream);
    let mut first = String::new();
    reader.read_line(&mut first).unwrap();
    assert!(first.starts_with("POST /api/experimental/fs/write?"));
    let headers = reader
        .by_ref()
        .lines()
        .map(Result::unwrap)
        .take_while(|l| !l.is_empty())
        .collect::<Vec<_>>();
    assert!(
        headers.iter().any(|line| line
            .split_once(": ")
            .is_some_and(|(k, v)| k.eq_ignore_ascii_case("authorization")
                && v == server.auth_header().unwrap()))
    );
    let mut body = [0; 7];
    reader.read_exact(&mut body).unwrap();
    assert_eq!(&body, b"payload");
    responded.store(true, Ordering::Release);
    reply(stream, r#"{"data":{"path":"/fresh"}}"#);
    let result = handle.join().unwrap();
    eprintln!("upload retire={retire}: {result:?}");
    assert_eq!(server.admission_retired(), retire);
    no_more(&listener);
    if retire {
        matches!(result, Err(UploadError::Failed(msg)) if msg.contains(RETIRED))
    } else {
        assert_eq!(result.unwrap(), "/fresh");
        true
    }
}

fn preview(method: &'static str, when: &'static str) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = if when == "independent" {
        Server::anonymous(&format!("http://{}", listener.local_addr().unwrap()))
            .with_password("preview")
    } else {
        client(&listener, "preview")
    };
    let owner = server.clone();
    if when == "queued" {
        server.admission_epoch().unwrap().retire();
    }
    let handle = thread::spawn(move || {
        let mut body = Vec::new();
        let mut headers = 0;
        let ok = owner.preview_stream(
            method,
            ROUTE,
            Some("bytes=1-3"),
            3,
            &PreviewAbort::new(),
            |head| {
                assert_eq!(head.status, 206);
                assert_eq!(head.content_range.as_deref(), Some("bytes 1-3/4"));
                headers += 1;
                if when == "headers" {
                    owner.admission_epoch().unwrap().retire();
                }
                true
            },
            |chunk| {
                body.extend_from_slice(chunk);
                true
            },
        );
        (ok, headers, body)
    });
    let mut requests = 0;
    if let Some(mut stream) = accept(&listener, || handle.is_finished()) {
        requests += 1;
        stream
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut lines = BufReader::new(&stream).lines().map(Result::unwrap);
        assert_eq!(lines.next().unwrap(), format!("{method} {ROUTE} HTTP/1.1"));
        let fields: Vec<_> = lines.take_while(|l| !l.is_empty()).collect();
        for (key, value) in [
            ("authorization", server.auth_header().unwrap()),
            ("range", "bytes=1-3"),
        ] {
            assert!(fields.iter().any(|l| {
                l.split_once(": ")
                    .is_some_and(|(k, v)| k.eq_ignore_ascii_case(key) && v == value)
            }));
        }
        let body = if method == "HEAD" { "" } else { "bcd" };
        write!(stream, "HTTP/1.1 206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Range: bytes 1-3/4\r\nContent-Length: 3\r\nConnection: close\r\n\r\n{body}").unwrap();
    }
    let (ok, headers, bytes) = handle.join().unwrap();
    no_more(&listener);
    eprintln!(
        "preview {method} {when}: requests={requests}, ok={ok}, headers={headers}, bytes={bytes:?}"
    );
    assert_eq!(
        server.admission_retired(),
        matches!(when, "queued" | "headers")
    );
    match when {
        "queued" => !ok && requests == 0 && headers == 0 && bytes.is_empty(),
        "headers" => !ok && requests == 1 && headers == 1 && bytes.is_empty(),
        _ => {
            ok && requests == 1
                && headers == 1
                && bytes
                    == (if method == "HEAD" {
                        &b""[..]
                    } else {
                        &b"bcd"[..]
                    })
        }
    }
}

fn ticket(when: &str) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "ticket");
    let owner = server.clone();
    if when == "queued" {
        server.admission_epoch().unwrap().retire();
    }
    let job =
        thread::spawn(move || owner.head_ticket(&format!("{}/read?ticket=signed", owner.base)));
    let mut requests = 0;
    if let Some(mut socket) = accept(&listener, || job.is_finished()) {
        requests += 1;
        socket
            .set_read_timeout(Some(Duration::from_secs(3)))
            .unwrap();
        let mut lines = BufReader::new(&socket).lines().map(Result::unwrap);
        assert_eq!(lines.next().unwrap(), "HEAD /read?ticket=signed HTTP/1.1");
        assert!(
            !lines
                .take_while(|l| !l.is_empty())
                .any(|l| l.to_ascii_lowercase().starts_with("authorization:"))
        );
        if when == "held" {
            server.admission_epoch().unwrap().retire();
        }
        write!(
            socket,
            "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\n"
        )
        .unwrap();
    }
    let result = job.join().unwrap();
    no_more(&listener);
    eprintln!("ticket {when}: requests={requests}, result={result:?}");
    requests == usize::from(when != "queued")
        && result == if when == "fresh" { Some(None) } else { None }
}

// A player receiving a plain URL can issue more Range requests without consulting the kit.
fn anonymous_media() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let independent = Server::anonymous(&base);
    let expected = format!("{base}{ROUTE}");
    assert_eq!(independent.stream_url(ROUTE).as_deref(), Some(expected.as_str()));
    assert!(independent.clone().with_password("fixture").stream_url(ROUTE).is_none());

    let pending = independent.clone().pending_admission();
    let epoch = Arc::new(super::AdmissionEpoch::new());
    let managed = independent.clone().with_admission(epoch.clone());
    assert!(!managed.has_auth());
    let live_url = managed.stream_url(ROUTE);
    let reader = managed.clone();
    let job = thread::spawn(move || block_on_fast(reader.get_media_bytes(ROUTE)));
    let socket = accept(&listener, || job.is_finished()).expect("missing managed media request");
    socket.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
    let mut lines = BufReader::new(&socket).lines().map(Result::unwrap);
    assert_eq!(lines.next().unwrap(), format!("GET {ROUTE} HTTP/1.1"));
    for line in lines.take_while(|line| !line.is_empty()) {
        assert!(!line.to_ascii_lowercase().starts_with("authorization:"));
    }
    reply(socket, "movie");
    assert_eq!(job.join().unwrap().unwrap(), b"movie");

    epoch.retire();
    for client in [&pending, &managed] {
        let err = block_on_fast(client.get_media_bytes(ROUTE)).unwrap_err();
        assert!(err.is_authority_retired());
    }
    no_more(&listener);
    assert_eq!(independent.stream_url(ROUTE).as_deref(), Some(expected.as_str()));
    let exported = [pending.stream_url(ROUTE), live_url, managed.stream_url(ROUTE)];
    assert_eq!(exported, [None, None, None], "pending, admitted and retired player URLs");
    println!("kit media independent=direct managed=one guarded GET pending=retired=zero");
}

fn queued_player() -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let server = client(&listener, "queued");
    let reader = server.clone();
    let job = thread::spawn(move || reader.download_media_temp(ROUTE, "mp4"));
    let mut socket = request(&listener, &server, ROUTE);
    socket.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nContent-Length: 5\r\nConnection: close\r\n\r\nmovie").unwrap();
    let temp = job.join().unwrap().unwrap();
    let path = temp.path().to_owned();
    assert_eq!(fs::read(temp.path_str().unwrap()).unwrap(), b"movie");
    let queued = temp.clone();
    drop(temp);
    server.admission_epoch().unwrap().retire();
    let blocked = queued.path_str().is_none();
    drop(queued);
    assert!(!path.exists());
    no_more(&listener);
    eprintln!("queued media refused after retirement={blocked}");
    blocked
}

fn player_ticket(managed: bool) -> bool {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let server = if managed {
        client(&listener, "movie")
    } else {
        Server::anonymous(&base).with_password("movie")
    };
    let owner = server.clone();
    let job = thread::spawn(move || block_on_fast(owner.machine_media_stream("/movie.mp4")));
    let mut requests = 0;
    if let Some(socket) = accept(&listener, || job.is_finished()) {
        socket.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut lines = BufReader::new(&socket).lines().map(Result::unwrap);
        assert_eq!(lines.next().unwrap(), "POST /api/experimental/machine/file/ticket?path=%2Fmovie.mp4 HTTP/1.1");
        let auth = format!("authorization: {}", server.auth_header().unwrap());
        assert!(lines.take_while(|line| !line.is_empty()).any(|line| line.eq_ignore_ascii_case(&auth)));
        reply(socket, r#"{"data":{"url":"/read?ticket=signed","expires":12345678}}"#);
        requests += 1;
        let socket = accept(&listener, || job.is_finished()).expect("missing player HEAD");
        socket.set_read_timeout(Some(Duration::from_secs(3))).unwrap();
        let mut lines = BufReader::new(&socket).lines().map(Result::unwrap);
        assert_eq!(lines.next().unwrap(), "HEAD /read?ticket=signed HTTP/1.1");
        assert!(!lines.take_while(|line| !line.is_empty()).any(|line| line.to_ascii_lowercase().starts_with("authorization:")));
        reply(socket, "");
        requests += 1;
    }
    let result = job.join().unwrap();
    no_more(&listener);
    eprintln!("machine player managed={managed} requests={requests} exported={}", result.is_some());
    if managed {
        return requests == 0 && result.is_none();
    }
    let (ticket, server_now_ms) = result.unwrap();
    assert_eq!(ticket.url, format!("{base}/read?ticket=signed"));
    assert_eq!(ticket.expires, Some(12345678));
    requests == 2 && server_now_ms.is_none()
}

pub fn check() {
    let directory = std::env::temp_dir().join("transfer-downloads");
    fs::create_dir(&directory).unwrap();
    set_download_dir(Some(directory.clone()));
    let observed = [
        receive(&directory, "file"),
        receive(&directory, "media"),
        receive(&directory, "bytes"),
        upload(false),
        upload(true),
        preview("GET", "queued"),
        preview("GET", "headers"),
        preview("GET", "fresh"),
        preview("HEAD", "queued"),
        preview("HEAD", "headers"),
        preview("HEAD", "fresh"),
        preview("GET", "independent"),
        ticket("fresh"),
        ticket("queued"),
        ticket("held"),
    ];
    assert_eq!(observed, [true; 15]);
    let media = [queued_player(), player_ticket(false), player_ticket(true)];
    anonymous_media();
    assert_eq!(media, [true; 3]);
    println!(
        "kit retired file=media=bytes=upload=AuthorityRetired staging=clean fresh=ok preview=GET+HEAD"
    );
}
