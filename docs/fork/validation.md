# Native validation

**Status: native headless infrastructure prepared; qualification is source-specific.** This guide and `script/n.py` belong to the validation-infrastructure commit immediately above clean upstream U0 `9e65f320a08ceb93528a22d718a4b3504a6a09b5`. No upstream product or test source is changed by that commit. The ordinary local profile is native macOS, without visible GUI or recurring containers. See [Contract](contract.md), [Keepers](keepers.md) and [Seams](seams.md) for the feature obligations. The pre-feature baseline is retained as a separate comparison point.

## Execution and evidence policy

Use package-native scripts from their declared package directory. In particular Core `bun run test` calls `script/test.ts`; pass focused file arguments through that entrypoint. App `test:browser` is Happy DOM, not a visible browser. Use the repository's existing package scripts and CI (`.github/workflows/check-test.yml`) for affected-package selection, supplemented by changed Seams and Keepers for cross-package behavioral obligations. Do not infer completeness from green aggregate counts or byte-identical tests.

For source qualification use an isolated checkout of the exact source tree, locked dependencies and pinned runtimes, short isolated HOME/TMPDIR/XDG directories and an allowlisted environment. Preserve actual argv, cwd, versions, lock hash, source tree, exit, executed tests, failures, skips and exclusions. Do not mask exits with pipes. Nonzero exit, zero selected tests, missing results, lost exit or unresolved infrastructure are not PASS. Preserve a command's observed exit independently from child-process cleanup; a cleanup failure is a separate obligation. Do not weaken negative controls. No live services or credentials. Ordinary browser validation is headless, isolated and noninteractive, with no headed/UI mode, existing-server reuse or automatic report opening. No visible Electron/VS Code or real desktop automation without separate authorization. The isolation here is not an OS sandbox.

## Qualification points

- F0: start engineering from the prepared fork. Reuse an exact available complete receipt; otherwise record F0 as unmeasured and begin the update without an automatic full baseline run. Compare exact F0 only when necessary for a material behavior or failure-attribution question. Historical failures require an explicit disposition, not automatic waiver. Reuse evidence only while its source, dependencies, harness, runtime, assertions and scope remain applicable. An interrupted measurement must still be reconciled.
- E/T: establish relevant upstream behavior and changed test prerequisites at the pinned endpoint before attributing migration failures. Upstream CI success is not fork qualification.
- Intermediate candidate: affected native checks, semantic dependents, applicable generated/type checks, and decisive fork witnesses. A changed owner, fixture, dependency, toolchain or runtime premise invalidates affected evidence. Unknown reachability or inadequate evidence expands scope, not silent omission.
- Final endpoint: the controller runs the complete noninteractive profile of the exact shaped migrated fork. A complete green result and independent ACCEPT are required before promotion; separate artifact/release lanes still apply. When a run is red, IMPLEMENT diagnoses/repairs the affected lane; an intermittent failure can justify one controller-run retry on the unchanged tree after new focused evidence, never a waiver or arbitrary product edit. Preserve both actual receipts.
- ACCEPT: independently verify sufficiency and candidate identity, reuse established evidence when valid, run decisive missing focused checks if materially needed. Do not start the complete profile in either model role or leave background jobs running; return an actionable terminal verdict. PASS cannot leave mandatory checks unresolved or silently hide red.

### Source-bound qualification observation — 2026-12-17

The actual retained ForkSync F0 measurement reported a complete green run with verified cleanup (exit 0):
- Source: `cff22b357b78121d994a355a0809b5ac9a731cbf`; tree `48fc7644c661a945473d64396ba0559012aceccb`.
- Recipe SHA256: `267d9c3e6673fc4245528688c11ced0a49f194fda2fec926a5d5738302c00c85`; retained ZIP SHA256: `87fccc7815790b398a3bdb75605b4a1915ce768bcfeb051d4404efb2cc58034c`.

Generated from the observed ForkSync journal, not a manually qualified new commit. This is historical evidence of that exact source, not a PASS of this infrastructure commit or a rewritten descendant. A later first update can begin with F0 unmeasured; subsequent updates in the same repository reuse the computed accepted final receipt. The controller generates compact exact commit/tree, recipe/guide and archive identities with actual exit/completion/cleanup; no coordinator-generated JSON, archived-receipt search or post-validation source edit is required. The qualification policy above supersedes timing requests in the dated historical records below.

