# S2 execution — verified TLS, managed admission, Desktop and persistent PTY

**Date**: 2026-12-01
**Repository**: `~/git/opencode`
**Branch**: `rebase`
**Starting checkpoint**: `8500c3cf5c87398679dfdf785eb1a6300ace006c`
**Pinned upstream**: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
**Pinned local baseline**: `75eac78b27f20096e95b832034208aab0882693f`
**Historical TLS commit**: `e3bf79ba280bf373980f271204eae8e1694dcfb0`
**Evidence directory**: `/private/var/folders/yg/jt10cw_114z0fdrh_bmbzlsh0000gn/T/opencode-016-s2-run`

No Git state-changing command was run. The index was not used as a generated-output oracle.

## Reused historical modules

- `packages/util/src/tls-ca.ts` and its effective-set, evidence-invalidation, SEA and admission recheck behavior.
- `packages/cli/src/bootstrap.ts`, including selector parsing before protected evaluation and recovery through a real child.
- `packages/cli/src/util/process.ts` self-command and `selfLaunchEnvironment`, including own-`undefined` removal at the spawn boundary.
- Historical CLI verifier/bootstrap fixtures and synthetic certificate assets under `packages/cli/test/fixture/tls-ca-mode`.
- Historical client authenticated probe/policy/owner test fixtures and synthetic service fixture modes.
- Historical Desktop `sidecar-credentials`, `ensure-promise`, security hook and admission keepers. The typed `sidecar-probe` module was removed in the corrective pass because checked acquisition left it without a production consumer.
- Historical App health incarnation/identity, CA badge helper, e2e badge fixture and mock server `tlsCaMode` support.
- Historical native Bun/Node SEA service-smoke and native-matrix owners.
- Historical WSS/private-CA fixtures and network-gate lanes.

## Adapted U seams

- CLI `index.ts` remains a minimal bootstrap entry; the complete current U command graph moved to `main.ts` with `TlsCaSelectionRef` and `assertTlsCaVerified`.
- Node entrypoint defers plugin-runtime evaluation until after verification.
- `ServiceConfig.options` projects the verified mode through the current self-launch command and environment overlay.
- Server process and bind paths recheck admission without mutating trust; ServerInfo reports current evidence and distinguishes controlled versus embedded layers.
- Promise and Effect clients gained shared `ProbeResult`, policy refusal, owner absence and checked-owner replacement semantics on the existing contender-pool architecture.
- Desktop `BackgroundServiceMachine` keeps the current ApplicationLifecycle/Shutdown, attempt identity, joiners, disposal and reconnect machinery; the obsolete probe-publish-then-verify transition was removed and initial acquisition now runs checked `Service.ensure("initial")`.
- App transport was extracted into `runtime/server/transport.ts` while retaining the current request queue, prefix handling, media/tool-file caches and endpoint-sync machine.
- TUI client installs admission per SDK generation while retaining the current test-facing reconnect shape.
- GUI terminal and TUI terminal use the guarded send path and capture authority before snapshot/terminal-size awaits.

## Eliminated obsolete mechanisms

- Unconditional `--use-system-ca` in the Bun artifact build and Node SEA target flags.
- Static plugin-runtime/CLI evaluation before TLS verification.
- Early Desktop probe credential/ready publication and post-probe verification authority.
- Automatic stop on an unchecked/reselected registration; ordinary stop is no longer owner proof.
- Controlled-versus-embedded ServerInfo mode conflation.
- Endpoint-equality authority for same-address replacement.
- Attempt to infer connector trust from one connector's success.

## Retained current U behavior

- ApplicationLifecycle, Shutdown registration, `machine.dispose`, `getKeepServiceRunning`, relaunch/update handoff, development reuse and isolated server modes.
- CLI login aliases, machine commands, logging and shutdown behavior.
- Contender pools, spawn service contenders, reconnect/resume and version fallback for ordinary failures.
- App request queue, media/tool-file caches, settings/taskbar/notification surfaces and existing plugin host security.
- TUI/GUI terminal output, close handling, cleanup and persistence.
- Optional `tlsCaMode` schema compatibility and generated-client ownership.

