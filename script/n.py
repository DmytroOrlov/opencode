#!/usr/bin/env python3
"""OpenCode native macOS validation recipe (qualification candidate).

    python3 n.py --full                # exceptional whole-profile check of HEAD
    python3 n.py --self-test           # test setup logic without installing tools
    python3 n.py --quick               # review the committed plan, no tests
    python3 n.py --prepare             # operator: provision before controlled use
    python3 n.py --quick bun run test test/example.test.ts
    python3 n.py --extended cargo check --locked
    python3 ../../script/n.py --native-admission   # from packages/desktop
    python3 ../../script/n.py --telemetry-lifecycle # from packages/desktop
    python3 n.py bun run test ...      # exact native argv, current cwd

Ordinary updates use focused commands. Only --full starts the full profile.
Full mode tests a disposable checkout of committed HEAD; no source edits,
no fixture rewrites, no retries, no invented suite aliases. Addressed commands
use the actual current checkout and locked dependencies. Their native output
and exit are preserved on completion. A focused timeout, interruption or
unverified cleanup fails the invocation. The caller retains the output.

Environment: isolated HOME/XDG/TMPDIR, real modern Bash, pinned reviewed Bun,
Node 24 for CI install/unit jobs and the exact CLI runtime for its network gates.
Tool paths, versions and SHA256 are recorded, not assumed qualified.
Missing tools are provisioned privately outside controlled execution.
This is execution hygiene, not a security sandbox or acceptance verdict.
Reviewed native script definitions. Command changes stop full mode for review.
Explicit baseline exclusions and evidence-bound flaky quarantine apply only in full mode.
Changed premises reopen the quarantined tests; focused runs retain native selection.
This profile does not certify excluded behavior or a packaged release.
Full mode prints the results archive path. The caller owns archival.
Optional public *_BIN variables override executable discovery;
an invalid explicit override fails instead of silently falling back.
The default recipe is for the reviewed OpenCode macOS profile only.
"""
import fcntl
import hashlib
import json
from contextlib import contextmanager, nullcontext
from functools import lru_cache
import os
import platform
import pwd
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid
import zipfile
from pathlib import Path

PATH = '/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin'

# Change the base to the agreed E before shaping. It is also the hook's base.
UPSTREAM_BASE = '9b31adad77abef9b98e00ac0453dd05cc91c4e41'

# Keep these assignments literal. External preparation reads the AST only.
REQUIRED_NODE_VERSION = 'v26.4.0'

PLAN = [{'id': 'packages-ai-typecheck', 'cwd': 'packages/ai', 'argv': ['bun', 'run', 'typecheck'], 'kind': 'typecheck'},
 {'id': 'packages-ai', 'cwd': 'packages/ai', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-cli', 'cwd': 'packages/cli', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-client', 'cwd': 'packages/client', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-codemode', 'cwd': 'packages/codemode', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-core', 'cwd': 'packages/core', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-data-app', 'cwd': 'packages/data/app', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-data-core', 'cwd': 'packages/data/core', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-data-server', 'cwd': 'packages/data/server', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-http-recorder',
  'cwd': 'packages/http-recorder',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-httpapi-codegen',
  'cwd': 'packages/httpapi-codegen',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-latex', 'cwd': 'packages/latex', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-locale', 'cwd': 'packages/locale', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-merman', 'cwd': 'packages/merman', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-nav-menus', 'cwd': 'packages/nav-menus', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-plugin', 'cwd': 'packages/plugin', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-plugin-browser',
  'cwd': 'packages/plugin-browser',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-plugins-cloudflare-artifacts',
  'cwd': 'packages/plugins/cloudflare-artifacts',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-plugins-s3-artifacts',
  'cwd': 'packages/plugins/s3-artifacts',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-plugins-vercel-artifacts',
  'cwd': 'packages/plugins/vercel-artifacts',
  'argv': ['bun', 'run', 'test'],
  'kind': 'bun'},
 {'id': 'packages-protocol', 'cwd': 'packages/protocol', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-schema', 'cwd': 'packages/schema', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-script', 'cwd': 'packages/script', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-sdk', 'cwd': 'packages/sdk', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-server', 'cwd': 'packages/server', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-simulation', 'cwd': 'packages/simulation', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-theme', 'cwd': 'packages/theme', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-tui', 'cwd': 'packages/tui', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-ui', 'cwd': 'packages/ui', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'packages-util', 'cwd': 'packages/util', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'services-legacy', 'cwd': 'services/legacy', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'services-site', 'cwd': 'services/site', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'services-update', 'cwd': 'services/update', 'argv': ['bun', 'run', 'test'], 'kind': 'bun'},
 {'id': 'cli-rs-plugin-compat',
  'cwd': 'packages/cli-rs',
  'argv': ['bun', 'test', './crates/plugin/src/pipe/compat.test.ts'],
  'kind': 'bun'},
 {'id': 'cli-rs-machines-deep',
  'cwd': 'packages/cli-rs',
  'argv': ['bun', 'run', 'parity:machines:deep'],
  'kind': 'bun'},
 {'id': 'test-lint-rules', 'cwd': '.', 'argv': ['bun', 'run', 'test:lint-rules'], 'kind': 'rule-tests'},
 {'id': 'test-effect-simplification-rules',
  'cwd': '.',
  'argv': ['bun', 'run', 'test:effect-simplification-rules'],
  'kind': 'rule-tests'},
 {'id': 'native-setup', 'cwd': '.', 'argv': ['python3', '-B', 'script/n.py', '--self-test'], 'kind': 'tool'},
 {'id': 'client-generated',
  'cwd': 'packages/client',
  'argv': ['bun', 'run', 'check:generated'],
  'kind': 'generated'},
 {'id': 'protocol-generated',
  'cwd': 'packages/protocol',
  'argv': ['bun', 'run', 'check:generated'],
  'kind': 'generated'},
 {'id': 'rust-ai-rs',
  'cwd': 'packages/ai-rs',
  'argv': ['cargo', 'test', '-p', 'opencode-ai', '--all-features'],
  'kind': 'cargo'},
 {'id': 'desktop-guardrails',
  'cwd': 'packages/desktop',
  'argv': ['bash', 'scripts/guardrails.sh'],
  'kind': 'guardrails'},
 {'id': 'desktop-cargo-check',
  'cwd': 'packages/desktop',
  'argv': ['cargo', 'check', '-p', 'opencode-desktop', '-p', 'opencode-pickers', '-p', 'opencode-kit', '-p', 'opencode-servers', '-p', 'session-view', '--examples'],
  'kind': 'cargo'},
 {'id': 'bun-version', 'cwd': '.', 'argv': ['bun', '--version'], 'kind': 'tool'},
 {'id': 'core-generated', 'cwd': 'packages/core', 'argv': ['bun', 'run', 'migration', '--check'], 'kind': 'generated'},
 {'id': 'registry', 'cwd': 'packages/core', 'argv': ['bun', 'run', 'script/check-registry.ts'], 'kind': 'database'},
 {'id': 'desktop-build', 'cwd': 'packages/desktop', 'argv': ['cargo', 'build', '--locked', '-p', 'opencode-desktop'], 'kind': 'cargo'},
 {'id': 'native-admission', 'cwd': 'packages/desktop', 'argv': ['--native-admission'], 'kind': 'admission'},
 {'id': 'native-service', 'cwd': 'packages/desktop', 'argv': ['node', '../cli/test/fixture/tls-ca-mode/native-service.mjs'], 'kind': 'service'},
 {'id': 'archive-kit', 'cwd': 'packages/desktop', 'argv': ['bash', '../../fixtures/fork/native-admission/run.sh'], 'kind': 'admission'},
 {'id': 'archive-desktop', 'cwd': 'packages/desktop', 'argv': ['bash', '../../fixtures/fork/native-admission/run.sh', '--only', 'desktop'], 'kind': 'admission'},
 {'id': 'telemetry-lifecycle', 'cwd': 'packages/desktop', 'argv': ['--telemetry-lifecycle'], 'kind': 'cargo'},
 {'id': 'web-check', 'cwd': 'packages/desktop', 'argv': ['pwsh', '-NoProfile', '-File', 'scripts/web.ps1', '-Check'], 'kind': 'web'},
 {'id': 'web-build', 'cwd': 'packages/desktop', 'argv': ['pwsh', '-NoProfile', '-File', 'scripts/web.ps1', '-Dev', '-NoServe'], 'kind': 'web'},
 {'id': 'web-telemetry', 'cwd': '.', 'argv': ['node', 'packages/cli/test/fixture/telemetry.mjs'], 'kind': 'browser'},
 {'id': 'web-resume', 'cwd': '.', 'argv': ['node', 'packages/cli/test/fixture/resume.mjs'], 'kind': 'browser'},
 {'id': 'archive-models', 'cwd': '.', 'argv': ['node', 'fixtures/fork/served-web/observe.mjs', 'models'], 'kind': 'browser'},
 {'id': 'archive-telemetry', 'cwd': '.', 'argv': ['node', 'fixtures/fork/served-web/observe.mjs', 'telemetry'], 'kind': 'browser'},
 {'id': 'archive-reconnect', 'cwd': '.', 'argv': ['node', 'fixtures/fork/served-web/reconnect.mjs'], 'kind': 'browser'},
 {'id': 'changed-typescript', 'cwd': '.', 'argv': ['bun', 'x', '--no-install', 'oxlint', '--threads=2', '--format', 'json'], 'kind': 'static'},
 {'id': 'pre-push', 'cwd': '.', 'argv': ['sh', '.husky/pre-push'], 'kind': 'hook'}]

# These are observations made by the project checks, separate from their exits.
OBSERVATIONS = {
    "registry": ["compaction retained=2 deleted=2 fabricated=0",
                 "registry reapply writes=0"],
    "native-admission": ["kit silent recovered requests=2", "kit stall refused requests=1 spare=unused",
                         "kit same retired held=queued=new=AuthorityRetired fresh=ok",
                         "kit rotate retired held=queued=new=AuthorityRetired fresh=ok",
                         "kit retired file=media=bytes=upload=AuthorityRetired staging=clean fresh=ok preview=GET+HEAD",
                         "kit retired rpc=AuthorityRetired browser=MCP=closed upgrades=0 frames=0 fresh=ok"],
    # The observer emits a stable line after each case passes its assertions.
    "native-service": ["desktop managed passed " + mode for mode in ("bundled", "system", "missing", "unknown", "pid", "version", "rotate", "once")]
                      + ["desktop snapshot waited for system", "desktop snapshot waited for once",
                         "desktop managed reads=bundled,once refused=system,missing,unknown,pid,version,rotate",
                         "desktop titlebar bundled=horizontal hidden=vertical refused=unknown plugin=en,ar"],
    "archive-kit": ["kit silent recovered requests=2", "kit stall refused requests=1 spare=unused",
                    "sidecar: denial rejects joiner, verification revokes, absence stays distinct"],
    "archive-models": ["superseded Beta aborted, Gamma released", "Beta committed, current Gamma aborted",
                       "RTL collision resolved without a fallback write"],
    "archive-telemetry": ["de context 30%", "en context 30%", "first Alpha 503", "terminal beta 22.1", "terminal alpha 1234.5"],
    "archive-reconnect": ["LIVE SLOT CLEARED after reconnect", "context 30% (fresh prefill after reconnect)",
                          "second generation completed, live slot removed"],
    "telemetry-lifecycle": ["telemetry member=retained server=discarded sibling=fresh other=unchanged reconnect=reset",
                            "telemetry deleted=parent+child+grandchild unrelated=retained completed=retained",
                            "telemetry backlog=pending+receiver epoch=reset link=latest same=retained"],
    "web-resume": [phase + " gap=15000 discarded late=5 empty fresh=10%,30% SSE=1" for phase in ("prefill", "decode")] + [
        "deleted parent child=30% finished=empty", "reload canceled=200 incomplete replacement=200 finished reads=2",
        "reconnected gap=15000 restarted=1 fresh=30% SSE=2"],
    "web-telemetry": ["Choose model: Alpha Escape/Enter reopened, pointer returned to prompt",
                      "Choose fallback model: None Escape/Enter reopened, pointer returned to prompt",
                      "reloaded Beta Gamma without a fallback rewrite",
                      "title=Alpha foreground=Beta refused by content fallback=Gamma",
                      "reloaded Gamma Beta without a fallback rewrite",
                      "en turn=Beta-refused,Gamma-tool,Beta-final rates=456.7,1234.5 hover=last",
                      "de turn=Beta-refused,Gamma-tool,Beta-final rates=456.7,1234.5 hover=last",
                      "served Web prefill=30% live=one estimate cleared completed=Gamma hover=1,234.5 tok/s",
                      "served Web keyboard=Gamma mouse=Beta refused=Beta completed=Gamma touch=Gamma/Beta persisted"],
}

def missing_observations(label, log, argv, env):
    if label in ("client-generated", "core-generated"):
        # The Client generator can otherwise exit zero after skipping Rust.
        markers = (["script/generate.ts", "api: ", "flags: ", "plugin-types-ts: ", "js-host: "]
                   if label == "client-generated" else ["incremental.config.ts", "full.config.ts"])
        text = log.read_text(errors="replace")
        return [s for s in markers if s not in text]
    if label in ("archive-kit", "archive-desktop"):
        cases = ["healthy", "silent", "stall", "cut", "unauthorized", "malformed", "html", "system"]
        cases += ["same", "rotate"] if label == "archive-kit" else ["unknown", "wrong-pid", "wrong-version", "replacement", "recover"]
        lines = log.read_text(errors="replace").splitlines()
        cases = [label.removeprefix("archive-") + " " + case + " exit 0 info " for case in cases]
        return [s for s in cases if not any(line.startswith(s) for line in lines)] + [s for s in OBSERVATIONS.get(label, []) if s not in lines]
    if label == "changed-typescript":
        count = len(argv) - argv.index("--") - 1
        try:
            report = json.loads(log.read_bytes())
        except ValueError:
            return ["Oxlint report"]
        return [] if isinstance(report, dict) and report.get("number_of_files") == count else [f"{count} changed files"]
    if label == "pre-push":
        # The native selector can exit zero after skipping a clone without dev refs.
        compared = re.search(rf"^lint:changed: .+ since {UPSTREAM_BASE[:10]}$", log.read_text(errors="replace"), re.M)
        return [] if compared else ["lint:changed base comparison"]
    if label == "web-check":
        return [] if re.search(r"^web clock: [1-9]\d* files in [1-9]\d* crates,", log.read_text(), re.M) else ["Web clock scan"]
    if label == "web-build":
        return [] if re.search(r"^Built debug: app_bg.wasm [1-9]", log.read_text(), re.M) else ["development Wasm build"]
    if label not in OBSERVATIONS:
        return []
    lines = set(log.read_text(errors="replace").splitlines())
    required = OBSERVATIONS[label]
    if label == "registry":
        required = [*required, "existing database env_secret " + env["OPENCODE_TEST_ENV_SECRET"]]
    return [line for line in required if line not in lines]

EXCLUSIONS = [
 {
  "lane": "sdks/vscode test",
  "reason": "vscode-test launches VS Code",
  "status": "NOT_RUN_GUI"
 },
 {
  "lane": "cli-rs Rust / process-daemon Rust",
  "reason": "The CLI-RS Bun compatibility and parity checks do not run the CLI-RS or process-daemon Cargo suites.",
  "status": "NOT_RUN_SEPARATE_LANE"
 },
 {
  "lane": "cli-rs/parity/app/scenarios.test.tsx",
  "reason": "records and rewrites parity cell/JSON fixtures; not an ordinary verification suite",
  "status": "NOT_RUN_RECORDING"
 },
 {
  "lane": "other parity runners and live/performance scripts",
  "reason": "artifact comparison / recording / live / benchmark operations, not package-native test suites; not part of this source baseline",
  "status": "NOT_RUN_SEPARATE_LANE"
 },
 {
  "lane": "compiled Bun/Node SEA, actual packaged Desktop F04, platform-specific release lanes",
  "reason": "artifact qualification separate from this source/headless test run",
  "status": "NOT_RUN_RELEASE"
 },
 {
  "lane": "repository-wide release build/pack",
  "reason": "The hook runs repository lint and typecheck. The selected native and Web builds do not qualify release packages.",
  "status": "NOT_RUN_SEPARATE_LANE"
 }
]

