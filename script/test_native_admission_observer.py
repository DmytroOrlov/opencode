"""Synthetic output-contract checks for the native admission observer.

These drive the real `script/observations/native-admission/observe.py` against a scripted
loopback client instead of the Rust product. They establish only that the observer emits
each stable control line exactly when its own assertions succeeded, and never otherwise.
They are not native product evidence and never qualify a candidate; the discriminating
product controls live in `docs/fork/validation.md` and need the real build.

Run from the repository root: `python3 -B -m unittest script.test_native_admission_observer`
"""
import base64
import contextlib
import importlib.util
import io
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

OBSERVER = Path(__file__).with_name("observations") / "native-admission" / "observe.py"
SILENT = "kit silent recovered requests=2"
STALL = "kit stall refused requests=1 spare=unused"
CONTROLS = (SILENT, STALL)

# A scripted client. It performs the request sequence in STUB_PLAN and nothing else: no
# deadline, retry or body-classification policy belongs to it, and none is asserted here.
STUB = '''#!/usr/bin/env python3
import base64, json, os, socket, sys

args = sys.argv[1:]
if args and args[0] == "--live":
    registry = json.load(open(os.path.join(os.environ["XDG_STATE_HOME"], "opencode", "service.json")))
    url, tree = registry["url"], args[2]
else:
    url, tree = args[1], None

host, port = url.split("://", 1)[1].split(":")
auth = "Basic " + base64.b64encode(b"opencode:first").decode()
for step in json.loads(os.environ["STUB_PLAN"]):
    sock = socket.create_connection((host, int(port)), 5)
    sock.settimeout(step.get("wait", 5))
    sock.sendall(f"GET {step['path']} HTTP/1.1\\r\\nHost: {host}:{port}\\r\\nAuthorization: {auth}\\r\\n\\r\\n".encode())
    try:
        while sock.recv(4096):
            pass
    except OSError:
        pass
    sock.close()

if tree:
    open(tree, "w").write("{}")
sys.exit(int(os.environ.get("STUB_EXIT", "0")))
'''

INFO = "/api/info"
# The responder withholds the first response, so a client that gives up and asks again is
# answered. A stalled response stays open until the observation releases it.
SILENT_PLAN = [dict(path=INFO, wait=1.0), dict(path=INFO)]
STALL_PLAN = [dict(path=INFO, wait=1.0)]
CUT_PLAN = [dict(path=INFO)]
HEALTHY_PLAN = [dict(path=INFO)]
SPARE_CONSUMED_PLAN = [dict(path=INFO, wait=1.0), dict(path=INFO)]
DESKTOP_STALL_PLAN = [dict(path=INFO, wait=1.0), dict(path=INFO, wait=1.0)]


def load_observer():
    spec = importlib.util.spec_from_file_location("native_admission_observer", OBSERVER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class ObserverOutputContract(unittest.TestCase):
    def setUp(self):
        self.observer = load_observer()
        temporary = tempfile.TemporaryDirectory(prefix="na-observer-")
        self.addCleanup(temporary.cleanup)
        self.work = Path(temporary.name).resolve()
        self.stub = self.work / "client"
        self.stub.write_text(STUB)
        self.stub.chmod(self.stub.stat().st_mode | stat.S_IXUSR)

    def run_case(self, case, plan, exit_status=0, desktop=False):
        """Observe one case and return its emitted lines."""
        out = io.StringIO()
        failure = None
        binary = self.stub
        previous = Path.cwd()
        try:
            if desktop:
                # The observer resolves the read-only process relative to its own directory.
                binary = self.work / "target/debug/opencode-desktop"
                binary.parent.mkdir(parents=True)
                binary.write_text(STUB)
                binary.chmod(binary.stat().st_mode | stat.S_IXUSR)
                os.chdir(self.work)
            with patch.dict(os.environ, STUB_PLAN=json.dumps(plan), STUB_EXIT=str(exit_status)), contextlib.redirect_stdout(out):
                self.observer.observe(str(binary), case, desktop=desktop)
        except RuntimeError as error:
            failure = error
        finally:
            os.chdir(previous)
        return out.getvalue().splitlines(), failure

    def emitted(self, lines):
        return [line for line in lines if line in CONTROLS]

    def test_reading_the_guide_does_not_supply_execution_evidence(self):
        guide = Path(__file__).resolve().parents[1] / "docs/fork/validation.md"
        text = guide.read_text(encoding="utf-8")
        for line in CONTROLS:
            self.assertIn(line, text)
            self.assertNotIn(line, text.splitlines())

    def test_silent_recovery_emits_only_its_control(self):
        lines, failure = self.run_case("silent", SILENT_PLAN)
        self.assertIsNone(failure, lines)
        self.assertEqual(self.emitted(lines), [SILENT])

    def test_stall_refusal_emits_only_its_control(self):
        lines, failure = self.run_case("stall", STALL_PLAN)
        self.assertIsNone(failure, lines)
        self.assertEqual(self.emitted(lines), [STALL])

    def test_repeated_executions_emit_identical_controls(self):
        for case, plan, control in (("silent", SILENT_PLAN, SILENT), ("stall", STALL_PLAN, STALL)):
            for _ in range(2):
                lines, failure = self.run_case(case, plan)
                self.assertIsNone(failure, lines)
                self.assertEqual(self.emitted(lines), [control])

    def test_unrelated_selections_emit_no_control(self):
        for case, plan in (("healthy", HEALTHY_PLAN), ("cut", CUT_PLAN)):
            lines, failure = self.run_case(case, plan)
            self.assertIsNone(failure, lines)
            self.assertEqual(self.emitted(lines), [], (case, lines))

    def test_cut_cannot_stand_in_for_stall(self):
        lines, failure = self.run_case("cut", CUT_PLAN)
        self.assertIsNone(failure, lines)
        self.assertNotIn(STALL, lines)

    def test_failed_child_never_acquires_a_control(self):
        for case, plan in (("silent", SILENT_PLAN), ("stall", STALL_PLAN)):
            lines, failure = self.run_case(case, plan, exit_status=3)
            self.assertIsNotNone(failure, lines)
            self.assertEqual(self.emitted(lines), [], (case, lines))

    def test_consumed_spare_response_never_acquires_the_stall_control(self):
        # The child succeeds, but it asked again after the partial body and used the valid reply.
        lines, failure = self.run_case("stall", SPARE_CONSUMED_PLAN)
        self.assertIsNotNone(failure, lines)
        self.assertEqual(self.emitted(lines), [], lines)

    def test_desktop_execution_emits_no_kit_control(self):
        lines, failure = self.run_case("stall", DESKTOP_STALL_PLAN, desktop=True)
        self.assertIsNone(failure, lines)
        self.assertEqual(self.emitted(lines), [], lines)

    def test_command_exit_status_stays_authoritative(self):
        def command(case, plan):
            env = dict(os.environ, STUB_PLAN=json.dumps(plan), STUB_EXIT="0")
            return subprocess.run(
                [sys.executable, str(OBSERVER), str(self.stub), "--only", case],
                env=env, capture_output=True, text=True, timeout=120,
            )

        passed = command("silent", SILENT_PLAN)
        self.assertEqual(passed.returncode, 0, passed.stdout + passed.stderr)
        self.assertIn(SILENT, passed.stdout.splitlines())

        failed = command("stall", SPARE_CONSUMED_PLAN)
        self.assertNotEqual(failed.returncode, 0)
        self.assertNotIn(STALL, failed.stdout.splitlines())


if __name__ == "__main__":
    unittest.main()
