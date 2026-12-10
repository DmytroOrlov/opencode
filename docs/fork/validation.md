# Native validation

**Status: pre-feature reference measured; fork qualification pending.** This guide and `script/n.py` belong to the validation-infrastructure commit immediately above clean upstream U0 `9e65f320a08ceb93528a22d718a4b3504a6a09b5`. No upstream product or test source is changed by that commit. The ordinary local profile is native macOS, without visible GUI or recurring containers. See [Contract](contract.md), [Keepers](keepers.md) and [Seams](seams.md) for the feature obligations. The pre-feature baseline is retained as a separate comparison point.

## Execution and evidence policy

Use package-native scripts from their declared package directory. In particular Core `bun run test` calls `script/test.ts`; pass focused file arguments through that entrypoint. App `test:browser` is Happy DOM, not a visible browser. Use the repository's existing package scripts and CI (`.github/workflows/check-test.yml`) for affected-package selection, supplemented by changed Seams and Keepers for cross-package behavioral obligations. Do not infer completeness from green aggregate counts or byte-identical tests.

For source qualification use an isolated checkout of the exact source tree, locked dependencies and pinned runtimes, short isolated HOME/TMPDIR/XDG directories and an allowlisted environment. Preserve actual argv, cwd, versions, lock hash, source tree, exit, executed tests, failures, skips and exclusions. Do not mask exits with pipes. Nonzero exit, zero selected tests, missing results, lost exit or unresolved infrastructure are not PASS. Preserve a command's observed exit independently from child-process cleanup; a cleanup failure is a separate obligation. Do not weaken negative controls. No live services or credentials. Ordinary browser validation is headless, isolated and noninteractive, with no headed/UI mode, existing-server reuse or automatic report opening. No visible Electron/VS Code or real desktop automation without separate authorization. The isolation here is not an OS sandbox.

## Qualification points

- F0: qualify the maintained fork before migration; historical failures require an explicit disposition, not automatic waiver. Reuse existing evidence only while its source, dependencies, harness, runtime, assertions and scope remain applicable.
- E/T: establish relevant upstream behavior and changed test prerequisites at the pinned endpoint before attributing migration failures. Upstream CI success is not fork qualification.
- Intermediate candidate: affected native checks, semantic dependents, applicable generated/type checks, and decisive fork witnesses. A changed owner, fixture, dependency, toolchain or runtime premise invalidates affected evidence. Unknown reachability or inadequate evidence expands scope, not silent omission.
- ACCEPT: independently verify sufficiency and candidate identity, reuse established evidence when valid, rerun decisive or missing checks. PASS cannot leave mandatory checks unresolved.
- Final endpoint: full noninteractive source qualification of the migrated fork before promotion; separate artifact/release lanes still apply. No new validator role; the controller accounts for required command outcomes, the reviewer judges semantic adequacy.

## Executable native profile

The sole project-owned recipe is [`script/n.py`](../../script/n.py). Run it from the repository root (no arguments) for the complete selected noninteractive profile of committed HEAD. It uses a disposable checkout, locked dependencies, a private environment and real tools. It emits the receipt ZIP path on stdout, command progress on stderr, and returns nonzero for incomplete or failed qualification. Commit the intended source first; uncommitted repairs are not a qualified baseline.

For focused engineering, use ordinary native argv in the current package directory, for example:

```sh
cd packages/core
python3 ../../script/n.py bun run test test/session-runner.test.ts
```

The focused command keeps argv/cwd and native exit unchanged; it does not apply the full-run exclusions or rewrite tests. Do not select real Electron/VS Code or headed/UI/debug operations. This is environment hygiene, not an OS sandbox. Full runs use the same normalizer. ForkSync resolves `validation.recipe` (default `script/n.py`) from an exact approved Git commit, freezes that self-contained script in existing batch inputs, and returns the same executable argv and shell command to the controller and the agent. Optional `validation.environment` supplies public tool/cache overrides. Use no arguments for a full run; append unchanged native argv for a focused run in its package directory. The qualified pre-feature infrastructure commit supplies the recipe during initial onboarding; subsequent batches use the approved accepted recipe.