# Review command definitions, including lifecycle and helper scripts, rather than
# manifest blobs. Package versions and dependency updates are exercised by the
# locked install and the native profile. Keep the actual definitions readable.
REVIEWED_SCRIPTS = {
 "package.json": {
  "dev": "bun run --cwd packages/cli src/index.ts",
  "dev:live": "sh -c 'OPENCODE_TUI_CHANNEL=dev OPENCODE_PASSWORD=\"$(opencode service get password)\" exec bun run dev \"$@\" --server \"$(opencode service status)\"' --",
  "dev:vite": "bun run --cwd packages/cli --conditions=browser dev/vite.ts",
  "dev:vite:live": "sh -c 'OPENCODE_TUI_CHANNEL=dev OPENCODE_PASSWORD=\"$(opencode service get password)\" exec bun run dev:vite \"$@\" --server \"$(opencode service status)\"' --",
  "dev:desktop": "cd packages/desktop && cargo run -p opencode-desktop",
  "dev:site": "bun run --cwd services/site dev",
  "lint": "oxlint && ast-grep scan --rule script/ast-grep/dialog-size.yml packages && bun script/check-greys.ts && bun run --cwd packages/core script/provider-packages.ts --check",
  "lint:changed": "bun script/lint-changed.ts",
  "lint:effect-patterns": "ast-grep scan -c script/ast-grep/sgconfig.yml packages/util/src packages/core/src packages/server/src packages/protocol/src packages/cli/src",
  "lint:effect-simplifications": "ast-grep scan -c script/ast-grep/effect-simplifications/sgconfig.yml --off=unused-suppression packages",
  "test:lint-rules": "ast-grep test -c script/ast-grep/sgconfig.yml",
  "test:effect-simplification-rules": "ast-grep test -c script/ast-grep/effect-simplifications/sgconfig.yml",
  "typecheck": "bun turbo typecheck --concurrency=3",
  "typecheck:tsc": "bun turbo typecheck:tsc --concurrency=3",
  "check": "bun run lint && bun run typecheck",
  "typecheck:profile": "bun script/profile-typecheck.ts",
  "typecheck:profile:packages": "bun script/profile-typecheck-packages.ts",
  "pack": "bun run script/pack.ts",
  "upgrade-opentui": "bun run script/upgrade-opentui.ts",
  "postinstall": "bun run --cwd packages/core fix-node-pty",
  "prepare": "husky",
  "random": "echo 'Random script'",
  "sso": "aws sso login --sso-session=opencode --no-browser",
  "test": "echo 'do not run tests from root' && exit 1"
 },
 "packages/ai/package.json": {
  "catalog": "bun run script/catalog.ts",
  "setup:recording-env": "bun run script/setup-recording-env.ts",
  "test": "bun test --timeout 30000 --only-failures",
  "typecheck": "bun check --no-script && bun check --no-script -p tsconfig.types.json && bun run script/promise-surface.ts",
  "typecheck:tsc": "tsc --noEmit && tsc --noEmit -p tsconfig.types.json && bun run script/promise-surface.ts",
  "build": "tsc -p tsconfig.build.json",
  "pack": "bun run script/pack.ts"
 },
 "packages/cli-rs/package.json": {
  "cargo": "bun run script/opentui-native.ts --quiet && cargo",
  "opentui:native": "bun run script/opentui-native.ts",
  "generate": "bun run script/generate.ts",
  "generate:api": "bun run script/generate-api.ts",
  "fixtures": "bun run parity/fixtures.ts",
  "check:drift": "bun run script/drift.ts",
  "check:deny": "cargo deny --workspace --frozen check --hide-inclusion-graph licenses bans sources",
  "check:plugin-types": "bun run script/check-plugin-types.ts",
  "check:advisories": "cargo deny --workspace --locked check --hide-inclusion-graph advisories",
  "parity:acp": "bun run parity/acp/run.ts",
  "parity:cli": "bun run parity/cli/run.ts",
  "parity:pty": "bun run parity/pty/run.ts",
  "parity:sim": "bun run parity/sim/run.ts",
  "live": "sh script/live.sh",
  "perf": "bun run script/perf.ts",
  "parity:machines": "cd parity && bun test ./machines/plugins.test.tsx",
  "parity:machines:deep": "cd parity && PARITY_DEEP=1 bun test ./machines/plugins.test.tsx",
  "parity:typecheck": "tsc --noEmit",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/cli/package.json": {
  "build": "bun run script/build.ts",
  "build:node": "bun run script/build-node.ts",
  "pack": "bun run script/pack.ts",
  "pack:docker": "chmod +x dist/cli-linux-*-musl/bin/opencode && mkdir -p ../../dist/docker && docker buildx build --platform linux/amd64,linux/arm64 --output type=oci,dest=../../dist/docker/opencode-image.tar .",
  "dev": "bun run src/index.ts",
  "test": "bun test --timeout 30000 --only-failures --parallel=2 --no-isolate",
  "typecheck": "bun check --no-script -b",
  "typecheck:tsc": "tsc -b"
 },
 "packages/client/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "generate": "bun run script/generate.ts && bun run --cwd ../cli-rs generate:api",
  "check:generated": "bun run generate && git diff --exit-code -- src/promise/generated src/effect/generated src/effect/api ../cli-rs/crates/api/src/generated ../cli-rs/crates/api-types/src/types.rs ../cli-rs/crates/api-types/src/client.rs ../cli-rs/crates/local/src/generated/flags.rs ../cli-rs/crates/plugin/src/operations.json ../cli-rs/crates/plugin/src/client-samples.json ../cli-rs/crates/plugin/src/script/opencode-plugin.d.ts ../cli-rs/crates/plugin/src/pipe/compat.js ../cli-rs/crates/plugin/src/pipe/compat/events.gen.ts ../cli-rs/crates/plugin/src/pipe/compat/opentui.gen.ts",
  "test": "bun test --timeout 5000",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/codemode/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit",
  "test": "bun test"
 },
 "packages/core/package.json": {
  "db": "bun drizzle-kit",
  "migration": "bun run script/migration.ts",
  "fix-node-pty": "bun run script/fix-node-pty.ts",
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "update-models-snapshot": "bun run script/update-models-snapshot.ts",
  "generate:api-skill": "bun run script/generate-api-skill.ts",
  "test": "bun run script/test.ts",
  "test:tear": "tear test test/instructions/cache/prompt-cache.tear.ts --runs 25 --seed 1",
  "test:tear:long": "tear test test/instructions/cache/prompt-cache.tear.ts --time 10m --runs 1000000 --progress",
  "typecheck": "bun check --no-script -b -p tsconfig.tests.json",
  "typecheck:tsc": "tsc -b tsconfig.json tsconfig.tests.json"
 },
 "packages/data/app/package.json": {
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit",
  "dev": "vite dev --host 0.0.0.0",
  "build": "vite build",
  "build:og": "bun ./script/build-og-worker.ts",
  "start": "vite start",
  "test": "bun test --conditions=solid --only-failures"
 },
 "packages/data/core/package.json": {
  "db:generate": "drizzle-kit generate --config=drizzle.config.ts",
  "db:check-unique-users": "bun src/ensure-unique-users.ts --check",
  "db:ensure-unique-users": "bun src/ensure-unique-users.ts",
  "db:migrate": "bun src/migrate.ts",
  "db:push": "drizzle-kit push --config=drizzle.config.ts",
  "db:studio": "drizzle-kit studio --config=drizzle.config.ts",
  "honeycomb:backfill": "bun src/honeycomb-backfill.ts",
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/data/server/package.json": {
  "sync": "bun src/sync.ts",
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/http-recorder/package.json": {
  "test": "bun test --timeout 30000 --only-failures",
  "typecheck": "bun check --no-script && bun check --no-script -p test/tsconfig.json",
  "typecheck:tsc": "tsc --noEmit && tsc -p test/tsconfig.json --noEmit",
  "build": "bun ./script/build.ts",
  "verify:package": "bun ./script/verify-package.ts"
 },
 "packages/httpapi-codegen/package.json": {
  "test": "bun test --timeout 5000 --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/latex/package.json": {
  "test": "bun test --timeout 30000 --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/locale/package.json": {
  "typecheck": "bun check --no-script",
  "test": "bun test"
 },
 "packages/merman/package.json": {
  "audit:layouts": "bun run script/layout-audit.ts",
  "test": "bun test --timeout 30000 --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/nav-menus/package.json": {
  "typecheck": "bun check --no-script",
  "test": "bun test",
  "brand": "bun script/brand.ts"
 },
 "packages/plugin-browser/package.json": {
  "build": "tsc -p tsconfig.build.json",
  "pack": "bun run script/pack.ts",
  "typecheck": "bun check --no-script -p tsconfig.test.json",
  "typecheck:tsc": "tsc --noEmit -p tsconfig.test.json",
  "test": "bun test"
 },
 "packages/plugin/package.json": {
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit",
  "build": "bun run script/sync-gui-types.ts && tsc -p tsconfig.build.json",
  "pack": "bun run script/pack.ts"
 },
 "packages/plugins/cloudflare-artifacts/package.json": {
  "test": "bun run ../../core/script/test.ts",
  "test:live": "bun test --preload ./test/isolate.ts --timeout=900000 test/live.test.ts",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/plugins/s3-artifacts/package.json": {
  "test": "bun test",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/plugins/vercel-artifacts/package.json": {
  "test": "bun test",
  "test:live": "bun test test/live.test.ts",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/protocol/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "generate": "bun run script/generate-openapi.ts && bun run --cwd ../core generate:api-skill",
  "check:generated": "bun run script/generate-openapi.ts --check",
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/schema/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/script/package.json": {
  "test": "bun test"
 },
 "packages/sdk/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun run ../core/script/test.ts --timeout=5000",
  "typecheck": "bun check --no-script -b",
  "typecheck:tsc": "tsc -b",
  "verify:package": "bun run script/verify-package.ts"
 },
 "packages/server/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun run ../core/script/test.ts",
  "typecheck": "bun check --no-script -b",
  "typecheck:tsc": "tsc -b",
  "probe:workerd": "bun run script/workerd-probe.ts",
  "probe:workerd-machine-link": "bun run script/workerd-machine-link.ts"
 },
 "packages/simulation/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun test --timeout 30000 --only-failures",
  "typecheck": "bun check --no-script -b",
  "typecheck:tsc": "tsc -b"
 },
 "packages/theme/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun test --timeout 30000",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "packages/tui/package.json": {
  "test": "bun test --timeout 30000 --only-failures --parallel=2 --no-isolate",
  "typecheck": "bun check --no-script -b",
  "typecheck:tsc": "tsc -b"
 },
 "packages/ui/package.json": {
  "build": "rm -rf dist && tsc -p tsconfig.build.json",
  "pack": "bun run script/pack.ts",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit",
  "test": "bun test src --only-failures",
  "dev": "vite",
  "generate:tailwind": "bun run script/tailwind.ts",
  "generate:icon-usage": "bun run script/generate-icon-usage.ts",
  "generate:spinner": "bun run script/generate-spinner.ts",
  "generate:v2-oc2": "bun run script/build-oc2-v2-overrides.ts"
 },
 "packages/util/package.json": {
  "build": "bun run script/build.ts",
  "pack": "bun run script/pack.ts",
  "test": "bun test --only-failures",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit",
  "typecheck:dist": "bun run build && bun typecheck --project tsconfig.dist.json"
 },
 "services/legacy/package.json": {
  "deploy:dev": "cf deploy --mode dev",
  "deploy:production": "cf deploy --mode production",
  "test": "bun test",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 },
 "services/site/package.json": {
  "dev": "bun run generate && bun ./script/build-stamp.ts --dev && bun ./script/og.ts && vite dev --host 0.0.0.0",
  "build": "bun script/build.ts",
  "deploy:dev": "bun script/build.ts --mode dev && cf deploy --prebuilt --mode dev",
  "deploy:production": "bun script/build.ts --mode production && cf deploy --prebuilt --mode production",
  "generate": "cp ../../packages/protocol/openapi.json public/openapi.json && bun ../../packages/schema/script/config-schema.ts public/config.json && cp ../../packages/protocol/openapi.json public/docs/openapi.json && bun --cwd ../../packages/cli script/schema.ts ../../services/site/public/v2/cli.json && bun --cwd ../../packages/theme script/schema.ts ../../services/site/public/theme.json && cp ../../packages/ui/src/theme/desktop-theme.schema.json public/desktop-theme.json",
  "typecheck": "bun check --no-script && bun --cwd textjs check --no-script",
  "typecheck:tsc": "tsc --noEmit && tsc --noEmit -p textjs",
  "sync:ai-examples": "bun src/docs/script/sync-ai-examples.ts",
  "test": "bun test --only-failures"
 },
 "services/update/package.json": {
  "deploy": "wrangler deploy",
  "dev": "wrangler dev",
  "db:migrate": "wrangler d1 migrations apply DB --remote",
  "test": "bun test",
  "typecheck": "bun check --no-script",
  "typecheck:tsc": "tsc --noEmit"
 }
}