## Executable native profile

Each native command has its own process group and a random inherited
ownership marker. Cleanup checks both the original group and marked
detached descendants, on normal exit, timeout and interruption, without
signalling other workers or sessions. TERM and bounded KILL escalation
are followed by fresh observations; unavailable inventory or unresolved
cleanup blocks qualification and stops further lanes. Interrupted full
runs retain the actual child exit, command scope, log digest and cleanup
record; the incomplete profile remains HOLD. Focused commands use the
same cleanup, including those without a deadline. No test selectors,
assertions or exclusions change. This is process ownership for the
native recipe, not a security sandbox for descendants which deliberately
discard the inherited environment.

The sole project-owned recipe is [`script/n.py`](../../script/n.py). Run it from the repository root (no arguments) for the complete selected noninteractive profile of committed HEAD. It uses a disposable checkout, locked dependencies, a private environment and real tools. It emits the receipt ZIP path on stdout, command progress on stderr, and returns nonzero for incomplete or failed qualification. Commit the intended source first; uncommitted repairs are not a qualified baseline.

### Choosing the cost of a check

Use the narrowest native command that answers the current question. Increase
scope when a change crosses package boundaries, the fast check cannot resolve
a material uncertainty or the affected suite is required. A timeout needs
diagnosis before any repeat. Keep the original failure as evidence.

| Mode | Example from the repository root | What it establishes |
|---|---|---|
| Quick | `python3 script/n.py --quick` | Checks reviewed entrypoints and inventory on clean tracked HEAD. No tests run. |
| Quick, targeted | `(cd packages/core && python3 ../../script/n.py --quick bun run test test/session-step.test.ts)` | Focused check in the current package, 120 s command limit. |
| Extended | `(cd packages/core && python3 ../../script/n.py --extended bun run test)` | Explicitly selected expensive command, 1,800 s limit. |
| Full | `python3 script/n.py` or `python3 script/n.py --full` | Complete reviewed profile of committed HEAD and its evidence ZIP. |

During directed maintenance the controller alone owns both forms of full
execution. The controller still requires the complete profile and independent
final ACCEPT. Neither focused mode changes the reviewed inventory or grants
a waiver. Quick and extended commands take the native executable and its exact
arguments, without shell parsing, automatic retries or automatic escalation.
For legacy invocations, `bun test` and `bun run test` use 120 s when a
`.test.ts`, `.test.tsx`, `.test.js` or `.test.jsx` file is named and 600 s
otherwise. Individual package timeouts still apply. Separate a narrow test
from slow integration work so a stalled test does not consume the larger budget.

A bounded command logs its direct exit, elapsed seconds, deadline, interruption
and process-group cleanup on stderr. The deadline covers the command after
launch. Tool setup and cleanup can take additional time. Timeout returns 124,
uncertain cleanup returns 125 and interruption returns 128 plus the signal.
An ordinary native exit is preserved. Inspect the logged fields to distinguish
a native exit of the same number. Keep the native output and exit together.
A surrounding pipeline or a later successful command can hide failure.

### Focused Cargo checks

Direct `cargo check`, `test`, `build`, `clippy`, `doc` and `fetch` calls default
to the extended budget. Pass Cargo directly to the recipe from the package
directory. The recipe gives Cargo a private dependency cache for the checkout
under `~/Library/Caches/ForkSync/opencode/cargo/`. HOME, XDG and temporary
directories remain fresh. The user's Cargo configuration and credentials
are not imported. An unexpected top-level symlink, configuration, credential
file, private bin directory or unsafe owner/mode blocks reuse. The cache
retains downloads and sources and consumes disk. Cargo still owns the normal
workspace build cache. The recipe leaves target directories and compiler
flags alone. The full profile does not consume this focused cache.

For an expensive check, request Cargo's own timing report on the already
needed command. For example, from the repository root on a machine with
the project Rust toolchain available, run

```sh
(cd packages/cli-rs && python3 ../../script/n.py --extended cargo check --locked -p opencode-api-types --timings)
```

Keep the dated report under the Cargo target directory with the wrapper
timing. Compare fresh versus rebuilt units and elapsed time only with the
same toolchain, target, features, lockfile and source. Changed inputs can
require new compilation. Never reuse a prior verdict solely because a build
was fast. Focused Rust diagnostics do not extend the qualified profile.

