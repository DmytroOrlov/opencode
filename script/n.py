#!/usr/bin/env python3
"""OpenCode native macOS validation recipe (qualification candidate).

    python3 n.py                       # full reviewed non-GUI profile of HEAD
    python3 n.py --quick               # review the committed plan, no tests
    python3 n.py --quick bun run test test/example.test.ts
    python3 n.py --extended cargo check --locked
    python3 n.py bun run test ...      # exact native argv, current cwd

Full mode tests a disposable checkout of committed HEAD; no source edits,
no fixture rewrites, no retries, no invented suite aliases. Addressed commands
use the actual current checkout and existing dependencies. Their native output
and exit are preserved on completion. A focused timeout, interruption or
unverified cleanup fails the invocation. The caller retains the output.

Environment: isolated HOME/XDG/TMPDIR, real modern Bash, pinned reviewed Bun,
Node exactly REQUIRED_NODE_VERSION, public dependency/browser cache only.
Tool paths, versions and SHA256 are recorded, not assumed qualified.
Node is selected via NODE_BIN or the durable cache outside the checkout;
there is no fallback to another Node version or a checkout-local cache.
This is execution hygiene, not a security sandbox or acceptance verdict.
Reviewed native script definitions. Command changes stop full mode for review.
Explicit baseline exclusions and evidence-bound flaky quarantine apply only in full mode.
Changed premises reopen the quarantined tests; focused runs retain native selection.
This profile does not certify excluded behavior or a packaged release.
Full mode prints the results archive path. The caller owns archival.
Optional BASH_BIN, BUN_BIN and NODE_BIN override executable discovery;
an invalid explicit override fails instead of silently falling back.
The default recipe is for the reviewed OpenCode macOS profile only.
"""
import hashlib
import json
from functools import lru_cache
import os
import platform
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

# Maintained project's pinned Node (packages/cli/script/build-node.ts).
# Update deliberately when the project's actual runtime requirement changes.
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
 {'id': 'client-generated',
  'cwd': 'packages/client',
  'argv': ['bun', 'run', 'check:generated'],
  'kind': 'generated'},
 {'id': 'protocol-generated',
  'cwd': 'packages/protocol',
  'argv': ['bun', 'run', 'check:generated'],
  'kind': 'generated'},
 # Rust lanes (fork-touched Rust witnesses execute in the profile, not by anecdote).
 # Toolchain selection, recorded: lanes resolve `cargo` from the recipe PATH
 # (/opt/homebrew/bin, cargo/rustc 1.100.1 at adaptation time). The workspace
 # rust-toolchain.toml pins (1.99.1) are NOT installed and are deliberately not
 # fetched; the homebrew-direct cargo ignores the pin and satisfies the >=1.99
 # language features these crates use. Revisit if a crate adopts a >1.100 feature.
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
  'kind': 'cargo'}]

