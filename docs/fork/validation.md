# Fork validation

Start with the [product priorities](contract.md#product-priorities).
Use the [code map](seams.md) and [regression cases](keepers.md) to choose
a check. For a red result use [Exclusions and reference failures](#exclusions-and-reference-failures).

## Running tests

Use [`script/n.py`](../../script/n.py) for every local test, including one file.
Keep setup, command execution and their self-tests in this one file.
Do not add separate setup scripts or wrappers. Feature tests stay with their features.

From a fresh macOS arm64 clone, run the focused command directly. The
first call can take longer while the recipe [prepares missing inputs](#preparing-macos-once).
Setup time is separate from the [command deadline](#choosing-the-cost-of-a-check).

| Caller | Command from the repository root | Scope |
| --- | --- | --- |
| Local engineer | `python3 script/n.py --self-test` | Test setup decisions with temporary files and fake tools. No install or full run. |
| Local engineer | `python3 script/n.py --quick` | Review the plan and inventory on clean tracked HEAD. Zero tests. |
| Local engineer | `(cd packages/core && python3 ../../script/n.py --quick bun run test test/session-step.test.ts)` | One package command, 120 s. |
| Local engineer | `(cd packages/core && python3 ../../script/n.py --extended bun run test)` | Deliberate broader selection, 1,800 s. |
| Optional setup | `python3 script/n.py --prepare` | Prepare dependencies in this checkout and print tool paths. Zero product tests. |
| Exceptional full check | `python3 script/n.py --full` | Only for a named risk that narrower checks cannot resolve. Retain the evidence ZIP. |

A bare invocation stops before setup. Use the checkout you intend to test.
Respect package instructions and operation limits. These examples give
no additional permissions.

### One tool result

Can a tool act twice after its result fails to persist? Follow
[Seams S5](seams.md#s5-recovery-dispatch-and-attempt-telemetry) and
[Keepers K-REC-03](keepers.md#k-rec-03--settlement-as-durable-result).
From the repository root run the following command.

```sh
(cd packages/core && python3 ../../script/n.py --quick bun run test test/session-runner-tool-events.test.ts)
```

To see the failure outside a controlled turn, use a disposable fresh
clone. In `packages/core/src/session/runner/publish-stream-event.ts`
change only `tool.called && !tool.resulted` in `allCalledToolsHaveResults`
to `tool.called && !tool.settled`. Run the command above. Look for expected
false and received true on rejected publication and synthetic repair, a
nonzero child exit and empty `cleanup_errors`. Undo only that edit, rerun
the identical command and check both the file selection and exit. Leave
the worker veto and tests intact. After a recovery change also exercise
the dependent retry, fallback and settlement controls.

```sh
(cd packages/core && python3 ../../script/n.py --quick bun run test test/session-runner.test.ts test/session-step.test.ts test/session-runner-tool-events.test.ts)
```

## What a result establishes

| Question | Useful evidence | What remains open |
| --- | --- | --- |
| Is TLS policy enforced? | Observe the effective mode and the first protected action, including during refusal, startup and registration change (K-TLS). | A badge, successful connection or TypeScript client check cannot establish Rust managed admission. Packaged Desktop F04 still needs release evidence. |
| Does Web expose the behavior? | Follow an actual browser action through the mounted branch to its observable result, such as the persisted fallback or an attempt's displayed rate (K-MP, K-TEL). | Touch coverage leaves ordinary pointer and keyboard paths open. An isolated function cannot establish UI wiring. |
| Did the check cover this target? | Inspect the actual command, selected targets, assertions and exit. | Native examples, an unrelated target or an old browser suite cannot establish current Web behavior. |

The [plan](../../script/n.py) keeps Desktop guardrails and Cargo `--examples`.
Examples alone cannot establish application behavior. It also builds the
app, links the kit and checks [native managed admission](#native-managed-service),
builds [Web](#served-web) and exercises the mounted UI, including
[the broader observers](#script-inventory-and-archived-observers). Keep
automated observers outside [Desktop](../../packages/desktop/AGENTS.md).

Choose evidence that can distinguish the expected behavior from the failure. Reuse it when the relevant assumptions hold. If a required path remains unverified, say which one. A native-only UI omission within [the approved scope](contract.md#product-priorities) requires only a brief description of the gap. It does not justify skipping a required check.

## Focused checks

Use the package directory. For example, from `packages/core` run
`python3 ../../script/n.py --quick bun run test test/session-telemetry.test.ts`.
Paths are Bun filters. Verify the selected files, assertions and results.
Use separate processes when earlier setup can hide a failure.

| User action | Package and tests under `test/` | What to check |
| --- | --- | --- |
| Connect securely | CLI `tls-ca-mode.test.ts`, `tls-ca-mode.integration.test.ts`, `tls-ca-mode.network-gates.test.ts`, Core `client-certificate-dispatch.test.ts`, SDK `tls-ca-attestation.test.ts` | Expect one private WSS upgrade and two messages with system trust. With bundled trust, expect refusal and zero of each. Check HTTPS and native admission separately. |
| Resume a service | CLI `server-connection.test.ts`, `service-lifecycle.test.ts`, Client `service-decision.test.ts`, `service-reconnect.test.ts`, `solid-pty.test.ts` | Count effects on refusal and replacement. Run [server hosts alone and together](keepers.md#k-tls-01--requested-mode-or-a-successful-probe-as-trust-evidence). |
| Select a fallback | Core `config/fallback-runtime-intent.test.ts`, `session-generation-admission.test.ts`, `config/config.test.ts`, `effect/app-node-builder.test.ts` | Compare the saved choice with the physical request. |
| Stop or continue a turn | Core [runner and tool tests](#one-tool-result), `session-model-request-hooks.test.ts`, `session-model-transport-live.test.ts`, AI `http-timeout.test.ts`, `executor.test.ts` | Distinguish a safe retry from an unknown side effect. Check Core `session-compaction-publication.test.ts` and `session-projector.test.ts` separately. |
| Read speed | Core `session-telemetry.test.ts`, AI `mlx-telemetry.test.ts`, `splash-telemetry.test.ts` | Check timing and final usage, then the [display](#served-web). |
| Approve a write | Core `agent.test.ts`, `config/agent.test.ts`, `plugin/plan.test.ts`, `machine-path.test.ts` | Check pending, denied, saved and sibling effects on the actual filesystem. |

From `packages/sdk` check [recovery](keepers.md#k-rec-01--fallback-inside-the-retry-loop)
separately from the inherited suite. Comparing only `embedded.test.ts` now
misses the fallback cases. A previous edit passed 36 of 36 while the
original passed only 34. When an assertion moves, run the original in
an isolated copy with the same dependencies and relative imports. Keep
both outcomes. Check that the same user action is still covered.

```sh
python3 ../../script/n.py --extended bun run test test/embedded.test.ts test/embedded-recovery.test.ts test/embedded-coordination.test.ts test/embedded-ordering.test.ts test/embedded-stores.test.ts
```

Match each claim to its actual command, source and decisive assertion.
A successful build does not prove a runtime action.

## Evidence after a runtime change

Use the earlier case to recover the observable distinction. Check which artifact ran. An unchanged test in a surviving runtime says little about a parallel sender. The current [CLI fixtures](../../packages/cli/test/fixture/) restore selected checks directly from the maintained tree. They do not cover the whole historical matrix. When a boundary changes, exercise the applicable additional [archived controls](#script-inventory-and-archived-observers) or demonstrate equivalent behavior on the current owner. Leave missing evidence open.

### Native managed service

Use [S2](seams.md#s2-tls-ca-and-managed-service) and K-TLS-02/03. Keep observers outside Desktop. Use a disposable project, HOME and XDG roots. Never address the installed service. On macOS use the same Rust toolchain for Cargo and rustc, locked dependencies and the default debug target. Rebuild on the exact candidate. Cargo can replace the top-level kit library with a different feature set. Run applicable guardrails and the application build first, then build the kit and link immediately. Keep these steps sequential.

From `packages/desktop` run these commands separately.
The [recipe](../../script/n.py) owns the entire native admission command. It
rebuilds the selected libraries, links [the kit observer](../../packages/cli/test/fixture/tls-ca-mode/native-admission.rs)
immediately and executes it. A build or link failure stops that command.
[The process observer](../../packages/cli/test/fixture/tls-ca-mode/native-service.mjs)
then exercises the read-only `--live --tree` application. Both use ephemeral
authenticated loopback endpoints. The process observer emits `desktop managed passed MODE`
only after the case succeeds. The profile requires all eight case lines, both
[`desktop snapshot waited for` observations](keepers.md#k-tls-02--adopt-the-early-probe-as-ready-authority)
and the managed and titlebar summaries. Node object dumps are diagnostics only.

```sh
python3 ../../script/n.py --extended cargo build --locked -p opencode-desktop
python3 ../../script/n.py --native-admission
python3 ../../script/n.py --quick node ../cli/test/fixture/tls-ca-mode/native-service.mjs
```

Require the tree and authenticated project and session reads for matching bundled trust. Require probes and zero protected requests for opposite, absent or unknown mode, PID/version mismatch and repeated credential rotation. One rotation followed by stable registration permits later reads only with the new credentials. Record credential indices and time without secrets. Process totals vary across acquisitions. They cannot establish single-probe counts. The separate kit cases hold a response across retirement, exercise queued and new calls on A and require B to succeed at the same address with identical or rotated credentials.

#### Stable single-probe controls

- `kit silent recovered requests=2` follows a withheld first response, a real managed deadline, exactly two authenticated requests and a healthy reply with matching PID, version and bundled mode.
- `kit stall refused requests=1 spare=unused` follows successful headers and three bytes of a promised body held across the read deadline. Require `Unreachable`, one request and an unused good second reply. A closed socket (`cut`) also needs refusal but can mask a missing stall guard.

Only cite lines actually produced by a successful command. Keep diagnostics and exit together. In an isolated reversal, removing only the managed incomplete-body arm in `opencode-kit/src/client/http/native.rs` allows a retry to consume the spare and report Healthy. Expect nonzero and no stall line. Recheck that distinction when this body reader, its admission condition or retry path moves. See [the controls and limits](history/observations-5b621b4.md) for masked failures. Direct grant checks and the read-only process leave window polling, stop/spawn/handoff, SSE, upgrades and PTY frames open. [Packaged F04](contract.md#original-acceptance-and-open-release-gate) remains separate.

### Served Web

From the repository root run these commands sequentially. Keep separate
Cargo targets per source revision. The development build once passed
while `-Check` caught an outdated menu pattern in `model_picker/split.rs`.
[Web's build script](../../packages/desktop/scripts/web.ps1) checks the
Wasm target and clock usage, then builds without starting a dev server.
[Telemetry](../../packages/cli/test/fixture/telemetry.mjs) already runs the
[basic model interaction](../../packages/cli/test/fixture/served-web.mjs)
in the same session. Do not schedule a duplicate.

```sh
(cd packages/desktop && python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Check)
(cd packages/desktop && python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Dev -NoServe)
python3 script/n.py --quick node packages/cli/test/fixture/telemetry.mjs
```

The observer launches the source CLI through the TLS bootstrap with a
temporary authenticated project, a synthetic provider on loopback and
fresh headless Chromium contexts. It blocks off-origin requests,
service workers and HTTP caching. Check index, boot and glue digests,
the observed Wasm transfer and decoded length, and a fresh digest of
that URL against `target/web`.

Check [the saved model pair and actual fallback](keepers.md#k-mp-01--one-slot-rollback-for-both-owners),
[the live slot and resume](keepers.md#k-tel-01--message-scoped-telemetry--last-event-wins)
and [the final rate in both locales](keepers.md#k-tel-03--duplicate-live-rate--completed-header-as-required-surfaces).
A 200 header before cancellation cannot prove that the replacement
transcript arrived. Keep the separate [archive cases](#script-inventory-and-archived-observers).

**If prompt entry times out**, check the accessible role before retrying.
On this base the idle prompt is a combobox. Upstream `c7b1bd2f6c` changed
the idle role to textbox. Typing `/` opens a combobox linked to a listbox.
Check the return to a textbox after closing the list and its position
after blur. The [local driver](../../packages/cli/test/fixture/served-web.mjs)
and the archived [telemetry](../../fixtures/fork/served-web/telemetry.mjs)
and [reconnect](../../fixtures/fork/served-web/reconnect.mjs) cases assumed
an idle combobox. This can stop a test before any request.

Adapt the fork's driver to the actual input. Keep the user action and
assertions. Preserve upstream accessibility and the original archive.
For an incompatible archived driver, record the failed step and verify
the same behavior with the updated driver, including a failing control.
Never change the product to satisfy an obsolete selector.

## Script inventory and archived observers

The project recipe remains [`script/n.py`](../../script/n.py). The archived
controls are exact source copies from `script/observations` at the following
commit. The synthetic recipe fixtures at that commit qualify no product.

### Archive durability and availability prerequisite

The original commit `d5a5880a76126c140a9ece1b9f8f295eb45b842b` lies outside
ordinary ancestry. Fresh clones carry its two approved trees directly.

| Directory | Original Git tree |
| --- | --- |
| [Native admission](../../fixtures/fork/native-admission/) | `b72f362af33807d071d1eee10b0b28a2188c8928` |
| [Served Web](../../fixtures/fork/served-web/) | `040c1e4f9fd177fa284a4286322ef1a6a078d3a6` |

Preflight and the recipe check the committed trees and actual files
offline. Preserve modes, names, contents and the three-level import
layout. No staging, tag, fetch or cleanup script is needed. A missing
or different observer blocks its required scenarios. Report the exact
gap and arrange review of the original inputs outside verification.
Never substitute historical output or edit an archived assertion to pass.

**Archived native observations** run after the same application and kit builds above from `packages/desktop`. Use both groups when admission, attestation, native HTTP, authority lifetime or the active build path changes. For diagnosis append `--only silent` or `--only stall` to the first command. Check feature unification and transitive link paths if the archived launcher no longer links.

```sh
python3 ../../script/n.py --quick bash ../../fixtures/fork/native-admission/run.sh
python3 ../../script/n.py --quick bash ../../fixtures/fork/native-admission/run.sh --only desktop
```

| Cases | Required observations |
| --- | --- |
| `healthy`, `silent` | One authenticated probe. Match PID, version and bundled mode. Expect one request normally, exactly two after withholding the first headers through the managed two-second deadline. |
| `stall`, `cut` | Flush headers and three promised body bytes, then hold past the deadline or close. Require the barrier, observed refusal (`Some(Unreachable, None)`), one request and the valid next response unused. Absence, early harness release or a second request fails. |
| `unauthorized`, `malformed`, `html`, `system` | Distinguish unauthorized, invalid evidence and an attested opposite mode. A healthy transport reporting System still needs the policy decision. |
| `same`, `rotate` | Hold A after wire receipt, prepare unpolled A work, retire A and grant B at the same address. B must probe and read before release. Held, queued and new A calls must all report `AuthorityRetired`. No queued or new A bytes. B must still read, download media, obtain a file ticket and HEAD the signed URL without Basic auth. Deny these operations on A. |
| `health` | Drive the actual health and sidecar reducers. Ignore stale completion, preserve the pending attempt on equal credentials, replace it on rotation, resolve both waiters once. Separate classified denial, revocation and absence. |

**Archived Web observations** run individually from the repository root against the built Web assets. Check identity before interpreting the interaction results. Include the [reconnect case](history/reconnect-6bf8b54.md) when connection epochs change. Restart the isolated server at the same origin while streaming. Check stale slot removal without navigation, no replayed PATCH and a new prompt with restarted sequences.

```sh
python3 script/n.py --extended node fixtures/fork/served-web/observe.mjs models
python3 script/n.py --extended node fixtures/fork/served-web/observe.mjs telemetry
python3 script/n.py --extended node fixtures/fork/served-web/reconnect.mjs
```

- Run `models` (~24 s) for changes to model ownership, picker input, catalog, persistence or localization. Check the mounted primary and fallback, keyboard, mouse, narrow touch, hidden and unavailable opposites, two variants, exchanges, reload, inherited fallback, explicit None, reselection, Arabic RTL and inactive collision. Compare ordered PATCH bodies, 204 responses, config readback and disk. Hold Beta, select Gamma and fail each in turn. Only a current failure should surface a notice and reconcile to Beta. A superseded failure must allow Gamma to persist quietly.
- Run `telemetry` (~21 s) for changes to provider timing, retry, attribution, stream delivery or presentation. Require a failed primary and retry, separate title, progress, paced output, one estimated live rate, removal, completed duration and distinct localized terminal hover. Reject private options on the provider wire. Rune hides the painted footer from accessibility, so read its pixels relative to the accessible Copy control and hover the recognized duration. OCR failure is inconclusive evidence and fails the command. No golden images.
- Run both after shared Web entry, CLI serving, bootstrap, renderer or build changes. Revisit the scenarios when inputs or the active execution path move. Paid presets, all compensation classes, reconnect, simultaneous servers, actual MLX and packaged F04 require separate evidence. See [observed outcomes](history/observations-5b621b4.md) and [earlier evidence](history/maintenance-9b31ad.md), including the [v2.6.4 follow-up](history/follow-up-v264.md).

## Static and generated checks

Choose the affected check from the root. Keep the complete
generated checks even across clean merges. Client must run the TypeScript
generator and all four Rust API stages (api, flags, plugin types and JS
host), with the approved rustfmt. Core checks both incremental and full
schema generation and the migration registry. The [database check](../../packages/core/script/check-registry.ts)
reopens a real SQLite file through the consumer. It requires two identities
from retained messages and two from deleted history, none fabricated and
zero writes on reapplication. The selected base still uses `env_secret`,
so the value must survive. When E includes `20261220221803_clear_env_secret`,
the same check requires deletion and a journal entry. Dropping its
registration in the candidate must fail.

```sh
(cd packages/client && python3 ../../script/n.py --quick bun run check:generated)
(cd packages/protocol && python3 ../../script/n.py --quick bun run check:generated)
(cd packages/core && python3 ../../script/n.py --quick bun run migration --check)
(cd packages/core && python3 ../../script/n.py --quick bun run script/check-registry.ts)
(cd packages/ai && python3 ../../script/n.py --quick bun run typecheck)
python3 script/n.py --extended sh .husky/pre-push
```

AI typechecking must finish both Bun checks (source and type assertions)
and `script/promise-surface.ts`. An earlier failure can prevent later
stages. Its separate runtime tests require a positive count.

**Comparison base.** Set `UPSTREAM_BASE` in the tracked recipe to the
selected upstream commit E before splitting the change. Verify it against the approved
history. The disposable checkout includes every selected change back
through E. The hook checks Bun, compares committed UI files with that
base, then runs repository lint and typechecking. Require the exact base
in its comparison line. The separate changed TypeScript check applies
the same rules without the root ignore list, including CLI-RS. Check
Oxlint's file count against the complete diff. A skipped selector, a
fixed offset from HEAD or an unrelated branch tip cannot prove coverage.

## Execution and evidence policy

Use package-native scripts from their declared package directory. Core `bun run test` calls `script/test.ts` and accepts focused file arguments. Use the actual package scripts, CI and affected cross-package behavior to determine coverage. Green counts or byte-identical tests alone cannot establish preservation.

For source qualification use an isolated checkout of the exact source tree, locked dependencies and pinned runtimes, short isolated HOME/TMPDIR/XDG directories and an allowlisted environment. Preserve actual argv, cwd, versions, lock hash, source tree, exit, executed tests, failures, skips and exclusions. Do not mask exits with pipes. Nonzero exit, zero selected tests, missing results, lost exit or unresolved infrastructure are not PASS. Preserve a command's observed exit independently from child-process cleanup; a cleanup failure is a separate obligation. Do not weaken negative controls. No live services or credentials. Ordinary browser validation is headless, isolated and noninteractive, with no headed/UI mode, existing-server reuse or automatic report opening. No visible Electron/VS Code or real desktop automation without separate authorization. The isolation here is not an OS sandbox.

### Upstream tests are not adapted locally

Review inherited and new test edits against the selected upstream (E)
under [Constitution IX](../../.specify/memory/constitution.md#ix-preservation-of-existing-test-assertions).
Preserve legitimate upstream changes. Never change setup, selection,
assertions or production behavior to make a local failure disappear.

## Qualification points

Reuse the baseline of local failures and flaky tests established once on clean upstream. Run focused checks for affected behavior on the combined change. The default is zero full runs on the old base, old fork, selected upstream and candidate. Reserve a full run for a specific unresolved risk that narrower checks cannot resolve. Never rerun just to get a pass.

If the test, failure and relevant conditions match the baseline, keep the actual outcome and continue. Reopen only changed cases. Suspect a fork regression for any new failure. When its origin is unclear, run only the disputed test on the clean selected upstream under equivalent conditions. If the same assertion fails the same way, record both failures and exits, classify it as upstream and continue. Otherwise investigate the difference and fix confirmed fork regressions. A shared timeout or exit code alone cannot establish a match. Report any gaps.

| Revision | Ordinary full runs | Evidence |
| --- | --- | --- |
| Previous upstream (U0) | 0 | Reuse the recorded Mac baseline. |
| Previous fork (F0) | 0 | Reuse applicable observations. A missing result supplies no evidence. |
| Selected upstream (E) | 0 | Compare only the disputed test when needed. Keep E clean. |
| New fork on E (C) | 0 | Run the affected checks, including relevant negative controls and build modes. |

Choose checks from the change and its consumers, including new callers.
For each affected behavior retain the command, scope, actual output, exit
and cleanup outcome for the tested tree. Verify that the delivered tree
matches it. Review the [series](contract.md#5-delivery-history), changes
and evidence together at the end, including any gaps. A focused result
needs no full-profile ZIP. Reuse earlier observations only while their
code, tooling, dependencies and conditions still apply. A cache hit
supplies no test result.

Before any exceptional full run, state the unresolved risk and why the
whole profile can answer it. A new commit, a red test or a missing ZIP
alone never triggers one. Keep evidence and the decision outside the
tree. After acceptance use E and C as the next upstream and fork pair.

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

For an [exceptional full run](#qualification-points), explicitly invoke
`python3 script/n.py --full` at the root of the clean candidate.
It tests committed HEAD in a disposable checkout with locked dependencies.
It prints progress on stderr and the evidence ZIP path on stdout.
A failed or incomplete profile returns nonzero.

The signal handler records the first signal. Child waits check it at intervals of at most 250 ms, including commands without deadlines. Cleanup and exit recording still run. The full result becomes final when the recipe checks the signal after closing the ZIP. A signal observed through that check produces HOLD and exit 1, rewriting the unpublished archive once if needed. Later signals during copying or path output leave the finalized receipt and exit together.

Validate recipe changes with the actual candidate code. Use plan preflight
on clean tracked HEAD, focused checks of changed behavior and the same
checkout, command and ZIP functions on a bounded example during preparation.
Keep unfinished checks pending and the partial receipt on HOLD.
For earlier signal and cleanup findings see [the interruption observations](history/review-fe9b7066.md).

**Inspect the receipt.** Keep the wrapper exit, stdout (one absolute ZIP path), stderr and archive digest together. Check ZIP integrity, unique safe members and hashes against actual log bytes. Compare `receipt.json` source head/tree, executing recipe SHA-256, lock, tools, exclusions and exit to the candidate. A completed collection has `NATIVE_PROFILE_RESULTS_COLLECTED` and empty pending list. Green also needs exit zero, `all_selected_commands_green` and every required command. In `commands.json` check distinct ids and logs, source, argv, absolute cwd, environment, actual child exit, test_ok, ok and empty cleanup errors. Reconcile all setup and selected commands against PLAN including any expanded selectors. A signal, timeout, missing scope or log, incomplete selection or unverified cleanup blocks PASS. Preserve interrupted archives even if unsuitable for acceptance.

Bun test lanes require a positive pass count and zero failures from consistent native summary blocks, including snapshot summaries. Each Bun test banner needs exactly one complete footer before the next banner or end of output. Missing or inconsistent summaries mark the command incomplete even when the child exits zero. A count is no assertion identity. For Cargo, guardrails, typecheck and generated lanes read the actual tools, selected targets and exits. A Cargo command can succeed with zero tests in a target. Consult the supplied lane summaries and permitted failure excerpts during review. A receipt hash alone is insufficient to diagnose a failure.

### Choosing the cost of a check

Use the narrowest native command that answers the current question. Increase
scope when a change crosses package boundaries, the fast check cannot resolve
a material uncertainty or the affected suite is required. A timeout needs
diagnosis before any repeat. Keep the original failure as evidence.

Use `--quick` for 120 seconds or `--extended` for 1,800 seconds.
Both preserve the executable and arguments without shell parsing,
automatic retries or escalation. Keep the actual scope of each result.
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

Budget by work performed. Use extended for Desktop guardrails even on a small HTTP change (previously 163–241 s), native builds, Web builds and CLI-RS machines-deep (~545 s historically). A warm cache hit does not predict a cold run. For a CLI-RS input diagnosis from `packages/cli-rs`, use `python3 ../../script/n.py --extended bun run parity:machines:deep -t 'one plugin-manager toggle|dropped ready input'` to include a deliberate negative control. Verify both selected cases ran. This leaves the other 13 cases open. Keep the complete lane intact. Reserve [timing instrumentation and isolated reversals](history/observations-5b621b4.md) for disputed behavior or cost.

### Focused Cargo checks

Direct `cargo check`, `test`, `build`, `clippy`, `doc` and `fetch` calls default
to the extended budget. Pass Cargo directly from the package directory.
Each checkout keeps its own target tree. The private Cargo source cache
and local sccache serve focused, Web and full commands. Keep Cargo's
feature, target and compiler decisions intact. Do not copy a target tree
into another clone. An unexpected top-level symlink, configuration,
credential file, private bin directory or unsafe owner/mode blocks reuse.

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

### Preparing macOS once

Start on native macOS arm64 with Python 3, Git, the Apple command line
build tools, access to the project’s public dependencies and normal
process inventory and cleanup permissions. Leave 25 GiB free in addition
to working space. Do not overlap heavy builds. Plan-only `--quick` creates
no private directory. Ordinary local checks provision only their needed
tools and dependencies. A missing Web tool should never block Core.

The [recipe](../../script/n.py) follows the [specific CI jobs](../../.github/workflows/check-test.yml),
[Bun setup](../../.github/actions/setup-bun/action.yml), root `packageManager`,
[CLI build](../../packages/cli/script/build-node.ts), Rust toolchain files
and [Desktop lock](../../packages/desktop/Cargo.lock). Review the pins
and official release hashes together when requirements change.
Even on macOS, the [Desktop architecture check](../../packages/desktop/scripts/guardrails/arch-check.mjs)
needs the locked dependency graph for all platforms and features.

| Operation | Selection |
| --- | --- |
| Native shell and package scripts | GNU Bash 5+, Bun 1.4.4 |
| Locked install and non-CLI unit jobs | Node 24 (`UNIT_NODE_BIN`, private fallback 24.24.0) |
| CLI network gates, Node build and direct Node checks | Node 26.4.0 (`NODE_BIN`) |
| Cargo and generation | Rust 1.99.1 with the matching Cargo and rustfmt. Cargo builds use sccache 0.23.0. |
| Web | PowerShell 7 (private fallback 7.5.4), Rust std for `wasm32-unknown-unknown`, wasm-bindgen 0.2.129 for packaging |
| Browser | Chromium headless shell selected by locked `services/site` Playwright, Tesseract 5 and English data for OCR |

Compatible installed executables are reusable even after a mismatched
PATH entry. An explicit `*_BIN` selects only that executable. Correct it
or unset it if rejected. Private installations use verified official
archives and rustup. No system upgrade, shell profile edit or copied
credentials are needed. Check the selected paths in stderr.

### Execution environment

Use `--prepare` to provision the host, Wasm and companion dependencies
and terminal archives in advance. Reuse a private HOME for downloads.
Each command gets its own HOME, XDG directories and TMPDIR.
The recipe sets its short temporary directory's group to the caller's
effective group on macOS and uses a restricted PATH. This isolates
ordinary process state without providing a security sandbox.

The project cache lives under `~/Library/Caches/ForkSync/opencode/native`.
Bun installs locked packages separately in each checkout. In a private
HOME, `--prepare` also exposes the selected cache at
`~/.bun/install/cache` for offline generation. It leaves the
login account's Bun directory alone. Cargo reuses
downloads, sccache reuses compatible compiler output, and Playwright
selects its pinned browser. [The terminal build](../../packages/desktop/crates/terminal/build.rs)
locks and publishes Ghostty under `GHOSTTY_VT_CACHE_DIR`, separately by
revision, target and optimization. A matching `GHOSTTY_VT_LIB` bypasses
lookup on native builds. Use `WASM_GHOSTTY_VT_LIB` only for Wasm. Leave
both unset to observe reuse. Do not pass an arbitrary target or share
configuration, credentials or mutable installations.

A cold Zig package download can stop with `HttpConnectionClosing` in
`build.zig.zon`. Only the two terminal builds in `--prepare` can resume
that transfer. [`closed_ghostty_transfer`](../../script/n.py) checks for
a single such error in the complete Zig diagnostic. Keep the original
output and both setup results. The same command can run once more with
the time left and the same private target. A second error, a checksum or
compiler error, a timeout or uncertain cleanup still stops preparation.
From the root run `python3 script/n.py --self-test`.
[The terminal download test](../../script/n.py) counts invocations
and checks the last failure. For a real cold check run
`python3 script/n.py --prepare` with a new private HOME and no archive
overrides. Require both target hashes, then compare them in a fresh clone
with that HOME. Preparation does not require a full profile.

Local operators may supply private `GHOSTTY_VT_CACHE_DIR`, `BUN_CACHE_DIR`
and `PLAYWRIGHT_CACHE_DIR` outside the checkout. The recipe never reclaims
these overrides. It bounds local compiler caching and reclaims only its
own inactive data under an exclusive lease. Keep evidence elsewhere,
including any external `FORKSYNC_VALIDATION_RESULTS_DIR` copy. Confirm
the copy exists. Check reuse with two fresh clones and changed inputs,
including actual downloads, rebuilds and a failing then repaired assertion.
Never clear real user caches to simulate a cold run.

## Exclusions and reference failures

**Keep the measured outcome separate from the cause.** This local macOS
profile does not reproduce all upstream CI jobs. Never repair an
independent upstream defect in the fork. Fix defects introduced by the
fork and keep their regression tests.

During one-time preparation, record reproducible local failures and
intermittent failures separately on clean upstream. Keep the test identity,
symptom, command, environment and applicability in the project guide.
Carry confirmed new matches forward with the fork. Keep raw logs private.
A match explains a failure. It does not create a new skip.

| Observation | Decision |
| --- | --- |
| An approved exclusion applies to this exact test and environment | Record NOT_RUN and its reason. It supplies no passing evidence. |
| A known red or flaky test matches its recorded failure under equivalent conditions | Keep its actual outcome. Continue without repeating the comparison. Recheck only if the relevant premises change. |
| The unchanged test fails the same way on clean upstream and on the candidate | Retain FAIL and both exits. Classify the matched failure as upstream. It does not by itself block delivery. |
| An intermittent failure has no matching evidence, or the observer stops before the assertion | Record what failed. Use a focused control to resolve the missing evidence. Do not infer a product regression from a timeout. |
| Upstream passes or fails differently | Investigate the candidate, including intermittent behavior. Fix confirmed fork regressions. |
| No equivalent upstream check exists | Use a focused fork control. Keep missing required evidence on HOLD. |

Use existing evidence first. Otherwise repeat **only the disputed check**
on the clean upstream revision (E) with the same selection, fixtures,
dependencies, filesystem, macOS and tools as the candidate (C).
If E lacks the recipe, use the approved external copy from the corresponding
package directory with prepared inputs. Leave E unchanged. A setup failure
does not establish that the test failed on E.
Keep one private row per disputed test. Record both SHAs, path, blob,
full title, command, environment, actual exits, failure, evidence and
decision. A shared suite name or timeout is insufficient. A changed
input or contrary result reopens the comparison.

Finish the other affected checks. Include every failure in the final
independent review, even when the only evidence is focused command output.
Accept only if all failures are accounted for under the project policy,
required behavior has direct evidence and cleanup is complete. Keep the
original output and any red receipt. The decision applies only to this
candidate. A fork-only observer cannot claim an upstream exception merely because upstream
has changed. Missing required evidence still means HOLD.

[`script/n.py`](../../script/n.py) owns the inventory. `EXCLUSIONS` lists
out-of-scope work. `BASELINE_EXCLUSIONS` and `OPEN_FILE_SETUP_ISSUE`
identify specific historical failures and temporary quarantine.
For full runs inspect `receipt.json` for `baseline_exclusions`, `known_flaky_exclusions`
and `invalidated_exclusions`. For a browser exclusion compare the exact
`lane`, `project`, `file`, `titles`, `path`, `blob` and `reason`. An invalidated
entry grants no skip. [The old browser cases](history/validation-2026-12.md)
are inactive on this base. The Playwright list filter does not apply to
the five current Web commands of kind `browser`. In ordinary updates
select the affected checks. Focused runs keep native selection and exits.
Compare the output with the baseline even when the recipe applies no filter.
Never introduce or broaden a skip during migration.

## Maintenance of the recipe

Keep [Seams](seams.md), [Keepers](keepers.md) and the recipe aligned
when an implementation moves. Preserve setup fixes and coverage.
Check `PLAN`, `REVIEWED_SCRIPTS`, new test scripts and the GUI inventory
with `--quick` on committed HEAD. Inspect changed commands and actual
execution before accepting an updated recipe. Changes that reduce
required coverage need explicit approval.

## Fixture assumptions worth preserving

- Run the real CLI TLS bootstrap before any trusted transform or CLI entry. Recovery deliberately drops unapproved startup options, including `--config`. Preserve hostile-preload controls and verify the actual served entry point.
- For a CA badge, establish which navigation branch mounted, the exact displayed server, visibility and whether anything persisted (K-TLS-04). Wait for independent terminal capability requests to settle before measuring polling.
- Exercise historical malformed compaction rows separately from rejecting a new invalid publication. Recorded HTTP fixtures retain the physical sender and request-local generation claim, replacing only the final fetch. Preserve attempt span uniqueness, ancestry under the stream, attributes and completion.
- macOS system Bash 3.2 caused shell failures. Keep the reviewed Bash, real process tools and canonical paths (`/var` may resolve to `/private/var`). Check the fixture working directory before attributing a startup failure to the product.

Earlier measurements and corrections are [archived by source](history/validation-2026-12.md). Revisit a record when its premise matters to the current change.