### Execution environment

The focused command preserves argv, working directory and completed native outcomes as described above. It does not apply the full-run exclusions or known-flaky quarantine, or rewrite tests. Do not select real Electron/VS Code or headed/UI/debug operations. This is environment hygiene, not an OS sandbox. Full runs use the same normalizer. ForkSync resolves `validation.recipe` (default `script/n.py`) from an exact approved Git commit, freezes that self-contained script in existing batch inputs, and returns the same executable argv and shell command to the controller and the agent. Optional `validation.environment` supplies public tool/cache overrides. Both model roles append unchanged native argv for focused foreground checks in the package directory. The qualified pre-feature infrastructure commit supplies the recipe during initial onboarding; subsequent batches use the approved accepted recipe.

Bash >=5, Bun 1.4.4 and Node exactly `v26.4.0` (`REQUIRED_NODE_VERSION` in `script/n.py`, the maintained project's pin in `packages/cli/script/build-node.ts`) are required. Node is selected via explicit `NODE_BIN` or the durable cache `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-<arch>/bin/node` outside the checkout, then PATH; an incompatible or missing Node fails before expensive execution with no fallback to another version and no checkout-local cache. Explicit `BASH_BIN`, `BUN_BIN`, `NODE_BIN` override discovery and are checked, not silently ignored. Optional `BUN_CACHE_DIR`, `PLAYWRIGHT_CACHE_DIR`, and `FORKSYNC_VALIDATION_RESULTS_DIR` select public caches and local receipt storage. ForkSync can provide these same public settings through its project validation configuration. No global installs, Docker, or separate suite namespace. Update `REQUIRED_NODE_VERSION` deliberately only when the maintained project's actual runtime requirement changes.

`PLAN`, `EXCLUSIONS`, `BASELINE_EXCLUSIONS` and the separately evidence-bound known-flaky quarantine in the recipe are the maintained command inventory and scoped exclusions. Do not maintain a second command list here. The full profile follows the reviewed inventory, with noninteractive Electron exclusions, VS Code, unqualified Rust toolchain, recording and release lanes explicitly out of scope. Changed entrypoint manifests/configs or GUI test inventory require review before a full run. New or changed excluded test blobs are not silently suppressed. Playwright uses native exact test-list exclusions and checks actual selection against its inventory; TUI excludes one exact test title. Excluded results are not PASS and changed relevant behavior may require additional evidence. Reconsider exclusions when owner, harness, platform or other material premises change.

Do not repair unrelated upstream tests merely to make a local profile green. Normalize environment first; repair failures introduced by fork changes; defer documented preexisting native failures outside required fork behavior. No new failure is automatically added to the blacklist. Never exclude a required fork witness merely because it fails.

## Causal environment knowledge and evidence

- Core shell failures on clean U0 were caused by selecting macOS system Bash 3.2. Private PATH selecting Bash >=5 gave 662 focused passes. Full normalized U0 Core (8,185 pass, 34 skip) and CLI (452 pass, 9 skip) subsequently passed with exit 0. Keep upstream shell tests unchanged. The isolated CLI port-owner probe also passed 3/3 using real `lsof`/`ps`; do not replace their output or change production timeouts to fit the environment.
- Stability's original configuration has a nested working-directory problem. The recipe builds the same fixture and runs its own local server in the correct owner directory, then uses the native configuration. This establishes a runnable lane, not a passing suite.
- The keyboard-input diagnostic on U0 passed 14/14 after changing only input events to the macOS keymap. Those temporary edits are not part of this infrastructure commit or the retained fork. This is a reason for specific local exclusions, not a PASS of the unchanged tests. Other repeated U0/fork failures have not all been diagnosed as platform-specific. The 47 baseline exclusions are exact test identities with reasons and original blob identities; no new failures are automatically exempted. GUI/release/toolchain exclusions are recorded separately.
- Retain the true child exit even if process cleanup fails; unresolved cleanup still prevents qualification. On macOS `/var` and `/private/var` can refer to the same canonical directory. Resolve path identities before comparing them.

Prior evidence is archived locally in ForkSync under `evidence/opencode-baseline-20261209/`. In particular `opencode-upstream-U0-results-ar7tp8s8.zip`, `opencode-native-macos-profile-nozmcm82.zip` and `opencode-native-next-61pv3w5w.zip` record the original full U0 run and focused environment experiments. These results do not establish a full green profile with the final recipe. Those earlier paired comparisons were infrastructure qualification work; do not repeat them as a prerequisite to ordinary maintenance. Preserve native selection, source and runtime identities, exits and exclusions for actual measurements. The fork must retain upstream coverage and add its own applicable tests. A new failing selected test is not automatically a preexisting exception.

## Local exclusions versus executed reference failures

Keep two different categories. The executable profile may omit real desktop-window/GUI operations and narrowly identified consistently failing local tests only with recorded evidence, a reason and operator-approved scope. Do not expand exclusions merely because a test failed once. A passing observation under materially comparable conditions reopens an exclusion; a diagnostic run with a modified fixture is not such an observation. No exclusion waives a required fork behavior. The 47 existing exact test exclusions are retained for the paired U0/fork comparison, not declared permanently broken: 34 E2E and one component failed in all three available comparable observations, 11 stability cases in both executed observations, and one TUI Find repeatedly failed. These observations are finite; several root causes remain unknown. Review applicability if a test, owner, harness, toolchain or platform changes.

Normally run intermittently failing and other still-useful tests. Preserve their actual outcomes and exits; do not retry away failures. A narrow, operator-approved temporary quarantine from the required profile is also permissible for an independently reproduced F0 setup flake outside required fork-specific witnesses when the controller cannot yet represent an executed red command as nonblocking. Keep that quarantine separate from the consistently failing baseline exclusions, report it as NOT_RUN rather than PASS, retain the original test and focused native invocation, and automatically reopen it when its recorded premises change. Do not use this exception for a newly red candidate or to suppress a required fork witness. Freeze any applicable retained source-bound receipt and necessary failure observations in the existing batch inputs so the controller and both agents use the same reference, rather than separate lists or aggregate-count comparisons. When no baseline receipt exists, collect only comparisons material to the actual failure. A reference failure is not an exclusion and not automatic permission to accept a red result. A matching failure may be dispositioned as preexisting and nonblocking only after establishing that the same observation and applicable premises hold, required behavior remains supported, and the operator-approved validation scope permits it. Changed behavior, assertions, test ownership, harness or environment reopen the disposition. New failures, missing execution, missing tests, infrastructure errors and unexplained changes remain blocking when material. Preserve the raw nonzero exit; any separately justified acceptance outcome is explicitly distinct from a green suite. Do not add another test DSL, model role or retry policy for this purpose.

### Temporary known-flaky quarantine — 2026-12-18

Issue `F0-20261218-open-file-launcher`. Exact unchanged native tests were compared on U0 `c617e0993708983edb469fef5508c0d023507d25` (tree `55126f7089e34e82b47d5f654cb3705ccd030ffa`) and the prepared F0 `fe50b73cfd109323ceb1c6b996d093f659edad24` (tree `234f17fd412882ca96be9fc5f3f0b8ccad18c4bf`). Diagnostic archive `oc-flake-r873c0ds.zip`, SHA256 `9bc5302427b33efc9833bbd8c30fc7b473de2b64bb5778dfe1c1a7d5f8d46934`. macOS 26.7.3 arm64, Bun 1.4.4, Node v26.4.0, Playwright 1.60.0, zero retries. Fifty actual test observations, not a full qualification.

| Exact test in `app-e2e / chromium / regression/tabs.spec.ts` | U0 (2 workers / 1 worker) | F0 (2 workers / 1 worker) |
| --- | --- | --- |
| ⌘W past the side panel's last tab keeps the session tab | 5/5 / 5/5 | 5/5 / 4/5 |
| ⌘W past the side panel's last tab closes the session tab once ⌘W has rested | 5/5 / 4/5 | 5/5 / 1/5 |

All six failures were a 60-second setup timeout in `openFileLauncher` at `e2e/utils/side-panel.ts:10`: the `Open file` menu item was absent or detached after clicking `Add tab`, before either shortcut assertion. Both are established as preexisting on F0; only the second was also reproduced on U0. Root cause is not established. Serial execution made the observed outcomes worse; retain the native two-worker profile. These are upstream-authored tests of side/session tab closure, not dedicated witnesses of the fork features. Their quarantine does not waive the contract's required keyboard/focus and other presentation guarantees.

A supplemental exact-F0 comparison on 2026-12-18 qualifies the third title: F0 `424e36eee1394d2f7325d128296a68e2cd333fc8`, tree `75d883c1194cd37fbec594d4e87493be451a2478`, recipe SHA256 `5248d2d10da5affa57e4aac929538281fc8133c505e018d839b62fea89632f8b`. Diagnostic archive `opencode-qualify-0440877-20261218T220812Z.zip`, SHA256 `9e0b2aaca6b7aa5b1e1fc9f6d04a69e0ee961fbebcad5c68a5f0d4d7852f3410`. Manifest, exact source, recipe, locked install, native tools and process cleanup verified; the existing issue scope was active, with no invalidating blobs or lock resolutions. Same macOS/Bun/Node/Playwright premise, built Chromium, zero retries, five repetitions per title and worker configuration:

| Exact test in `app-e2e / chromium / regression/tabs.spec.ts` | F0 (2 workers / 1 worker) |
| --- | --- |
| ⌘W past the side panel's last tab keeps the session tab | 5/5 / 5/5 |
| ⌘W past the side panel's last tab closes the session tab once ⌘W has rested | 5/5 / 5/5 |
| ⌘W past the side panel's last tab keeps the session tab when focus leaves the panel just after | 5/5 / 4/5 |

The third title's single serial failure was the same 60-second `openFileLauncher` setup timeout at `side-panel.ts:10` (Open file menuitem detached after pointer interception, via `emptySidePanel`, before the shortcut assertions). The previous migrated candidate `05ceb54c` had the same symptom both in its full two-worker profile and isolated serial observation. This independently reproduces the third title on exact F0 and supports the operator-authorized temporary quarantine of that title alone in addition to the existing two. It does not establish a preexisting failure on pure upstream, a cause, or a green full profile. All thirty observations are retained; the two-worker profile remains unchanged.

The required full profile uses the existing native exact `--test-list-invert` selection for these three identities only, while the issue scope matches the recorded macOS platform, test/harness/owner blobs and relevant Playwright/Solid/menu lock resolutions. Every other selected test remains blocking, including all other tests in the same file. The receipt records `known_flaky_exclusions` with `NOT_RUN_KNOWN_FLAKY`, and `known_flaky_scope` with both evidence references and any invalidating changes; the three are not counted as passes. If a premise changes, the quarantine becomes inactive and these tests run normally. Changes outside the tracked premises that materially affect the behavior also require review under the contract. A comparable isolated pass is already part of this intermittent diagnosis; unlike the consistently failing blacklist, it is not by itself evidence that the flake has been resolved. Review removal when the upstream issue is fixed, material premises change, or comparable native evidence supports removal. Do not add more tests from the same suite by association.

The focused native recipe continues to execute these tests with unmodified argv and native exits. The preferred future policy is to execute retained known flakes in the full run, preserve the native red lane, and qualify only exact approved failure signatures separately. The current ForkSync receipt verifier rejects any nonzero command under a zero recipe exit. Until that verifier supports honest separately adjudicated red results, quarantine is explicit selection rather than exit masking. Do not change the upstream test or product code to make this profile pass. Do not use a repeat full run to make a known setup failure disappear.

`jump to latest lands on stable final rows after offscreen growth` passed 5/5 on each of U0 and F0. It is not a proven preexisting flake under this diagnostic and is not quarantined.

The same supplemental archive records `test/session-create.test.ts` on F0 (47 passed, exit 0), and the exact held candidate's previous native Core log has a real failure in `repeat Session.create on the same location spawns no git` (expected 4 spawns, received 8), not a process exit without failures. That failure is not qualified as preexisting and remains blocking. The older recipe's Bun counter parser retained only the last native child summary, even though Core emits several shard summaries. Sum the reported counters instead, preserving each command's actual exit and diagnostics; do not infer a whole-lane pass from a last-shard summary. No change to native command argv, test assertions, or failure disposition.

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

## Paired F0 findings corrections — 2026-12-12 (uncommitted working tree; full profile NOT rerun)

Starting identity: `dev` at `6c4dbd312a92ccdc4b9c742ddd3669295bdc5b93` (tree `289c19b7b8351657d38ca8307080464b2678e101`), verified clean before edits. Paired evidence taken as coordinator-established (pre-fork `7bee4849…`, F0 archive SHA256 `0dfe7506…`, recipe `e574a832…`); this slice ran **no full profile**. All commands below used `script/n.py` passthrough with `BASH_BIN` Bash 5.3.20, `BUN_BIN` Bun 1.4.4, `NODE_BIN` Node v26.4.0, true exits captured (no pipes). Logs: `.validation-tmp/f0-findings/` (untracked). Only test files changed; no production source, no exclusions, no `script/n.py` change.

| Finding | Cause (evidence) | Correction | Assertions retained / added |
| --- | --- | --- | --- |
| Core `machine-path` paired-machine read/write/shell (30s timeout) | Fork restores `external_directory * ask` (K-PERM-01, contract §53). The unchanged test used real permissions but never answered the ask, so the first read parked forever. Reproduced focused: 1 fail, 30s timeout. | Test only: capture `Permission.Request`s; deny phase forks a write, waits for the ask (`external_directory`, resources/save `gpu:/work/*`), replies `reject`; grant phase forks the read, replies `always` (saves the scoped `gpu:/work/*` grant), then the original write + shell run with no further ask. | Exact content (`before\n` unchanged after denial, `after\n` after write), real shell output `/work\n`, exit 0, `permission.list()` empty after denial and at end, exactly two asks total. Denial exit asserts a `Permission.DeclinedError` cause. |
| Core `session-runner-recorded` (30s timeout, TestClock warning) | Instrumentation showed dispatch accepts, then the send goes through the **platform** executor whose fetch is the test harness's refusing fetch (never the cassette): the fixture replaced the `llmClient` node but not the graph's `requestExecutor` node, so the graph sender bypassed `recordedSender`. The refused send then entered runner retry backoff, sleeping on `TestClock` forever. | Fixture only: also replace `LayerNodePlatform.requestExecutor` with the same recorded executor in both layer builds. Cassette boundary unchanged (real sender + generation claim; only final fetch is the cassette); no rerecord, no credentials. | All existing assertions unchanged: messages, exact durable event sequence, `finish: stop`, token usage (465/2), single attempt span with attributes, ancestry below the single `LLM.stream` span, both spans `Ended`. |
| Core `automation` ×3 (sleep-until-due; cross-process wake; plugin activation vs run timeout) | `automation.ts` and the test file are byte-identical to upstream, but the surrounding layers now take more fiber hops: a fixed single `yieldNow` / five yields no longer reach admission/settlement, and in the plugin case `TestClock.adjust(30s)` ran before the run registered its timeout sleep, hanging the join. All three reproduced focused. | Test synchronization only, on existing boundaries, without advancing virtual time past the intended deadline: (1) park the loop in its idle wait via `trackSleeps`, create the automation, then wait in real time until the loop is parked in its wait-until-due sleep (one pending sleep, stable cumulative count) before adjusting 9s (no admission) and 1s; admission is then observed by effectful inbox polling in real time at the frozen ten-second deadline, with the virtual clock asserted unchanged; (2) park the loop in its bounded idle wait via `trackSleeps` before inserting the external row, adjust exactly 30s, then observe the row's `status === "done"` in real time at the frozen thirty-second deadline, clock asserted unchanged; (3) entered-latch (existing pattern at the file's earlier latch test) signalled when the run reaches plugin activation, awaited with live timeout before adjusting 30s. An earlier `advance()`-based version of (1)–(2) was superseded on independent review because it could mask overshoot; negative control (temporarily scheduling both waits 5s late) fails both corrected tests at the frozen deadline. Production fibers stay on `TestClock` (the tracked clock delegates to it); no production change, no blacklist, no timeout increases. | Exact due-time pending IDs, cross-process `done/runCount 1/lastOutcome fired`, and `Timed out after 30000ms` with `runCount 0` all preserved verbatim. No production change, no blacklist, no timeout increases. |
| App components composer toolbar ltr queue/steer (overlay intercepts click) | The mobile variant drawer was dismissed with a bare `Escape` immediately after the `high` row became visible — during its opening transition / before focus entered the drawer — so the dismissal could be lost (observed locally: `aria-expanded="true"` persisted, variant never refocused; queue passed once, steer/rtl variants failed intermittently). The `@corvu/drawer` patch guards in-page dismissal and is applied; the drawer product code is unchanged by the fork. | Test only, mirroring `operateFocusedControl` in the same file: before `Escape`, wait for no `data-opening`/`data-transitioning` and for focus inside the dialog; after dismissal, wait for `[data-corvu-drawer-overlay]` count 0 before clicking attach. | Geometry, scroll, mask, focus-restored, viewport, attachment-menu visibility/focus, and bounding-box assertions all retained. No force-click, no animation disabling, no overlay removal. |
| App E2E new-session grey ×2 (Send not focused after one Tab) | Fork adds the fallback model control (and variant controls where offered) after the model in the row's tab order (`editor.tsx`, `composer.tsx`); the component keeper already asserts this four-control row order. In this fixture neither model offers variants, so the sequence is model → fallback model → Send. | Test only: assert the fallback-model control takes focus after the first Tab, then Tab again to the same retained Send-focus assertion. | All background/token color assertions (send `icon-button-contrast`, user message `--v2-background-bg-layer-02` / `--v2-text-text-base`) and the rest of both tests unchanged. No direct `.focus()`. |

