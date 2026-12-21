# Final Integration and Convergence Execution — Feature 016

Date: 2026-12-02
Branch: `rebase`
Working tree HEAD: `b84a38b209c71ee853c0529173a5a4b104267975`
Pinned upstream U: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
Historical fork L: `75eac78b27f20096e95b832034208aab0882693f`
Runtime: Bun 1.4.4; Node 26.12.0 for tooling, Node 26.4.0 inside the SEA artifact
Platform: Darwin 25.6.0 arm64
Evidence directory: `${TMPDIR}/opencode-016-convergence-run` (`/private/var/folders/yg/jt10cw_114z0fdrh_bmbzlsh0000gn/T/opencode-016-convergence-run`)

No Git state-changing command was run: no checkout, worktree, staging, commit, branch movement or upstream update. Build outputs are untracked production artifacts. Evidence is outside production source.

## 1. Final S6 picker closure

The prepared transformation applied with exact input and output SHA256 checks:

| Path | Final SHA256 |
| --- | --- |
| `packages/app/src/composer/selection.ts` | `64cf03a9c723509c315d43a584f1af6a63f1a419b0484eb12b8184504a619072` |
| `packages/app/src/providers/models/select-dialog.tsx` | `37add639ab97ddb84271075c9266fbe9f91fc2822f68c92b553869e524e1c3e7` |
| `packages/app/src/composer/composer.lab.tsx` | `48026809abda20b92dcde591d315a0e4635f312e538f53b3e4c8aeb0bfa6df26` |
| `packages/app/component-tests/composer.spec.ts` | `9afb7e6b19f91c7992d01cb5c5e75e3caea9cd124226e0300310037bfa58d2a2` |
| `packages/app/test-browser/fixtures/model-selection.ts` | `878fe808beea541489f3ce8ca8eee82f0a42ccc7664d834de5517a957775b18c` |

Behavior closed:

- one `resolveTarget` is used for the pair check, preview, action claim and write;
- an explicitly included opposite-slot identity is never re-substituted by speed memory;
- the draft owner now exposes the same `find` lookup as the session owner;
- the picker appends an included speed sibling that ordinary `list()` omits;
- ordinary listing, stored visibility, speed memory and provider filtering are unchanged.

Fresh closure gates on the final source:

| Gate | Result | Exit | Raw log |
| --- | --- | --- | --- |
| App browser fixture | 41 pass / 0 fail / 148 assertions | 0 | `logs/t1-s6-app-browser-fixture.log` |
| App browser wrapper | 1 pass / 0 fail | 0 | `logs/t1-s6-app-browser-wrapper.log` |
| App selection/variant/telemetry | 118 pass / 0 fail / 410 assertions | 0 | `logs/t1-s6-app.log` |
| App composer components | 52 pass / 0 fail | 0 | `logs/t1-s6-app-composer-components.log` |
| Complete composer E2E | 41 pass / 0 fail | 0 | `logs/t1-s6-app-e2e-composer.log` |
| App typecheck | 2,573 files / 0 errors | 0 | `logs/t0-app.log` |

The existing hidden-opposite-slot component keeper was extended, not replaced: it opens the real picker, observes the unlisted speed-sibling row, checks the pair-variant flyout, selects through the picker's keyboard path and observes the picker's own selection. The browser fixture separately checks the pair preview and write through the actual primary owner. All previous assertions remain. T089 remains independent.

## 2. T0 — static gates

All commands ran from each package directory as `bun run typecheck`. Raw argv, cwd, duration and exit are in `runs.json`; raw output is in `logs/t0-final-<package>.log`.

