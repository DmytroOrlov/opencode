"""Focused recipe regressions. No install, browser, provider or native suite."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile
from unittest.mock import patch

if __package__:
    from . import n
else:
    import n


class NativeRecipeTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name).resolve()
        self.cwd = self.home / "checkout"
        self.cwd.mkdir()
        self.env = n.env_for(self.home / "ephemeral", self.home / "bin")

    def run_python(self, program, seconds=5):
        output = io.StringIO()
        with contextlib.redirect_stderr(output):
            status = n.run_focused([sys.executable, "-c", program], self.cwd, self.env, seconds)
        return status, json.loads(output.getvalue().split("Focused result ")[-1])

    def test_deadlines_preserve_native_flags_and_legacy_commands(self):
        argv = ["bun", "run", "test", "test/session-step.test.ts", "--timeout=30000"]
        for prefix, seconds in (([], 120), (["--quick"], 120), (["--extended"], 1800)):
            self.assertEqual(n.focused_options(prefix + argv), (argv, seconds))
        self.assertEqual(n.focused_options(["/opt/homebrew/bin/bun", "test", "a.test.ts"])[1], 120)
        self.assertEqual(n.focused_options(["bun", "run", "test"])[1], 600)
        self.assertEqual(n.focused_options(["bun", "install", "--frozen-lockfile"])[1], None)
        self.assertEqual(n.focused_options(["cargo", "check", "--locked"])[1], 1800)
        for bad in (["--full", "bun"], ["--extended"], ["--bogus"], ["--quick", "--full"]):
            with self.assertRaises(RuntimeError):
                n.focused_options(bad)

    def test_native_exit_and_no_ambient_credentials(self):
        status, result = self.run_python(
            "import os,sys; assert 'CARGO_HOME' not in os.environ; "
            "assert 'GITHUB_TOKEN' not in os.environ; sys.exit(7)")
        self.assertEqual((status, result["exit"], result["cleanup_errors"]), (7, 7, []))
        self.assertFalse(result["timeout"])
        self.assertEqual(self.run_python("pass")[0], 0)

    def test_timeout_reaps_group_even_if_leader_handles_term_as_success(self):
        status, result = self.run_python("""
import os, pathlib, signal, subprocess, sys, time
child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
def finish(*args):
    child.wait(timeout=2)
    sys.exit(0)