EXCLUSIONS = [
 {
  "lane": "sdks/vscode test",
  "reason": "vscode-test launches VS Code",
  "status": "NOT_RUN_GUI"
 },
 {
  "lane": "cli-rs Rust / process-daemon Rust",
  "reason": "Superseded toolchain-absence premise: cargo/rustc are present (/opt/homebrew/bin, 1.100.1) and the rust-ai-rs/desktop-cargo-check lanes above execute fork-touched Rust through them; rust-toolchain.toml pins (1.99.1) are not installed and are deliberately not fetched (selection recorded on PLAN). No cli-rs cargo lane is in PLAN; cli-rs witnesses run through its bun lanes.",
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
  "lane": "full typecheck/lint/build/pack",
  "reason": "tests, lint-rule tests, generated checks and AI typecheck are selected separately from repository-wide static and release qualification",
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
    return hashlib.sha256(path.read_bytes()).hexdigest()


def git(cwd, *args):
    return subprocess.check_output(["/usr/bin/git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-C", str(cwd), *args],
        env={"PATH": PATH, "HOME": "/dev/null", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1", "GIT_OPTIONAL_LOCKS": "0"}, stderr=subprocess.PIPE)


def identity(cwd):
    return {"head": git(cwd,"rev-parse","HEAD").decode().strip(), "tree": git(cwd,"rev-parse","HEAD^{tree}").decode().strip()}


def clean_tracked(cwd):
    return not git(cwd, "status", "--porcelain", "--untracked-files=no").strip()


def env_for(home, private_bin):
    home.mkdir(parents=True, exist_ok=True)
    env = {"PATH": str(private_bin)+os.pathsep+PATH, "HOME": str(home), "LANG": "en_US.UTF-8", "TERM": "dumb", "NO_COLOR": "1",
           "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0", "GIT_AUTHOR_NAME": "Validation fixture", "GIT_AUTHOR_EMAIL": "fixture@example.invalid",
           "GIT_COMMITTER_NAME": "Validation fixture", "GIT_COMMITTER_EMAIL": "fixture@example.invalid", "BUN_CONFIG_NO_TELEMETRY": "1", "DO_NOT_TRACK": "1", "HUSKY": "0"}
    for key, name in [("TMPDIR","tmp"),("XDG_CONFIG_HOME","config"),("XDG_DATA_HOME","data"),("XDG_CACHE_HOME","cache"),("XDG_STATE_HOME","state")]:
        path=home/name; path.mkdir(exist_ok=True); env[key]=str(path)
    return env


def prepare_tools(work):
    private_bin=work/"bin"; private_bin.mkdir()
    env=env_for(work/"setup", private_bin)
    tools={}
    arch = "arm64" if platform.machine() == "arm64" else "x64"
    durable_node = Path.home() / "Library/Caches/ForkSync/opencode" / f"node-{REQUIRED_NODE_VERSION}-darwin-{arch}" / "bin/node"
    for name, candidates in {
        "bash": ["/opt/homebrew/opt/bash/bin/bash", "/usr/local/opt/bash/bin/bash", shutil.which("bash",path=PATH)],
        "bun": [shutil.which("bun",path=PATH)],
        "node": [str(durable_node), shutil.which("node",path=PATH)],
    }.items():
        override = os.environ.get(name.upper() + "_BIN")
        if override is not None:
            candidates = [str(Path(override).expanduser())]
        selected=None
        for path in candidates:
            if not path or not Path(path).is_file(): continue
            exe=Path(path).resolve(); p=subprocess.run([str(exe),"--version"],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=30)
            version=p.stdout.strip()
            if p.returncode: continue
            if name=="bash" and not re.search(r"GNU bash, version ([5-9]|[1-9][0-9])\.", version): continue
            if name=="bun" and version!="1.4.4": continue
            if name=="node" and version != REQUIRED_NODE_VERSION: continue
            selected={"path":str(exe),"version":version.splitlines()[0],"sha256":sha(exe)}
            (private_bin/name).symlink_to(exe); break
        require(selected, f"Missing reviewed {name} runtime (Bash >=5, Bun 1.4.4, Node exactly {REQUIRED_NODE_VERSION} via NODE_BIN or durable cache {durable_node}; no fallback)")
        tools[name]=selected
    return private_bin, tools


def cache_env(env, install=False):
    home=Path.home()
    cache=home/".bun/install/cache"
    cache=Path(os.environ.get("BUN_CACHE_DIR", str(cache))).expanduser().resolve()
    if install and cache.is_dir(): env["BUN_INSTALL_CACHE_DIR"]=str(cache)
    browsers=Path(os.environ.get("PLAYWRIGHT_CACHE_DIR", str(home/"Library/Caches/ForkSync/opencode/playwright"))).expanduser().resolve()
    browsers.mkdir(parents=True,exist_ok=True)
    env["PLAYWRIGHT_BROWSERS_PATH"]=str(browsers)
    env["PLAYWRIGHT_HTML_OPEN"]="never"
    return env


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


def full_profile(original, work, private_bin, tools, cancellation):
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
                    rec["cleanup_errors"]=stop(p, env[OWNER])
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
        # Test outcome and process cleanup are distinct facts. Unknown cleanup
        # still blocks qualification; it cannot turn an observed pass into a test failure.
        rec["ok"]=rec["test_ok"] and not rec.get("cleanup_errors")
        dump(out/"commands.json",records);note(f"[{label}] exit={rec['exit']} test_ok={rec['test_ok']} ok={rec['ok']}")
        cancellation.check()
        require(rec.get("cleanup_errors") == [], "Native command cleanup uncertain: "+label)
        return rec
    try:
        source=identity(original); receipt["source"]=source
        require(receipt["recipe_sha256"] == hashlib.sha256(git(original, "show", source["head"] + ":script/n.py")).hexdigest(),
                "Full validation requires the exact recipe from the candidate commit")
        check_process_inventory()
        cancellation.check()
        require(clean_tracked(original),"Full mode requires a committed clean tracked candidate; use native passthrough for work in progress")
        repo=work/"repo";repo.mkdir();env=cache_env(env_for(work/"full-setup",private_bin), install=True)
        for label,argv in [("git-init",["git","init","-q"]),("git-fetch",["git","-c","protocol.file.allow=always","fetch","--depth=1","--no-tags",str(original),source["head"]]),("git-checkout",["git","-c","core.hooksPath=/dev/null","checkout","--detach","-q",source["head"]])]:
            require(run(label,argv,repo,env)["ok"],label+" failed")
        require(identity(repo)==source and clean_tracked(repo),"Disposable checkout identity mismatch")
        gui_files=review_plan(repo);receipt["lock_sha256"]=sha(repo/"bun.lock")
        active, invalidated = active_exclusions(repo)
        receipt["baseline_exclusions"] = active
        receipt["invalidated_exclusions"] = invalidated
        flaky, flaky_scope = known_flaky_exclusions(repo)
        receipt["known_flaky_exclusions"] = flaky
        receipt["known_flaky_scope"] = flaky_scope
        active = active + flaky
        # Node is the prepare_tools-selected executable (NODE_BIN or durable
        # cache), exposed on PATH via private_bin in every lane. No
        # checkout-local cache is consulted or copied into the disposable repo.
        receipt["pinned_node_version"] = tools["node"]["version"]
        receipt["pinned_node_path"] = tools["node"]["path"]
        receipt["pinned_node_sha256"] = tools["node"]["sha256"]
        require(run("locked-install",["bun","install","--frozen-lockfile"],repo,env)["ok"],"Locked install failed")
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
        browser_ready=None
        for i,lane in enumerate(PLAN):
            label=lane["id"]; kind=lane["kind"]; cwd=repo/lane["cwd"]
            e=env_for(work/f"lane-{i:02}",private_bin);argv=list(lane["argv"])
            if label=="packages-gui-plugins-non-electron": argv += ["./"+p for p in gui_files if p not in lane["excluded"]]
            if kind=="playwright":
                e=browser_env(cache_env(e));e["PLAYWRIGHT_JSON_OUTPUT_FILE"]=str(out/"reports"/(label+".json"))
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
            if label=="app-stability":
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
        receipt["pending"]=pending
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


def cargo_cache(cwd):
    # Keep Cargo's source paths stable across focused calls in one checkout.
    # Do not import the developer's ~/.cargo, or share compiled target trees.
    root = git(cwd, "rev-parse", "--show-toplevel").decode().strip()
    key = hashlib.sha256(os.fsencode(root)).hexdigest()[:24]
    cache = Path.home() / "Library/Caches/ForkSync/opencode/cargo" / key
    require(cache.resolve() == cache and not cache.is_relative_to(Path(root)),
            "Cargo cache must be outside the checkout without symlinks")
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = cache.stat()
    require(info.st_uid == os.getuid() and not info.st_mode & 0o077,
            "Cargo cache must be private to the current user")
    for entry in cache.iterdir():
        require(not entry.is_symlink() and entry.name.casefold() not in
                {"config", "config.toml", "credentials", "credentials.toml", "bin"},
                "Unexpected configuration or redirect in the focused Cargo cache")
    return str(cache)


def run_focused(argv, cwd, env, seconds):
    if argv[:3] == ["bun", "run", "test"]:
        # Bun treats a filename as a substring filter and can ignore a missing
        # file when another matches. Catch stale explicit package selections.
        for arg in argv[3:]:
            if arg.startswith(("test/", "./test/")) and arg.endswith((".test.ts", ".test.tsx", ".test.js", ".test.jsx")):
                require((cwd / arg).is_file(), "Missing focused test file: " + arg)
    if focused_cargo(argv):
        env["CARGO_HOME"] = cargo_cache(cwd)
    env = command_env(env)
    timed_out = False
    start = time.monotonic()
    with Cancellation() as cancellation:
        check_process_inventory()
        cancellation.check()
        p = subprocess.Popen(argv, cwd=cwd, env=env, start_new_session=True)
        try:
            cancellation.wait(p, seconds)
        except subprocess.TimeoutExpired:
            timed_out = True
        finally:
            errors = stop(p, env[OWNER])
    interrupted = cancellation.signum
    note("Focused result " + json.dumps(dict(exit=p.returncode, cwd=str(cwd), seconds=round(time.monotonic()-start, 3),
                                             limit_seconds=seconds, timeout=timed_out,
                                             interrupted=interrupted, cleanup_errors=errors)))
    if errors or p.returncode is None:
        return 125
    if interrupted:
        return 128 + interrupted
    if timed_out:
        return 124
    return p.returncode if p.returncode >= 0 else 128 - p.returncode


def main():
    require(sys.platform=="darwin","This recipe is for native macOS")
    cwd=Path.cwd().resolve()
    args = sys.argv[1:]
    if args == ["--quick"]:
        root = Path(git(cwd, "rev-parse", "--show-toplevel").decode().strip())
        require(clean_tracked(root), "Plan preflight requires a clean tracked HEAD")
        review_plan(root)
        note(f"Preflight only. Reviewed plan for {identity(root)['head']} ({len(PLAN)} lanes). No tests run.")
        return 0
    with tempfile.TemporaryDirectory(prefix="oc-native-",dir="/tmp") as temp:
        # macOS inherits the parent group. Give all private descendants the caller's group.
        os.chown(temp, -1, os.getegid())
        work=Path(temp);private_bin,tools=prepare_tools(work)
        if args and args != ["--full"]:
            argv, seconds = focused_options(args)
            env=cache_env(env_for(work/"native",private_bin), install=argv[:2] == ["bun", "install"])
            env.update(PLAYWRIGHT_PORT=str(free_port()), PLAYWRIGHT_LAB_PORT=str(free_port()), PLAYWRIGHT_WORKERS="2", PLAYWRIGHT_BUILD="1")
            # Exact argv and cwd; no shell reparsing or hidden test rewriting.
            note("Native environment: "+json.dumps({name:info["version"] for name,info in tools.items()}))
            return run_focused(argv, cwd, env, seconds)
        root=Path(git(cwd,"rev-parse","--show-toplevel").decode().strip())
        return full(root,work,private_bin,tools)


if __name__=="__main__":
    try: sys.exit(main())
    except (OSError,RuntimeError,subprocess.SubprocessError) as exc:
        note("HOLD: "+str(exc));sys.exit(1)