| Package | Result | Exit |
| --- | --- | --- |
| AI | 324 files / 0 errors | 0 |
| Core | 2,090 files / 2 projects / 0 errors | 0 |
| SDK | 1,607 files / 2 projects / 0 errors | 0 |
| Server | 1,631 files / 2 projects / 0 errors | 0 |
| CLI | 2,214 files / 2 projects / 0 errors | 0 |
| Desktop | 3,837 files / 2 projects / 0 errors | 0 |
| App | 2,573 files / 0 errors | 0 |
| Session UI | 421 files / 0 errors | 0 |
| Protocol | 163 files / 0 errors | 0 |
| Client | 188 files / 0 errors | 0 |
| Schema (changed-package inventory) | 136 files / 0 errors | 0 |
| UI (changed-package inventory) | 274 files / 0 errors | 0 |
| Util (changed-package inventory) | 76 files / 0 errors | 0 |
| TUI (changed-package inventory) | 2,000 files / 2 projects / 0 errors | 0 |
| GUI Plugins (changed-package inventory) | 1,714 files / 0 errors | 0 |

The supplemental `packages/app` `typecheck:e2e` remains exit 2 with 204 diagnostics across 142 pre-existing fixture/UI/CSS files. It is not a T0 gate; it was not claimed as passing and no unrelated cleanup was undertaken.

## 3. T1/T2 — final focused inventory

Each invocation was executed once. Overlapping historical corrective commands were deduplicated; the S4 compaction file is counted once, and the S1 live-transport file is not repeated in S5.

| Gate | Result | Exit | Raw log |
| --- | --- | --- | --- |
| Core S1 transport/executor/telemetry | 155 pass / 0 fail / 807 assertions | 0 | `logs/t1-core-s1.log` |
| Core S3 config/coordination/prompt | 245 pass / 0 fail / 1,204 assertions | 0 | `logs/t1-core-s3.log` |
| Core S4 compaction/history/fork | 160 pass / 0 fail / 710 assertions | 0 | `logs/t1-core-s4.log` |
| Core S5 runner/recovery/telemetry | 318 pass / 0 fail / 1,503 assertions | 0 | `logs/t1-core-s5.log` |
| AI S1 transport/telemetry | 103 pass / 0 fail / 453 assertions | 0 | `logs/t1-s1-ai.log` |
| CLI TLS/service/admission | 157 pass / 0 fail / 978 assertions | 0 | `logs/t1-s2-cli.log` |
| Server process/config/session/defect | 30 pass / 0 fail / 394 assertions | 0 | `logs/t1-s2-s3-server.log` |
| Desktop admission/service/security | 33 pass / 0 fail / 203 assertions | 0 | `logs/t1-s2-desktop.log` |
| Client PTY/service decision/reconnect | 46 pass / 0 fail / 308 assertions | 0 | `logs/t1-s2-client.log` |
| SDK embedded dual-host | 35 pass / 0 fail / 342 assertions | 0 | `logs/t1-s3-sdk.log` |
| SDK TLS attestation | 6 pass / 0 fail / 150 assertions | 0 | `logs/t1-s2-sdk-tls.log` |
| Client compaction/data | 76 pass / 0 fail / 314 assertions | 0 | `logs/t1-s4-client.log` |
| Schema event/session-event | 6 pass / 0 fail / 12 assertions | 0 | `logs/t1-s4-schema.log` |
| App admission/health/badge | 56 pass / 0 fail / 225 assertions | 0 | `logs/t1-s2-app.log` |
| Session UI generation telemetry | 11 pass / 0 fail / 71 assertions | 0 | `logs/t1-s6-session-ui-generation.log` |
| Session UI projection/mobile components | 28 pass / 0 fail | 0 | `logs/t1-s6-session-ui-components.log` |

T2 controls are separately meaningful and are covered by these suites / component surfaces:

| Control | Decisive suites / keepers |
| --- | --- |
| Actual HTTP sender acceptance and ambiguous WS delivery | Core S1 `session-model-transport` / live transport; Core S5 `session-runner-retry`; AI request transport. `not-sent` vs ambiguous delivery is asserted in the native transport path. |
| Durable tool settlement | Core S5 `session-runner` keeper "bars retry and distinct recovery when a local tool's result cannot be persisted": one external execution, zero retry/fallback/durable success, one terminal failure. |
| Dual-host resource coordination and Config transaction | Core S3 `effect/resource-coordination`, `config.test`, `session-generation-admission`; SDK embedded dual-host/alias/private-instance keeper. |
| Accepted V2 inbox operation lifetime | Core S3 `session-prompt`, `session-execution`, `session-run-coordinator`; Server `session-instances` / `defect-response`. Request closure, parked `resume:false`, interrupt and exactly-once release are asserted. |
| Compaction transactional publication/replay/deletion/fork | Core S4 projector, compaction, native compaction, create/history/fork; Schema event identity; Client solid compaction/data. |
| TLS refusal, registration ownership and credential retirement | CLI TLS mode/network gates/standalone/service lifecycle; SDK TLS attestation; Desktop admission/credentials; App admission/health/badge. |
| Both timelines and composer layouts | Session UI projection/mobile components; App composer components (52) and complete composer E2E (41), including keyboard/RTL/narrow/touch paths. |

Reused evidence: the accepted App badge E2E lane and other slice-specific controls whose sources, dependency assumptions and runtime scope did not change. They are not relabelled as newly executed final gates. Fresh evidence is the table above plus the App browser/component/E2E and artifact lanes in this report.

## 4. T3 — generated agreement

Both authoritative generators were run twice, then the package checks were run. Raw runs are `t3-protocol-generate-1/2`, `t3-client-generate-1/2`, `t3-protocol-check`, `t3-client-check`.

| Check | Result |
| --- | --- |
| Protocol openapi generation 1 vs 2 | 12 generated paths; digest `14c84232116e3f22b465d09a46da621c24cddafcc3ac410e0c090c8603afe980`; identical |
| Client generation 1 vs 2 | Same 12-path set and digest; identical |
| `packages/protocol` `check:generated` | exit 0 |
| `packages/client` `check:generated` | exit 0 |
| Generated status/untracked outputs | No changes; no staging used |

Records: `generated/protocol-gen-1.json`, `protocol-gen-2.json`, `client-gen-1.json`, `client-gen-2.json`.

## 5. Lint, formatting and diff

The actual cumulative changed-source lint ran against pinned U, not only HEAD:

```sh
bun script/lint-changed.ts 9e65f320a08ceb93528a22d718a4b3504a6a09b5
```

The first run preserved the earlier 13 Desktop/App `anti-slop(require-readable-spacing)` diagnostics in 5 files. They were corrected mechanically with `oxlint --fix` (blank lines only). The corrected run exited 0 with zero problems in 102 changed GUI-package files. Both raw logs are retained: `logs/final-lint-changed.log` (13 diagnostics) and `logs/final-lint-changed-2.log` (clean).

Prettier checks were run over every changed `packages/` path. The first raw check is retained at `logs/final-prettier-check.log` / `final-prettier-check-source*.log`; it exposed seven pre-existing formatting drifts in changed files and unsupported certificate fixtures. The seven TypeScript files were formatted mechanically and the final check passed with `--ignore-unknown`. Only the raw diagnostic logs were preserved; no log was edited to make a check pass.

`git diff --check` is recorded as `git-diff-check` and is clean. `git status` remained read-only throughout; no evidence or generated output was staged.

## 6. T4 — native artifacts

Final macOS arm64 dev-channel CLI artifacts were built with `OPENCODE_CHANNEL=dev`:

| Artifact | Path | Size | SHA256 |
| --- | --- | --- | --- |
| Bun CLI | `packages/cli/dist/cli-darwin-arm64/bin/opencode` | 252,541,602 | `171bba3980a8eefa469ee6ddc06fa8422bcedbc16ab330d5556a9b5e59398523` |
| Node SEA CLI | `packages/cli/dist/node/cli-node-darwin-arm64/bin/opencode2-node` | 213,530,352 | `c5963d41c99a64fce97f6ec769fe9c615f5fcc8ec3dc42fbab9697143875a1d7` |

Both native matrices used the established `packages/cli/script/native-matrix` implementation:

```sh
bun -e 'import { runNativeMatrix } from "./script/native-matrix"; await runNativeMatrix(process.argv[1], false)' "$BUN_BINARY"
bun -e 'import { runNativeMatrix } from "./script/native-matrix"; await runNativeMatrix(process.argv[1], true)' "$SEA_BINARY"
```

| Matrix | Result |
| --- | --- |
| Bun native | 13 cases, 17 rejections, 13 incumbent admissions, 1 recovery; exit 0 |
| Node SEA | 13 cases, 17 rejections, 13 incumbent admissions, 1 recovery; exit 0 |

Raw logs: `logs/t4-native-matrix-bun-dev.log`, `logs/t4-native-matrix-sea-dev.log`. These are final artifacts, not the earlier S2 artifacts.

## 7. T4 — packaged Desktop and F04

The final package was built with the current scripts and `OPENCODE_CHANNEL=dev`:

```sh
cd packages/desktop
bun run script/build.ts
bun run script/pack.ts
```

Both exited 0. Artifact identities are in `artifacts/dev-identities.json`; the reportable ones are:

| Artifact | Size | SHA256 |
| --- | --- | --- |
| `packages/desktop/dist/mac-arm64/OpenCode Dev.app/Contents/MacOS/OpenCode Dev` | 51,920 | `d7dc41f48945b228c3e56cccaaefc4c0b7e1a32088e0ff25121d516cf7dba125` |
| `.../Contents/Resources/app.asar` | 254,427,383 | `9da9f2ff036a5dc9a868be11780c96710268a688fb68a474dd092aff5736e057` |
| `.../Contents/Resources/opencode-cli` | 251,091,504 | `a2ef4ec7708bd6aecc2b6e344adaa291ff2adf2308cbfb0449dc4b89bbb54bbd` |
| `dist/desktop/opencode-desktop-mac-arm64.app.tar` | 809,780,736 | `61b9a691fe8a7d63207a523b004a766981ff934223d50c1408e8d4e2c50b4885` |

Fuses read from the final artifact: `RunAsNode` Disabled, `EnableNodeCliInspectArguments` Disabled, `EnableNodeOptionsEnvironmentVariable` Enabled. The app is ad-hoc signed; no signing/notarization claim is made. Raw: `packaged/fuses.txt`, `packaged/codesign-app.txt`, `packaged/codesign-cli.txt`.

Packaged macOS arm64 runtime cases (full record `packaged/matrix.json`):

| Case | Result | Evidence |
| --- | --- | --- |
| Ordinary packaged startup | PASS — packaged 2.4.3, window visible, bundled CLI resolved/staged, background service ready, renderer onboarding started | `packaged/root-startup/desktop/logs/20261202T211829/main.log` |
| Managed bundled matching adoption | PASS — pre-existing bundled owner PID 40124 adopted unchanged | `packaged/root-matching/desktop/logs/20261202T212025/main.log` |
| Managed system opposite refusal | PASS — actual system-mode CLI reported `tlsCaMode: system`; Desktop refused with `ManagedTlsPolicyError`; owner stayed alive; no replacement | `packaged/root-opposite/.../main.log`, `packaged/fixture-system/state/opencode/service.json` |
| Managed unknown refusal | PASS — authenticated `/api/info` omitted `tlsCaMode`; Desktop refused `unknown`; fixture owner stayed alive | `packaged/root-unknown/.../main.log`, `packaged/unknown-server.log` |
| Reconnect after service loss | PASS — adopted PID 40124 stopped; fresh bundled generation PID 40272 on the same port | `packaged/root-matching/.../main.log` |
| Denied replacement generation | PARTIAL — accepted generation retired, replacement system owner denied, no bundled spawn, registration not overwritten; renderer credential cache not directly observable | `packaged/root-matching/.../main.log` |
| Packaged CLI PTY | PASS — packaged bundled CLI created a PTY, exited 0, removed with 204 | `packaged/pty-create.json`, `packaged/pty-final.json` |
| Electron loopback HTTP hook path | PARTIAL — renderer authenticated to the adopted loopback service, completed onboarding and opened the event stream; hook-level cancellation/header mutation not directly traced | `packaged/root-startup/.../renderer.log` |