Focused verification (all via `script/n.py`, `--retries=0` for Playwright):

- Core before: `machine-path` targeted 30s timeout (exit 1); `session-runner-recorded` + `automation` together 49 pass / 4 fail (exit 1).
- Core after: `machine-path.test.ts`, `session-runner-recorded.test.ts`, `automation.test.ts` — 132 pass / 0 fail (exit 0), and 396 pass / 0 fail under `--rerun-each 3`. Context: `automation-event.test.ts` + `permission.test.ts` 167 pass / 0 fail. `typecheck:tsc` exit 0. Automation timing follow-up (2026-12-12, on `ef7acb66`): `automation.test.ts` 52 pass / 0 fail (exit 0), 156/156 under `--rerun-each 3`, `typecheck:tsc` exit 0; negative control with both scheduler waits temporarily extended by 5 virtual seconds fails the two corrected timing tests at their frozen deadlines (exit 1, logs in `.validation-tmp/f0-findings/automation-timing-*.log`), mutation reverted.
- App components after: the two ltr titles pass; all six toolbar titles (ltr/rtl × none/queue/steer) pass; the ltr pair passes under `--repeat-each=3 --workers=2`; the full `composer.spec.ts` component file passes 52/52.
- App E2E after (built): both grey titles pass (also 6/6 under `--repeat-each=3`). `typecheck:e2e` remains exit 2 with 204 diagnostics and none in the touched files (documented baseline count, unchanged).