## Checked-owner controls

Added/verified in both Promise and Effect clients:

- registration replacement after the authenticated probe, before handoff/termination: re-observe, no stale stop/signal/PTY effect;
- credential rotation during acquisition: the checked decision is discarded and the same owner is re-observed with the new credential;
- opposite/missing/unsupported/wrong-PID/wrong-version/unauthorized/redirect/malformed evidence: classified refusal distinct from absence;
- observed refusal: zero stop, spawn, handoff and protected requests;
- genuine owner absence (`ESRCH` only): absence lane and independently verified child startup;
- ordinary administrative stop remains independent and unchanged;
- automatic replacement and PTY preparation are bound to the exact checked registration, with a post-await recheck before returning admitted authority.

Desktop controls additionally verify:

- a pending checked acquisition publishes no credentials or ready authority;
- main denial revokes synchronously and rejects waiters/joiners;
- the early probe is no longer an authority owner;
- same-address fresh recovery installs a new generation;
- stale accepted publications cannot reopen a denied generation.

## Connector and runtime applicability

Actual macOS arm64 artifact lanes:

| Lane                | Artifact                                                                                          | Result                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Bun source/artifact | Bun 1.4.4 built binary, sha256 `41c1487e9d24a662d9594bdaf543f37a54eb32b58c7cedcad306b68b48e43a87` | 13 cases, 17 rejections, 13 incumbent admissions, 1 recovery; exit 0 |
| Node SEA            | Node 26.4.0 SEA, sha256 `1553517468ef646e4d5c3846dbc7d7ddc26d406d8a40c8dc6338393d3c092a96`        | 13 cases, 17 rejections, 13 incumbent admissions, 1 recovery; exit 0 |

Both matrices exercised actual managed, standalone, direct-service, recovery, private-CA HTTPS/WSS and hostile-environment lanes with isolated HOME/XDG state. No installed operator service was replaced or stopped.

Distinct source/deterministic lanes executed:

- native HTTP provider inference and AI SDK representative path;
- native WSS Responses exchange in the Core live transport keeper;
- TLS WSS network gates with private CA under Bun and Node;
- npm registry metadata/tarball fixture driver;
- MCP/TUI client and plugin-host source paths;
- managed worker/subprocess source path;
- Desktop security hooks, app bridge/transport and sidecar credential flows.

Not independently re-proved here: packaged Desktop/Electron runtime interception, Electron WebSocket artifact behavior, non-macOS platforms, signing or notarization.

## OD-1 residual interval

OD-1 option A remains accepted. Only frames on an already-established WebSocket may occur between main-process denial and the renderer socket owner observing the denial. After local observation the guarded send path allows zero new input/control frames, no replay and no renewed old authority. No synchronous cutoff or finite upper bound is claimed. Packaged Electron measurement of that interval remains unexecuted.

## Final source identity

The final changed-path snapshot covers 140 modified or added paths. Its canonical JSON SHA256 is `998ff4e24413b1543e947fa30099e901a4ba78232af27005798700059b079913` (production/test paths; feature-016 documentation excluded from the digest); the full path/hash record is `final-source-snapshot.json` and `gates.json` in the evidence directory. The complete mandatory focused gate was rerun after the last production correction.

## Final focused gate

Raw argv, cwd, runtime, exit codes and complete logs are retained in the evidence directory (`gates.json`, `gates/*.stdout.txt`, `gates/*.stderr.txt`).