signal.signal(signal.SIGTERM, finish)
pathlib.Path("group").write_text(str(os.getpgrp()))
time.sleep(60)
""", seconds=0.5)
        self.assertEqual((status, result["timeout"], result["exit"]), (124, True, 0))
        self.assertEqual(result["cleanup_errors"], [])
        self.assertEqual(n.group_members(int((self.cwd / "group").read_text())), [])

    def test_stuck_child_escalates_and_cannot_claim_success(self):
        status, result = self.run_python(
            "import signal,time; signal.signal(signal.SIGTERM, signal.SIG_IGN); time.sleep(60)", seconds=0.5)
        self.assertEqual((status, result["timeout"], result["exit"]), (124, True, -signal.SIGKILL))
        self.assertEqual(result["cleanup_errors"], [])

    def test_public_quick_mode_keeps_command_and_package_directory(self):
        actual = tempfile.TemporaryDirectory
        def temporary(**kwargs):
            return actual(dir=self.home)
        def tools(work):
            return work / "bin", {}
        args = ["n.py", "--quick", sys.executable, "-c",
                "import sys,pathlib; pathlib.Path('args').write_text(repr(sys.argv[1:]))",
                "user text", "--timeout=30000"]
        output = io.StringIO()
        with patch.object(n.sys, "platform", "darwin"), patch.object(n.sys, "argv", args), \
                patch.object(n.tempfile, "TemporaryDirectory", side_effect=temporary), \
                patch.object(n, "prepare_tools", side_effect=tools), patch.object(Path, "home", return_value=self.home), \
                patch.object(Path, "cwd", return_value=self.cwd), contextlib.redirect_stderr(output):
            self.assertEqual(n.main(), 0)
        self.assertEqual((self.cwd / "args").read_text(), repr(args[-2:]))
        self.assertIn('"limit_seconds": 120', output.getvalue())

    def test_term_to_wrapper_stops_child_and_restores_handlers(self):
        previous = signal.getsignal(signal.SIGTERM)
        status, result = self.run_python(
            "import os, signal, time; os.kill(os.getppid(),signal.SIGTERM); time.sleep(60)")
        self.assertIs(signal.getsignal(signal.SIGTERM), previous)
        self.assertEqual((status, result["interrupted"], result["cleanup_errors"]), (143, 15, []))
        self.assertFalse(result["timeout"])

    def test_term_at_each_wait_boundary_retains_focused_result(self):
        # Record the actual path through a successful wait, then interrupt at each line,
        # including the boundaries around Popen.wait. No sleeps or source line numbers.
        def observe(target=None):
            points = []

            def trace(frame, event, arg):
                if frame.f_code is n.Cancellation.wait.__code__:
                    if event not in ("line", "return"):
                        return trace
                    point = (event, frame.f_lineno)
                elif (frame.f_code is subprocess.Popen.wait.__code__ and event == "call"
                      and frame.f_back.f_code is n.Cancellation.wait.__code__):
                    point = ("inside", frame.f_lineno)
                else:
                    return None
                points.append(point)
                if point == target and points.count(point) == 1:
                    signal.raise_signal(signal.SIGTERM)
                return trace

            previous = sys.gettrace()
            try:
                sys.settrace(trace)
                # Keep the process live during early interruptions to exercise actual cleanup.
                program = "import time; time.sleep(30)" if target in before_exit else "pass"
                status, result = self.run_python(program)
            finally:
                sys.settrace(previous)
            return points, status, result

        before_exit = set()
        points, status, _ = observe()
        self.assertEqual(status, 0)
        self.assertEqual({p[0] for p in points}, {"line", "inside", "return"})
        inside = next(i for i, point in enumerate(points) if point[0] == "inside")
        before_exit.update(points[:inside + 1])
        for point in dict.fromkeys(points):
            with self.subTest(at=point):
                reached, status, result = observe(point)
                self.assertIn(point, reached)
                self.assertEqual((status, result["interrupted"], result["cleanup_errors"]), (143, 15, []))
                self.assertEqual(result["exit"], -signal.SIGTERM if point in before_exit else 0)
                self.assertFalse(result["timeout"])

    def ai_profile(self, typecheck_exit=0):
        # Real process groups, status collection and ZIP writer. Stand in only for
        # source setup and package commands inside this disposable directory.
        work = self.home / "work"
        private = work / "bin"
        private.mkdir(parents=True)
        git = private / "git"
        git.write_text("#!/bin/sh\nset -e\nmkdir -p packages/ai\ntouch bun.lock\n")
        git.chmod(0o700)
        bun = private / "bun"
        bun.write_text(f"""#!/bin/sh
case "$*" in
  "install --frozen-lockfile") exit 0 ;;
  "run typecheck") exit {typecheck_exit} ;;
  "run test") echo '1 pass'; echo '0 fail' ;;
  *) exit 99 ;;