### HOLD — command-palette recent ordering (unresolved, no code change)

`titlebar search keeps recent order stable across agent steps` failed once in the corrected full F0 run (line 384, reverse order) and once in a local whole-file run here (`.validation-tmp/f0-findings/palette-file-after.log`), but passed 10/10 isolated repeats and the targeted after-run. The second local whole-file run (`.validation-tmp/f0-findings/palette-file-after2.log`) passed the ordering test but was **21 pass / 1 fail overall, not fully green**: `finds a setting and opens Settings with its row in view and highlighted` failed there (dialog combobox never focused after `Control+K`, line 54) and also failed in the first whole-file run above. That settings-search failure is recorded separately from the recent-order failure; neither is classified as an approved exception, and neither was investigated in this slice. No fork diff touches the palette ordering code (`shell/commands/palette.ts`, `runtime/server/session-index.ts`, `runtime/server/data.ts`), the client step-started projection, or this test; the fork's bootstrap/sync diffs in this area are config-fetch related. Working hypothesis, **not established**: the palette merge suppresses the server's step-time bump only while the local store row still carries the pre-bump time, so if the background store sync absorbs the bump before the palette opens (load-dependent) the order flips while Home's snapshot ordering does not. This was not reproduced deterministically and no instrumentation has yet confirmed which row values the merge saw. Recorded as a precise HOLD for the coordinator; ordering and stale-result guarantees are unchanged by this slice (no palette code or test change). The two iPhone 13 touch-scroll failures are established pre-fork/upstream observations (identical test blob) and were not touched; the historical composer-paste and steer-reconnect observations likewise remain as recorded, not pursued here.

Remaining obligations: coordinator review of these uncommitted corrections, then the decision on final full-profile qualification. This slice does not claim full F0 qualification, SC-005, or F04. `git diff --check` clean at handoff.
