"""One authenticated responder for single-probe and read-only process observations."""
import argparse
import base64
import json
import os
from pathlib import Path
import select
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PROBES = ("healthy", "silent", "stall", "cut", "unauthorized", "malformed", "html", "system")
RETIRE = ("same", "rotate")
INFO = "/api/info"
TICKET = "/api/experimental/machine/file/ticket"


def check(ok, detail):
    if not ok:
        raise RuntimeError(detail)


def observe(binary, case, desktop=False):
    paths, barriers, errors = [], [], []
    probes = []
    arrived, release = threading.Event(), threading.Event()
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        env = os.environ.copy()
        for key in ("HOME", "TMPDIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME"):
            (root / key).mkdir()
            env[key] = str(root / key)
        registry = root / "XDG_STATE_HOME/opencode/service.json"
        registry.parent.mkdir()
        evidence = dict(pid=os.getpid(), version="1.2.3", tlsCaMode="bundled", hostname="local")

        def register(password):
            stage = registry.with_suffix(".tmp")
            stage.write_text(json.dumps(dict(pid=os.getpid(), url=url, version="1.2.3", password=password)))
            stage.replace(registry)

        def answer_mode(probe_count):
            """What an authenticated `/api/info` request answers once `probe_count` probes arrived.
            A single probe always has a valid second response available. Across process
            acquisitions sustain refusals, except initial silence."""
            sustain = desktop and case != "silent"
            return case if sustain or probe_count == 1 else "healthy"

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def send_error(self, code, *args):
                errors.append(code)
                super().send_error(code, *args)

            def do_GET(self):
                path = self.path.partition("?")[0]
                rotated = (
                    (case == "rotate" and path != "/held")
                    or (case == "replacement" and len(paths) % 2 == 1)
                    or (case == "recover" and bool(paths))
                )
                password = "second" if rotated else "first"
                auth = base64.b64encode(f"opencode:{password}".encode()).decode()
                expected = None if path == "/signed" else ["Basic " + auth]
                if self.headers.get_all("Authorization") != expected:
                    self.send_error(401)
                    return
                paths.append(path if self.command == "GET" else self.command + " " + path)
                if path == INFO:
                    probes.append(("B" if rotated else "A", round(time.monotonic() - start, 3)))
                mode = answer_mode(len(probes)) if path == INFO else "healthy"
                body = json.dumps(evidence if path == INFO else {"ok": True}).encode()
                mime = "application/json"
                if desktop and path != INFO:
                    body = b"[]"
                if path == "/media.mp4":
                    body, mime = b"media", "video/mp4"
                if path == TICKET:
                    body = b'{"data":{"url":"/signed"}}'
                if mode == "unknown":
                    body = json.dumps(dict(evidence, tlsCaMode="unknown")).encode()
                if mode == "wrong-pid":
                    body = json.dumps(dict(evidence, pid=0)).encode()
                if mode == "wrong-version":
                    body = json.dumps(dict(evidence, version="1.2.4")).encode()
                if mode == "system":
                    body = json.dumps(dict(evidence, tlsCaMode="system")).encode()
                if mode == "malformed":
                    body = b'{"pid":123}'
                if mode == "html":
                    body, mime = b"<html/>", "text/html"
                if mode == "replacement" or (mode == "recover" and len(paths) == 1):
                    register("first" if rotated else "second")
                    barriers.append("replaced")
                if path == "/held" or mode == "silent":
                    barriers.append(path)
                    arrived.set()
                    if not release.wait(45):
                        errors.append("hold expired")
                    if mode == "silent":
                        return
                self.send_response(401 if mode == "unauthorized" else 200)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if mode in ("stall", "cut"):
                    self.wfile.write(body[:3])
                    self.wfile.flush()
                    barriers.append(mode)
                    if mode == "stall" and not release.wait(45):
                        errors.append("stall expired")
                    return
                if self.command != "HEAD":
                    self.wfile.write(body)
                if path == "/held":
                    barriers.append("completed")

            do_HEAD = do_POST = do_PATCH = do_PUT = do_DELETE = do_GET

        class Listener(ThreadingHTTPServer):
            daemon_threads = False

            def get_request(self):
                sock, addr = super().get_request()
                sock.settimeout(5)
                return sock, addr

            def handle_error(self, request, client_address):
                errors.append("responder failed")
                super().handle_error(request, client_address)

        with Listener(("127.0.0.1", 0), Handler) as server:
            url = f"http://127.0.0.1:{server.server_port}"
            register("first")
            thread = threading.Thread(target=server.serve_forever, args=(0.02,))
            thread.start()
            start = time.monotonic()
            try:
                if desktop:
                    command = [Path("target/debug/opencode-desktop").resolve(), "--live", "--tree", str(root / "tree.json")]
                else:
                    command = [binary, case, url, str(os.getpid())]
                stdout = subprocess.DEVNULL if desktop else subprocess.PIPE
                with subprocess.Popen(command, env=env, cwd=tmp, stdin=subprocess.PIPE, stdout=stdout) as child:
                    try:
                        if not desktop and case in RETIRE:
                            check(arrived.wait(8), "A never reached /held")
                            child.stdin.write(b"received\n")
                            child.stdin.flush()
                            ready, _, _ = select.select([child.stdout], [], [], 10)
                            check(ready and child.stdout.readline() == b"release\n", "B did not finish before release")
                            release.set()
                        output, _ = child.communicate(timeout=40)
                        if output:
                            print(output.decode().strip())
                    finally:
                        if child.poll() is None:
                            child.kill()
                            child.wait()
            finally:
                release.set()
                server.shutdown()
                thread.join()
        info = paths.count(INFO)
        protected = [p for p in paths if p != INFO]
        print("desktop" if desktop else "kit", case, "exit", child.returncode, "info", info,
              "auth/time", probes, "protected", protected, "barriers", barriers,
              round(time.monotonic() - start, 2), "s", flush=True)
        check(not errors and child.returncode == 0, (case, errors, child.returncode))
        if desktop:
            check((root / "tree.json").stat().st_size > 0, "missing headless tree")
        if not desktop and case in RETIRE:
            check(paths == ["/held", INFO, "/fresh", "/again", "/media.mp4", "POST " + TICKET, "HEAD /signed"], paths)
            check(barriers == ["/held", "completed"], barriers)
            return
        check(info and paths[0] == INFO, "missing probe")
        if case in ("stall", "cut"):
            check(barriers == [case] * info, "partial response not flushed")
        if case == "replacement":
            check(info >= 2 and barriers == ["replaced"] * info, barriers)
        if case == "silent":
            check(barriers == [INFO] and paths[:2] == [INFO, INFO], "missing retry")
        if not desktop:
            check(not protected and info == (2 if case == "silent" else 1), paths)
        elif case in ("healthy", "silent", "recover"):
            if case == "recover":
                check(barriers == ["replaced"] and paths[:2] == [INFO, INFO], paths)
            for name in ("project", "session"):
                check("/api/" + name in protected, f"no {name} read")
        else:
            check(info >= 2 and not protected, (info, protected))
        # Stable exact-line controls for the two single-probe kit cases. They are emitted only
        # here, after every Rust and Python assertion above succeeded on this execution, so a
        # failed, skipped or interrupted case never acquires one. The diagnostics above keep
        # their run-varying durations, pids and paths on purpose.
        if desktop or case not in ("silent", "stall"):
            return
        if case == "silent":
            print(f"kit silent recovered requests={info}", flush=True)
        else:
            # Refusal is only discriminating when a valid later reply existed and stayed unused.
            check(answer_mode(len(probes) + 1) == "healthy", "no valid spare response")
            print(f"kit stall refused requests={info} spare=unused", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary")
    parser.add_argument("--only", choices=(*PROBES, *RETIRE, "health", "desktop"))
    args = parser.parse_args()
    for case in (*PROBES, *RETIRE, "health"):
        if args.only and case != args.only:
            continue
        if case == "health":
            subprocess.run([args.binary, case], timeout=10, check=True)
        else:
            observe(args.binary, case)
    if args.only == "desktop":
        for case in (*PROBES, "unknown", "wrong-pid", "wrong-version", "replacement", "recover"):
            observe(args.binary, case, desktop=True)