| Area                                                                                                   | Result                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| CLI (TLS 3 suites + server-connection, standalone, service-lifecycle, self/mini/TUI, service, pairing) | 222 pass, 0 fail, 1404 assertions     |
| Server process                                                                                         | 14 pass, 0 fail, 225 assertions       |
| Desktop admission/service/security/plugin/renderer                                                     | 75 pass, 0 fail, 315 assertions       |
| Client service/decision/reconnect/promise/effect/PTY/contender                                         | 138 pass, 0 fail, 906 assertions      |
| App admission/health/badge/API/queue/registry/endpoint                                                 | 89 pass, 0 fail, 340 assertions       |
| SDK TLS attestation                                                                                    | 6 pass, 0 fail, 150 assertions        |
| TUI persistent-terminal/client keepers                                                                 | 14 pass, 0 fail, 36 assertions        |
| GUI terminal keepers                                                                                   | 31 pass, 0 fail, 263 assertions       |
| Core live WSS transport                                                                                | 8 pass, 0 fail, 26 assertions         |
| **Total**                                                                                              | **597 pass, 0 fail, 3665 assertions** |

App e2e badge lane: `14 passed` (Playwright Chromium), including Home/Session/Draft/Settings visible-context selection, credential replacement, same-address denial/recovery, optional-mode omission and probe-count controls.

Package typechecks: client, protocol, server, cli, desktop, app, tui, gui-plugins, core (tests), sdk — all exit 0.

Generated outputs: protocol and client generated twice after the final schema edit; all three changed generated paths and the 11-file generated tree matched byte-for-byte. Hashes are recorded in `generated-twice.txt` and `assertion-preservation.json`.

## Historical assertion adaptations

The historical `unresponsive managed port occupancy reports a bounded conflict` case now asserts the concrete owner detail through a deterministic `portConflictError` fixture and separately asserts inherited `XDG_STATE_HOME` through a deterministic child. Positive owner resolution remains independently covered by `port owner names the listening process`; the bounded-conflict test no longer depends on a flaky child `lsof` fixture. All three service-set secret-redaction cases are restored through the extracted `redactServiceSetArguments` owner with distinct password, environment-key and leading-flag identities. No S2 TLS or managed-admission assertion was weakened.

## Corrective pass F01–F05 (2026-12-02)

- **F01**: `directRequestFilters` now includes `https://127.0.0.1/*` and `https://localhost/*` for both existing hooks. `security.test.ts` adds HTTPS positive, wrong-generation, wrong-origin, denial-between-hooks, same-address recovery and independent unmarked traffic controls; marked HTTPS gets the current Basic credential, marked WS remains uncredentialed.
- **F02**: the bounded-conflict keeper is deterministic through `portConflictError` and a direct inherited-environment child; the concrete owner and `XDG_STATE_HOME` assertions are restored. The three service-set redaction cases are restored as distinct password, environment-key and leading-flag tests over `redactServiceSetArguments`. The Promise/Effect timing fixture retains the historical contender, 3,000 ms deadline and stop-poll controls.
- **F03**: Promise `discover`, Effect `discover` and Effect `incumbent` re-read the registration and compare full authenticated `sameOwner` identity before returning authority or deciding policy. Registration replacement and credential rotation while an authenticated probe is pending are covered for both clients; incumbent replacement returns no authority and rotation returns the matching owner.
- **F04**: contracts `CC-TLS-03`, `CC-TLS-04`, `CC-TLS-05` and `CC-TLS-06` are downgraded from `proven` to `pending` for the unexecuted packaged Desktop/Electron/PTY lanes. Bun and Node SEA artifact results remain distinct and proven.
- **F05**: the unused typed `sidecar-probe.ts` module and its policy-aware outcome were removed; no production consumer existed after checked acquisition replaced early-probe publication.

Corrective focused evidence: CLI **225 pass / 0 fail**, client **144 pass / 0 fail**, Desktop focused **76 pass / 0 fail**; affected typechecks passed.

Corrective affected-source digest: `43b8d01c78bde65500528156f93d3ac431a7fc8865161c6c8d3806789a659a8b` over 12 affected production/test paths (`corrective-source-snapshot.json`).