esac
""")
        bun.chmod(0o700)
        source = {"head": "fixture-head", "tree": "fixture-tree"}
        plan = [lane for lane in n.PLAN if lane["cwd"] == "packages/ai"]
        tools = {"node": {"version": n.REQUIRED_NODE_VERSION, "path": "node", "sha256": "fixture"}}
        output = io.StringIO()
        mkstemp = tempfile.mkstemp
        with (patch.object(n, "PLAN", plan),
              patch.object(n, "identity", return_value=source),
              patch.object(n, "clean_tracked", return_value=True),
              patch.object(n, "review_plan", return_value=[]),
              patch.object(n, "active_exclusions", return_value=([], [])),
              patch.object(n, "known_flaky_exclusions", return_value=([], {})),
              patch.object(n, "cache_env", side_effect=lambda env, **kwargs: env),
              patch.object(n.tempfile, "mkstemp", side_effect=lambda **kw: mkstemp(**dict(kw, dir=self.home))),
              patch.dict(os.environ, {"FORKSYNC_VALIDATION_RESULTS_DIR": str(self.home / "results")}),
              contextlib.redirect_stdout(output), contextlib.redirect_stderr(io.StringIO())):
            code = n.full(self.cwd, work, private, tools)
        path = Path(output.getvalue().strip())
        self.assertEqual(path.read_bytes(), (self.home / "results" / path.name).read_bytes())
        with ZipFile(path) as archive:
            receipt = json.loads(archive.read("receipt.json"))
            records = json.loads(archive.read("commands.json"))
            for record in records:
                self.assertEqual(record["source"], source)
                self.assertEqual(record["cleanup_errors"], [])
                self.assertEqual(record["sha256"], hashlib.sha256(archive.read(record["log"])).hexdigest())
        self.assertEqual(receipt["pending"], [])
        self.assertEqual(receipt["exit"], code)
        self.assertEqual([r["id"] for r in records[4:]], ["packages-ai-typecheck", "packages-ai"])
        return receipt, records

    def test_failed_typecheck_survives_passing_tests(self):
        receipt, records = self.ai_profile(typecheck_exit=7)
        check, tests = records[4:]
        self.assertEqual((check["exit"], check["ok"], tests["exit"], tests["ok"]), (7, False, 0, True))
        self.assertNotIn("counts", check)
        self.assertEqual(tests["counts"]["pass"], 1)
        self.assertEqual(receipt["status"], "NATIVE_PROFILE_RESULTS_COLLECTED")
        self.assertFalse(receipt["all_selected_commands_green"])
        self.assertEqual((receipt["exit"], receipt["qualification"]), (1, "NOT_ESTABLISHED"))

    def test_interrupt_writing_receipt_invalidates_unpublished_archive(self):
        dump = n.dump
        injected = False

        def interrupt(path, data):
            nonlocal injected
            dump(path, data)
            if path.name == "receipt.json" and not injected:
                injected = True
                signal.raise_signal(signal.SIGTERM)

        with patch.object(n, "dump", side_effect=interrupt):
            receipt, records = self.ai_profile()
        self.assertTrue(injected)
        self.assertTrue(all(r["ok"] for r in records))
        self.assertEqual((receipt["status"], receipt["exit"]), ("HOLD", 1))
        self.assertEqual(receipt["interrupted"], signal.SIGTERM)
        self.assertFalse(receipt["all_selected_commands_green"])
        self.assertEqual(receipt["qualification"], "NOT_ESTABLISHED")

    def test_signal_during_publication_keeps_finalized_archive_and_exit_together(self):
        copy = n.shutil.copy2

        def publish(*args):
            signal.raise_signal(signal.SIGTERM)
            return copy(*args)

        with patch.object(n.shutil, "copy2", side_effect=publish) as copied:
            receipt, records = self.ai_profile()
        copied.assert_called_once()
        self.assertTrue(all(r["ok"] for r in records))
        self.assertNotIn("counts", records[4])
        self.assertEqual((receipt["exit"], receipt["qualification"]), (0, "SELECTED_NATIVE_PROFILE_GREEN"))

    def detached_program(self, mode):
        # Model the real client fixture: independently sessioned service,
        # inherited ownership marker, then leader exit/timeout/cancellation.
        return """
import os, pathlib, signal, subprocess, sys, time
child = subprocess.Popen([sys.executable, "-c",
    "import time; time.sleep(60)"], start_new_session=True)