Bash >=5, Bun 1.4.4 and Node exactly `v26.4.0` (`REQUIRED_NODE_VERSION` in `script/n.py`, the maintained project's pin in `packages/cli/script/build-node.ts`) are required. Node is selected via explicit `NODE_BIN` or the durable cache `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-<arch>/bin/node` outside the checkout, then PATH; an incompatible or missing Node fails before expensive execution with no fallback to another version and no checkout-local cache. Explicit `BASH_BIN`, `BUN_BIN`, `NODE_BIN` override discovery and are checked, not silently ignored. Optional `BUN_CACHE_DIR`, `PLAYWRIGHT_CACHE_DIR`, and `FORKSYNC_VALIDATION_RESULTS_DIR` select public caches and local receipt storage. ForkSync can provide these same public settings through its project validation configuration. No global installs, Docker, or separate suite namespace. Update `REQUIRED_NODE_VERSION` deliberately only when the maintained project's actual runtime requirement changes.

`PLAN`, `EXCLUSIONS` and `BASELINE_EXCLUSIONS` in the recipe are the maintained command inventory and scoped blacklist. Do not maintain a second command list here. Full profile includes 47 reviewed directions, with noninteractive Electron exclusions, VS Code, unqualified Rust toolchain, recording and release lanes explicitly out of scope. Changed entrypoint manifests/configs or GUI test inventory require review before a full run. New or changed excluded test blobs are not silently suppressed. Playwright uses native exact test-list exclusions and checks actual selection against its inventory; TUI excludes one exact test title. Excluded results are not PASS and changed relevant behavior may require additional evidence. Reconsider exclusions when owner, harness, platform or other material premises change.

Do not repair unrelated upstream tests merely to make a local profile green. Normalize environment first; repair failures introduced by fork changes; defer documented preexisting native failures outside required fork behavior. No new failure is automatically added to the blacklist. Never exclude a required fork witness merely because it fails.

## Causal environment knowledge and evidence

- Core shell failures on clean U0 were caused by selecting macOS system Bash 3.2. Private PATH selecting Bash >=5 gave 662 focused passes. Full normalized U0 Core (8,185 pass, 34 skip) and CLI (452 pass, 9 skip) subsequently passed with exit 0. Keep upstream shell tests unchanged. The isolated CLI port-owner probe also passed 3/3 using real `lsof`/`ps`; do not replace their output or change production timeouts to fit the environment.
- Stability's original configuration has a nested working-directory problem. The recipe builds the same fixture and runs its own local server in the correct owner directory, then uses the native configuration. This establishes a runnable lane, not a passing suite.
- The keyboard-input diagnostic on U0 passed 14/14 after changing only input events to the macOS keymap. Those temporary edits are not part of this infrastructure commit or the retained fork. This is a reason for specific local exclusions, not a PASS of the unchanged tests. Other repeated U0/fork failures have not all been diagnosed as platform-specific. The 47 baseline exclusions are exact test identities with reasons and original blob identities; no new failures are automatically exempted. GUI/release/toolchain exclusions are recorded separately.
- Retain the true child exit even if process cleanup fails; unresolved cleanup still prevents qualification. On macOS `/var` and `/private/var` can refer to the same canonical directory. Resolve path identities before comparing them.

Prior evidence is archived locally in ForkSync under `evidence/opencode-baseline-20261209/`. In particular `opencode-upstream-U0-results-ar7tp8s8.zip`, `opencode-native-macos-profile-nozmcm82.zip` and `opencode-native-next-61pv3w5w.zip` record the original full U0 run and focused environment experiments. These results do not establish a full green profile with the final recipe. The same frozen recipe and public settings must be exercised on the pre-feature baseline and the reapplied fork; preserve native selection, source and runtime identities, exits and exclusions. The fork must retain upstream coverage and add its own applicable tests. A new failing selected test is not automatically a preexisting exception.

## Local exclusions versus executed reference failures

Keep two different categories. The executable profile may omit real desktop-window/GUI operations and narrowly identified consistently failing local tests only with recorded evidence, a reason and operator-approved scope. Do not expand exclusions merely because a test failed once. A passing observation under materially comparable conditions reopens an exclusion; a diagnostic run with a modified fixture is not such an observation. No exclusion waives a required fork behavior. The 47 existing exact test exclusions are retained for the paired U0/fork comparison, not declared permanently broken: 34 E2E and one component failed in all three available comparable observations, 11 stability cases in both executed observations, and one TUI Find repeatedly failed. These observations are finite; several root causes remain unknown. Review applicability if a test, owner, harness, toolchain or platform changes.

Run intermittently failing and other still-useful tests. Preserve their actual outcomes and exits; do not retry away failures. Freeze the relevant baseline/endpoint receipt and compact per-test failure observations in the existing batch inputs so the controller and both agents use the same reference, rather than separate lists or aggregate-count comparisons. A reference failure is not an exclusion and not automatic permission to accept a red result. A matching failure may be dispositioned as preexisting and nonblocking only after establishing that the same observation and applicable premises hold, required behavior remains supported, and the operator-approved validation scope permits it. Changed behavior, assertions, test ownership, harness or environment reopen the disposition. New failures, missing execution, missing tests, infrastructure errors and unexplained changes remain blocking when material. Preserve the raw nonzero exit; any separately justified acceptance outcome is explicitly distinct from a green suite. Do not add another test DSL, model role or retry policy for this purpose.

### Actual pre-feature reference (2026-12-10)

Commit `fd9d85672251febfe17bd90eb7c36d1c8fb74144`, tree `8fb3b97ddb1bf91a6905aefe49b904ca749a1738`, parent U0 `9e65f320a08ceb93528a22d718a4b3504a6a09b5`. Only `script/n.py` and this guide were added before the feature delta. Recipe SHA256 `b3e170b1fa8b9848f34aa96ea8403dcf9a2058b8b7bcd162fc5ada98f96d7b63`. The real ForkSync resolver passed 3 tests; equivalent agent shell invocation passed 263 Core runner tests (no model dispatched). Full controller-style invocation completed all 47 planned lanes, 45 green, five failed tests in two lanes, raw exit 1. The reference is measured, not fully qualified. Preserve the same recipe and exclusions for the first paired fork run; no second full U0 run is needed solely to seek a green result.

| Lane / test | Observed failure |
| --- | --- |
| App E2E / chromium / composer: multiline paste, 390px rtl | Expected pasted text, actual old trailing content |
| App E2E / chromium / composer: multiline paste, 1280px ltr | Same text assertion |
| App E2E / chromium / new-session: executes a selected slash command after creating its worktree | Composer editor did not become visible |
| App E2E / chromium-touch-scroll / iPhone 13: returns Home after streaming replaces the touch target (touchEnd) | Reading 20 not in viewport |
| CLI-RS parity / the plugin manager's keys follow the shared fixture | Expected off, observed on after open toggle escape internal |

Do not add these five to the blacklist. The composer test file differs between U0 and the fork; a matching title alone cannot settle its applicability. The remaining failures also need changed-premise assessment, not automatic waiver. Evidence: `evidence/opencode-baseline-20261209/opencode-prefork-validation-zozg1322.zip` in ForkSync, SHA256 `b8757b8273f57ddaef9bc141ea009899cf9704497547c5b5ef9aa394d7c86e4a`; compact shared observations: `prefork-inputs-fd9d85672251/reference-observations.json` in the same evidence directory. Preserve the complete original receipt. The compact reference is factual input, not a second independent policy registry. ForkSync's preparation helper exists; automated general cross-profile outcome adjudication is not yet implemented.

## Maintenance of the recipe

Treat this recipe and guide as maintained validation obligations, not disposable setup instructions. Preserve causal environment fixes, scope, assertions and honest results while allowing native commands and tool versions to evolve. Freeze the approved recipe and knowledge during a batch. If premises change, independently assess the replacement and its actual coverage on the exact final result before publishing the next accepted recipe. A passing old recipe does not establish that its replacement works. Changes reducing required coverage need operator approval. Do not restore obsolete flags just for textual compatibility. No separate Spec Kit feature, test DSL or validation agent is required.

## Actual baseline evidence — 2026-12-09

Both runs concern the **fork**, not an upstream baseline. Original `dev` / recorded `origin/dev` and `origin/dev-v2.4.2` source: `f245749254184dce1b4034eba9714a31289b46f8`, tree `90733685b166c13d695c8c8ec9db9e27c06f4326`. Full run used detached isolated checkout of that commit, Bun 1.4.4, Node 26.12.0, macOS arm64, frozen lock SHA256 `dd97be2811cea5bb8dd32044b05f3470b2d8fcd87447d59dd8cb25bc9b76b2b8`. 47 planned lanes; 37 successful, 10 problematic; no full qualification. Original collector had cleanup/exit capture defects for Desktop and Plugin (native summaries 616 pass/6 skip and 38 pass/0 fail, but lost exit). App stability failed to start its webserver because `e2e/utils/serve.ts` was missing. No automatic waiver.

| Original problematic lane | Recorded outcome |
| --- | --- |
| `packages-cli` | EXIT_NONZERO / 1 |
| `packages-core` | EXIT_NONZERO / 1 |
| `packages-desktop` | EXECUTION_ERROR / None |
| `packages-plugin` | EXECUTION_ERROR / None |
| `packages-server` | EXIT_NONZERO / 1 |
| `packages-session-ui` | EXIT_NONZERO / 1 |
| `packages-tui` | EXIT_NONZERO / 1 |
| `app-components` | EXIT_NONZERO / 1 |
| `app-e2e` | EXIT_NONZERO / 1 |
| `app-stability` | EXIT_NONZERO / 1 |

Focused six-file fixture repair was tested at tree `e9a7119cb9ac5e83e1a88df1b81e24d36c80cbd1` on the same F0 parent, then applied to the original checkout. All four commands exited 0: CLI selected fixtures and server connection (28 pass), server process/Gate A1 (14 pass), Core compaction/config/publication (80 pass), full Session UI (730 pass, 3 skip). Total 852 pass, 0 fail, 3 skip. No production source was edited. This closes only the selected fixture/harness failures, not the whole baseline. Retain exact tested tree, not a claim that the original committed tree was repaired or pushed.

Causal fixture lessons: establish real bundled CA verification before protected CLI operations and attested ServerInfo in the matching mock; resolve jsonc-parser from its dependency owner (Core) for Gate A1; explicitly exempt only the story renderer from timeline import policy while retaining the production setting-reader boundary; successful compaction mocks must include a successful finish rather than only summary text. Retain the independent negative controls.

Subsequent native U0/F0 comparison (2026-12-10): full Core/CLI on U0 passed 8,637 tests after environment normalization. TLS badge 14/14 and native history/compaction 31/31 passed after fork fixture repairs. The recorded-transport and CLI source-launch repairs passed targeted validation (277 recorded/runner, 5 CLI run/process, 90 TLS bootstrap/self-command). The initial Request overload correction failed typechecking after replay. Keep the Request-object overload and convert the string-or-URL alternative to a string before constructing the cassette request. The corrected fixture passed Core typecheck and the native recorded-runner test (1 pass, 0 fail). Retain original failed runs. Diagnostic keyboard fixture changes are removed rather than maintained as a fork delta. The final native profile is not yet qualified. The blacklist records exact unchanged preexisting failures observed on U0 and F0, not a claim that they are all Linux-only. New UI failures, runtime/cleanup uncertainty, mandatory changed behavior and F04 remain open until supported.

Raw evidence and one-time collector/repair scripts are archived in the companion ForkSync repository at `evidence/opencode-baseline-20261209/`. The authoritative evidence identity is the archive SHA256, not the filename or an aggregate PASS.

- `opencode-baseline-results-mjys8iv5.zip` SHA256 `9648c5efef72b12e6ccc838b8dae18a3da256bdff8f6af47b512af8e6d9edd90`.
- `opencode-fixture-repair-dxhd9e1z.zip` SHA256 `a3dcc86383008d8ad240238e1f51c30d6cdecdf28742ff62b9a76f935969a8bc`.

Native profile comparison inputs:

- `opencode-upstream-U0-results-ar7tp8s8.zip` SHA256 `8167a9553f79e6a568977bedcfc4aa86f332a01782b47c035a196d95294cf03a`.
- `opencode-native-macos-profile-nozmcm82.zip` SHA256 `f6ce6864b99109c13e22a10e9ff978da7718bb061849f00a30d8a78efe560c7e`.
- `opencode-native-next-61pv3w5w.zip` SHA256 `f17f0612d2b6350c57c18a62320077e5fa7b8b1e6bba3901d52c237a971b5555`.
- `opencode-native-profile-8q12b62l.zip` SHA256 `fc3a68e7d9b13a7703b42e01807f7fa417bc8755fcc319bf0956037f6b65ee5e`.
- `opencode-validation-followup-pvljn5h7.zip` SHA256 `09612871ed9ff9d3467734bd91a4e5704a91a464d353e08412528607943439fc`.
- `opencode-validation-second-gc2qq_rp.zip` SHA256 `052c81e577c6621352bf059d82b511eb2f61749ffc053d5e63b4b0e6b3d5dc21`.

## Fork-specific fixture mechanisms to preserve

The source CLI fixture must execute real TLS bootstrap before loading the trusted Solid transform and actual `runCli`: recovery intentionally drops unapproved startup options including `--config`. Preserve the real-entrypoint and hostile-preload controls, not a weaker TLS bootstrap. Built browser tests require the TLS badge test-only HTML entrypoint; otherwise the built server returns the app page. The exact polling-count witness must establish startup quiescence of independent terminal capability requests before measuring health windows. Historical malformed compaction rows must be exercised as historical data, separately from rejection of a new invalid publication. Recorded HTTP fixtures must retain the actual physical sender and request-local generation claim, replacing only the final fetch with the cassette. Attempt spans are claimed under the already-started stream; retain uniqueness, ancestry, attributes and completion. These are causal requirements, not restrictions on all future fixture implementations. No full qualification follows from the targeted passes.

### H5-02 — TLS badge keeper branch applicability (2026-12-10)

The original legacy `projects` seed under the dev recipe enters overview/consolidated Home; its no-persistence assertion can race the legitimate overview fallback write. On exact correction `a726be323a2e22029bde54f329f134a0b9da537a` / `a0bca3f649e5bbdb95753ca417a72783eeda1747`, IMPLEMENT reported 15/15, while independent ACCEPT observed 14/15, exit 1, at the old stored-selection assertion, and two further red diagnostics. One diagnostic masked the exit via a pipeline. The explicit-customize, branch-confirmed witness independently passed; pre-fix production plus that witness reproduced `CA:UNKNOWN` for a healthy bundled displayed server. The old keeper title is retained with the stronger branch-sensitive body, not blacklisted; preserve actual absence of persistence, hidden/visible badge, exact identity and all other cases. The transient focused key is published by the mounted Home surface. See K-TLS-04 and S2. Record the subsequent native consolidation gate separately from the independent review. Neither the scoped correction nor a green focused suite qualifies the full fork or F04. Research records and original logs: ForkSync `evidence/forksync-v0.2-h3-20261210/h5-02/correction-accept/`, raw ACCEPT SHA256 `4d33b408471f6334f4bcae946cd282927cd3087c83ec5f5d82f95b09a6c2aa50`.

### External-directory default restoration (2026-12-11)

K-PERM-01 restores the policy removed by upstream `36a38058`; reviewed product changes were published as `b74c424de22e7038450b9be336935fb4547fe916` (tree `1861d6c4f78cfc26684d895f0cf41b98732d68ae`). Scoped native Core wrapper runs (`bun run script/test.ts` from `packages/core`, Bun 1.4.2): agent/config-agent/Plan 51 pass; file-access/permission/tool-write 160 pass; tool-edit 22 pass; tool-shell 85 pass, 6 skip; tool-read/tool-patch/automation-shell 87 pass. All five groups exited 0 (405 passes across these file groups; final formatting-only change to the agent test was followed by its successful group rerun). Core and Schema `typecheck:tsc` exited 0; ordinary `typecheck` exited 1 because `bun check` was unavailable. This is scoped evidence from the native wrapper, not a qualified isolated `n.py` run with pinned Bun 1.4.4. Full F0 qualification and packaged Desktop approval behavior remain unverified. No blacklist, full-profile or release-scope changes are authorized.

## Pre-fork qualification, focused stage — 2026-12-12 (HOLD)

**Scope actually used in this slice (operator-directed):** only `~/git/opencode` on branch `dev`, starting at `3982c042b6c6550c8e2a183190f34d6e405cc4a3` (tree `035badef871d7adcd0dec6c50f57d36384a09199`); in-repository evidence only (external ForkSync archives were **not** re-verified here; their SHA256 values above remain coordinator-reported, unverified in this slice); focused checks first, **no full run yet**. This is therefore **HOLD, not qualified**: a complete corrected full `python3 script/n.py` run on a clean committed candidate, independent approval of any proposed exceptions below, and the paired F0 run are still outstanding.

### Starting identity discrepancy (load-bearing)

The historical 2-file infrastructure commit exists locally and matches the record above: `fd9d85672251febfe17bd90eb7c36d1c8fb74144`, tree `8fb3b97ddb1bf91a6905aefe49b904ca749a1738`, parent U0 `9e65f320a08ceb93528a22d718a4b3504a6a09b5`, adding only `script/n.py` (SHA256 `b3e170b1fa8b9848f34aa96ea8403dcf9a2058b8b7bcd162fc5ada98f96d7b63`) and this guide. Current `dev` at `3982c042b6` is a different direct child of U0 with the same message but 220 changed paths vs U0 (`.opencode/`, `.specify/` incl. Constitution, `specs/`, `docs/fork/*`, `script/n.py`, root `AGENTS.md` deleted). Per operator direction `dev` was kept at `3982c042b6` and corrections were applied on top, so this candidate is **not** the pure 2-file `fd9d8567` reference. However, vs U0 the only changed path under `packages/`, `sdks/` or `services/` is the added `script/n.py`: upstream product and test source are unchanged (verified by `git diff --name-status U0 HEAD -- packages sdks services`, and by filtering the full diff to the categories above). Do not claim `fd9d8567` purity for this candidate.

### Node prerequisite correction

`prepare_tools` previously accepted Node `v26.12.0` or `v26.4.0`, and full mode copied a pinned binary only if the original checkout happened to contain `packages/cli/.cache/node/...`. Both defects are removed: `REQUIRED_NODE_VERSION = 'v26.4.0'` is the sole accepted version; selection order is `NODE_BIN` override, then durable cache `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-arm64/bin/node`, then PATH (still version-checked, so system Node 26.12.0 is rejected); full mode records `pinned_node_version/path/sha256` from the selected tool and consults no checkout cache. The durable cache was populated from the existing checkout cache distribution, whose tarball checksum (`4f4fbcacf6b1ff1a95deedba7bd7b2d79efecaa53a8ecb0530546dc9063fefbc`) matches official `SHASUMS256.txt` for `node-v26.4.0-darwin-arm64.tar.gz` and its `.verified` marker; installed binary SHA256 `d23e520f5bcd497bdd0c6a6242356a4fd255abaceba7c3549727caacb936ddae`, `--version` `v26.4.0`. Verified: `NODE_BIN=/opt/homebrew/bin/node` (26.12.0) fails immediately, exit 1, no fallback; in `packages/cli` through `n.py`, `node -p process.versions.node/process.execPath` reported `26.4.0` at the durable path. Recipe SHA256 after corrections: `e574a832c3c976dca23b32895e6a7fef0cf4a6bde67819cd34702c625036cdb2`. The four fork TLS network gates requiring exactly this runtime (C2 system/bundled WSS, C3 system/bundled npm) are **not** in this tree and were not run or passed here; they remain mandatory for paired F0 qualification.

### Desktop Electron preparation correction

Upstream root `trustedDependencies` includes `electron`; `packages/desktop` pins `44.9.1` (unchanged from U0). Three disposable `git archive` probes with isolated HOME/TMPDIR and the public Bun cache reproduced the F0 install shape exactly: `1561 packages installed`, `Blocked 3 postinstalls`, and `packages/desktop/node_modules/electron` (symlink into the Bun store) with **no `dist/` and no `path.txt`**. `bun pm untrusted` does not list Electron (it is trusted); a cache install simply does not (re)run its `install.js`. `electron/index.js` then attempts import-time download via `process.execPath`, which succeeded singly in probes (real and isolated HOME) but is timing/network/parallel-import dependent inside test lanes — the mechanism behind the coordinator-reported F0 "Electron failed to install correctly" between-test errors. Correction in full-mode preparation only: if `path.txt`/`dist/<exe>` is missing after locked install, run the locked package's own `install.js` once, cwd = resolved Electron package dir, with the selected Node (`electron-install-js` command record, exit preserved), then require `dist` present and record `receipt["electron_preparation"]`; never launch Electron, no `npx`, no blind trust, no fake binary. Probe3 verified this exact step (silent exit 0, `dist/Electron.app` present) and a subsequent `bun -e require('electron')` returned the path instantly with no download. In the primary checkout (dist already present) the Desktop lane passed: 600 pass, 6 skip, 0 fail. Real-GUI Electron/VS Code exclusions are unchanged; no windows were opened.

### Focused results on this tree (native argv via `n.py` passthrough, primary checkout)

Logs retained under `.validation-tmp/focused/` in this checkout (untracked evidence for this slice; primary-checkout passthrough, not isolated full-mode receipts).

| Check | Result |
| --- | --- |
| Core `test/machine-path.test.ts` (79), `test/session-runner-recorded.test.ts` (1), `test/automation.test.ts` (52) via `bun run test` | all pass — F0 30s timeouts not reproduced |
| CLI lane Node identity in `packages/cli`; `test/shutdown-deadline.test.ts` (2) | Node `26.4.0` at durable path; pass |
| Desktop full package lane `bun run test` | 600 pass, 6 skip, 0 fail |
| App components `composer.spec.ts` ltr queue+steer overflow (2) | pass — F0 60s blocked-interaction timeouts not reproduced |
| App E2E `new-session` grey x2; `session-queue` steer-after-reconnect (1) | pass — F0 observations not reproduced on U0 |
| App E2E `new-session` slash-after-worktree (1) | pass — historical pre-fork failure not reproduced focused |
| CLI-RS native `bun run parity:machines:deep` (13) | pass (target plugin-keys test 72s, pass) — historical failure not reproduced; a wrong-cwd direct `bun test` invocation failing on Theme context was discarded as harness misuse, not evidence |
| App E2E composer multiline paste 390px rtl + 1280px ltr (2) | **fail, same assertion** (`composer.spec.ts:1128` innerText mismatch) as historical pre-fork observations |
| App E2E chromium-touch-scroll iPhone 13 returns-Home touchEnd (1) | **fail, same assertion** (`Reading 20.` viewport ratio 0, `:777`) as historical pre-fork/F0 observations |
| App E2E chromium-touch-scroll iPhone 13 reaches-start (1) | **fail** (`:235` painted-prompt reversal issues) — Pixel 7 variant of this title is already baseline-excluded; iPhone 13 variant is not |

Classification: reproduced failures above are demonstrated applicable upstream/local failures on the unchanged U0 tests. Passing F0 titles are either fork-specific or full-lane-load intermittent — a single focused pass does not prove either, and does not waive them for F0. `BASELINE_EXCLUSIONS` applicability re-checked against HEAD blobs: **47 active, 0 invalidated**; `PLAN` unchanged at 47 lanes; **no blacklist expansion in this slice**.

### Proposed nonblocking exceptions — NOT approved, not added to `BASELINE_EXCLUSIONS`

For independent operator approval only. Each is narrow to project/file/exact titles/blob at HEAD; a pass under comparable full-lane conditions, any blob/title/project/device/harness change, or product change in the owning area reopens it. None waives the general behavior: all other cases in the same suites remain blocking, and F0's differing composer/timeline premises must be re-established before any F0 use (per the historical note, a matching title alone does not settle composer applicability).

| Proposed exception | Evidence | Limits |
| --- | --- | --- |
| app-e2e/chromium `composer.spec.ts` "reveals a multiline paste in the middle at 390px in rtl" | historical pre-fork fail + focused fail 2026-12-12, same `:1128` assertion | exact title/blob only; other widths/directions and composer cases stay blocking; reopen on composer/editor, locale/RTL, clipboard/paste-harness or blob change, or a comparable pass |
| app-e2e/chromium `composer.spec.ts` "reveals a multiline paste in the middle at 1280px in ltr" | historical pre-fork fail + focused fail 2026-12-12, same assertion | as above |
| app-e2e/chromium-touch-scroll iPhone 13 "returns Home after streaming replaces the touch target (touchEnd)" | historical pre-fork fail, coordinator-reported F0 fail, focused fail 2026-12-12, same `:777` assertion | exact device/title/blob only (Pixel variant already excluded separately); reopen on timeline/virtualizer/touch-harness/device change or a comparable pass |
| app-e2e/chromium-touch-scroll iPhone 13 "reaches the start without a gap or release jump after earlier output shrinks" | focused fail 2026-12-12 (`:235` prompt-reversal), coordinator-reported F0 fail; Pixel variant already baseline-excluded | exact device/title/blob only; single direct U0 reproduction so far — weakest of the four, needs full-lane observation before approval |

Not proposed: `new-session` slash-after-worktree and CLI-RS plugin-manager keys (one historical failure each, one focused pass each — intermittent/unresolved, insufficient evidence); all passing F0 Core/component/E2E titles above (no U0 failure demonstrated; F0 disposition is a paired-run obligation, not a pre-fork exception).

### Remaining obligations and paired F0 delta

1. Commit this candidate clean on `dev`, then run the full corrected profile from the repo root: `python3 script/n.py` (authorized ~1h; receipt ZIP path on stdout, preserve raw exit and archive). Prior measured runs do not qualify the corrected Node/Electron premises. Do not repeat full runs merely to chase green.
2. Independent approval (or rejection) of the four proposed exceptions above; until then the raw full exit is expected nonzero if they fail again, and acceptance must keep test outcome, qualification and any approved inherited-red disposition distinct (reuse ForkSync's existing mechanisms; no new controller/DSL here — if its current policy cannot express an approved disposition, record that exact mismatch for the coordinator rather than changing ForkSync in this slice).
3. Infrastructure-only delta for subsequent F0 qualification: exactly `script/n.py` + `docs/fork/validation.md` (`git diff 3982c042b6 <candidate> -- script/n.py docs/fork/validation.md`), recipe SHA256 `e574a832c3c976dca23b32895e6a7fef0cf4a6bde67819cd34702c625036cdb2`, durable tool config `NODE_BIN=~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-arm64/bin/node` (or the same auto-discovered durable cache), Bun 1.4.4, Bash >=5. No F0 runs were executed in this slice.
4. F0-specific obligations remain: the four Node-26.4.0 TLS network gates (C2/C3 above), fork-changed fixtures/harness premises (composer blob differs in F0), and every F0-only failure title listed in the coordinator's F0 observations. Packaged Desktop/F04 qualification is not claimed by any of this.