# Local macOS baseline exceptions, not global test skips.
# Reconsider when the relevant upstream owner/harness or environment changes.
BASELINE_EXCLUSIONS = [
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/home.spec.ts',
  'titles': ['Home keeps the session list in every interface mode'],
  'path': 'packages/app/e2e/regression/home.spec.ts',
  'blob': '8e229fd22dd49a48ee48779cd10af57172ae6519',
  'reason': 'Unchanged upstream keyboard fixture fails on macOS; input-only Control/Meta diagnostic passed '
            'on U0. No test rewrite retained.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/mobile-plugins.spec.ts',
  'titles': ['mobile changes summarize expanded diffs, stage comments, wrap by setting, and open files'],
  'path': 'packages/app/e2e/regression/mobile-plugins.spec.ts',
  'blob': 'bf02c8e0857300d0b831db660eb1d2a30579647c',
  'reason': 'Unchanged upstream keyboard fixture fails on macOS; input-only Control/Meta diagnostic passed '
            'on U0. No test rewrite retained.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/mobile-session.spec.ts',
  'titles': ["the project menu's changes row switches the view and keeps the side tabs"],
  'path': 'packages/app/e2e/regression/mobile-session.spec.ts',
  'blob': '43d032d9b21d7c036a3fb98981d1023e79fca488',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/review.spec.ts',
  'titles': ['open file tab browses, searches, and tracks missing files'],
  'path': 'packages/app/e2e/regression/review.spec.ts',
  'blob': 'd81b86194c81985cbbb42621c6bbf171c5d5abf8',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/review.spec.ts',
  'titles': ['restores review state and the side-panel tab per session'],
  'path': 'packages/app/e2e/regression/review.spec.ts',
  'blob': 'd81b86194c81985cbbb42621c6bbf171c5d5abf8',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/session-header.spec.ts',
  'titles': ['rename', 'renames and closes the session tab from its context menu'],
  'path': 'packages/app/e2e/regression/session-header.spec.ts',
  'blob': '1386051c084094c32ca44446a2ef6e0ab37a7332',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/settings-wsl.spec.ts',
  'titles': ['WSL session and draft tabs outlive the plugin going away until the server is removed'],
  'path': 'packages/app/e2e/regression/settings-wsl.spec.ts',
  'blob': 'd0b6accdf7af054288a6695dcbdc2aa5f60d2c87',
  'reason': 'Unchanged upstream keyboard fixture fails on macOS; input-only Control/Meta diagnostic passed '
            'on U0. No test rewrite retained.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/tabs.spec.ts',
  'titles': ['keyboard navigation and numbered shortcuts follow the visible tab order and skip unresolved '
             'tabs'],
  'path': 'packages/app/e2e/regression/tabs.spec.ts',
  'blob': 'a9ef16aec4926886494e1cf37be2e054d7021719',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/tabs.spec.ts',
  'titles': ['switching session tabs restores the caret and pastes into the destination draft (keyboard)'],
  'path': 'packages/app/e2e/regression/tabs.spec.ts',
  'blob': 'a9ef16aec4926886494e1cf37be2e054d7021719',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/tabs.spec.ts',
  'titles': ['switching session tabs restores the caret and pastes into the destination draft (vertical)'],
  'path': 'packages/app/e2e/regression/tabs.spec.ts',
  'blob': 'a9ef16aec4926886494e1cf37be2e054d7021719',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/tabs.spec.ts',
  'titles': ['vertical tabs resize, scroll, show shortcut hints, and navigate'],
  'path': 'packages/app/e2e/regression/tabs.spec.ts',
  'blob': 'a9ef16aec4926886494e1cf37be2e054d7021719',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/terminal.spec.ts',
  'titles': ['New terminal from the command palette opens the terminal focused'],
  'path': 'packages/app/e2e/regression/terminal.spec.ts',
  'blob': '0b826413021f9c0b429659e5d2e986812570815f',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/timeline-history.spec.ts',
  'titles': ['timeline history',
             'a message hash and message navigation keep the prompt in view and the hash in step'],
  'path': 'packages/app/e2e/regression/timeline-history.spec.ts',
  'blob': 'be09e67eda0a98dbd7b5b373fd52bc396d728635',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium',
  'file': 'regression/timeline-stream.spec.ts',
  'titles': ['changes timeline presets and saves custom thinking details'],
  'path': 'packages/app/e2e/regression/timeline-stream.spec.ts',
  'blob': '9bee0997a7dd7227d6599406d427d624725dc27c',
  'reason': 'Unchanged upstream keyboard fixture fails on macOS; input-only Control/Meta diagnostic passed '
            'on U0. No test rewrite retained.'},
 {'lane': 'app-e2e',
  'project': 'chromium-touch-scroll',
  'file': 'regression/mobile-timeline-scroll.spec.ts',
  'titles': ['Pixel 7', 'Control+Home owns pending touch adjustments (held)'],
  'path': 'packages/app/e2e/regression/mobile-timeline-scroll.spec.ts',
  'blob': 'ef8770b2651bea3d9c4c7142916f066921110908',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium-touch-scroll',
  'file': 'regression/mobile-timeline-scroll.spec.ts',
  'titles': ['Pixel 7', 'nested output owns the gesture or chains at its boundary (500)'],
  'path': 'packages/app/e2e/regression/mobile-timeline-scroll.spec.ts',
  'blob': 'ef8770b2651bea3d9c4c7142916f066921110908',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-e2e',
  'project': 'chromium-touch-scroll',
  'file': 'regression/mobile-timeline-scroll.spec.ts',
  'titles': ['Pixel 7', 'reaches the start without a gap or release jump after earlier output shrinks'],
  'path': 'packages/app/e2e/regression/mobile-timeline-scroll.spec.ts',
  'blob': 'ef8770b2651bea3d9c4c7142916f066921110908',
  'reason': 'Same failure on normalized U0 and original repaired-fork run; unchanged upstream test; root '
            'cause not established.'},
 {'lane': 'app-components',
  'project': 'components',
  'file': 'browser-pane.spec.ts',
  'titles': ['keeps the keys inside a page prompt, and leaves them to the window once the keyboard is '
             'elsewhere'],
  'path': 'packages/app/component-tests/browser-pane.spec.ts',
  'blob': '86cb5cc7938159dcf3da802b44039ece1f9ca337',
  'reason': 'Same keyboard default-prevention assertion on U0 and fork; platform-sensitive native browser '
            'keymap. Rebound at the selected endpoint after reproducing the identical default-vs-prevented mismatch on candidate macOS (isolated and full component lane).'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'adverse.spec.ts',
  'titles': ['timeline adverse visual stability', 'preserves an explicit shell state across virtualization'],
  'path': 'packages/app/e2e/stability/adverse.spec.ts',
  'blob': '628f4b8f1b6cf6e87f70ad9da96c2f016af28f11',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'file-mutation.spec.ts',
  'titles': ['adds patch files incrementally without resetting outer expansion'],
  'path': 'packages/app/e2e/stability/file-mutation.spec.ts',
  'blob': '2ce576c3564154ba2a02571b52a31438bf0ba778',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'interaction.spec.ts',
  'titles': ['expands and collapses a long completed shell without overlap'],
  'path': 'packages/app/e2e/stability/interaction.spec.ts',
  'blob': '9d9415552358034c970501c09f7011a6496d2826',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'interaction.spec.ts',
  'titles': ['expands and collapses an edit diff without moving twice'],
  'path': 'packages/app/e2e/stability/interaction.spec.ts',
  'blob': '9d9415552358034c970501c09f7011a6496d2826',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'lifecycle.spec.ts',
  'titles': ['timeline visual lifecycle stability',
             'replaces thinking with streamed reasoning and text without a blank visible turn'],
  'path': 'packages/app/e2e/stability/lifecycle.spec.ts',
  'blob': '6814e24caa151fa3cecca5796e67af460a7190cd',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'scroll-interaction.spec.ts',
  'titles': ['keeps an older answer selected while scrolling within the interaction buffer'],
  'path': 'packages/app/e2e/stability/scroll-interaction.spec.ts',
  'blob': '2c92e10cdba4b6d8d4e47875c8229f19449bd521',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'scroll-interaction.spec.ts',
  'titles': ['tracks keyboard scrolling from a focused timeline descendant'],
  'path': 'packages/app/e2e/stability/scroll-interaction.spec.ts',
  'blob': '2c92e10cdba4b6d8d4e47875c8229f19449bd521',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'shell-matrix.spec.ts',
  'titles': ['keeps following row stable when a collapsed shell receives 50 lines'],
  'path': 'packages/app/e2e/stability/shell-matrix.spec.ts',
  'blob': '48dd3c2c7039012e032ccf071c67208a2cc19a21',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'tools.spec.ts',
  'titles': ['timeline tool state stability',
             'keeps an expanded mixed context group stable through staggered completion and error'],
  'path': 'packages/app/e2e/stability/tools.spec.ts',
  'blob': '18b222de948506f8177d36c50a61b2d8488ad7a9',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'tools.spec.ts',
  'titles': ['timeline tool state stability',
             'moves lightweight tools through streaming, running, and completed without replacing rows'],
  'path': 'packages/app/e2e/stability/tools.spec.ts',
  'blob': '18b222de948506f8177d36c50a61b2d8488ad7a9',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'app-stability',
  'project': 'chromium',
  'file': 'transition-matrix.spec.ts',
  'titles': ['replaces thinking with an assistant error without a blank turn'],
  'path': 'packages/app/e2e/stability/transition-matrix.spec.ts',
  'blob': '5598f67d754ee87e5e3f93583fbf2e4209f89d88',
  'reason': 'Same failure on U0 with corrected server cwd and fork with owned server; unchanged upstream '
            'test. Not established Linux-only.'},
 {'lane': 'packages-tui',
  'path': 'packages/tui/test/session-find.test.tsx',
  'blob': 'f18afb565c6160e66b4040fed957ccc05ac1b843',
  'titles': ['Find highlights prompts and markdown, moves between matches, and clears on close'],
  'reason': 'Same renderer-wait failure in full U0, isolated U0 and fork. Root cause not established.'}]

GUI_INVENTORY_SHA256 = '01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b'

# Temporary quarantine of three independently reproduced setup failures in the full
# required profile. See docs/fork/validation.md. Focused native runs are unaffected.
# The quarantine is distinct from consistently failing BASELINE_EXCLUSIONS.
OPEN_FILE_SETUP_ISSUE = {
    "id": "F0-20261218-open-file-launcher",
    "source": "fe50b73cfd109323ceb1c6b996d093f659edad24",
    "evidence_sha256": "9bc5302427b33efc9833bbd8c30fc7b473de2b64bb5778dfe1c1a7d5f8d46934",
    "supplemental_evidence": {
        "source": "424e36eee1394d2f7325d128296a68e2cd333fc8",
        "tree": "75d883c1194cd37fbec594d4e87493be451a2478",
        "evidence_sha256": "9e0b2aaca6b7aa5b1e1fc9f6d04a69e0ee961fbebcad5c68a5f0d4d7852f3410",
        "title": "⌘W past the side panel's last tab keeps the session tab when focus leaves the panel just after",
    },
    "platform": "macOS-26.7.3-arm64-arm-64bit-Mach-O",
    "playwright": "1.60.0",
    "lane": "app-e2e",
    "project": "chromium",
    "file": "regression/tabs.spec.ts",
    "titles": [
        "⌘W past the side panel's last tab keeps the session tab",
        "⌘W past the side panel's last tab closes the session tab once ⌘W has rested",
        "⌘W past the side panel's last tab keeps the session tab when focus leaves the panel just after",
    ],
    "blobs": {
        "packages/app/package.json": "306dd409d49b18a147f1e510aac0f6dfc58d8bbc",
        "packages/app/playwright.config.ts": "0f2a17004cae788b997dc9873a7653c51a90e4e3",
        "packages/app/e2e/regression/tabs.spec.ts": "a9ef16aec4926886494e1cf37be2e054d7021719",
        "packages/app/e2e/utils/side-panel.ts": "22eb81bf186b347ce73ffd3b983b917087b643a4",
        "packages/app/e2e/utils/workspace.ts": "13fc3a993e84b7c2d2c790c280887cd74a339e23",
        "packages/app/e2e/utils/mock-server.ts": "9e641a26901f6058a528338a7daf6b5a470a93a9",
        "packages/app/e2e/utils/serve.ts": "f1629485841597bfcc8e4e84782e8d2c830ab1ee",
        "packages/app/e2e/utils/app.ts": "10c23984fa337fb59eda71c7bbd15ca00e28ee9d",
        "packages/app/e2e/utils/session-fixture.ts": "096537a00ae98968cfb0d2e5ac7ff919dc718bc0",
        "packages/app/e2e/utils/waits.ts": "b3f21a395db0e0046d2313c0359935fa6fcf82dd",
        "packages/app/e2e/utils/direction.ts": "9ec31164d92cf9a2a6f254aa36bd1e732f4ef491",
        "packages/app/src/runtime/plugin/side-region.tsx": "10bd253854aaee214480dd9bfc97f6366940dd49",
        "packages/app/src/runtime/plugin/panel-menu.ts": "56b03dd228d6e072e2828f3963638f10e415e164",
        "packages/app/src/runtime/plugin/panel-trigger.tsx": "331199cd1e0b4c3c244a1880d8c5f6c968a9a420",
        "packages/app/src/shell/panel-motion.ts": "c4d17deb66756f35d9476fcb59d87a3cc5ec55cb",
        "packages/ui/src/navigation/menu/menu.tsx": "97962eb3ac48d822284dd65b2d818f7c99737a78",
        "packages/ui/src/navigation/menu/menu.css": "63426e11c58f1cf4b29e9da8ff7937253dab1f3d",
        "packages/ui/src/context/overlay-focus.tsx": "02bf8e93c4d716d151e789422d999026128b4b28",
    },
    # All resolutions (including nested copies) of the directly relevant
    # Playwright, Solid and menu dependencies, not the unrelated whole lock.
    "lock_subset_sha256": "cc15333a525d43bc01d63f61e88d18c8e4086a0aa71fa10f3fad9b5387f569d1",
}
OPEN_FILE_LOCK_ENTRIES = re.compile(
    r'^\s*"[^"]+": \["(?:@kobalte/(?:core|utils)|solid-js|@playwright/test|playwright(?:-core)?'
    r'|@floating-ui/(?:core|dom|utils)|solid-presence|solid-prevent-scroll'
    r'|@solid-primitives/(?:props|resize-observer|event-listener|utils)|@corvu/utils)@'
)


# Known manifests outside the reviewed script map retain their existing scope.
TEST_MANIFESTS = set(REVIEWED_SCRIPTS) | {
 ".github/release/cf/package.json",
 ".github/release/wrangler/package.json",
 "packages/desktop/perf/package.json",
 "packages/plugins/figma/package.json",
 "packages/process-daemon/npm/package.json",
 "sdks/vscode/package.json",
 "services/data/package.json",
 "services/files/package.json",
}

def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def note(message):
    print(message, file=sys.stderr, flush=True)