Packaged macOS arm64 construction was attempted after F01: `bun run build` and `bun run pack` both exited 0 and produced `packages/desktop/dist/mac-arm64/OpenCode Dev.app` plus `dist/desktop/opencode-desktop-mac-arm64.app.tar`. A Playwright `_electron` launch with isolated HOME/XDG reached the Electron launch timeout (60 s) without a first window; no process remained afterward. The exact remaining blocker is the absence of a working packaged Electron runtime harness that can create controlled HTTP(S)/WS(S) traffic from an `oc://` renderer and observe main-process admission. Packaged Electron/Chromium interception, packaged Desktop adoption/reconnect and packaged PTY behavior remain unexecuted and unproven. The artifact build alone is not treated as runtime evidence.

## Targeted closure F03/F06/F04 (2026-12-02)

**Checkpoint**: `a4e81acb5adea896dcc0f3e8a1a68cb187b2c7da` on `rebase`. No Git state-changing command was run, and the index was not used as a generated-output oracle.

### F03 — fail-closed required-policy churn and acquisition freshness

- Promise `discover`, Effect `discover` and Effect `incumbent` now replace the terminal `return undefined` with `Could not establish a stable authenticated background service registration` when `requiredTlsCaMode` is set and four re-observations never produce a stable authenticated owner. Policy-neutral discovery and genuinely absent registrations still return `undefined`.
- Both `ensure` implementations now compare the current registration with the observed registration using the full authenticated `sameOwner` identity, including password, immediately after `registered()`. A superseded observation is discarded before policy refusal, recruitment, timeout recovery or PTY handoff, and stale timeout accounting is reset. The owner-qualified stop/recheck path is unchanged.
- The CLI `server-connection.ts` `autostart === false` path is covered by a negative control proving a required-policy discovery exhaustion is a typed failure rather than permission to `Standalone.start()`.
- New client controls cover four-transition churn exhaustion in both clients, policy-neutral churn as absence, credential rotation, `ensure` timeout-account reset, zero signal/handoff/spawn effects and live owners. The CLI control rewrites the registration through the same four transitions and asserts the typed error with no fallback start.

### F06 — ordinary accepted-replacement retirement

- `ManagedClientAdmission` now has an explicit `retire()` path, distinct from `deny()`. A retired epoch permanently rejects retained fetch, queued dispatch and PTY ticket/send work, while a TLS-policy denial keeps its typed `ManagedTlsPolicyError` identity. Ordinary replacement never fabricates a TLS mismatch.
- Retirement is wired before exposing new authority at the Desktop main-process plugin credential publication (`SidecarCredentials.onChange`/host), the sidecar SDK generation switch, the App transport `install` boundary and the TUI managed reconnect install. Already-dispatched HTTP is not aborted.
- New controls cover same-address and moved-address main-process SDK replacement with physical dispatch counts, App transport retained/queued work with in-flight completion, retained closure rejection after replacement, and PTY ticket preparation/retained-send retirement. The existing denial/recovery controls remain green.

### F04 — packaged Electron diagnosis and exact boundary

The existing packaged macOS arm64 artifact was inspected without rebuilding. It was produced before the final F03/F06 source edits, so it is used only to establish the launch/fuse boundary and not to claim packaged behavior of the final source:

- app: `packages/desktop/dist/mac-arm64/OpenCode Dev.app`
- app.asar SHA256: `33713f080ead662919e1745734ac2386b45fea3fe824566ee3af113300047a58`
- archive: `dist/desktop/opencode-desktop-mac-arm64.app.tar`
- archive SHA256: `6ae5d29085363af2276758b25b114d68f3f9b6c68d5473f82c35bee2c01fa1da`

Diagnosis under isolated `HOME`/`XDG_*`/`--user-data-dir` and with no inherited `OPENCODE_*` operator variables:

- Direct launch reached the actual `oc://renderer` and ran for the observation window; stderr showed the expected renderer/plugin messages and no launch failure. This is launch/renderer evidence only, not a packaged admission harness.
- Bun-hosted and Node 26.12.0-hosted `@playwright/test` 1.60.0 `_electron.launch` both timed out after 60 s. The Node log shows the process launch and then only the icon warning before Playwright force-killed it.
- `@electron/fuses` read of the artifact reports `RunAsNode is Disabled` and `EnableNodeCliInspectArguments is Disabled`. Direct launch with `--inspect=9333` emitted no `Debugger listening` line. Playwright Electron requires the main-process Node inspector to attach, so this dev-channel artifact cannot be driven by the supported harness without changing the artifact/fuses.
- **Exact blocker**: packaged Electron runtime attachment is disabled by the artifact's fuse configuration, not by a missing window or a launch failure. No rebuild, fuse flip or trust-policy change was made. Packaged HTTP(S)/WS(S) interception, packaged Desktop adoption/reconnect and packaged PTY behavior remain unexecuted and unproven; `CC-TLS-03`, `CC-TLS-04`, `CC-TLS-05` and `CC-TLS-06` remain `pending`. T043 remains unchecked.

### Final focused gate after the last production edit

Raw argv, cwd, runtime, exit codes and complete logs are retained in the evidence directory; the targeted closure copies are under `targeted-closure/gates/` with `targeted-closure/gates.json`.

| Area                                                                                                   | Result                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| CLI (TLS 3 suites + server-connection, standalone, service-lifecycle, self/mini/TUI, service, pairing) | 226 pass, 0 fail, 1411 assertions     |
| Server process                                                                                         | 14 pass, 0 fail, 225 assertions       |
| Desktop admission/service/security/plugin/renderer                                                     | 77 pass, 0 fail, 340 assertions       |
| Client service/decision/reconnect/promise/effect/PTY/contender                                         | 154 pass, 0 fail, 1008 assertions     |
| App admission/health/badge/API/queue/registry/endpoint                                                 | 90 pass, 0 fail, 345 assertions       |
| SDK TLS attestation                                                                                    | 6 pass, 0 fail, 150 assertions        |
| TUI persistent-terminal/client keepers                                                                 | 14 pass, 0 fail, 36 assertions        |
| GUI terminal keepers                                                                                   | 31 pass, 0 fail, 263 assertions       |
| Core live WSS transport                                                                                | 8 pass, 0 fail, 26 assertions         |
| **Total**                                                                                              | **620 pass, 0 fail, 3804 assertions** |

One after-format full-suite attempt failed the F02 bounded-conflict case because the best-effort `ps` child detail returned only `PID <pid>` under load. The accepted keeper `packages/cli/test/service.test.ts` (SHA256 `53bc00d57a20882a960218d3a8f8be50d8490d0c0e0fa43e55bee9366faee8cd`) then passed in isolation with **1 pass, 0 fail, 5 assertions**, and the final full gate above passed with the same SHA and no test change.

Affected typechecks (client, CLI, Desktop, App, TUI, GUI plugins) all exited 0 after formatting. The structural validator passed with 51 canonical contracts and 54 assertion families (including the new F06 keepers). Prettier check over the changed paths is clean.

The targeted-closure source snapshot covers 31 changed paths, of which 25 are production/test paths outside feature-016 documentation. Their canonical path/SHA256 digest is `30c48fee2f20befe2c7a386017b716bb91e6483393d54b9305e0ef3d6f7966c2`; the full record is `targeted-closure/source-identity.json` and `targeted-closure/source-snapshot.json`. Evidence, raw gate argv/cwd/runtime/exit, logs and the F04 fuse/inspector logs are under `targeted-closure/`.

## Residual closure F03/F06 (2026-12-02)

**Final source snapshot**: `8500c3cf5c87398679dfdf785eb1a6300ace006c` on `rebase`; 169 changed paths, 163 production/test paths outside feature-016 documentation. No Git state-changing command was run.

### F03 — completed-timeout accounting and optional registration identity