pathlib.Path("detached-pid").write_text(str(child.pid))
""" + {
    "success": "sys.exit(0)",
    "interrupt": "os.kill(os.getppid(), signal.SIGINT); time.sleep(60)",
    "timeout": "time.sleep(60)",
}[mode]

    def assert_detached_stopped(self, cwd):
        pid = int((cwd / "detached-pid").read_text())
        # A zombie awaiting init's reap is already dead and cannot write.
        observation = subprocess.run(["/bin/ps", "-p", str(pid), "-o", "state="],
                                     capture_output=True, text=True)
        try:
            self.assertTrue(observation.returncode != 0 or observation.stdout.strip().startswith("Z"),
                            f"detached process {pid} remains: {observation.stdout}")
        finally:
            if observation.returncode == 0 and not observation.stdout.strip().startswith("Z"):
                os.kill(pid, signal.SIGKILL)

    def test_detached_descendants_cleaned_even_after_leader_exit_and_other_scope_survives(self):
        unrelated_env = n.command_env(self.env)
        unrelated = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"],
                                      cwd=self.cwd, env=unrelated_env, start_new_session=True)
        try:
            for mode, expected in (("success", 0), ("timeout", 124), ("interrupt", 130)):
                with self.subTest(mode=mode):
                    status, result = self.run_python(self.detached_program(mode),
                                                     seconds=0.5 if mode == "timeout" else 5)
                    self.assertEqual((status, result["cleanup_errors"]), (expected, []), result)
                    self.assert_detached_stopped(self.cwd)
                    self.assertIsNone(unrelated.poll())
        finally:
            unrelated.terminate()
            unrelated.wait(timeout=5)

    def test_detached_child_ignoring_term_is_escalated(self):
        program = """
import pathlib, subprocess, sys, time
child = subprocess.Popen([sys.executable, "-c",
    "import pathlib,signal,time; signal.signal(signal.SIGTERM,signal.SIG_IGN); "
    "pathlib.Path('ready').touch(); time.sleep(60)"], start_new_session=True)
pathlib.Path("detached-pid").write_text(str(child.pid))
while not pathlib.Path("ready").exists():
    time.sleep(0.01)
