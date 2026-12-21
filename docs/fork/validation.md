# Fork validation

Start with the [product priorities](contract.md#product-priorities). Match the changed behavior to its [runtime path](seams.md) and [decisive assertion](keepers.md). In ForkSync these are `fork-contract.md`, `fork-seams.md` and `fork-keepers.md`. This guide is `validation-authority.md`.

## What a result establishes

| Question | Useful evidence | What remains open |
| --- | --- | --- |
| Is TLS policy enforced? | Observe the effective mode and the first protected action, including during refusal, startup and registration change (K-TLS). | A badge, successful connection or TypeScript client check cannot establish Rust managed admission. Packaged Desktop F04 still needs release evidence. |
| Does Web expose the behavior? | Follow an actual browser action through the mounted branch to its observable result, such as the persisted fallback or an attempt's displayed rate (K-MP, K-TEL). | Touch coverage leaves ordinary pointer and keyboard paths open. An isolated function cannot establish UI wiring. |
| Did the check cover this target? | Inspect the actual command, selected targets, assertions and exit. | Native examples, an unrelated target or an old browser suite cannot establish current Web behavior. |

At the published port and repair `f23f3182`, [the recipe](../../script/n.py) selects Desktop guardrails and a Cargo check with `--examples`. Verify which targets Cargo selected. The plan does not exercise the Web UI. [The Desktop workspace](../../packages/desktop/AGENTS.md) documents `pwsh scripts/web.ps1 -Check` from `packages/desktop` for the Web build and clock check. A successful build alone says nothing about a user action. Respect the workspace's restriction on automated tests there.

Choose evidence that can distinguish the expected behavior from the failure. Reuse it when the relevant assumptions hold. If a required path remains unverified, say which one. A native-only UI omission within [the approved scope](contract.md#product-priorities) requires only a brief description of the gap. It does not justify skipping a required check.

## Evidence after a runtime change

Use the earlier case to recover the observable distinction. The target may provide a different way to establish it. Check which artifact ran, including the served browser build when a cache or service worker can retain a previous one. An unchanged test in a surviving runtime says little about a parallel sender. Keep a missing observation visible even when its old command has gone.

**2.6.4 evidence boundary.** ForkSync accepted draft `f1c5c1e8` after an authorized inherited-failure review. Its final complete receipt remained red on `packages-tui`. The published port changed the recipe. Neither that receipt nor the exception transfers to the later repair. [The engineering observations](history/repair-v264.md) describe the work captured at `f23f3182`. They include headless native reads, served Web interactions and package diagnostics. The browser observation preceded the final native page guard. The notes describe the author's session, including the then-current HEAD.

Windowed replacement and termination, concurrent waiters, queued sends and live PTY revocation still need runtime evidence. Check identity changes during saves, concurrent servers and reconnects, MLX attribution and the live interval between completion and publication. See K-TLS-02/03, K-MP-04, K-TEL-01, K-TRN-01 and K-CMP-05. No independent acceptance or full-profile result is recorded for this repair. F04 remains open. Extra native-only picker and telemetry polish was omitted under the approved scope.

**Source review of `f23f3182`.** The reported successful cases leave discrepancies with the original fork. Before claiming parity, check late registration during implicit discovery, pre-header silence, same-credential health settlement, inherited fallback, unavailable and hidden exchange targets, variant controls and reselection, superseded failure notices and locale-sensitive output. The review observations are leads for checking the next revision. See K-MP-02, K-MP-04/05 and the linked specifications. A stock Rust HTTP redirect and a custom transport that supplies no final URL have different evidence.

### Focused review follow-up on macOS arm64

These observations use the local changes following `902d8f96`. They supplement the [earlier record](history/repair-v264.md). Use fresh temporary HOME, XDG and project directories, a loopback CLI, synthetic models and no external provider calls. Inspect the requests and persisted document. A zero exit from the headless renderer alone cannot distinguish refusal from admission.

| Boundary | Observation |
| --- | --- |
| Native `--live --tree <path>` | A loopback relay installed the state registration during the first standalone info request. A mismatched PID yielded only info requests. Matching bundled evidence allowed project and session reads. Silence before the first headers followed by a valid reply also allowed reads. A stall after headers yielded only info requests. |
| Web config and admission | Chromium showed Qwen local / XHigh for omitted fallback without a PATCH. With MLX disabled, picking the primary in Fallback kept Alpha / Slow and the unavailable MLX selection with zero PATCHes. |
| Web actions | Keyboard selection in the independent fallback variant menu persisted Beta / Slow. Repeating Beta and repeating explicit None issued no additional PATCH. Choosing Gamma without a variant survived reload. At 375 px the touch drawer saved Gamma / Fast. |
| Presets and drawer | Before the preset correction a plain Gamma click promoted Gamma / Default despite Gamma / Fast in fallback. The rebuilt account row previewed Fast, promoted Gamma / Fast and saved Alpha / Slow. Reversing the exchange restored the pair. At 390 px the empty-query drawer offered recent Gamma and then hidden Gamma. Manage models still showed it hidden after promotion. |
| RTL | An Arabic browser showed the four controls in reading order. An Alpha collision showed the localized inactive label. Changing primary to Beta restored Alpha / Slow in fallback without altering its saved value. |
| Save ordering | Holding the Beta request, choosing Gamma and aborting Beta left Gamma on disk with no stale failure notice observed. Aborting a current Beta request showed a request failure and retained Gamma. |
| AI | Package-local `script/n.py --extended` runs passed Rust AI (734), examples (55), library Clippy with all features and warnings denied, and TypeScript AI (2866). The Rust sender check includes a send-only wrapper and an attested local response. |
| Localization | All 63 official catalogs parse and contain the five fallback keys. Existing translations compared equal to HEAD. Translation quality and live provider-rate rendering still need independent observation. |

Desktop validation used `cargo build --locked -p opencode-desktop`, the focused wrapper with `cargo check --locked -p opencode-desktop`, `pwsh scripts/web.ps1 -Check` and `bash scripts/guardrails.sh`. Initial compilation exposed a borrowed rate value. The first guardrail pass caught an 801-line picker module. After correction all four commands exited 0, including 14/14 guardrails. Web packaging used an isolated copy of the build script with a local Cargo cache path adjustment and `-Dev -NoServe`. Chromium fetched the served Wasm URL with service workers blocked. Its SHA-256 matched the local file on both builds, including final build `85f7f045668c` (`29ce97c5bca758b7330467a4c5e633b6fdc57a682cdee997570a9d9732e696d0`).

Same-credential health settlement was reviewed at the attempt and generation guards. The precise windowed poll interleaving remains unobserved. These focused checks leave full qualification and F04 open.

## Execution and evidence policy

Use package-native scripts from their declared package directory. Core `bun run test` calls `script/test.ts` and accepts focused file arguments. Use the actual package scripts, CI and affected cross-package behavior to determine coverage. Green counts or byte-identical tests alone cannot establish preservation.

For source qualification use an isolated checkout of the exact source tree, locked dependencies and pinned runtimes, short isolated HOME/TMPDIR/XDG directories and an allowlisted environment. Preserve actual argv, cwd, versions, lock hash, source tree, exit, executed tests, failures, skips and exclusions. Do not mask exits with pipes. Nonzero exit, zero selected tests, missing results, lost exit or unresolved infrastructure are not PASS. Preserve a command's observed exit independently from child-process cleanup; a cleanup failure is a separate obligation. Do not weaken negative controls. No live services or credentials. Ordinary browser validation is headless, isolated and noninteractive, with no headed/UI mode, existing-server reuse or automatic report opening. No visible Electron/VS Code or real desktop automation without separate authorization. The isolation here is not an OS sandbox.

## Qualification points

- F0: start engineering from the prepared fork. Reuse an exact available complete receipt; otherwise record F0 as unmeasured and begin the update without an automatic full baseline run. Compare exact F0 only when necessary for a material behavior or failure-attribution question. Historical failures require an explicit disposition, not automatic waiver. Reuse evidence only while its source, dependencies, harness, runtime, assertions and scope remain applicable. An interrupted measurement must still be reconciled.
- E/T: establish relevant upstream behavior and changed test prerequisites at the pinned endpoint before attributing migration failures. Upstream CI success is not fork qualification.
- Intermediate candidate: affected native checks, semantic dependents, applicable generated/type checks, and decisive fork witnesses. A changed owner, fixture, dependency, toolchain or runtime premise invalidates affected evidence. Unknown reachability or inadequate evidence expands scope, not silent omission.
- Readiness: independent review covers the shaped candidate and recipe before the controller starts the full profile. Readiness PASS only authorizes that run. An intermittent failure may justify one controller retry on the same candidate after new, discriminating focused evidence and review. Preserve both receipts.
- Final endpoint: the normal rule requires a complete green profile on the exact candidate and independent final ACCEPT. Separate release controls still apply. Only an explicit operator amendment bound to that unchanged candidate and its complete red receipt can open an inherited-failure review. Compare every failure with actual comparable execution on E or F0, retain coverage and the nonzero exit, and require independent disposition. An earlier decision cannot carry over to another tree, recipe or receipt.
- ACCEPT: independently verify sufficiency and candidate identity, reuse established evidence when valid, run decisive missing focused checks if materially needed. Do not start the complete profile in either model role or leave background jobs running; return an actionable terminal verdict. PASS cannot leave mandatory checks unresolved or silently hide red.

## Comparing the two migration tips

The migration started at `61ff932d`. The later `dev-v2.5.0` tip includes focused time limits, Cargo cache handling and process cleanup changes. Compare the published `dev-v2.6.4` recipe separately, even when the product subtrees match. A receipt for an earlier candidate cannot qualify a reshaped tip. The [owner map](seams.md#migration-from-dev-v250-to-dev-v264) identifies both baselines.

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
| Quick | `python3 script/n.py --quick` | Checks reviewed script definitions and inventory on clean tracked HEAD. No tests run. |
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

The focused command preserves argv, working directory and completed native outcomes as described above. It does not apply the full-run exclusions or known-flaky quarantine, or rewrite tests. Do not select real Electron/VS Code or headed/UI/debug operations. This is environment hygiene, not an OS sandbox. Full runs use the same normalizer. ForkSync resolves `validation.recipe` (default `script/n.py`) from an exact approved Git commit, freezes that self-contained script in existing batch inputs, and returns the same executable argv and shell command to the controller and the agent. Optional `validation.environment` supplies public tool/cache overrides. Both model roles append unchanged native argv for focused foreground checks in the package directory. For a directed run follow the batch state. If recipe evolution is enabled, review the candidate recipe separately and bind the final result to the recipe actually run on that candidate.

Bash >=5, Bun 1.4.4 and Node exactly `v26.4.0` (`REQUIRED_NODE_VERSION` in `script/n.py`, the maintained project's pin in `packages/cli/script/build-node.ts`) are required. Node is selected via explicit `NODE_BIN` or the durable cache `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-<arch>/bin/node` outside the checkout, then PATH; an incompatible or missing Node fails before expensive execution with no fallback to another version and no checkout-local cache. Explicit `BASH_BIN`, `BUN_BIN`, `NODE_BIN` override discovery and are checked, not silently ignored. Optional `BUN_CACHE_DIR`, `PLAYWRIGHT_CACHE_DIR`, and `FORKSYNC_VALIDATION_RESULTS_DIR` select public caches and local receipt storage. ForkSync can provide these same public settings through its project validation configuration. No global installs, Docker, or separate suite namespace. Update `REQUIRED_NODE_VERSION` deliberately only when the maintained project's actual runtime requirement changes.

`PLAN`, `EXCLUSIONS`, `BASELINE_EXCLUSIONS` and the separately evidence-bound known-flaky quarantine in the recipe are the maintained command inventory and scoped exclusions. Do not maintain a second command list here. Review changed entrypoints, package manifests and GUI inventory before a full run. For readiness after manifest or recipe changes, run the existing `--quick` preflight on the committed candidate. `REVIEWED_SCRIPTS` compares actual script definitions, including setup and helper commands. Package versions, dependency changes and other manifest metadata do not require refreshing command identities. Inspect any changed script definitions and adapt the reviewed inventory only after checking its coverage. The locked install, exact source and recipe identities, native results and independent acceptance remain required. Check actual selections against the frozen recipe. For example, the Rust AI test command and Desktop examples have different coverage. Old `packages/app` entries require their recorded premises. They convey no exemption to a successor Web implementation. Excluded results never count as PASS.

Do not repair unrelated upstream tests merely to make a local profile green. Normalize environment first; repair failures introduced by fork changes; defer documented preexisting native failures outside required fork behavior. No new failure is automatically added to the blacklist. Never exclude a required fork witness merely because it fails.

## Exclusions and reference failures

Exclude GUI operations and narrowly identified consistent local failures only with evidence, a reason and operator-approved scope. A comparable pass reopens an exclusion. A diagnostic with a modified fixture does not. Recheck the owner, harness, test, toolchain and platform. The [historical observations](history/validation-2026-12.md) explain the original exclusions, specific `openFileLauncher` quarantine and references.

Normally run intermittently failing and other still-useful tests. Preserve their actual outcomes and exits; do not retry away failures. A narrow, operator-approved temporary quarantine from the required profile is also permissible for an independently reproduced F0 setup flake outside required fork-specific witnesses when the controller cannot yet represent an executed red command as nonblocking. Keep that quarantine separate from the consistently failing baseline exclusions, report it as NOT_RUN rather than PASS, retain the original test and focused native invocation, and automatically reopen it when its recorded premises change. Do not use this exception for a newly red candidate or to suppress a required fork witness. Freeze any applicable retained source-bound receipt and necessary failure observations in the existing batch inputs so the controller and both agents use the same reference, rather than separate lists or aggregate-count comparisons. When no baseline receipt exists, collect only comparisons material to the actual failure. A reference failure is not an exclusion and not automatic permission to accept a red result. A matching failure may be dispositioned as preexisting and nonblocking only after establishing that the same observation and applicable premises hold, required behavior remains supported, and the operator-approved validation scope permits it. Changed behavior, assertions, test ownership, harness or environment reopen the disposition. New failures, missing execution, missing tests, infrastructure errors and unexplained changes remain blocking when material. Preserve the raw nonzero exit; any separately justified acceptance outcome is explicitly distinct from a green suite. Do not add another test DSL, model role or retry policy for this purpose.

## Maintenance of the recipe

Treat this recipe and guide as maintained validation obligations, not disposable setup instructions. Preserve causal environment fixes, scope, assertions and honest results while allowing native commands and tool versions to evolve. Freeze the approved recipe and knowledge during a batch. If premises change, independently assess the replacement and its actual coverage on the exact final result before publishing the next accepted recipe. A passing old recipe does not establish that its replacement works. Changes reducing required coverage need operator approval. Do not restore obsolete flags just for textual compatibility. No separate Spec Kit feature, test DSL or validation agent is required.

## Fixture assumptions worth preserving

- Run the real CLI TLS bootstrap before any trusted transform or CLI entry. Recovery deliberately drops unapproved startup options, including `--config`. Preserve hostile-preload controls and verify the actual served entry point.
- For a CA badge, establish which navigation branch mounted, the exact displayed server, visibility and whether anything persisted (K-TLS-04). Wait for independent terminal capability requests to settle before measuring polling.
- Exercise historical malformed compaction rows separately from rejecting a new invalid publication. Recorded HTTP fixtures retain the physical sender and request-local generation claim, replacing only the final fetch. Preserve attempt span uniqueness, ancestry under the stream, attributes and completion.
- macOS system Bash 3.2 caused shell failures. Keep the reviewed Bash, real process tools and canonical paths (`/var` may resolve to `/private/var`). Check the fixture working directory before attributing a startup failure to the product.

Earlier measurements and corrections are [archived by source](history/validation-2026-12.md). Revisit a record when its premise matters to the current change.