- Timeout-account accumulation now uses full `sameOwner` identity, including password. Completed timeout observations with unchanged id, PID, URL and version cannot accumulate across credential rotations; a credential change resets the count.
- Both `ensure` implementations now compare registration presence as well as `sameOwner`: two absent observations match, while one absent and one present do not. This check runs after the probe and before policy, recruitment, timeout recovery or handoff.
- Recruitment preparation now rechecks the expected registration after the awaited `PtyHandoff.environment` and before `spawnServiceContender`. A superseded absence or owner discards the observation, resets timeout accounting and re-observes through the existing loop.
- A failed or superseded recovery no longer proceeds to recruitment from the old observation; the loop re-observes instead. Successful authorized recovery and ordinary administrative termination remain unchanged.
- New keepers cover both public clients with credential rotations between completed observations, and absent/present observations superseded during preparation. Negative controls prove the timeout keeper fails under `same(...)` and the preparation keeper fails without the post-environment recheck. Each keeper verifies actual signal, spawn and PTY effects.

### F06 — Mini accepted-replacement retirement

- `createMiniConnection()` now calls `admission?.retire()` after a successful reconnect and the existing signal-aborted check, immediately before `make(endpoint)` exposes the new SDK. The shared admission starts a new epoch only after retirement.
- The actual Mini keeper proves the original accepted SDK dispatches, an ordinary matching-policy reconnect installs a new SDK without a denial, the retained original rejects with `MANAGED_CLIENT_AUTHORITY_RETIRED` before physical dispatch, and the replacement dispatches. The existing TLS-policy denial keeper remains green.

### Final focused gate

| Area                                                                                                   | Result                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------- |
| CLI (TLS 3 suites + server-connection, standalone, service-lifecycle, self/mini/TUI, service, pairing) | 227 pass, 0 fail, 1418 assertions     |
| Server process                                                                                         | 14 pass, 0 fail, 225 assertions       |
| Desktop admission/service/security/plugin/renderer                                                     | 77 pass, 0 fail, 340 assertions       |
| Client service/decision/reconnect/promise/effect/PTY/contender                                         | 160 pass, 0 fail, 1058 assertions     |
| App admission/health/badge/API/queue/registry/endpoint                                                 | 90 pass, 0 fail, 345 assertions       |
| SDK TLS attestation                                                                                    | 6 pass, 0 fail, 150 assertions        |
| TUI persistent-terminal/client keepers                                                                 | 14 pass, 0 fail, 36 assertions        |
| GUI terminal keepers                                                                                   | 31 pass, 0 fail, 263 assertions       |
| Core live WSS transport                                                                                | 8 pass, 0 fail, 26 assertions         |
| **Total**                                                                                              | **627 pass, 0 fail, 3861 assertions** |

The accepted F02 keeper `packages/cli/test/service.test.ts` remains at SHA256 `53bc00d57a20882a960218d3a8f8be50d8490d0c0e0fa43e55bee9366faee8cd` and passed in the final CLI focused gate without modification. Affected typechecks (client, CLI, Desktop, App, TUI and GUI plugins) all exited 0 after formatting. The structural validator passed with 55 assertion families. F04 remains HOLD; the packaged artifact was not rebuilt and Playwright inspector attachment was not retried.

Raw argv/cwd/runtime/exit codes, logs, source hashes and artifact identities are under `residual-closure/`. The production/test source digest is `7a02c2e7a826e9d72742219678a5b6cfca072fdc814b3297ec6b6a0695130e53` over 163 paths.

## Limitations and HOLD

1. **R05** remains the operator-approved narrow Bash 3.2.57 supplementary-validation limitation. It is not an S2 failure and was not re-run as a scope expansion.
2. **Packaged Electron/Chromium WS/WSS and PTY artifact lane is HOLD.** The sandbox ran deterministic Electron hook mocks and the actual app browser transport, not a packaged Electron binary under Chromium interception. The existing dev artifact launches and renders under isolated HOME/XDG, but its fuses disable the Node CLI inspector, so the supported Playwright `_electron` harness cannot attach; no packaged runtime claim is made.
3. **Packaged Desktop adoption/reconnect/PTY artifact lane is HOLD** for the same fuse-boundary reason. Desktop main-process state-machine, credential, IPC, plugin SDK and renderer startup evidence is source/deterministic only.
4. Only macOS arm64 is claimed. Other platforms, signing and notarization remain outside the tested claim.
5. T043 independent S2 review is not executed and is not claimed.