def dump(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def sha(path):
    digest = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def git(cwd, *args):
    return subprocess.check_output(["/usr/bin/git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-C", str(cwd), *args], timeout=120,
        env={"PATH": PATH, "HOME": "/dev/null", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "GIT_OPTIONAL_LOCKS": "0", "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1"}, stderr=subprocess.PIPE)


def identity(cwd):
    return {"head": git(cwd,"rev-parse","HEAD").decode().strip(), "tree": git(cwd,"rev-parse","HEAD^{tree}").decode().strip()}


def clean_tracked(cwd):
    return not git(cwd, "status", "--porcelain", "--untracked-files=no").strip()


# Exact subtrees of d5a5880a76126c140a9ece1b9f8f295eb45b842b:script/observations.
# Keeping the original three-level layout preserves the source CLI imports.
OBSERVER_TREES = {
    "native-admission": "b72f362af33807d071d1eee10b0b28a2188c8928",
    "served-web": "040c1e4f9fd177fa284a4286322ef1a6a078d3a6",
}


def verify_observer(repo, role):
    tree = OBSERVER_TREES[role]
    path = repo / "fixtures/fork" / role
    require(path.resolve() == path and path.is_dir(), f"Missing or redirected observer: {role}")
    actual = git(repo, "rev-parse", "HEAD:fixtures/fork/" + role).decode().strip()
    require(actual == tree, f"Unexpected {role} observer tree {actual}, required {tree}")
    entries = {}
    for row in git(repo, "ls-tree", tree).decode().splitlines():
        mode, kind, oid, name = row.split()
        require(mode == "100644" and kind == "blob" and name == Path(name).name, "Invalid archived entry")
        entries[name] = oid
    require(set(entries) == {p.name for p in path.iterdir()}, "Unexpected observer files: " + role)
    for name, oid in entries.items():
        file = path / name
        require(not file.is_symlink() and file.is_file() and not file.stat().st_mode & 0o111 and
                git(repo, "hash-object", "--no-filters", str(file)).decode().strip() == oid,
                "Missing or changed archived observer: " + name)


def series(repo, head):
    # A shallow boundary before E, a merge or an unrelated base cannot define the comparison.
    rows = git(repo, "rev-list", "--parents", "--reverse", UPSTREAM_BASE + ".." + head).decode().splitlines()
    parent = UPSTREAM_BASE
    for row in rows:
        commit, *parents = row.split()
        require(parents == [parent], "Expected the selected linear series above " + UPSTREAM_BASE)
        parent = commit
    require(rows and parent == head, "Missing selected series above " + UPSTREAM_BASE)
    return [row.split()[0] for row in rows]


def lint_changed(repo, run):
    paths = git(repo, "diff", "--diff-filter=ACMR", "--name-only", "-z", UPSTREAM_BASE, "HEAD").decode().split("\0")
    files = [p for p in paths if p.endswith((".ts", ".tsx", ".mts", ".cts"))]
    require(files, "Expected changes to the fork's TypeScript")
    # Explicit paths and --no-ignore still skip CLI-RS. Keep the actual rules
    # and resolve their relative plugin paths next to the original config.
    config = json.loads((repo / ".oxlintrc.json").read_bytes())
    config.pop("ignorePatterns", None)
    with tempfile.NamedTemporaryFile(mode="w", dir=repo, suffix=".json") as tmp:
        json.dump(config, tmp)
        tmp.flush()
        return run(["-c", tmp.name, "--", *files])


HOST = "aarch64-apple-darwin"
WASM = "wasm32-unknown-unknown"
GIB = 1024**3
CACHE_LIMIT = 16 * GIB
RESERVE = 25 * GIB
CACHE_FOLDERS = ("cargo", "bun", "playwright", "ghostty", "sccache")


def private_dir(path):
    require(path.is_absolute() and path.resolve() == path, f"Redirected cache directory: {path}")
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = path.stat()
    require(info.st_uid == os.getuid() and not info.st_mode & 0o077, f"Expected a private cache owned by this user: {path}")
    return path


def cache_root():
    return Path.home().resolve() / "Library/Caches/ForkSync/opencode/native"


def space(path, needed):
    free = shutil.disk_usage(path).free
    require(free >= RESERVE + needed * GIB,
            f"{path}: {free/GIB:.1f} GiB free, need {needed} GiB working space plus {RESERVE//GIB} GiB reserve")


def reclaim(root):
    # Only the recipe's named download/build caches, never overrides, tools,
    # targets, working installations or receipts. Call under an exclusive lease.
    owned = []
    for name in CACHE_FOLDERS:
        path = root / name
        if not path.exists():
            continue
        private_dir(path)
        marker = path / ".opencode-cache"
        if marker.is_file() and not marker.is_symlink() and marker.read_bytes() == b"native-v1\n":
            size = int(subprocess.check_output(["/usr/bin/du", "-sk", path], timeout=60).split()[0]) * 1024
            owned.append((marker.stat().st_mtime_ns, path, size))
    total = sum(size for _, _, size in owned)
    for _, path, size in sorted(owned):
        if total <= CACHE_LIMIT:
            break
        note(f"Reclaiming inactive {path} ({size/GIB:.2f} GiB)")
        shutil.rmtree(path)
        total -= size


@contextmanager
def cache_lease(repo):
    root = cache_root()
    require(not root.is_relative_to(repo), "Keep project caches outside the checkout")
    results = os.environ.get("FORKSYNC_VALIDATION_RESULTS_DIR")
    if results:
        evidence = Path(results).expanduser().resolve()
        require(not evidence.is_relative_to(root) and not evidence.is_relative_to(repo),
                "Keep validation results outside the checkout and project caches")
    private_dir(root)
    fd = os.open(root / ".lease", os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "r+") as lock:
        fcntl.flock(lock, fcntl.LOCK_SH)
        yield
        if controlled(repo):
            return
        # Never wait for, reclaim from or signal a running build.
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        reclaim(root)


def cache_dir(name):
    path = cache_root() / name
    new = not path.exists()
    private_dir(path)
    if new:
        try:
            with (path / ".opencode-cache").open("xb") as marker:
                marker.write(b"native-v1\n")
        except FileExistsError:
            pass
    if name == "cargo":
        for entry in path.iterdir():
            require(not entry.is_symlink() and entry.name.casefold() not in
                    {"config", "config.toml", "credentials", "credentials.toml", "bin"},
                    "Unexpected configuration or redirect in private Cargo cache: " + entry.name)
    return path


def private_cache(repo, path):
    path = Path(path).expanduser()
    require(path.is_absolute() and not path.is_symlink() and not path.resolve().is_relative_to(repo),
            f"Use an absolute private cache outside the checkout: {path}")
    return private_dir(path.resolve())


def controlled(repo):
    # A protected copy, preinstalled inputs or disabled Git protocols
    # indicate a controlled checkout. Never add or discover inputs there.
    return (os.environ.get("GIT_ALLOW_PROTOCOL") == "" or
            (repo / "node_modules/.forksync-inputs").exists() or
            Path(__file__).resolve() != repo / "script/n.py")


def bun_cache(repo):
    override = os.environ.get("BUN_CACHE_DIR")
    return private_cache(repo, override) if override else cache_dir("bun")


def prepare_bun_cache(repo):
    # Expose the cache at the conventional path in a private HOME only.
    # Never edit the user's Bun directory or replace a cache.
    home = Path.home().resolve()
    if home == Path(pwd.getpwuid(os.getuid()).pw_dir).resolve():
        return
    cache = home / ".bun/install/cache"
    selected = bun_cache(repo)
    require(cache.parent.resolve() == cache.parent, "Redirected private Bun home")
    if not os.path.lexists(cache):
        cache.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        cache.symlink_to(selected, target_is_directory=True)
    require(cache.resolve() == selected.resolve(),
            f"Private HOME has a different Bun cache. Use an empty private HOME or set BUN_CACHE_DIR={cache}")


def env_for(home, private_bin, *, unit=False, install_root=None):
    home.mkdir(parents=True, exist_ok=True)
    path = [str(private_bin), PATH]
    if unit:
        path.insert(0, str(private_bin / "unit"))
    env = {"PATH": os.pathsep.join(path), "HOME": str(home), "LANG": "en_US.UTF-8", "TERM": "dumb", "NO_COLOR": "1",
           "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0", "GIT_AUTHOR_NAME": "Validation fixture", "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
           "GIT_COMMITTER_NAME": "Validation fixture", "GIT_COMMITTER_EMAIL": "fixture@example.invalid", "BUN_CONFIG_NO_TELEMETRY": "1", "DO_NOT_TRACK": "1", "HUSKY": "0",
           "POWERSHELL_TELEMETRY_OPTOUT": "1", "POWERSHELL_UPDATECHECK": "Off", "TURBO_TELEMETRY_DISABLED": "1"}
    for key, name in [("TMPDIR","tmp"),("XDG_CONFIG_HOME","config"),("XDG_DATA_HOME","data"),("XDG_CACHE_HOME","cache"),("XDG_STATE_HOME","state")]:
        directory = home / name
        directory.mkdir(exist_ok=True)
        env[key] = str(directory)
    # This applies to every lane, including those that do not install packages.
    env["GHOSTTY_VT_CACHE_DIR"] = os.environ.get("GHOSTTY_VT_CACHE_DIR") or str(cache_dir("ghostty"))
    env["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("PLAYWRIGHT_CACHE_DIR") or str(cache_dir("playwright"))
    env["PLAYWRIGHT_HTML_OPEN"] = "never"
    env["PLAYWRIGHT_SKIP_BROWSER_GC"] = "1"
    if install_root:
        env["BUN_INSTALL_CACHE_DIR"] = str(bun_cache(install_root))
    return env


def is_web(argv):
    return Path(argv[0]).name == "pwsh" and "scripts/web.ps1" in argv


def browser_test(argv):
    return Path(argv[0]).name == "node" and len(argv) > 1 and (
        Path(argv[1]).name in ("served-web.mjs", "telemetry.mjs", "resume.mjs") or "fixtures/fork/served-web/" in argv[1])


# Build external observers against the shipping crates. Each key names
# the CLI switch, output binary and corresponding full-profile lane.
RUST_OBSERVERS = {
    "native-admission": ("tls-ca-mode/native-admission.rs", ("opencode-kit", "opencode-servers", "rune-core", "tungstenite")),
    "telemetry-lifecycle": ("telemetry-lifecycle.rs", ("opencode-kit", "opencode-kernel", "opencode-runtime", "rune-core", "session-view")),
}


def observer_command(argv):
    if len(argv) == 1 and argv[0].startswith("--") and argv[0][2:] in RUST_OBSERVERS:
        return [sys.executable, "-I", "-B", "-S", str(Path(__file__).resolve()), "--link-" + argv[0][2:]]
    return argv


def link_observer(name):
    # Run in packages/desktop. Link the exact libraries immediately, before
    # another Cargo invocation can replace them with a different feature set.
    require(os.environ.get(OWNER), f"Use --{name} through the recipe")
    source, packages = RUST_OBSERVERS[name]
    debug = Path("target/debug")
    selection = [arg for package in packages for arg in ("-p", package)]
    subprocess.run(["cargo", "build", "--locked", *selection], check=True)
    paths = [f"-Ldependency={path}" for pattern in ("*/out", "*/*/out")
             for path in sorted((debug / "build").glob(pattern)) if path.is_dir()]
    binary = str(debug / name)
    libraries = []
    for package in packages:
        crate = package.replace("-", "_")
        alias = "rune" if crate == "rune_core" else crate
        libraries.extend(("--extern", f"{alias}={debug}/lib{crate}.rlib"))
    subprocess.run(["rustc", "--edition", "2024", *paths, "../cli/test/fixture/" + source,
                    "-L", f"dependency={debug}/deps", *libraries, "-o", binary], check=True)
    os.execv(binary, [binary])


def uses_cargo(argv):
    return (Path(argv[0]).name in {"cargo", "rustc", "rustdoc"} or is_web(argv) or
            argv[:3] == ["bun", "run", "cargo"] or argv[-1] in {"--link-" + name for name in RUST_OBSERVERS} or
            any(Path(arg).name in {"guardrails.sh", "run.sh"} for arg in argv[1:]))


def generates_rust(cwd, argv):
    # Client delegates to cli-rs. Its local generator silently skips all
    # four Rust stages when rustfmt is absent and CI is unset.
    return (argv[:2] == ["bun", "run"] and len(argv) >= 3 and
            ((cwd.name == "client" and argv[2] in {"generate", "check:generated"}) or
             (cwd.name == "cli-rs" and argv[2] in {"generate", "generate:api", "script/generate-api.ts"})))


def unit_job(cwd, argv):
    # setup-bun and unit in check-test.yml use Node 24. CLI network gates
    # explicitly assert the separate build-node.ts version.
    return Path(argv[0]).name == "bun" and (argv[1:2] == ["install"] or cwd.name != "cli")


def ghostty_archive(repo, env, target):
    if "GHOSTTY_VT_LIB" in env:
        return Path(env["GHOSTTY_VT_LIB"])
    # Mirror the two build.rs keys used here. The terminal build still
    # owns validation, locking and publication for both targets.
    source = (repo / "packages/desktop/crates/terminal/build_support.rs").read_text()
    revision = re.search(r'GHOSTTY_COMMIT: &str = "([0-9a-f]+)"', source)
    require(revision, "Review the terminal build's Ghostty cache key")
    opt = "releasesmall" if target == WASM else "releasefast"
    key = f"ghostty-{revision[1][:12]}-{target}-{opt}"
    return Path(env["GHOSTTY_VT_CACHE_DIR"]) / key / "libghostty-vt.a"


def command_environment(repo, cwd, argv, home, private_bin, tools):
    env = env_for(home, private_bin, unit=unit_job(cwd, argv), install_root=repo if argv[:2] == ["bun", "install"] else None)
    if generates_rust(cwd, argv):
        # Keep an unrelated Homebrew rustfmt out of the generator's PATH.
        env["PATH"] = os.pathsep.join([str(private_bin / "unit"), str(private_bin), "/usr/bin", "/bin"])
        env["CI"] = "1"
    elif "check:generated" in argv or "migration" in argv:
        env["CI"] = "1"
    if "script/check-registry.ts" in argv:
        # cc331f082d removed the experiment upstream. A dropped registration
        # on the candidate must not silently change the expected result.
        path = "packages/core/src/database/migration/20261220221803_clear_env_secret.ts"
        retired = bool(git(repo, "ls-tree", UPSTREAM_BASE, "--", path))
        env["OPENCODE_TEST_ENV_SECRET"] = "cleared" if retired else "retained"
    if ".husky/pre-push" in argv:
        series(repo, identity(repo)["head"])
        env["LINT_BASE"] = UPSTREAM_BASE
    if uses_cargo(argv):
        wasm = is_web(argv) or any(WASM in a for a in argv)
        lib = os.environ.get("WASM_GHOSTTY_VT_LIB" if wasm else "GHOSTTY_VT_LIB")
        if lib:
            file = Path(lib).expanduser().resolve()
            require(file.is_file() and file.stat().st_size, f"Expected a nonempty Ghostty archive for {'Wasm' if wasm else HOST}: {file}")
            env["GHOSTTY_VT_LIB"] = str(file)
        else:
            env["GHOSTTY_VT_CACHE_DIR"] = str(private_cache(repo, env["GHOSTTY_VT_CACHE_DIR"]))
        rustc = Path(tools["rustc"]["path"])
        env.update(CARGO_HOME=str(cache_dir("cargo")), CARGO_BUILD_JOBS="2",
                   RUSTC=str(rustc), RUSTDOC=str(rustc.with_name("rustdoc")))
        # Direct toolchain binaries bypass the rustup proxy. Its private
        # library path is needed by rust-objcopy and the Wasm linker on macOS.
        libdir = rustc.parent.parent / "lib"
        if (libdir / "libLLVM.dylib").is_file():
            env["DYLD_FALLBACK_LIBRARY_PATH"] = str(libdir)
        if controlled(repo):
            env["CARGO_NET_OFFLINE"] = "true"
            if is_web(argv) or "opencode-desktop" in argv or "terminal" in argv or any("terminal-wasm" in a for a in argv):
                archive = ghostty_archive(repo, env, WASM if wasm else HOST)
                require(archive.is_file() and archive.stat().st_size,
                        f"Missing prepared Ghostty archive {archive}. Operator must run python3 script/n.py --prepare.")
        if "sccache" in tools:
            # One local server per command. Keep live manifest paths verbatim
            # (Desktop plugin discovery) and let Cargo own each checkout's target.
            env.update(RUSTC_WRAPPER=tools["sccache"]["path"], SCCACHE_DIR=str(cache_dir("sccache")),
                       SCCACHE_CACHE_SIZE="5G", SCCACHE_SERVER_UDS=str(home / "rust.sock"),
                       SCCACHE_BASEDIRS=str(repo), SCCACHE_BASEDIRS_VERBATIM_ENV_DEPS="CARGO_MANIFEST_DIR,CARGO_MANIFEST_PATH")
    if tools.get("tesseract", {}).get("tessdata"):
        env["TESSDATA_PREFIX"] = tools["tesseract"]["tessdata"]
    return env


# Official arm64 distributions. Check the CI job and update the digest with
# the corresponding manifest or lock change, before approving the next recipe.
UNIT_NODE = "v24.24.0"
BUN = "1.4.4"
RUST = "1.99.1"
RUSTFMT = "1.10.0"
BINDGEN = "0.2.129"
POWERSHELL = "7.5.4"
SCCACHE = "0.23.0"
GITHUB = "https://github.com"
DISTRIBUTIONS = {
    # Release URL, SHA-256, executable relative to the extracted directory.
    "node": (f"https://nodejs.org/dist/{REQUIRED_NODE_VERSION}/node-{REQUIRED_NODE_VERSION}-darwin-arm64.tar.gz",
             "4f4fbcacf6b1ff1a95deedba7bd7b2d79efecaa53a8ecb0530546dc9063fefbc", "bin/node"),
    "unit_node": (f"https://nodejs.org/dist/{UNIT_NODE}/node-{UNIT_NODE}-darwin-arm64.tar.gz",
                  "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14", "bin/node"),
    "bun": (f"{GITHUB}/oven-sh/bun/releases/download/bun-v{BUN}/bun-darwin-aarch64.zip",
            "c240d7f0ccb90c263a849fcdb09b7ee62630d921348ed6aafda86b9d577bc510", "bun"),
    "pwsh": (f"{GITHUB}/PowerShell/PowerShell/releases/download/v{POWERSHELL}/powershell-{POWERSHELL}-osx-arm64.tar.gz",
             "3aaadd7ca62f1e4dbe59145b6af24e926d61f8da8a4782bc535e500c184135f0", "pwsh"),
    "wasm-bindgen": (f"{GITHUB}/wasm-bindgen/wasm-bindgen/releases/download/{BINDGEN}/wasm-bindgen-{BINDGEN}-{HOST}.tar.gz",
                     "81d4a23d56b3c3eb8187658329116d50e0b228a93b343825fb71f70179051cd1", "wasm-bindgen"),
    "sccache": (f"{GITHUB}/mozilla/sccache/releases/download/v{SCCACHE}/sccache-v{SCCACHE}-{HOST}.tar.gz",
                "7fb58b9f629842d2922912ba81ef27b06c41f32e2b5b44db389b4a98da55753b", "sccache"),
    "bash": ("https://ftp.gnu.org/gnu/bash/bash-5.3.tar.gz",
             "0d5cd86965f869a26cf64f4b71be7b96f90a3ba8b3d74e27e8e9d9d5550f31ba", "bash"),
    "tesseract": (f"{GITHUB}/tesseract-ocr/tesseract/archive/refs/tags/5.5.6.tar.gz",
                  "0344a7f4dee60cb59aa3898537db71e704657e7ed5d1ab3d4abf21f15c8a6cdd", "bin/tesseract"),
}
TOOL_VERSIONS = {
    "node": REQUIRED_NODE_VERSION, "unit_node": UNIT_NODE.split(".")[0] + ".x",
    "bash": "GNU Bash >=5", "bun": BUN, "pwsh": "PowerShell 7.x",
    "rustc": RUST, "cargo": RUST, "rustfmt": RUSTFMT, "wasm-bindgen": BINDGEN,
    "sccache": SCCACHE, "tesseract": "5.x with eng data",
}


def check_pins(repo):
    ci = (repo / ".github/workflows/check-test.yml").read_text()
    setup_bun = (repo / ".github/actions/setup-bun/action.yml").read_text()
    unit = UNIT_NODE[1:].split(".")[0]
    require(f'node-version: "{unit}"' in ci.partition("  unit:")[2].partition("  build:")[0] and
            f'node-version: "{unit}"' in setup_bun and "bun-version-file" in setup_bun,
            "Review the unit job and setup-bun runtime selections")
    require(f'node-version: "{REQUIRED_NODE_VERSION[1:]}"' in ci.partition("  build:")[2],
            "Review the Node build job and REQUIRED_NODE_VERSION")
    require(json.loads((repo / "package.json").read_bytes())["packageManager"] == "bun@" + BUN,
            "Review the Bun distribution against packageManager")
    require(f'const NODE_VERSION = "{REQUIRED_NODE_VERSION[1:]}"' in (repo / "packages/cli/script/build-node.ts").read_text(),
            "Review REQUIRED_NODE_VERSION against the CLI build")
    for package in ("desktop", "desktop/tools/terminal-wasm", "ai-rs", "cli-rs"):
        require(f'channel = "{RUST}"' in (repo / "packages" / package / "rust-toolchain.toml").read_text(),
                f"Review the Rust distribution for {package}")
    versions = re.findall(r'^name = "wasm-bindgen"\nversion = "(.*?)"', (repo / "packages/desktop/Cargo.lock").read_text(), re.M)
    require(versions == [BINDGEN], f"Web build requires wasm-bindgen {versions}, review distribution {BINDGEN}")


def closed_ghostty_transfer(log):
    # Zig 0.17 can close a lazy package request without triggering the terminal
    # builder's download recovery. Require its specific diagnostic in isolation.
    before, failed, tail = log.partition(b"terminal build: `zig build -Demit-lib-vt=true` failed ")
    if not failed or not re.match(rb"\(exit status: 1\); zig's stderr, last (\d+) of \1 lines:\n", tail):
        return False
    for line in before.splitlines():
        if line.startswith(b"error: failed to run custom build command for `terminal-wasm "):
            continue
        if b"error:" in line or b"error[" in line:
            return False
    errors = [line.strip() for line in tail.splitlines() if b"error:" in line or b"error[" in line]
    return len(errors) == 1 and bool(re.fullmatch(
        rb"(?:[^ ]+/)?build\.zig\.zon:\d+:\d+: error: invalid HTTP response: HttpConnectionClosing", errors[0]))


def setup(argv, cwd, env, *, output=sys.stderr, seconds=600, ghostty=False):
    argv = list(map(str, argv))
    note("Preparing " + " ".join(argv))
    deadline = time.monotonic() + seconds
    with tempfile.TemporaryFile() if ghostty else nullcontext() as log:
        code = run_focused(argv, cwd, env, seconds, stdout=output, stderr=log, label="Setup")
        if log is not None:
            log.seek(0)
            raw = log.read()
            sys.stderr.buffer.write(raw)
            sys.stderr.flush()
            remaining = int(deadline - time.monotonic())
            if code == (101 if argv[0] == "cargo" else 1) and remaining > 0 and closed_ghostty_transfer(raw):
                note("Ghostty package transfer closed. Resuming preparation once within its original deadline.")
                return setup(argv, cwd, env, output=output, seconds=remaining)
    require(code == 0, f"Setup failed (exit {code}): {argv[0]}")


def download(url, digest, path, env):
    with tempfile.TemporaryDirectory(dir=path.parent) as temp:
        part = Path(temp) / path.name
        setup(["/usr/bin/curl", "-q", "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
               "--connect-timeout", "20", "--max-time", "300", "--output", part, url], path.parent, env)
        require(sha(part) == digest, "SHA-256 mismatch for " + url)
        note(f"Verified {part.stat().st_size} bytes, SHA-256 {digest}")
        part.replace(path)


def extract(url, digest, dest, env, strip=1):
    dest.mkdir()
    archive = dest.with_suffix(".download")
    download(url, digest, archive, env)
    setup(["/usr/bin/tar", "-xf", archive, "--strip-components", str(strip)], dest, env)
    archive.unlink()


def install_ocr(src, dest, env):
    # Build just the command and PNG input support with a private prefix.
    cmake = shutil.which("cmake", path=env["PATH"])
    if not cmake:
        extract(f"{GITHUB}/Kitware/CMake/releases/download/v4.5.2/cmake-4.5.2-macos-universal.tar.gz",
                "55d0cc30ab949dfa074a84cce5b90b45554ed035e032cd6470bc8dae09e86778", src.parent / "cmake", env)
        cmake = src.parent / "cmake/CMake.app/Contents/bin/cmake"
    png, lept = src.parent / "png", src.parent / "lept"
    extract("https://downloads.sourceforge.net/project/libpng/libpng16/1.6.59/libpng-1.6.59.tar.xz",
            "d80dd2a38a37f803cb9b6ac7b14bd6e74ddc3b654780a8380bdf93523fdb4389", png, env)
    extract(f"{GITHUB}/DanBloomberg/leptonica/releases/download/1.87.0/leptonica-1.87.0.tar.gz",
            "c73363397f96eb1295602bf44d708a994ad42046c791bf03ea0505d829bdb6a7", lept, env)
    for project, opts in [(png, ["-DPNG_SHARED=OFF", "-DPNG_TESTS=OFF"]), (lept, ["-DBUILD_PROG=OFF"]),
                          (src, ["-DBUILD_TRAINING_TOOLS=OFF", "-DDISABLE_ARCHIVE=ON", "-DDISABLE_CURL=ON"])]:
        setup([cmake, "-B", "build", "-DCMAKE_BUILD_TYPE=Release", "-DBUILD_SHARED_LIBS=OFF",
               "-DCMAKE_INSTALL_PREFIX=" + str(dest), "-DCMAKE_PREFIX_PATH=" + str(dest), *opts], project, env)
        setup([cmake, "--build", "build", "-j2", "--target", "install"], project, env, seconds=1800)


def private_executable(name):
    tools = cache_root() / "tools"
    if name in {"rustc", "cargo", "rustfmt"}:
        return tools / "rustup/toolchains" / f"{RUST}-{HOST}/bin" / name
    _, digest, file = DISTRIBUTIONS[name]
    return tools / (name + "-" + digest[:16]) / file


def provision(name, wasm, env):
    tools = private_dir(cache_root() / "tools")
    with tempfile.TemporaryDirectory(dir=tools) as scratch:
        tmp = Path(scratch)
        if name in {"rustc", "cargo", "rustfmt"}:
            rust = dict(env, RUSTUP_HOME=str(tools / "rustup"), CARGO_HOME=str(tools / "bootstrap"),
                        RUSTUP_INIT_SKIP_PATH_CHECK="yes")
            installer = tools / "bootstrap/bin/rustup"
            if not installer.exists():
                init = tmp / "rustup-init"
                download(f"https://static.rust-lang.org/rustup/archive/1.29.4/{HOST}/rustup-init",
                         "217d1f3386b158fa54c14e234bf59b060abfb955d511e2603e94ace0467796f8", init, env)
                init.chmod(0o700)
                setup([init, "-y", "--no-modify-path", "--default-toolchain", "none"], tmp, rust)
            setup([installer, "toolchain", "install", RUST, "--no-self-update", "--profile", "minimal",
                   "--component", "rustfmt", *(["--target", WASM] if wasm else [])], tmp, rust, seconds=900)
            return
        url, digest, file = DISTRIBUTIONS[name]
        dest = tmp / "dist"
        src = tmp / "src" if name in {"bash", "tesseract"} else dest
        extract(url, digest, src, env, strip=0 if name == "pwsh" else 1)
        if name == "bash":
            setup(["./configure", "--without-bash-malloc", "--disable-nls"], src, env)
            setup(["/usr/bin/make", "-j2", "bash"], src, env)
            dest.mkdir()
            shutil.copy2(src / "bash", dest / "bash")
        if name == "tesseract":
            install_ocr(src, dest, env)
        (dest / file).chmod(0o755)
        dest.rename(tools / (name + "-" + digest[:16]))


def tool_key(name):
    return name.upper().replace("-", "_") + "_BIN"


def candidates(name):
    override = os.environ.get(tool_key(name))
    if override is not None:
        yield Path(override).expanduser()
        return
    exe = "node" if name == "unit_node" else name
    yield private_executable(name)
    if name == "node":
        yield cache_root().parent / f"node-{REQUIRED_NODE_VERSION}-darwin-arm64/bin/node"
    if name in ("rustc", "rustfmt", "cargo"):
        for channel in [RUST, "stable"]:
            yield Path.home() / ".rustup/toolchains" / f"{channel}-{HOST}/bin" / name
    if name == "bun":
        yield Path.home() / ".bun/bin/bun"
    if name in ("wasm-bindgen", "sccache"):
        yield Path.home() / ".cargo/bin" / name
    search = os.environ.get("PATH", "") + ":" + PATH + ":/opt/homebrew/opt/bash/bin:/opt/homebrew/opt/node@24/bin"
    for directory in search.split(os.pathsep):
        if directory.startswith("/"):
            yield Path(directory) / exe


def find_tool(name, repo, env, wasm, observed):
    for path in dict.fromkeys(candidates(name)):
        if not path.is_absolute() or not path.is_file() or not os.access(path, os.X_OK):
            continue
        exe = path.resolve()
        # A signed app's private Node can match CI's version yet reject
        # native addons from another signing team (including ffi-rs).
        if name in {"node", "unit_node"} and any(p.suffix.lower() == ".app" for p in exe.parents):
            observed.append(f"{path} is an application-private Node")
            continue
        if exe.is_relative_to(repo):
            observed.append(f"{path} is inside the checkout")
            continue
        try:
            def read(*args):
                return subprocess.check_output([exe, *args], env=env, cwd=env["HOME"], stderr=subprocess.STDOUT,
                                               text=True, timeout=30).strip()
            version = read("--version").splitlines()[0]
            observed.append(f"{path} {version}")
            if name == "bash":
                match = re.match(r"GNU bash, version (\d+)\.", version)
                valid = match and int(match[1]) >= 5
            elif name == "unit_node":
                valid = version.startswith(UNIT_NODE.split(".")[0] + ".")
            elif name == "pwsh":
                valid = version.startswith("PowerShell 7.")
            elif name == "tesseract":
                valid = version.startswith("tesseract 5.")
            elif name in ("node", "bun"):
                valid = version == TOOL_VERSIONS[name]
            else:
                valid = version.split()[:2] == [name, TOOL_VERSIONS[name]] or (
                    name == "rustfmt" and version.split()[1].split("-")[0] == RUSTFMT)
            if not valid:
                continue
            if name == "rustc":
                if f"host: {HOST}" not in read("-vV"):
                    continue
                if wasm and not any(Path(read("--print", "target-libdir", "--target", WASM)).glob("libstd-*.rlib")):
                    observed[-1] += " missing " + WASM
                    continue
            info = {"path": str(exe), "version": version, "sha256": sha(exe)}
            if name == "tesseract" and "eng" not in read("--list-langs").splitlines():
                data = cache_root() / "tools/tessdata/eng.traineddata"
                expected = "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2"
                if not data.exists() and not controlled(repo) and tool_key(name) not in os.environ:
                    private_dir(data.parent)
                    download(f"{GITHUB}/tesseract-ocr/tessdata_fast/raw/4.1.0/eng.traineddata", expected, data, env)
                if not data.is_file() or sha(data) != expected or "eng" not in read("--tessdata-dir", str(data.parent), "--list-langs").splitlines():
                    observed[-1] += " missing eng data"
                    continue
                info["tessdata"] = str(data.parent)
            return info
        except (OSError, IndexError, subprocess.SubprocessError) as exc:
            observed.append(f"{path} {exc}")
    return None


def prepare_tools(work, repo, cwd, argv, *, install=False):
    private_bin = work / "bin"
    private_bin.mkdir()
    (private_bin / "unit").mkdir()
    env = env_for(work / "setup", private_bin)
    all_tools = argv is None
    wasm = all_tools or is_web(argv) or any(WASM in a for a in argv)
    operation = "project preparation" if all_tools else f"{cwd.relative_to(repo)}: {' '.join(argv[:4])}"
    if all_tools:
        required = set(TOOL_VERSIONS)
        check_pins(repo)
    else:
        required = {"bash", "bun", "unit_node" if unit_job(cwd, argv) else "node"}
        if install:
            required.add("unit_node")
        if uses_cargo(argv):
            required.update(("rustc", "cargo", "rustfmt", "sccache"))
        if generates_rust(cwd, argv):
            required.add("rustfmt")
        if is_web(argv):
            required.add("pwsh")
            if "-Check" not in argv:
                required.add("wasm-bindgen")
        if browser_test(argv) and Path(argv[1]).name in ("observe.mjs", "telemetry.mjs"):
            required.add("tesseract")
        if argv[0] in TOOL_VERSIONS:
            required.add(argv[0])
    tools = {}
    for name in sorted(required):
        observed = []
        key = tool_key(name)
        version = TOOL_VERSIONS[name] + (" with " + WASM if name == "rustc" and wasm else "")
        result = find_tool(name, repo, env, wasm, observed)
        if result is None and key not in os.environ and not controlled(repo):
            try:
                # Serialize publication, then recheck in case another clone won.
                with (cache_root() / ".tools-lock").open("a") as lock:
                    fcntl.flock(lock, fcntl.LOCK_EX)
                    if not private_executable(name).is_file() or name == "rustc" and wasm:
                        space(work, 3)
                        provision(name, wasm, env)
                    result = find_tool(name, repo, env, wasm, observed)
            except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                observed.append(str(exc))
        if not result:
            actual = ", ".join(dict.fromkeys(observed)) or "not executable: " + os.environ.get(key, "not found")
            raise RuntimeError(f"{operation} requires {name} {version}. Observed {actual}. "
                               f"Set {key} to a compatible absolute executable outside the checkout "
                               "or unset it and let the operator run python3 script/n.py --prepare before approval.")
        tools[name] = result
        target = private_bin / "unit/node" if name == "unit_node" else private_bin / name
        target.symlink_to(result["path"])
        if name == "rustc":
            rustdoc = Path(result["path"]).with_name("rustdoc")
            require(rustdoc.is_file(), f"{operation} requires rustdoc alongside {result['path']}")
            (private_bin / "rustdoc").symlink_to(rustdoc)
        note(f"{name} {result['version']} ({result['path']})")
    return private_bin, tools


def install_key(repo, tools):
    # This marker belongs to this checkout, never to the shared package cache.
    digest = hashlib.sha256(HOST.encode())
    for name in ("bash", "bun", "unit_node"):
        digest.update(tools[name]["sha256"].encode())
    packages = json.loads((repo / "package.json").read_bytes())["workspaces"]["packages"]
    files = [repo / "package.json", repo / "bun.lock", repo / "bunfig.toml", *(repo / "patches").glob("*.patch")]
    for package in packages:
        files.extend(repo.glob(package + "/package.json"))
    for path in sorted(files):
        digest.update(os.fsencode(path.relative_to(repo)))
        digest.update(path.read_bytes())
    return digest.hexdigest()


def install_dependencies(repo, work, private_bin, tools):
    before = install_key(repo, tools)
    path = repo / "node_modules/.cache/opencode-native-install"
    require(path.resolve() == path, "Expected checkout-local dependencies, not a redirected installation")
    if (path.is_file() and path.read_text() == before and (repo / "node_modules/.bun").is_dir() and
            (repo / "services/site/node_modules/playwright-core").is_dir()):
        return
    require(not controlled(repo), "Missing or stale locked dependencies. Operator must prepare this checkout before approval.")
    space(repo, 4)
    env = env_for(work / "install", private_bin, unit=True, install_root=repo)
    setup(["bun", "install", "--frozen-lockfile"], repo, env, seconds=1800)
    setup(["bun", "pm", "untrusted"], repo, env)
    require(before == install_key(repo, tools), "Locked installation changed dependency inputs")
    path.parent.mkdir(exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(before.encode())
    os.replace(f.name, path)


def ensure_browser(repo, env, *, install=False):
    pw = repo / "services/site/node_modules/playwright-core"
    lock = json.loads((repo / "services/site/package.json").read_bytes())
    version = (lock.get("dependencies", {}) | lock.get("devDependencies", {}))["playwright-core"]
    require(json.loads((pw / "package.json").read_bytes())["version"] == version,
            f"Served Web requires locked playwright-core {version}. Prepare the workspace again.")
    browsers = json.loads((pw / "browsers.json").read_bytes())["browsers"]
    item, = [b for b in browsers if b["name"] == "chromium-headless-shell"]
    cache = private_cache(repo, env["PLAYWRIGHT_BROWSERS_PATH"])
    shell = cache / ("chromium_headless_shell-" + item["revision"])
    folder = "chrome-headless-shell-mac-arm64"
    binary = Path(folder) / "chrome-headless-shell"
    exe = shell / binary
    # Playwright's Node 26.4 ZIP stream stalled midway through LICENSE.
    # Use the same CDN, locked browser and cache layout. Check both the
    # archive and the executable before publishing the installation.
    archive_hash = "92e16fab914827a637607e46468b4360ebd2d30bbad06044d333bb5c0ceb3319"
    binary_hash = "a8a0ac2829aeaa132389b001640fb835bdc93a49fb7f26af0c3de0df3ee4d66f"
    if install and not controlled(repo) and not shell.exists():
        with (cache / ".install-lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            if not shell.exists():
                url = f"https://cdn.playwright.dev/builds/cft/{item['browserVersion']}/mac-arm64/{folder}.zip"
                archive = shell.with_suffix(".zip")
                if not archive.exists():
                    download(url, archive_hash, archive, env)
                require(sha(archive) == archive_hash, f"Unexpected Playwright archive: {archive}")
                with tempfile.TemporaryDirectory(dir=cache) as tmp:
                    dest = Path(tmp) / "shell"
                    dest.mkdir()
                    setup(["/usr/bin/tar", "-xf", archive], dest, env)
                    require(sha(dest / binary) == binary_hash, "Unexpected Chromium executable")
                    (dest / binary).chmod(0o755)
                    dest.rename(shell)
    require(exe.resolve() == exe and exe.is_file() and os.access(exe, os.X_OK) and sha(exe) == binary_hash,
            f"Served Web needs Playwright {version} Chromium {item['revision']} at {shell}. "
            "Operator must run python3 script/n.py --prepare before approval.")
    note(f"Playwright {version}, Chromium {item['browserVersion']} revision {item['revision']} at {exe}")
    return {"path": str(exe), "version": item["browserVersion"], "revision": item["revision"], "sha256": binary_hash}


def prepare_project(repo, work, private_bin, tools):
    # Resolve the selected platform graphs, including independent guest locks.
    # No migration, generator, test or full validation runs in preparation.
    require(not controlled(repo), "Only the operator can prepare dependencies outside a controlled invocation")
    space(repo, 12)
    prepare_bun_cache(repo)
    install_dependencies(repo, work, private_bin, tools)
    browser = env_for(work / "browser", private_bin)
    ensure_browser(repo, browser, install=True)
    desktop = repo / "packages/desktop"

    def metadata(directory, target, *flags):
        args = ["cargo", "metadata", "--locked", "--format-version", "1", *flags]
        if target:
            args.extend(["--filter-platform", target])
        env = command_environment(repo, directory, args, work / "metadata", private_bin, tools)
        with tempfile.TemporaryFile() as output:
            setup(args, directory, env, output=output, seconds=900)
            output.seek(0)
            packages = json.load(output)["packages"]
            note(f"{directory.name} {target or 'all targets'}: resolved {len(packages)} packages")
            return packages

    metadata(repo / "packages/ai-rs", HOST, "--all-features")
    # guardrails/arch-check.mjs resolves the complete graph, including
    # optional dependencies for other platforms, even on a native Mac.
    metadata(desktop, None, "--all-features")
    web = metadata(desktop, WASM)
    for name in ("mermaid", "spell"):
        crate, = [Path(p["manifest_path"]).parent for p in web if p["name"] == "rune-" + name]
        if not (crate / "assets" / (name + ".wasm")).is_file():
            metadata(crate.parents[1] / "tools" / (name + "-wasm"), WASM)
    terminal = desktop / "tools/terminal-wasm"
    metadata(terminal, WASM)
    # Checking the Desktop terminal would compile opencode-kit before its
    # merge conflicts can be repaired. The locked standalone guest uses the
    # same Ghostty builder for either TARGET, without that product dependency.
    check = ["cargo", "check", "--locked", "--target"]
    envs = {t: command_environment(repo, terminal, [*check, t], work / t, private_bin, tools) for t in (WASM, HOST)}
    archives = {t: ghostty_archive(repo, env, t) for t, env in envs.items()}
    missing = {t for t, lib in archives.items() if not lib.is_file() or not lib.stat().st_size}
    if missing:
        space(repo, 10)
        # Reuse only the host executable Cargo just built in our private tree.
        out = work / "terminal-target"
        setup([*check, WASM, "--target-dir", out], terminal, envs[WASM], seconds=1800, ghostty=True)
        if HOST in missing:
            builders = list((out / "debug/build").glob("terminal-wasm-*/build-script-build"))
            require(len(builders) == 1 and builders[0].resolve() == builders[0] and builders[0].is_file(),
                    "Expected the standalone terminal build script in the private Cargo target")
            env = dict(envs[HOST], HOST=HOST, TARGET=HOST, OUT_DIR=str(work / HOST))
            setup(builders, terminal, env, seconds=1800, ghostty=True)
    for target, lib in archives.items():
        require(lib.is_file() and lib.stat().st_size, f"Missing {target} Ghostty archive at {lib}. Prepare without a library override.")
        note(f"{target} Ghostty {lib} SHA-256 {sha(lib)}")
    print(json.dumps({tool_key(name): details["path"] for name, details in tools.items()}))


def group_members(group, *, live_only=False, timeout=10):
    # macOS may report EPERM after the leader has been reaped. Observe membership
    # before signalling and after cleanup instead of treating errno as test failure.
    output = subprocess.check_output(["/bin/ps", "-axo", "pid=,pgid=,uid=,state="],
                                     env={"PATH": PATH, "LC_ALL": "C"}, timeout=timeout, text=True)
    members = []
    for line in output.splitlines():
        pid, pgid, uid, state = line.split()
        if int(pgid) == group and not (live_only and state.startswith("Z")):
            members.append((int(pid), int(uid)))
    return members


# This private marker follows normal inherited environments across setsid()/detached
# spawns. Each command (including the stability server) owns a different scope.
OWNER = "FORKSYNC_NATIVE_PROCESS_OWNER"


def command_env(env):
    return {OWNER: uuid.uuid4().hex, **{key: value for key, value in env.items() if key != OWNER}}


def owned_processes(token, pid=None, *, timeout=3):
    # Read only the current user's process environments, never save or print
    # them. Exact random-token matching avoids touching concurrent user jobs.
    args = ["/bin/ps", "xeww", "-U", str(os.getuid())] if pid is None else ["/bin/ps", "eww", "-p", str(pid)]
    code = subprocess.run(args + ["-o", "pid=,uid=,state=,command="],
                          env={"PATH": PATH, "LC_ALL": "C"}, capture_output=True, text=True, timeout=timeout)
    if pid is not None and code.returncode == 1 and not code.stdout and not code.stderr:
        return set()
    require(code.returncode == 0 and not code.stderr and code.stdout.strip(), "Owned process inventory unavailable")
    marker = re.compile(r"(?:^|\s)" + re.escape(OWNER + "=" + token) + r"(?=\s|$)")
    owned = set()
    for line in code.stdout.splitlines():
        if not line.strip():
            continue
        fields = line.split(maxsplit=3)
        require(len(fields) >= 3, "Malformed owned process inventory")
        member, uid, state = fields[:3]
        if int(uid) == os.getuid() and not state.startswith("Z") and len(fields) == 4 and marker.search(fields[3]):
            owned.add(int(member))
    return owned


@lru_cache(maxsize=1)
def check_process_inventory():
    # A platform which hides even our own child's marker cannot certify
    # absence of detached children. Probe once per invocation, not per lane.
    env = command_env({"PATH": PATH})
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"],
                         env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        require(p.pid in owned_processes(env[OWNER]), "Cannot observe native child ownership marker")
    finally:
        if p.poll() is None:
            p.terminate()
        try:
            p.wait(timeout=2)
        except subprocess.TimeoutExpired:
            p.kill(); p.wait(timeout=2)


def finish_command(p, env):
    # Flush the command's own local compiler cache, then check all descendants
    # independently. A compiler statistic never substitutes for the child exit.
    address = env.get("SCCACHE_SERVER_UDS")
    if p.poll() is not None and address and Path(address).is_socket():
        try:
            result = subprocess.run([env["RUSTC_WRAPPER"], "--stop-server"], env=env, text=True, timeout=10,
                                    stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            for line in result.stdout.splitlines():
                if line.startswith(("Compile requests ", "Cache hits ", "Cache misses ", "Compilations ")):
                    note("sccache " + " ".join(line.split()))
        except (OSError, subprocess.SubprocessError) as exc:
            note(f"sccache shutdown: {exc}")
    return stop(p, env[OWNER])


def stop(p, token):
    # Original group plus individually identified detached descendants. A
    # descendant may fork again during TERM; resample until both are empty.
    # Never send a signal to an unverified detached PID or foreign-user group.
    try:
        for sig in (signal.SIGTERM, signal.SIGKILL):
            deadline = time.monotonic() + 5
            signalled = set()
            group_signalled = False
            empty = False
            while time.monotonic() < deadline:
                p.poll()
                members = group_members(p.pid, live_only=True, timeout=2)
                owned = owned_processes(token, timeout=2)
                if not members and not owned and p.returncode is not None:
                    if empty:
                        return []
                    empty = True
                    continue
                empty = False
                if any(uid != os.getuid() for _, uid in members):
                    return [f"Process group {p.pid} contains foreign-user members"]
                if members and not group_signalled:
                    # If the leader has already been reaped, an untagged-only
                    # group is ambiguous (e.g. reused PGID); do not signal it.
                    if p.returncode is not None and not owned.intersection(pid for pid, _ in members):
                        if not group_members(p.pid, live_only=True, timeout=2):
                            continue
                        return [f"Process group {p.pid} has no retained ownership marker"]
                    try:
                        os.killpg(p.pid, sig)
                    except ProcessLookupError:
                        pass
                    group_signalled = True
                group = {member for member, _ in members}
                for pid in sorted(owned - group - signalled):
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        break
                    # Recheck marker and UID at dispatch, excluding zombies.
                    if pid in owned_processes(token, pid, timeout=min(2, remaining)):
                        try:
                            os.kill(pid, sig)
                        except ProcessLookupError:
                            pass
                    signalled.add(pid)
                time.sleep(.1)
        p.poll()
        return [f"Native process scope cleanup not established: last group={members}, owned={sorted(owned)}, exit={p.returncode}"]
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        return [f"Process cleanup not established: {exc}"]


class Cancellation:
    """Record the first signal without unwinding child reaping or evidence writes."""
    def __enter__(self):
        self.signum = None
        self.handlers = {sig: signal.signal(sig, self.interrupt)
                         for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)}
        return self

    def __exit__(self, *args):
        for sig, handler in self.handlers.items():
            signal.signal(sig, handler)

    def interrupt(self, signum, frame):
        if self.signum is None:
            self.signum = signum

    def check(self):
        if self.signum is not None:
            raise InterruptedError(f"validation interrupted by {signal.Signals(self.signum).name}")

    def wait(self, p, seconds):
        # A signal can arrive even between waitpid and Popen recording the exit.
        # Bound the wait itself so cancellation never has to raise from a handler.
        deadline = None if seconds is None else time.monotonic() + seconds
        while self.signum is None:
            interval = 0.25 if deadline is None else min(0.25, max(0, deadline - time.monotonic()))
            try:
                p.wait(timeout=interval)
                return
            except subprocess.TimeoutExpired:
                if self.signum is None and deadline is not None and time.monotonic() >= deadline:
                    raise


def bun_counts(text):
    # Bun 1.4.4 prints one complete footer per shard, even with --only-failures.
    # A diagnostic beginning with "1 pass" is not a result. The native exit
    # remains authoritative and a missing or inconsistent footer blocks green.
    result = {}
    footer_pattern = re.compile(
        r"^((?:[ \t]*\d+ (?:pass|skip|todo|fail)\n)+)"
        r"(?:[ \t]*(?:\d+ snapshots?, )?\d+ expect\(\) calls?\n)?"
        r"Ran (\d+) tests? across \d+ files?\. \[.*?\]$", re.M)
    # Core emits each shard's output together, in shard order.
    preamble, *shards = re.split(r"^bun test v\d+\.\d+\.\d+ \([^\n]*\)(?: \d+x PARALLEL)?[ \t]*$", text, flags=re.M)
    if not shards or footer_pattern.search(preamble):
        return {}
    for shard in shards:
        footers = list(footer_pattern.finditer(shard))
        if len(footers) != 1:
            return {}
        footer = footers[0]
        pairs = re.findall(r"(\d+) (pass|skip|todo|fail)", footer[1])
        counts = {name: int(n) for n, name in pairs}
        if (len(pairs) != len(counts) or not {"pass", "fail"} <= counts.keys()
                or sum(counts.values()) != int(footer[2])):
            return {}
        for key, value in counts.items():
            result[key] = result.get(key, 0) + value
    return result


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0)); return sock.getsockname()[1]


def browser_env(env):
    env.update(CI="1", PLAYWRIGHT_WORKERS="2", PLAYWRIGHT_PORT=str(free_port()), PLAYWRIGHT_LAB_PORT=str(free_port()))
    return env


def review_plan(repo):
    check_pins(repo)
    require(len({item["id"] for item in PLAN}) == len(PLAN), "Duplicate plan id")
    for role in OBSERVER_TREES:
        verify_observer(repo, role)
    for path, expected in REVIEWED_SCRIPTS.items():
        actual = json.loads(git(repo, "show", f"HEAD:{path}")).get("scripts", {})
        require(isinstance(actual, dict), "Invalid scripts object: " + path)
        changed = sorted(name for name in actual.keys() | expected.keys()
                         if name not in actual or name not in expected or actual[name] != expected[name])
        require(not changed, "Reviewed entrypoint changed: " + path + " (scripts: " + ", ".join(changed) + ")")
    current={p.removeprefix("packages/gui-plugins/") for p in git(repo,"ls-files","packages/gui-plugins").decode().splitlines() if p.endswith(".test.ts")}
    require(hashlib.sha256(("\n".join(sorted(current))+"\n").encode()).hexdigest()==GUI_INVENTORY_SHA256, "GUI test inventory changed; review window-launch exclusions")
    # Detect new package-native test scripts, not merely changes to old manifests.
    manifests=[p for p in git(repo,"ls-files").decode().splitlines() if p.endswith("/package.json") or p=="package.json"]
    for rel in manifests:
        if rel in TEST_MANIFESTS: continue
        data=json.loads((repo/rel).read_text())
        if any(k=="test" or k.startswith("test:") for k in data.get("scripts",{})):
            raise RuntimeError("New test-bearing manifest requires profile review: "+rel)
    return sorted(current)


def active_exclusions(repo):
    active, invalidated = [], []
    for item in BASELINE_EXCLUSIONS:
        try:
            blob = git(repo, "rev-parse", f"HEAD:{item['path']}").decode().strip()
        except subprocess.CalledProcessError:
            blob = None
        if blob == item["blob"]:
            active.append(item)
        else:
            invalidated.append({**item, "actual_blob": blob})
    return active, invalidated


def open_file_issue_scope(repo):
    issue = OPEN_FILE_SETUP_ISSUE
    mismatches = []
    if platform.platform() != issue["platform"]:
        mismatches.append("platform")
    for path, expected in issue["blobs"].items():
        try:
            actual = git(repo, "rev-parse", f"HEAD:{path}").decode().strip()
        except subprocess.CalledProcessError:
            actual = None
        if actual != expected:
            mismatches.append(path)
    rows = sorted(line.strip() for line in (repo / "bun.lock").read_text().splitlines()
                  if OPEN_FILE_LOCK_ENTRIES.match(line))
    lock_hash = hashlib.sha256(("\n".join(rows) + "\n").encode()).hexdigest()
    if lock_hash != issue["lock_subset_sha256"]:
        mismatches.append("relevant bun.lock resolutions")
    return {"id": issue["id"], "source": issue["source"],
            "evidence_sha256": issue["evidence_sha256"], "supplemental_evidence": issue["supplemental_evidence"],
            "active": not mismatches,
            "invalidated_by": mismatches, "lock_subset_sha256": lock_hash}


def known_flaky_exclusions(repo):
    scope = open_file_issue_scope(repo)
    issue = OPEN_FILE_SETUP_ISSUE
    if not scope["active"]:
        return [], scope
    excluded = [
        {"lane": issue["lane"], "project": issue["project"], "file": issue["file"],
         "titles": [title], "path": "packages/app/e2e/regression/tabs.spec.ts",
         "blob": issue["blobs"]["packages/app/e2e/regression/tabs.spec.ts"],
         "status": "NOT_RUN_KNOWN_FLAKY", "issue": issue["id"],
         "reason": "Intermittent timeout opening the file launcher on exact F0 before the shortcut assertions; "
                   "temporarily quarantined from the required profile, not a PASS."}
        for title in issue["titles"]
    ]
    return excluded, scope


def report_tests(report):
    # Playwright JSON suites have one file-level root; nested titles identify
    # describe scopes. The project is part of test identity.
    result = set()
    def visit(suite, titles=()):
        for spec in suite.get("specs", []):
            for test in spec["tests"]:
                key = (test["projectName"], spec["file"], (*titles, spec["title"]))
                require(key not in result, f"Duplicate Playwright test identity: {key}")
                result.add(key)
        for child in suite.get("suites", []):
            visit(child, (*titles, child["title"]))
    for suite in report["suites"]:
        visit(suite)
    return result


def test_key(item):
    return item["project"], item["file"], tuple(item["titles"])


def test_list_line(item):
    return " › ".join([f"[{item['project']}]", item["file"], *item["titles"]])


def full(original, work, private_bin, tools):
    with Cancellation() as cancellation:
        return full_profile(original, work, private_bin, tools, cancellation)


def start_receipt(work, tools, cancellation):
    out=work/"evidence"; out.mkdir(); (out/"logs").mkdir(); (out/"reports").mkdir()
    records=[]; pending=[lane["id"] for lane in PLAN]
    receipt={"status":"HOLD", "qualification":"NOT_ESTABLISHED", "tools":tools,"platform":platform.platform(),"recipe_sha256":sha(Path(__file__)),"exclusions":EXCLUSIONS,"pending":pending}
    def run(label, argv, cwd, env, kind="setup"):
        cancellation.check()
        env=command_env(env)
        rec={"id":label,"argv":argv,"cwd":str(cwd),"environment":env,"kind":kind}; records.append(rec)
        log=out/"logs"/(label+".log"); start=time.monotonic(); note("["+label+"] starting")
        with log.open("wb") as file:
            try:
                p=subprocess.Popen(argv,cwd=cwd,env=env,stdin=subprocess.DEVNULL,stdout=file,stderr=subprocess.STDOUT,start_new_session=True)
                try:
                    cancellation.wait(p,3600)
                except subprocess.TimeoutExpired:
                    rec["timeout"]=True
                finally:
                    rec["cleanup_errors"]=finish_command(p, env)
                    rec["exit"]=p.returncode
            except OSError as exc:
                rec.setdefault("exit",None)
                rec["error"]=str(exc)
        rec["interrupted"]=cancellation.signum
        rec["seconds"]=round(time.monotonic()-start,3); rec["sha256"]=sha(log); rec["log"]=str(log.relative_to(out)); rec["source"]=receipt.get("source")
        rec["test_ok"]=rec["exit"]==0 and not rec.get("timeout") and not rec.get("error") and not rec["interrupted"]
        if kind=="bun":
            counts=bun_counts(log.read_text(errors="replace"))
            rec["counts"]=counts
            if not counts:
                rec["incomplete"]=True
            rec["test_ok"]=rec["test_ok"] and counts.get("pass",0)>0 and counts.get("fail",0)==0
        if kind=="playwright":
            report=Path(env["PLAYWRIGHT_JSON_OUTPUT_FILE"])
            if report.is_file():
                try: rec["stats"]=json.loads(report.read_text())["stats"]
                except (ValueError,KeyError): pass
            stats=rec.get("stats",{});rec["test_ok"]=rec["test_ok"] and stats.get("expected",0)>0 and stats.get("unexpected",1)==0 and stats.get("flaky",1)==0
        missing = missing_observations(label, log, argv, env)
        if missing:
            note(f"[{label}] missing observations {missing}")
            rec["incomplete"] = True
            rec["test_ok"] = False
        # Test outcome and process cleanup are distinct facts. Unknown cleanup
        # still blocks qualification; it cannot turn an observed pass into a test failure.
        rec["ok"]=rec["test_ok"] and not rec.get("cleanup_errors")
        dump(out/"commands.json",records);note(f"[{label}] exit={rec['exit']} test_ok={rec['test_ok']} ok={rec['ok']}")
        cancellation.check()
        require(rec.get("cleanup_errors") == [], "Native command cleanup uncertain: "+label)
        return rec
    return receipt, records, run


def prepare_checkout(original, work, private_bin, receipt, run, cancellation):
    tools = receipt["tools"]
    source=identity(original); receipt["source"]=source
    require(receipt["recipe_sha256"] == hashlib.sha256(git(original, "show", source["head"] + ":script/n.py")).hexdigest(),
            "Full validation requires the exact recipe from the candidate commit")
    check_process_inventory()
    cancellation.check()
    require(clean_tracked(original),"Full mode requires a committed clean tracked candidate; use native passthrough for work in progress")
    selected = series(original, source["head"])
    note(f"Comparing {len(selected)} changes from {UPSTREAM_BASE}, first {selected[0]}")
    repo = work / "repo"
    repo.mkdir()
    env = env_for(work / "full-setup", private_bin, unit=True, install_root=original)
    for label,argv in [("git-init",["git","init","-q"]),("git-fetch",["git","-c","protocol.file.allow=always","fetch",f"--depth={len(selected)+1}","--no-tags",str(original),source["head"]]),("git-checkout",["git","-c","core.hooksPath=/dev/null","checkout","--detach","-q",source["head"]])]:
        require(run(label,argv,repo,env)["ok"],label+" failed")
    require(identity(repo)==source and clean_tracked(repo),"Disposable checkout identity mismatch")
    require(series(repo, source["head"]) == selected, "Disposable checkout lost part of the selected series")
    gui_files=review_plan(repo);receipt["lock_sha256"]=sha(repo/"bun.lock")
    active, invalidated = active_exclusions(repo)
    receipt["baseline_exclusions"] = active
    receipt["invalidated_exclusions"] = invalidated
    flaky, flaky_scope = known_flaky_exclusions(repo)
    receipt["known_flaky_exclusions"] = flaky
    receipt["known_flaky_scope"] = flaky_scope
    active = active + flaky
    # Keep the CLI identity in the historical fields. The install and
    # non-CLI unit commands have the separately recorded unit_node first.
    receipt["pinned_node_version"] = tools["node"]["version"]
    receipt["pinned_node_path"] = tools["node"]["path"]
    receipt["pinned_node_sha256"] = tools["node"]["sha256"]
    require(run("locked-install", ["bun", "install", "--frozen-lockfile", "--offline"], repo, env)["ok"], "Locked install failed")
    require(run("untrusted", ["bun", "pm", "untrusted"], repo, env)["ok"], "Postinstall inventory failed")
    require(clean_tracked(repo),"Install changed tracked source")
    # A fresh cache install can leave Electron without dist/path.txt even
    # though it is trusted (bun pm untrusted does not list it). Run the
    # locked package's own installer once with the selected Node; the
    # Electron binary itself is never launched here.
    electron_candidates=[repo/"packages/desktop/node_modules/electron",repo/"node_modules/electron"]
    electron_found=next((p for p in electron_candidates if p.is_dir()),None)
    if electron_found is None:
        # The E-era desktop is Rust-native; when no Electron package is in the locked install there is
        # no Electron binary to prepare and no lane below launches one.
        receipt["electron_preparation"]={"present":False}
        electron_found=None
    if electron_found is not None:
        electron_dir=electron_found.resolve()
        def electron_rel():
            path_file=electron_dir/"path.txt"
            return path_file.read_text().strip() if path_file.is_file() else None
        rel=electron_rel();dist_ok=bool(rel and (electron_dir/"dist"/rel).exists())
        electron_info={"path":str(electron_dir),"path_txt":rel,"dist_exists":dist_ok,"ran_install_js":False}
        if not dist_ok:
            require(run("electron-install-js",[str(private_bin/"node"),"install.js"],electron_dir,env)["ok"],"Electron install.js failed")
            rel=electron_rel();dist_ok=bool(rel and (electron_dir/"dist"/rel).exists())
            electron_info.update(path_txt=rel,dist_exists=dist_ok,ran_install_js=True)
            require(dist_ok,"Electron dist missing after install.js")
        receipt["electron_preparation"]=electron_info
    receipt["tools"]["chromium"] = ensure_browser(repo, env)
    return repo, gui_files, active


def full_profile(original, work, private_bin, tools, cancellation):
    receipt, records, run = start_receipt(work, tools, cancellation)
    pending = receipt["pending"]
    out = work / "evidence"
    try:
        space(work, 24)
        repo, gui_files, active = prepare_checkout(original, work, private_bin, receipt, run, cancellation)
        source = receipt["source"]
        browser_ready=None
        for i,lane in enumerate(PLAN):
            label=lane["id"]; kind=lane["kind"]; cwd=repo/lane["cwd"]
            argv = observer_command(list(lane["argv"]))
            e = command_environment(repo, cwd, argv, work / f"lane-{i:02}", private_bin, tools)
            if uses_cargo(argv):
                space(repo, 10)
            if label == "web-telemetry":
                e["FORKSYNC_OCR_DIR"] = str(private_dir(out / "ocr"))
            if label.startswith("archive-"):
                verify_observer(repo, "native-admission" if kind == "admission" else "served-web")
            if label=="packages-gui-plugins-non-electron": argv += ["./"+p for p in gui_files if p not in lane["excluded"]]
            if kind=="playwright":
                e=browser_env(e);e["PLAYWRIGHT_JSON_OUTPUT_FILE"]=str(out/"reports"/(label+".json"))
                if browser_ready is None:
                    browser_ready=run("playwright-install-chromium",["bun","run","playwright","install","chromium"],repo/"packages/app",e)["ok"]
                if not browser_ready: continue
            excluded = [item for item in active if item["lane"] == label]
            if label == "packages-tui" and excluded:
                require(len(excluded) == 1, "Unexpected TUI exclusion count")
                # Bun matches the full test name; this test is top-level.
                argv += ["--test-name-pattern", "^(?!" + re.escape(excluded[0]["titles"][0]) + "$).*$"]
            selected = None
            if kind == "playwright" and excluded:
                # Use Playwright's own test-list-invert format, not grepInvert
                # (which would overwrite the upstream touch-scroll project filter).
                inventory_env = dict(e)
                inventory_path = out / "reports" / (label + "-inventory.json")
                inventory_env["PLAYWRIGHT_JSON_OUTPUT_FILE"] = str(inventory_path)
                require(run(label + "-inventory", argv + ["--list"], cwd, inventory_env)["ok"], "Test collection failed: " + label)
                all_tests = report_tests(json.loads(inventory_path.read_text()))
                excluded_keys = {test_key(item) for item in excluded}
                require(excluded_keys <= all_tests, "Baseline exclusion selector no longer matches: " + label)
                selected = all_tests - excluded_keys
                require(selected, "No tests selected: " + label)
                test_list = out / (label + "-excluded.txt")
                test_list.write_text("\n".join(test_list_line(item) for item in excluded) + "\n")
                argv += ["--test-list-invert", str(test_list)]
            if label == "changed-typescript":
                rec = lint_changed(repo, lambda paths: run(label, argv + paths, cwd, e, kind))
            elif label=="app-stability":
                # Original stability config has a nested-cwd webServer error.
                # Build and serve the same native fixture in its actual owner cwd.
                port=free_port();url=f"http://127.0.0.1:{port}"
                e.update(PLAYWRIGHT_BUILD="1",PLAYWRIGHT_WORKERS="1",PLAYWRIGHT_PORT=str(port),PLAYWRIGHT_BASE_URL=url,PLAYWRIGHT_SERVER_HOST="127.0.0.1",PLAYWRIGHT_SERVER_PORT=str(port),VITE_OPENCODE_TEST_FIXTURES="1",VITE_OPENCODE_SERVER_HOST="127.0.0.1",VITE_OPENCODE_SERVER_PORT=str(port))
                if not run("stability-build",["bun","run","build"],cwd,e)["ok"]: continue
                server_log=out/"logs/stability-server.log";server_argv=["bun","e2e/utils/serve.ts","--host","127.0.0.1","--port",str(port)]
                cancellation.check()
                server_env=command_env(e)
                with server_log.open("wb") as f:
                    server=subprocess.Popen(server_argv,cwd=cwd,env=server_env,stdout=f,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL,start_new_session=True)
                    try:
                        opener=urllib.request.build_opener(urllib.request.ProxyHandler({}));deadline=time.monotonic()+30
                        while True:
                            cancellation.check()
                            require(server.poll() is None and time.monotonic()<deadline,"Owned stability server failed readiness")
                            try:
                                with opener.open(url,timeout=1) as response: actual=response.read()
                                require(actual==(cwd/"dist/index.html").read_bytes(),"Unexpected server response")
                                break
                            except OSError: time.sleep(.1)
                        rec=run(label,argv,cwd,e,kind);require(server.poll() is None,"Owned stability server died")
                    finally:
                        cleanup=stop(server, server_env[OWNER])
                        receipt["stability_server"]={"argv":server_argv,"cwd":str(cwd),"exit_after_stop":server.returncode,"cleanup_errors":cleanup,"sha256":sha(server_log)}
                        require(not cleanup,"Stability server cleanup uncertain")
            else: rec=run(label,argv,cwd,e,kind)
            if selected is not None:
                report_path = Path(e["PLAYWRIGHT_JSON_OUTPUT_FILE"])
                if report_path.is_file():
                    actual = report_tests(json.loads(report_path.read_text()))
                    rec["selection"] = {"expected": len(selected), "observed": len(actual),
                                        "missing": sorted(selected - actual), "unexpected": sorted(actual - selected)}
                    rec["ok"] = rec["ok"] and actual == selected
                else:
                    rec["ok"] = False
                    rec["selection"] = {"error": "Missing native report"}
            pending.remove(label)
            require(identity(repo)==source and clean_tracked(repo),"Native command changed tracked source: "+label)
        cancellation.check()
        require(identity(original)==source and clean_tracked(original),"Original candidate changed during full validation")
        receipt["status"]="NATIVE_PROFILE_RESULTS_COLLECTED";receipt["all_selected_commands_green"]=not pending and all(x["ok"] for x in records)
        if receipt["all_selected_commands_green"]:
            receipt["qualification"] = "SELECTED_NATIVE_PROFILE_GREEN"
    except (Exception,KeyboardInterrupt) as exc:
        receipt["error"]=str(exc);note("HOLD: "+str(exc))
    finally:
        publish_receipt(work, receipt, records, cancellation)
    return receipt["exit"]


def publish_receipt(work, receipt, records, cancellation):
    out = work / "evidence"
    dump(out/"commands.json",records)
    fd,name=tempfile.mkstemp(prefix="opencode-native-profile-",suffix=".zip",dir="/tmp");os.close(fd)
    while True:
        interrupted = cancellation.signum
        if interrupted is not None:
            receipt.update(status="HOLD",qualification="NOT_ESTABLISHED",all_selected_commands_green=False,
                           interrupted=interrupted,
                           error=f"validation interrupted by {signal.Signals(interrupted).name}")
        receipt["exit"]=0 if receipt.get("all_selected_commands_green") else 1
        dump(out/"receipt.json",receipt)
        with zipfile.ZipFile(name,"w",zipfile.ZIP_DEFLATED) as archive:
            for path in out.rglob("*"):
                if path.is_file():archive.write(path,path.relative_to(out))
        # Finalize at this post-close observation, before publishing either copy.
        # Only the first signal is latched, so at most one rewrite is possible.
        if cancellation.signum == interrupted:
            break
    results_dir = os.environ.get("FORKSYNC_VALIDATION_RESULTS_DIR")
    if results_dir:
        try:
            evidence = Path(results_dir).expanduser().resolve()
            evidence.mkdir(parents=True, exist_ok=True)
            shutil.copy2(name, evidence / Path(name).name)
        except OSError as exc:
            note("Evidence copy failed: " + str(exc))
    print(name,flush=True)
    return receipt["exit"]


# Core already limits individual test cases. These bounds include the
# package runner, test discovery, teardown and any work between cases.
QUICK_SECONDS = 120
PACKAGE_TEST_SECONDS = 600
EXTENDED_SECONDS = 1800
CARGO_COMMANDS = {"check", "test", "build", "clippy", "doc", "fetch"}


def focused_cargo(argv):
    return len(argv) > 1 and Path(argv[0]).name == "cargo" and argv[1] in CARGO_COMMANDS


def focused_options(args):
    observer = observer_command(args)
    if observer is not args:
        return observer, EXTENDED_SECONDS
    # Only consume recipe flags before the executable. Native flags (including
    # Bun's per-test --timeout) and arguments belong to the package.
    if args[0] in ("--quick", "--extended"):
        require(len(args) > 1 and not args[1].startswith("-"), "Provide a native command after " + args[0])
        return args[1:], QUICK_SECONDS if args[0] == "--quick" else EXTENDED_SECONDS
    require(not args[0].startswith("-"), "Unknown recipe option " + args[0])
    if Path(args[0]).name == "bun":
        tail = args[2:] if args[1:2] == ["run"] else args[1:]
        if tail[:1] == ["test"]:
            targeted = any(a.endswith((".test.ts", ".test.tsx", ".test.js", ".test.jsx")) for a in tail[1:])
            return args, QUICK_SECONDS if targeted else PACKAGE_TEST_SECONDS
    if focused_cargo(args):
        return args, EXTENDED_SECONDS
    return args, None


def run_focused(argv, cwd, env, seconds, *, stdout=None, stderr=None, label="Focused"):
    if argv[:3] == ["bun", "run", "test"]:
        # Bun treats a filename as a substring filter and can ignore a missing
        # file when another matches. Catch stale explicit package selections.
        for arg in argv[3:]:
            if arg.startswith(("test/", "./test/")) and arg.endswith((".test.ts", ".test.tsx", ".test.js", ".test.jsx")):
                require((cwd / arg).is_file(), "Missing focused test file: " + arg)
    env = command_env(env)
    timed_out = False
    start = time.monotonic()
    with Cancellation() as cancellation:
        check_process_inventory()
        cancellation.check()
        p = subprocess.Popen(argv, cwd=cwd, env=env, stdout=stdout, stderr=stderr, start_new_session=True)
        try:
            cancellation.wait(p, seconds)
        except subprocess.TimeoutExpired:
            timed_out = True
        finally:
            errors = finish_command(p, env)
    interrupted = cancellation.signum
    note(label + " result " + json.dumps(dict(exit=p.returncode, cwd=str(cwd), seconds=round(time.monotonic()-start, 3),
                                             limit_seconds=seconds, timeout=timed_out,
                                             interrupted=interrupted, cleanup_errors=errors)))
    if errors or p.returncode is None:
        return 125
    if interrupted:
        return 128 + interrupted
    if timed_out:
        return 124
    return p.returncode if p.returncode >= 0 else 128 - p.returncode


def self_test():
    """Exercise setup decisions with temporary files and fake tools."""
    import unittest
    from unittest.mock import patch

    n = sys.modules[__name__]

    class Setup(unittest.TestCase):
        def test_bare_invocation_stops_before_setup(self):
            with patch.object(sys, "argv", ["n.py"]), patch.object(n, "prepare_tools") as setup, \
                    patch.object(n, "full") as full:
                with self.assertRaisesRegex(RuntimeError, "focused command"):
                    n.main()
                setup.assert_not_called()
                full.assert_not_called()

        def test_terminal_download_recovery_is_confined_to_preparation(self):
            repo = Path(__file__).resolve().parents[1]
            closed = (b"terminal build: `zig build -Demit-lib-vt=true` failed (exit status: 1); zig's stderr, last 4 of 4 lines:\n"
                      b"  info: fetching lazy dependency N-V-example\n"
                      b"  pkg/zlib/build.zig.zon:9:20: error: invalid HTTP response: HttpConnectionClosing\n"
                      b'      .url = "https://deps.files.ghostty.org/zlib.tar.gz",\n'
                      b"             ^~~~~~~~~~\n")
            for name, status, diagnostic, expected in [
                ("cold", [0], b"", 1),
                ("closed", [101, 0], closed, 2),
                ("persistent", [101, 101], closed, 2),
                ("changed failure", [101, 3], closed, 2),
                ("native", [0, 1, 0], closed, 3),
                ("compiler", [101], b"error[E0001]: compile failure\n" + closed, 1),
                ("truncated", [101], closed.replace(b"4 of 4", b"4 of 60"), 1),
                ("checksum", [101], closed.replace(b"HttpConnectionClosing", b"HashMismatch"), 1),
                ("mixed", [101], closed + b"error: hash mismatch\n", 1),
                ("other command", [101], b"error: invalid HTTP response: HttpConnectionClosing\n", 1),
                ("cleanup", [125], closed, 1),
                ("timeout", [124], closed, 1),
            ]:
                with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                    work = Path(tmp).resolve()
                    env = {"GHOSTTY_VT_CACHE_DIR": tmp}
                    host = n.ghostty_archive(repo, env, n.HOST)
                    if name != "native":
                        host.parent.mkdir()
                        host.write_bytes(b"ready")
                    packages = []
                    for crate in ("mermaid", "spell"):
                        (work / "assets").mkdir(exist_ok=True)
                        (work / "assets" / (crate + ".wasm")).touch()
                        packages.append({"name": "rune-" + crate, "manifest_path": str(work / "Cargo.toml")})
                    calls = []

                    def run(argv, cwd, child, seconds, *, stdout, label, stderr=None):
                        if argv[:2] == ["cargo", "metadata"]:
                            stdout.write(json.dumps({"packages": packages}).encode())
                            return 0
                        self.assertEqual(label, "Setup")
                        out = work / "terminal-target"
                        builder = out / "debug/build/terminal-wasm-test/build-script-build"
                        target = child.get("TARGET", n.WASM)
                        if target == n.WASM:
                            self.assertEqual(argv, ["cargo", "check", "--locked", "--target", n.WASM,
                                                    "--target-dir", str(out)])
                            builder.parent.mkdir(parents=True, exist_ok=True)
                            builder.touch()
                        else:
                            self.assertEqual(argv, [str(builder)])
                            self.assertEqual(target, n.HOST)
                        calls.append(seconds)
                        code = status[len(calls) - 1]
                        if code and stderr is not None:
                            stderr.write(diagnostic)
                        if not code:
                            lib = n.ghostty_archive(repo, child, target)
                            lib.parent.mkdir()
                            lib.write_bytes(b"built")
                        return code

                    def skip(*args, **kwargs):
                        return None

                    with patch.multiple(n, controlled=skip, space=skip, prepare_bun_cache=skip,
                                        install_dependencies=skip, ensure_browser=skip, env_for=skip,
                                        command_environment=lambda *args: env, run_focused=run), patch("builtins.print"), patch("sys.stderr") as log:
                        if status[-1]:
                            with self.assertRaisesRegex(RuntimeError, f"Setup failed .*{status[-1]}"):
                                n.prepare_project(repo, work, work, {})
                        else:
                            n.prepare_project(repo, work, work, {})
                    self.assertEqual(len(calls), expected)
                    self.assertTrue(0 < calls[-1] <= calls[0] == 1800)
                    if expected > 1:
                        self.assertLess(calls[-1], calls[0])
                        log.buffer.write.assert_any_call(diagnostic)

        def test_generation_uses_selected_formatter_without_host_lookup(self):
            repo = Path(__file__).resolve().parents[1]
            for package, script, rust in [
                ("client", "generate", True),
                ("client", "check:generated", True),
                ("cli-rs", "generate:api", True),
                ("cli-rs", "generate", True),
                ("protocol", "generate", False),
                ("core", "test", False),
            ]:
                with self.subTest(package=package, script=script), tempfile.TemporaryDirectory() as tmp:
                    # Match main() when macOS exposes TMPDIR through /var -> /private/var.
                    work = Path(tmp).resolve()
                    cwd = repo / "packages" / package
                    argv = ["bun", "run", script]
                    # Only the selection and child PATH are under test. Actual generation
                    # and its four Rust stages are exercised by the Client lane.
                    def available(name, *_):
                        path = work / name
                        path.touch(mode=0o700)
                        return {"path": str(path), "version": n.TOOL_VERSIONS[name]}

                    with patch.object(n, "find_tool", available), patch.object(n, "note"):
                        directory, tools = n.prepare_tools(work, repo, cwd, argv, install=True)
                        env = n.command_environment(repo, cwd, argv, work / "cmd", directory, tools)
                    self.assertEqual("rustfmt" in tools, rust)
                    if rust:
                        self.assertEqual(Path(shutil.which("rustfmt", path=env["PATH"])).resolve(), work / "rustfmt")
                        self.assertEqual(env.get("CI"), "1")
                        self.assertNotIn("/opt/homebrew", env["PATH"])

        def test_external_observers_use_the_same_tool_selection_as_the_full_plan(self):
            for name in ("native-admission", "telemetry-lifecycle"):
                lane, = (item for item in n.PLAN if item["id"] == name)
                self.assertEqual(lane["cwd"], "packages/desktop")
                self.assertEqual(lane["argv"], ["--" + name])
                focused, _ = n.focused_options(lane["argv"])
                self.assertEqual(focused, n.observer_command(lane["argv"]))
                self.assertEqual(focused[-1], "--link-" + name)
                self.assertTrue(n.uses_cargo(focused))
            resume, = (item for item in n.PLAN if item["id"] == "web-resume")
            self.assertTrue(n.browser_test(resume["argv"]))

        def test_package_cargo_uses_the_same_compiler_setup(self):
            self.assertTrue(n.uses_cargo(["cargo", "test"]))
            self.assertTrue(n.uses_cargo(["bun", "run", "cargo", "test"]))
            self.assertFalse(n.uses_cargo(["bun", "run", "test"]))

        def test_private_app_node_is_not_a_project_runtime(self):
            # Embedded Node can print the expected version and reject the locked ffi-rs
            # native module because its signing team differs. Also cover a PATH symlink.
            with tempfile.TemporaryDirectory() as tmp:
                home = Path(tmp).resolve()
                checkout = home / "checkout"
                checkout.mkdir()
                app = home / "Fixture.app/Contents/Resources/bin"
                project = home / "project-bin"
                for directory in (app, project):
                    directory.mkdir(parents=True)
                    node = directory / "node"
                    node.write_text("#!/bin/sh\nunset TELEGRAM TELEGRAM_CHAT_ID\necho " + n.UNIT_NODE + "\n")
                    node.chmod(0o700)
                (home / "node").symlink_to(app / "node")
                env = {"PATH": os.pathsep.join(map(str, [home, app, project])), "HOME": tmp}
                with patch.dict(os.environ, env, clear=True):
                    found = n.find_tool("unit_node", checkout, env, False, [])
                    self.assertEqual(found["path"], str(project / "node"))

        def test_bad_path_entry_is_skipped_but_explicit_override_is_binding(self):
            with tempfile.TemporaryDirectory() as tmp:
                home = Path(tmp).resolve()
                checkout = home / "checkout"
                checkout.mkdir()
                for name, version in (("wrong", "v18.0.0"), ("checkout/bin", n.REQUIRED_NODE_VERSION),
                                      ("right", n.REQUIRED_NODE_VERSION)):
                    executable = home / name / "node"
                    executable.parent.mkdir()
                    executable.write_text("#!/bin/sh\nunset TELEGRAM TELEGRAM_CHAT_ID\necho " + version + "\n")
                    executable.chmod(0o700)
                env = {"PATH": os.pathsep.join(str(home / d) for d in ("wrong", "checkout/bin", "right")), "HOME": tmp}
                with patch.dict(os.environ, env, clear=True):
                    seen = []
                    found = n.find_tool("node", checkout, env, False, seen)
                    self.assertEqual(found["path"], str(home / "right/node"))
                    self.assertIn("v18.0.0", seen[0])
                    self.assertIn("inside the checkout", seen[1])
                    os.environ["NODE_BIN"] = str(home / "wrong/node")
                    self.assertIsNone(n.find_tool("node", checkout, env, False, []))

    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Setup)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.testsRun and result.wasSuccessful() and not result.skipped else 1


def main():
    args = sys.argv[1:]
    require(args, "Supply a focused command (see docs/fork/validation.md). The full profile requires explicit --full.")
    if args == ["--self-test"]:
        return self_test()
    require(sys.platform == "darwin", "This recipe is for native macOS")
    if len(args) == 1 and args[0] in {"--link-" + name for name in RUST_OBSERVERS}:
        try:
            link_observer(args[0].removeprefix("--link-"))
        except subprocess.CalledProcessError as exc:
            return exc.returncode if exc.returncode > 0 else 128 - exc.returncode
    cwd = Path.cwd().resolve()
    root = Path(git(cwd, "rev-parse", "--show-toplevel").decode().strip())
    if args == ["--quick"]:
        require(clean_tracked(root), "Plan preflight requires a clean tracked HEAD")
        review_plan(root)
        note(f"Preflight only. Reviewed plan for {identity(root)['head']} ({len(PLAN)} lanes). No tests run.")
        return 0
    require(platform.machine() == "arm64", "Private distributions require native macOS arm64")
    prepare = args == ["--prepare"]
    if prepare:
        require(not controlled(root), "Operator preparation must precede controlled verification")
    focused = args != ["--full"] and not prepare
    argv, seconds = focused_options(args) if focused else (None, None)
    with cache_lease(root), tempfile.TemporaryDirectory(prefix="oc-native-", dir="/tmp") as temp:
        # macOS inherits the parent group. Give private descendants the caller's group.
        os.chown(temp, -1, os.getegid())
        work = Path(temp).resolve()
        install = focused and (argv[:2] in (["bun", "run"], ["bun", "test"], ["bun", "x"]) or
                               browser_test(argv) or is_web(argv) or ".husky/pre-push" in argv)
        private_bin, tools = prepare_tools(work, root, cwd, argv, install=install)
        if prepare:
            prepare_project(root, work, private_bin, tools)
            return 0
        if focused:
            if install:
                install_dependencies(root, work, private_bin, tools)
            for role in OBSERVER_TREES:
                if any("fixtures/fork/" + role + "/" in arg for arg in argv):
                    verify_observer(root, role)
            if uses_cargo(argv):
                space(cwd, 10)
            env = command_environment(root, cwd, argv, work / "native", private_bin, tools)
            if browser_test(argv):
                ensure_browser(root, env, install=True)
                if argv[1].endswith("cli/test/fixture/telemetry.mjs"):
                    results = os.environ.get("FORKSYNC_VALIDATION_RESULTS_DIR")
                    if results:
                        path = Path(results).expanduser().resolve()
                        path.mkdir(parents=True, exist_ok=True)
                        env["FORKSYNC_OCR_DIR"] = tempfile.mkdtemp(prefix="ocr-", dir=path)
                        note("Saving original OCR input to " + env["FORKSYNC_OCR_DIR"])
            env.update(PLAYWRIGHT_PORT=str(free_port()), PLAYWRIGHT_LAB_PORT=str(free_port()), PLAYWRIGHT_WORKERS="2", PLAYWRIGHT_BUILD="1")
            # Exact argv and cwd. Tool and dependency setup have their own bounds.
            return run_focused(argv, cwd, env, seconds)
        return full(root, work, private_bin, tools)


if __name__=="__main__":
    try: sys.exit(main())
    except (OSError,RuntimeError,subprocess.SubprocessError) as exc:
        note("HOLD: "+str(exc));sys.exit(1)