F04 unexecuted controls and exact reason:

- **Electron HTTPS/WS(S) hook denial/injection under controlled local fixtures** and **Desktop renderer PTY attachment/denial/recovery** were not executed.
- Packaged dev is intentionally not a `debugBuild`, so `OPENCODE_DESKTOP_REMOTE_DEBUGGING_PORT` is ignored. The supported Playwright Electron harness still cannot attach because `EnableNodeCliInspectArguments` is disabled.
- macOS external UI automation preflight failed: System Events is not authorized (`-1743`, `packaged/automation-system-events.txt`) and `AXIsProcessTrusted()` is false (`packaged/accessibility-preflight.txt`).
- No fuse was weakened, no TLS/navigation/isolation/credential protection was disabled, and no unpacked/mock artifact was substituted for the production-configured package. There is no new F04 waiver; T094 remains open for these lanes.

## 8. Evidence accounting and maintenance

T095/T096 final accounting is recorded in `contracts/baseline-discrepancies.json` (`t095FinalAccounting`) and `contracts/assertion-preservation.json` (`t095T096FinalAccounting`, `convergenceExecution`):

- 64 assertion families, 64 old identities, 64 new identities; 52 carry explicit requirement keys; 12 are source-evidence families with canonical contracts.
- No deleted, weakened, skipped, disabled or silently rewritten assertion was identified.
- Baseline defects remain distinct: BL-01/BL-06, CMP-BL-01/02/03, TEL-BL-01, plus bounded gaps BL-05 and the unexecuted F04 lanes.
- No migration-induced regression was accepted or waived.
- The supplemental `typecheck:e2e` failure remains visible and is not counted as a T0 gate.

T107 drafts are complete in `maintenance/fork-contract.md`, `maintenance/fork-keepers.md` and `maintenance/fork-seams.md`. They retain archived 001–016 references and original commit provenance, record implemented seam evidence, and explicitly keep unexecuted packaged controls unverified. They remain DRAFT and inactive pending T097/T108.

The stale S6 targeted-manifest structural-validator record was corrected from the saved exit file (`0`) and raw log (`STRUCTURALLY VALID`; 51 contracts, 64 assertion families). The raw log and its digest were not modified.

The final structural validator was rerun after the accounting edits. The first two runs preserved `working:` blob mismatches caused by the final formatting/aggregate-source edits for families AF-11b, AF-11c, AF-13, AF-15, AF-16, AF-30, AF-38, AF-44, AF-52, AF-53 and AF-57. Those record identities were updated to the actual final working digests; the final run exited 0 with 51 contracts and 64 assertion families. Raw logs: `logs/final-structural-validator.log`, `logs/final-structural-validator-2.log`, `logs/final-structural-validator-3.log`, `logs/final-structural-validator-4.log`, `logs/final-structural-validator-5.log`.

## 9. Final source snapshot

The final changed production/test snapshot covers 319 `packages/` and `script/` paths against U with canonical path/SHA256 digest:

`45d08a1e03a599043d118f8432cd459e047a901c395116559ed559dabf52dea1`

Full record: `source-snapshot.json` (HEAD `b84a38b209c71ee853c0529173a5a4b104267975`, tree `ca7e134dc3b0a25c74fac97bda2877e153e0074b`).

## 10. Remaining blockers

- **T094 / F04**: packaged Electron HTTPS/WS(S) denial/injection and Desktop renderer PTY attachment/denial/recovery are unexecuted for the environmental reason above. T094 remains open.
- **T089**: independent S6 review remains independent.
- **T097**: independent final Convergence remains independent.
- **T108**: maintenance activation remains pending T097.
- The supplemental `typecheck:e2e` failure is retained, not fixed.

No other mandatory failure was left unresolved. No deferral or waiver of F04 was created by this run.