"""
        status, result = self.run_python(program)
        self.assertEqual((status, result["cleanup_errors"]), (0, []), result)
        self.assert_detached_stopped(self.cwd)

    def test_unbounded_focused_command_also_owns_detached_children(self):
        status, result = self.run_python(self.detached_program("success"), seconds=None)
        self.assertEqual((status, result["limit_seconds"], result["cleanup_errors"]), (0, None, []))
        self.assert_detached_stopped(self.cwd)

    def test_full_interrupt_retains_real_exit_final_log_and_no_next_lane(self):
        source = {"head": "fixture-head", "tree": "fixture-tree"}
        work = self.home / "work"
        work.mkdir()
        actual_popen = subprocess.Popen
        launched = []

        def dispatch(argv, **kwargs):
            if argv[:2] == ["git", "init"]:
                launched.append(argv)
                return actual_popen([sys.executable, "-c", self.detached_program("interrupt")], **kwargs)
            return actual_popen(argv, **kwargs)

        output = io.StringIO()
        mkstemp = tempfile.mkstemp
        def local_archive(**kwargs):
            return mkstemp(**dict(kwargs, dir=self.home))
        with patch.object(n, "identity", return_value=source), patch.object(n, "clean_tracked", return_value=True), \
                patch.object(n.tempfile, "mkstemp", side_effect=local_archive), \
                patch.object(n, "cache_env", side_effect=lambda env, **kwargs: env), \
                patch.object(n.subprocess, "Popen", side_effect=dispatch), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(io.StringIO()):
            code = n.full(self.cwd, work, work / "bin", {})
        self.assertEqual(code, 1)
        archive = Path(output.getvalue().strip())
        self.addCleanup(archive.unlink)
        with ZipFile(archive) as z:
            receipt = json.loads(z.read("receipt.json"))
            records = json.loads(z.read("commands.json"))
            self.assertEqual((receipt["status"], receipt["interrupted"], receipt["exit"]), ("HOLD", signal.SIGINT, 1))
            self.assertTrue(receipt["pending"])
            self.assertFalse(receipt["all_selected_commands_green"])
            self.assertEqual(len(records), 1)
            self.assertEqual(len(launched), 1)
            command = records[0]
            self.assertEqual((command["id"], command["source"], command["interrupted"]), ("git-init", source, signal.SIGINT))
            self.assertEqual(command["exit"], -signal.SIGTERM)
            self.assertEqual(command["cleanup_errors"], [])
            self.assertFalse(command["ok"])
            self.assertEqual(command["sha256"], hashlib.sha256(z.read(command["log"])).hexdigest())
        self.assert_detached_stopped(work / "repo")

    def test_cleanup_failure_cannot_pass(self):
        with patch.object(n, "stop", return_value=["unresolved group"]):
            status, result = self.run_python("pass")
        self.assertEqual((status, result["exit"], result["cleanup_errors"]), (125, 0, ["unresolved group"]))

    def test_cargo_reuses_only_its_private_checkout_cache(self):
        sibling = self.home / "other"
        sibling.mkdir()
        for root in (self.cwd, sibling):
            subprocess.run(["git", "init", "-q", str(root)], check=True)
        package = self.cwd / "nested"
        package.mkdir()
        with patch.object(Path, "home", return_value=self.home), patch.dict(os.environ, {
            "CARGO_HOME": str(self.home / ".cargo"), "CARGO_TARGET_DIR": "/wrong",
        }):
            # A real stub captures the exact environment after the normalizer.
            cargo = self.home / "cargo"
            cargo.write_text("#!/bin/sh\nprintf '%s\\n' \"$CARGO_HOME\" \"$HOME\" \"$CARGO_TARGET_DIR\" > seen\n")
            cargo.chmod(0o700)
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(n.run_focused([str(cargo), "check", "--locked"], package, self.env, 5), 0)
            cached, isolated, target = (package / "seen").read_text().splitlines()
            self.assertEqual(cached, n.cargo_cache(self.cwd))
            self.assertNotEqual(cached, n.cargo_cache(sibling))
            self.assertNotEqual(cached, os.environ["CARGO_HOME"])
            self.assertEqual(isolated, str(self.home / "ephemeral"))
            self.assertEqual(target, "")
            self.assertFalse(Path(cached).is_relative_to(self.cwd))
            for name in ("credentials.toml", "config.toml", "config", "credentials"):
                path = Path(cached) / name
                path.touch()
                with self.assertRaises(RuntimeError):
                    n.cargo_cache(self.cwd)
                path.unlink()
            (Path(cached) / "registry").symlink_to(self.home)
            with self.assertRaises(RuntimeError):
                n.cargo_cache(self.cwd)

    def test_no_argument_and_explicit_full_share_the_only_full_runner(self):
        with patch.object(n.sys, "platform", "darwin"), patch.object(n, "prepare_tools", return_value=(None, {})), \
                patch.object(n.tempfile, "TemporaryDirectory", return_value=contextlib.nullcontext(self.home)), \
                patch.object(n, "full", return_value=17) as full, patch.object(n, "git", return_value=b"/repo\n"), \
                patch.object(n, "clean_tracked", return_value=True), patch.object(n, "review_plan") as plan:
            for args in ([], ["--full"]):
                with patch.object(n.sys, "argv", ["n.py", *args]):
                    self.assertEqual(n.main(), 17)
            with patch.object(n.sys, "argv", ["n.py", "--quick"]):
                self.assertEqual(n.main(), 0)
            plan.assert_called_once_with(Path("/repo"))
            self.assertEqual(full.call_count, 2)


if __name__ == "__main__":
    unittest.main()
