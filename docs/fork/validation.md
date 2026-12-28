# Fork validation

Start with the [product priorities](contract.md#product-priorities). Match the changed behavior to its [runtime path](seams.md) and [decisive assertion](keepers.md). For execution costs and prerequisites see [the native profile](#executable-native-profile).

## Running tests

Use [`script/n.py`](../../script/n.py) for every local test, including one file.
It supplies the project environment on macOS. Check the [current prerequisites](#execution-environment)
and [remaining setup work](#preparing-macos-once) before using the local examples.

**In ForkSync** leave the preparation skill out. Use only the exact
[approved foreground commands](#focused-approvals-for-forksync-scala) supplied
for this invocation. The controller runs the full profile. These examples
grant no permissions.

| Mode | Example from the repository root | What it establishes |
|---|---|---|
| Quick | `python3 script/n.py --quick` | Checks reviewed script definitions and inventory on clean tracked HEAD. No tests run. |
| Quick, targeted | `(cd packages/core && python3 ../../script/n.py --quick bun run test test/session-step.test.ts)` | Focused check in the current package, 120 s command limit. |
| Extended | `(cd packages/core && python3 ../../script/n.py --extended bun run test)` | Explicitly selected expensive command, 1,800 s limit. |
| Full | `python3 script/n.py` or `python3 script/n.py --full` | Complete reviewed profile of committed HEAD and its evidence ZIP. |

See [timeouts and exits](#choosing-the-cost-of-a-check), [native admission](#native-managed-service)
and [served Web](#served-web). The last two have separate checks.

## What a result establishes

| Question | Useful evidence | What remains open |
| --- | --- | --- |
| Is TLS policy enforced? | Observe the effective mode and the first protected action, including during refusal, startup and registration change (K-TLS). | A badge, successful connection or TypeScript client check cannot establish Rust managed admission. Packaged Desktop F04 still needs release evidence. |
| Does Web expose the behavior? | Follow an actual browser action through the mounted branch to its observable result, such as the persisted fallback or an attempt's displayed rate (K-MP, K-TEL). | Touch coverage leaves ordinary pointer and keyboard paths open. An isolated function cannot establish UI wiring. |
| Did the check cover this target? | Inspect the actual command, selected targets, assertions and exit. | Native examples, an unrelated target or an old browser suite cannot establish current Web behavior. |

[The recipe](../../script/n.py) selects Desktop guardrails and a Cargo check with `--examples`. Verify which targets Cargo selected. The plan does not exercise the Web UI. [The Desktop workspace](../../packages/desktop/AGENTS.md) documents `pwsh scripts/web.ps1 -Check` from `packages/desktop` for the Web build and clock check. A successful build alone says nothing about a user action. Respect the workspace's restriction on automated tests there.

Choose evidence that can distinguish the expected behavior from the failure. Reuse it when the relevant assumptions hold. If a required path remains unverified, say which one. A native-only UI omission within [the approved scope](contract.md#product-priorities) requires only a brief description of the gap. It does not justify skipping a required check.

## Focused approvals for ForkSync Scala

The six required committed files are regular files at `.specify/memory/constitution.md`, `docs/fork/{contract,keepers,seams,validation}.md` and `script/n.py`. In each invocation follow `node_modules/.forksync-inputs/batch-state.json`. The protected copies use their original basenames. Read `history.json`, `changes.patch` and the indexed changes when supplied. Repository links resolve in the checkout. The root AGENTS file was deliberately deleted. Respect package instructions and the private changelog decision in the contract.

IMPLEMENT may maintain tracked Keepers, Seams and the candidate recipe. Record transferable knowledge in the two knowledge paths. Leave Git, dependencies, frozen inputs, root instructions, Constitution, Contract and this guide to their owners. Propose governance changes separately. ACCEPT reviews independently without editing. Neither role starts a full run. During either role use only the foreground operations actually approved for that invocation. A clarification is no shell grant.

**Smallest useful TLS investigation.** Prepare locked dependencies from the repository root in an isolated checkout before the controlled turn (`python3 script/n.py --extended bun install --frozen-lockfile`). Check for blocked postinstalls and changed locks. The full run installs in its own checkout. It cannot supply the working installation. Leave the protected input directory alone. **Current limitation.** Missing or stale dependencies need operator provisioning outside the active invocation.

Set these public values for the approval, adapting absolute executable paths to the host. This example uses the standard Apple Silicon Homebrew tools and an existing Node installation. Use a real absolute checkout, workdir, interpreter and a PATH free of spaces and shell syntax. Scala resolves and binds tool identities outside the checkout. Its private HOME can hide the operator’s Node cache. Tool and recipe selections must be supplied for the new approval. An explicit empty direct list clears earlier direct permissions.

```sh
export FORKSYNC_FOCUSED_COMMANDS='[]'
export FORKSYNC_TOOL_PATHS="{\"BASH_BIN\":\"/opt/homebrew/opt/bash/bin/bash\",\"BUN_BIN\":\"/opt/homebrew/bin/bun\",\"NODE_BIN\":\"$HOME/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-arm64/bin/node\"}"
export FORKSYNC_RECIPE_CHECKS='[{"workdir":"packages/cli","argv":["--quick","bun","run","test","test/tls-ca-mode.test.ts","test/tls-ca-mode.integration.test.ts","test/tls-ca-mode.network-gates.test.ts"]}]'
```

For broader work select the relevant objects below. Each grants one foreground command. Bare `--quick` requires clean tracked HEAD and checks the plan without running tests. With a command it allows 120 seconds. Use the approved shell wait with background mode off and allow time for cleanup. `--extended` allows 30 minutes and can outlast that wait. A shell ID or a timeout leaves the result unresolved.

```json
[
  {"workdir":".","argv":["--quick"]},
  {"workdir":"packages/cli","argv":["--quick","bun","run","test","test/tls-ca-mode.test.ts","test/tls-ca-mode.integration.test.ts","test/tls-ca-mode.network-gates.test.ts"]},
  {"workdir":"packages/cli","argv":["--quick","bun","run","test","test/server-connection.test.ts","test/service-lifecycle.test.ts"]},
  {"workdir":"packages/client","argv":["--quick","bun","run","test","test/service-decision.test.ts","test/service-reconnect.test.ts","test/solid-pty.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/config/fallback-runtime-intent.test.ts","test/session-generation-admission.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/config/config.test.ts","test/effect/app-node-builder.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/session-runner.test.ts","test/session-step.test.ts","test/session-runner-tool-events.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/session-model-request-hooks.test.ts","test/session-model-transport-live.test.ts"]},
  {"workdir":"packages/ai","argv":["--quick","bun","run","test","test/http-timeout.test.ts","test/executor.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/session-telemetry.test.ts"]},
  {"workdir":"packages/core","argv":["--quick","bun","run","test","test/agent.test.ts","test/config/agent.test.ts","test/plugin/plan.test.ts","test/machine-path.test.ts"]}
]
```

For ordinary local work, use the same argv after `python3 ../../script/n.py` from the specified package, or `python3 script/n.py` at root. For example, from `packages/core` run `python3 ../../script/n.py --quick bun run test test/session-telemetry.test.ts`. File arguments are native Bun filters. The recipe rejects missing explicit `test/…test.ts` paths, but a real path alone does not establish test identity or exact selection. Inspect the package script, enabled tests, file counts and actual controls.

| Question | Useful selection above | Other focused files under that package’s `test/` |
| --- | --- | --- |
| Is the effective policy enforced? | CLI TLS bootstrap, private HTTPS (native and AI SDK), WSS continuation and npm installation/update, both Bun and Node. Compare system trust with bundled refusal. | Core `client-certificate-dispatch.test.ts`, SDK `tls-ca-attestation.test.ts`. Distinguish client certificates from server trust. |
| Is the service admissible? | CLI discovery/lifecycle plus client decision, reconnect and PTY. Count effects on refusal and after recovery. | Native acquisition, body deadlines and release packaging need separate observations below. |
| Which selection reaches the wire? | Core fallback intent and admission, runner, actual send vetoes and replacement transport. | Core `config/config.test.ts` and `effect/app-node-builder.test.ts` separate persistence and cross-location refresh. |
| Can work safely continue? | Runner, Step and tool events distinguish canceled, retryable, executed and durably published outcomes. AI HTTP timeout and executor distinguish progress from silence and cancellation. | Core `session-compaction-publication.test.ts` and `session-projector.test.ts` distinguish ended, published and malformed history. |
| Which rate is shown? | Core telemetry and Step distinguish discarded timing and replacement completion. | AI `mlx-telemetry.test.ts` and `splash-telemetry.test.ts` exercise adapters. The browser verifies presentation. |
| Did approval gate the write? | Core agent defaults, configuration, Plan and machine paths. Inspect pending, denied, saved and sibling effects. | Also follow local file access, write and edit tools. Machine fixtures alone cannot prove local filesystem enforcement. |

**Inside a turn** copy the complete supplied command verbatim from the approved list, launched at checkout root. The `/usr/bin/env -i -C` form embeds the package directory, public environment, interpreter and frozen original `n.py`. It checks working sources even if IMPLEMENT changed the tracked recipe. Its plan check cannot validate edits to the recipe code. At readiness inspect the shaped candidate and its protected recipe separately. Only the controller validates the complete profile using that candidate recipe.

The current recipe grammar admits `--quick`, or `--quick` / `--extended` followed by `node --version`, `bun --version`, `bun run test`, `bun run typecheck` or `cargo test`. Test paths and Cargo filters must be literal relative words without flags, hidden components or `node_modules`. Direct grants cover literal root grep and relative `python3` scripts other than `n.py`. Installation, generated checks, hooks, raw Rust linking, locked builds, `node …mjs`, shell pipelines and arbitrary environment prefixes below are **operator operations** unless the controller explicitly supports them. Do not tunnel these through test scripts. If required evidence cannot be produced or admitted, report the exact missing operation and scope.

**Evidence for a runtime finding.** Inspect the producer before selecting complete distinctive output lines and exact operations, including the negative case. For instance, the CLI network gate emits `C2 node system private WSS upgrades=1 messages=2` and `C2 node bundled private WSS refused upgrades=0 messages=0` after checking actual traffic. Match them to that command or the actual covering profile lane. They establish neither HTTPS nor service admission. A file read, aggregate count or matching line from another operation proves nothing. Read shell exit and the child diagnostic separately. The focused record alone does not attest child exit or command-time source.

Use the supplied resolution bases. An editing turn can inform repairs. For closure use the unchanged shaped candidate, a qualifying check in this review (`current`), a listed earlier `W` operation or a verified `lane:<id>`. At readiness `scheduled` can defer evidence to a specified lane. Resolve it at final review. When operations or observations are missing, use the evidence-only handoff. Preserve contrary evidence and report unavailable checks. For history ownership use the ordered reference series in state and the actual parent diffs. Assign ambiguous new paths or mixed hunks according to the supplied ownership format. Split connected replacements by responsibility, including their removed lines. See the [five responsibilities](contract.md#5-delivery-history).

## Evidence after a runtime change

Use the earlier case to recover the observable distinction. Check which artifact ran. An unchanged test in a surviving runtime says little about a parallel sender. The current [CLI fixtures](../../packages/cli/test/fixture/) restore selected checks directly from the maintained tree. They do not cover the whole historical matrix. When a boundary changes, exercise the applicable additional [archived controls](#script-inventory-and-archived-observers) or demonstrate equivalent behavior on the current owner. Leave missing evidence open.

### Native managed service

Use [S2](seams.md#s2-tls-ca-and-managed-service) and K-TLS-02/03. Keep observers outside Desktop. Use a disposable project, HOME and XDG roots. Never address the installed service. On macOS use the same Rust toolchain for Cargo and rustc, locked dependencies and the default debug target. Rebuild on the exact candidate. Cargo can replace the top-level kit library with a different feature set. Run applicable guardrails and the application build first, then build the kit and link immediately. Keep these steps sequential.

From `packages/desktop` run each command separately. The direct Cargo commands use the [focused cache](#focused-cargo-checks). For a prepared offline build, insert `env CARGO_HOME="$cargo_home" GHOSTTY_VT_CACHE_DIR="$ghostty_cache"` immediately before Cargo with absolute private paths. A matching native `GHOSTTY_VT_LIB` archive from [the terminal build](../../packages/desktop/crates/terminal/build.rs) also works for the native target only.

```sh
python3 ../../script/n.py --extended cargo build --locked -p opencode-desktop
python3 ../../script/n.py --extended cargo build --locked -p opencode-kit -p opencode-servers -p rune-core
```

Link [native-admission.rs](../../packages/cli/test/fixture/tls-ca-mode/native-admission.rs) from `packages/desktop` in Bash 5. Include Cargo’s nested build output directories for transitive native dependencies. Check the link exit before running the binary. Stale build products cannot establish source identity.

```bash
paths=()
for dir in target/debug/build/*/*/out; do
  if [[ -d "$dir" ]]; then paths+=("-Ldependency=$dir"); fi
done
rustc --edition 2024 "${paths[@]}" ../cli/test/fixture/tls-ca-mode/native-admission.rs \
  -L dependency=target/debug/deps --extern opencode_kit=target/debug/libopencode_kit.rlib \
  --extern opencode_servers=target/debug/libopencode_servers.rlib --extern rune=target/debug/librune_core.rlib \
  -o target/debug/native-admission
```

Run the following separately in `packages/desktop`. The first exercises the linked `probe_builtin` with its parent deadline and exercises HTTP grant retirement. The second runs the [headless observer](../../packages/cli/test/fixture/tls-ca-mode/native-service.mjs) against the actual read-only `--live --tree` application. Both use ephemeral authenticated loopback endpoints.

```sh
python3 ../../script/n.py --quick target/debug/native-admission
python3 ../../script/n.py --quick node ../cli/test/fixture/tls-ca-mode/native-service.mjs
```

Require the tree and authenticated project and session reads for matching bundled trust. Require probes and zero protected requests for opposite, absent or unknown mode, PID/version mismatch and repeated credential rotation. One rotation followed by stable registration permits later reads only with the new credentials. Record credential indices and time without secrets. Process totals vary across acquisitions. They cannot establish single-probe counts. The separate kit cases hold a response across retirement, exercise queued and new calls on A and require B to succeed at the same address with identical or rotated credentials.

#### Stable single-probe controls

- `kit silent recovered requests=2` follows a withheld first response, a real managed deadline, exactly two authenticated requests and a healthy reply with matching PID, version and bundled mode.
- `kit stall refused requests=1 spare=unused` follows successful headers and three bytes of a promised body held across the read deadline. Require `Unreachable`, one request and an unused good second reply. A closed socket (`cut`) also needs refusal but can mask a missing stall guard.

Only cite lines actually produced by a successful command. Keep diagnostics and exit together. In an isolated reversal, removing only the managed incomplete-body arm in `opencode-kit/src/client/http/native.rs` allows a retry to consume the spare and report Healthy. Expect nonzero and no stall line. Recheck that distinction when this body reader, its admission condition or retry path moves. See [the controls and limits](history/observations-5b621b4.md) for masked failures. Direct grant checks and the read-only process leave window polling, stop/spawn/handoff, SSE, upgrades and PTY frames open. [Packaged F04](contract.md#original-acceptance-and-open-release-gate) remains separate.

### Served Web

Use locked workspace dependencies, the maintained Node and Bun, PowerShell, the Rust `wasm32-unknown-unknown` target and wasm-bindgen-cli matching Cargo.lock. Check [the build script](../../packages/desktop/scripts/web.ps1). From `packages/desktop` check and build without a development server.

```sh
python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Check
python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Dev -NoServe
```

Focused commands have fresh homes and a restricted PATH. For tools outside it insert e.g. `env PATH="$tools:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" CARGO_HOME="$cargo_home" GHOSTTY_VT_CACHE_DIR="$ghostty_cache"` after `--extended` with private, prepared absolute paths. Provide a private `RUSTUP_HOME` when using rustup. A native Ghostty library cannot satisfy the Wasm link. Keep native and Web artifacts separate.

Use the locked `services/site` playwright-core. Outside controlled verification, provision matching headless Chromium from the root with `python3 script/n.py --extended node services/site/node_modules/playwright-core/cli.js install chromium --only-shell` or populate the matching revision in `~/Library/Caches/ForkSync/opencode/playwright` without overwriting existing files. Telemetry additionally needs Tesseract 5 and English data on the focused PATH.

Run either command below from the repository root. The [telemetry observation](../../packages/cli/test/fixture/telemetry.mjs) includes the [model interaction](../../packages/cli/test/fixture/served-web.mjs). Both launch the source CLI through the TLS bootstrap, with a temporary authenticated project, a synthetic OpenAI-compatible provider and two fresh Chromium contexts. The browser blocks off-origin requests, service workers and HTTP caching. Check the index, boot and glue digests, the observed Wasm transfer and decoded length, and a fresh digest of that URL against `target/web`.

```sh
python3 script/n.py --quick node packages/cli/test/fixture/served-web.mjs
python3 script/n.py --quick node packages/cli/test/fixture/telemetry.mjs
```

- In English, select fallback Gamma by keyboard and primary Beta by mouse. Require the exact PATCH, 204, config readback and disk. Expect Beta on the foreground wire, scripted rejection, then Gamma and a rendered response. A fresh narrow touch context must load Gamma and select fallback Beta and primary Gamma. The touch action establishes UI and fallback persistence. Only the first context sends a prompt.
- With telemetry, hold progress at 30%, pace content, require one estimated live rate, finish with 1234.5 and require removal. Hover the painted duration near Copy and read the grouped English terminal rate. A missing duration or unreadable OCR fails the check. Estimate, duration and timestamps vary. This does not qualify every locale, reconnect, title interleaving, real MLX or ambiguous delivery.
- Keep additional exchange, variant, failure, RTL and reconnect cases below when applicable. Browser and renderer success says nothing about packaged admission.

## Script inventory and archived observers

`script/n.py` remains the sole fork-maintained script under `script/`. The maintained external fixtures above live with the CLI tests. [History](history/) and the specifications retain original commands at their recorded revisions. The older broader observers and synthetic recipe/output fixtures live in a separate immutable archive. An ancestry-only checkout can lack it.

### Archive durability and availability prerequisite

The archival policy calls for the operator to retain and publish the dedicated tag `archive/fork-observers-d5a5880a` at `d5a5880a76126c140a9ece1b9f8f295eb45b842b`. Publishing or acquiring it requires separate authorization outside verification. Never move it. Check the exact commit, tree and blobs offline. If unavailable, record ARCHIVE MISSING and the particular unverified controls. Do not fetch it during verification or count historical output as a current result.

### Staging, execution and ownership rules

Use an isolated disposable checkout. Run preparation, each direct observation and cleanup as separate sequential foreground operations. Select one role in the root Bash 5 preparation below. Use the same role for cleanup. The three-level location is significant for CLI imports. Never run cleanup concurrently with an observation. Neither preparation nor cleanup supplies a behavioral result.

```bash
set -euo pipefail
export GIT_NO_LAZY_FETCH=1
role=native-admission # or served-web
commit=d5a5880a76126c140a9ece1b9f8f295eb45b842b
case "$role" in
  native-admission) tree=b72f362af33807d071d1eee10b0b28a2188c8928; files=(run.sh main.rs observe.py) ;;
  served-web) tree=040c1e4f9fd177fa284a4286322ef1a6a078d3a6; files=(observe.mjs cli.mjs models.mjs telemetry.mjs reconnect.mjs) ;;
  *) exit 1 ;;
esac
git cat-file -e "$commit^{commit}" || { echo "ARCHIVE MISSING" >&2; exit 1; }
[[ "$(git rev-parse "$commit:script/observations/$role")" == "$tree" ]]
root=.cache/fork-observations
leaf=$root/$role
receipt=$root/.$role.receipt
for parent in .cache "$root"; do
  [[ ! -L "$parent" && ( ! -e "$parent" || -d "$parent" ) ]]
done
mkdir -p "$root"
[[ ! -L "$receipt" && ! -e "$receipt" && ! -L "$leaf" && ! -e "$leaf" ]]
token=$(uuidgen)
mkdir "$leaf"
marker=$leaf/.fork-observation-owner
set -C
printf '%s\n' "$token" > "$marker"
printf '%s\n' "$token" "$(stat -f '%d:%i' "$leaf")" "$(git rev-parse HEAD)" > "$receipt"
cleanup_partial() {
  result=$?
  trap - EXIT INT TERM
  if [[ ! -L "$leaf" && -d "$leaf" && -f "$receipt" && ! -L "$receipt" && -f "$marker" && ! -L "$marker" &&
        "$(cat "$marker")" == "$token" && "$(sed -n 1p "$receipt")" == "$token" &&
        "$(stat -f '%d:%i' "$leaf")" == "$(sed -n 2p "$receipt")" ]]; then
    for name in "${files[@]}"; do
      if [[ -f "$leaf/$name" && ! -L "$leaf/$name" ]]; then unlink "$leaf/$name"; fi
    done
    unlink "$marker"
    rmdir "$leaf" && unlink "$receipt"
  else
    echo "UNRESOLVED CLEANUP" >&2
  fi
  exit "$result"
}
trap cleanup_partial EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for name in "${files[@]}"; do
  blob=$(git rev-parse "$tree:$name")
  git cat-file blob "$blob" > "$leaf/$name"
  [[ "$(git hash-object "$leaf/$name")" == "$blob" ]]
done
trap - EXIT INT TERM
```

**Archived native observations** run after the same application and kit builds above from `packages/desktop`. Use both groups when admission, attestation, native HTTP, authority lifetime or the active build path changes. For diagnosis append `--only silent` or `--only stall` to the first command. Check feature unification and transitive link paths if the archived launcher no longer links.

```sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh --only desktop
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
python3 script/n.py --quick node .cache/fork-observations/served-web/observe.mjs identity
python3 script/n.py --extended node .cache/fork-observations/served-web/observe.mjs models
python3 script/n.py --extended node .cache/fork-observations/served-web/observe.mjs telemetry
python3 script/n.py --extended node .cache/fork-observations/served-web/reconnect.mjs
```

- Run `models` (~24 s) for changes to model ownership, picker input, catalog, persistence or localization. Check the mounted primary and fallback, keyboard, mouse, narrow touch, hidden and unavailable opposites, two variants, exchanges, reload, inherited fallback, explicit None, reselection, Arabic RTL and inactive collision. Compare ordered PATCH bodies, 204 responses, config readback and disk. Hold Beta, select Gamma and fail each in turn. Only a current failure should surface a notice and reconcile to Beta. A superseded failure must allow Gamma to persist quietly.
- Run `telemetry` (~21 s) for changes to provider timing, retry, attribution, stream delivery or presentation. Require a failed primary and retry, separate title, progress, paced output, one estimated live rate, removal, completed duration and distinct localized terminal hover. Reject private options on the provider wire. Rune hides the painted footer from accessibility, so read its pixels relative to the accessible Copy control and hover the recognized duration. OCR failure is inconclusive evidence and fails the command. No golden images.
- Run both after shared Web entry, CLI serving, bootstrap, renderer or build changes. Revisit the scenarios when inputs or the active execution path move. Paid presets, all compensation classes, reconnect, simultaneous servers, actual MLX and packaged F04 require separate evidence. See [observed outcomes](history/observations-5b621b4.md) and [earlier evidence](history/maintenance-9b31ad.md), including the [v2.6.4 follow-up](history/follow-up-v264.md).

**Owned cleanup** runs separately from the repository root even after an unsuccessful observation. On an ownership, inode, entry or type mismatch stop and report unresolved cleanup. Preserve unknown files.

```bash
set -euo pipefail
role=native-admission # or served-web, as prepared
case "$role" in
  native-admission) files=(run.sh main.rs observe.py) ;;
  served-web) files=(observe.mjs cli.mjs models.mjs telemetry.mjs reconnect.mjs) ;;
  *) exit 1 ;;
esac
root=.cache/fork-observations
leaf=$root/$role
receipt=$root/.$role.receipt
marker=.fork-observation-owner
[[ ! -L .cache && ! -L "$root" && ! -L "$leaf" && -d "$leaf" && -f "$receipt" && ! -L "$receipt" ]]
[[ "$(stat -f '%d:%i' "$leaf")" == "$(sed -n 2p "$receipt")" ]]
shopt -s dotglob nullglob
entries=("$leaf"/*)
[[ ${#entries[@]} == $((1 + ${#files[@]})) ]]
for name in "${files[@]}" "$marker"; do [[ -f "$leaf/$name" && ! -L "$leaf/$name" ]]; done
token=$(sed -n 1p "$receipt")
[[ -n "$token" && "$(cat "$leaf/$marker")" == "$token" ]]
for name in "${files[@]}" "$marker"; do unlink "$leaf/$name"; done
rmdir "$leaf"
unlink "$receipt"
```

## Static and generated checks

Use locked workspace dependencies. The selected profile runs `packages-ai-typecheck` from `packages/ai` as an exit-based static command. It must finish both Bun checks (source and type assertions) and `script/promise-surface.ts`. A failure can short-circuit the chain. Diagnose the scanner independently if needed, then repeat the intact command. AI runtime tests separately require a positive count. Keep both generated checks even across clean merges.

```sh
set -e
(cd packages/ai && python3 ../../script/n.py --quick bun run typecheck)
(cd packages/ai && python3 ../../script/n.py --extended bun run test)
(cd packages/client && python3 ../../script/n.py --quick bun run check:generated)
(cd packages/protocol && python3 ../../script/n.py --quick bun run check:generated)
python3 script/n.py --quick bun run lint:changed HEAD
python3 script/n.py --extended sh .husky/pre-push
```

The hook verifies Bun, runs `bun run lint:changed --committed` and `bun run check` (repository lint and typecheck). The HEAD comparison includes working and untracked files. Both changed-file selectors filter to UI. Inspect the selected files and explicitly run Oxlint on changed TypeScript elsewhere. The profile does not replace these checks.

On the clean operator commit, verify the intended upstream ancestry, HEAD, tree and empty status. Run `python3 script/n.py --quick` and repeat the hook. The authorized full invocation is `python3 script/n.py`. During directed maintenance leave it to the controller after readiness. Verify exact source, frozen recipe, environment, setup, every selected lane, counts where applicable, exits, cleanup and exclusions in the new ZIP. Reuse no prior ACCEPT for a different tree.

## Execution and evidence policy

Use package-native scripts from their declared package directory. Core `bun run test` calls `script/test.ts` and accepts focused file arguments. Use the actual package scripts, CI and affected cross-package behavior to determine coverage. Green counts or byte-identical tests alone cannot establish preservation.

For source qualification use an isolated checkout of the exact source tree, locked dependencies and pinned runtimes, short isolated HOME/TMPDIR/XDG directories and an allowlisted environment. Preserve actual argv, cwd, versions, lock hash, source tree, exit, executed tests, failures, skips and exclusions. Do not mask exits with pipes. Nonzero exit, zero selected tests, missing results, lost exit or unresolved infrastructure are not PASS. Preserve a command's observed exit independently from child-process cleanup; a cleanup failure is a separate obligation. Do not weaken negative controls. No live services or credentials. Ordinary browser validation is headless, isolated and noninteractive, with no headed/UI mode, existing-server reuse or automatic report opening. No visible Electron/VS Code or real desktop automation without separate authorization. The isolation here is not an OS sandbox.

### Upstream tests are not adapted locally

Compare every test diff against the selected upstream endpoint E, including inherited edits in the starting series, not only new changes. Never adapt an upstream test — setup, preconditions, fixtures, assertions, or selection — for macOS or another OS, a filesystem, toolchain, CI, local setup, or flakiness, and never obtain green with skips, failure-erasing retries, weaker equivalents, production workarounds, new exclusions or quarantine, or recipe changes (Constitution Principle IX). Keep legitimate upstream changes at E. Change a test only for a specific approved fork behavior, or a revert, that requires the difference, after reviewing positive and negative coverage and preserving unaffected assertions.

## Qualification points

- Reuse the exact accepted predecessor receipt and assessment when applicable. Otherwise follow the approved F0 measurement decision. Deferred means unknown. No routine full profile on the old fork or either upstream is needed to start engineering. Earlier measurements remain [historical](history/validation-2026-12.md).
- During engineering check changed owners, dependents, generated outputs and affected controls. Changed assertions, fixtures, tools, inputs and runtime branches invalidate the corresponding evidence.
- At readiness independently review all five parent diffs and the candidate recipe. Readiness PASS authorizes controller validation only. Scala refuses an unchanged failed tree even if a generic review instruction mentions a retry. Preserve the receipt. Diagnose the failure and report unresolved circumstances instead of manufacturing a tree change.
- Run the complete selected profile on the exact ready candidate. A green run still requires independent final ACCEPT. For a failure follow [the comparison rules](#exclusions-and-reference-failures). Separate release gates still apply.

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

The signal handler records the first signal. Child waits check it at intervals of at most 250 ms, including commands without deadlines. Cleanup and exit recording still run. The full result becomes final when the recipe checks the signal after closing the ZIP. A signal observed through that check produces HOLD and exit 1, rewriting the unpublished archive once if needed. Later signals during copying or path output leave the finalized receipt and exit together.

Validate recipe changes by executing `script/n.py` itself: `--quick` preflight on a clean committed candidate, focused runs preserving a native nonzero exit, deadline exit `124`, signal exit `128 + signal` and cleanup exit `125`, and a profile run that writes the receipt ZIP. The retired `script/test_n.py` and `script/test_native_admission_observer.py` are synthetic fixtures at the [archive commit](#archive-durability-and-availability-prerequisite). They qualify no product revision. For past findings see [the interruption and merge observations](history/review-fe9b7066.md).

**Inspect the receipt.** Keep the wrapper exit, stdout (one absolute ZIP path), stderr and archive digest together. Check ZIP integrity, unique safe members and hashes against actual log bytes. Compare `receipt.json` source head/tree, executing recipe SHA-256, lock, tools, exclusions and exit to the candidate. A completed collection has `NATIVE_PROFILE_RESULTS_COLLECTED` and empty pending list. Green also needs exit zero, `all_selected_commands_green` and every required command. In `commands.json` check distinct ids and logs, source, argv, absolute cwd, environment, actual child exit, test_ok, ok and empty cleanup errors. Reconcile all setup and selected commands against PLAN including any expanded selectors. A signal, timeout, missing scope or log, incomplete selection or unverified cleanup blocks PASS. Preserve interrupted archives even if unsuitable for acceptance.

Bun test lanes require a positive pass count and zero failures from consistent native summary blocks, including snapshot summaries. Each Bun test banner needs exactly one complete footer before the next banner or end of output. Missing or inconsistent summaries mark the command incomplete even when the child exits zero. A count is no assertion identity. For Cargo, guardrails, typecheck and generated lanes read the actual tools, selected targets and exits. A Cargo command can succeed with zero tests in a target. Consult the supplied lane summaries and permitted failure excerpts during review. A receipt hash alone is insufficient to diagnose a failure.

### Choosing the cost of a check

Use the narrowest native command that answers the current question. Increase
scope when a change crosses package boundaries, the fast check cannot resolve
a material uncertainty or the affected suite is required. A timeout needs
diagnosis before any repeat. Keep the original failure as evidence.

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

Budget by work performed. Use extended for Desktop guardrails even on a small HTTP change (previously 163–241 s), native builds, Web builds and CLI-RS machines-deep (~545 s historically). A warm cache hit does not predict a cold run. For a CLI-RS input diagnosis from `packages/cli-rs`, use `python3 ../../script/n.py --extended bun run parity:machines:deep -t 'one plugin-manager toggle|dropped ready input'` to include a deliberate negative control. Verify both selected cases ran. This leaves the other 13 cases open. Keep the complete lane intact. Reserve [timing instrumentation and isolated reversals](history/observations-5b621b4.md) for disputed behavior or cost.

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

### Preparing macOS once

**Preparation requirement.** Encode the relevant [CI jobs](../../.github/workflows/check-test.yml),
[Bun setup](../../.github/actions/setup-bun/action.yml), manifests and locks once in
`script/n.py`. Follow the specific job. The CLI Node build has its own pin.
For Web use PowerShell, the project's Rust toolchain with the Wasm target,
`wasm-bindgen` matching the Desktop lock and the Wasm Ghostty archive.
A native archive cannot serve that target. Update these choices when the
project changes them. A later engineer should be able to run the test
without choosing versions or reading CI.

On a supported Mac with empty project caches, obtain missing tools and
locked dependencies from approved sources. Supply compatible versions privately
when system tools are too old or too new. Preserve system tools, inherited
tests and genuine failures. Keep installs isolated. Reuse verified downloads
and compatible build outputs across fresh clones, including full runs.
Invalidate work affected by changes to source, locks, tools or targets.
Limit disk use and reclaim only inactive project-owned cache data.
Preserve evidence, credentials, other projects and active builds.

**Check the result once during preparation.** Try a fresh clone with an
incompatible tool on PATH, a second clone and a changed dependency.
Observe the actual tools, a failing assertion and its repair, downloads,
rebuilds and retained space. A warm cache cannot replace a test result.

**Current limitations.** The recipe can select installed tools and refuse
mismatches. Provisioning is incomplete. [Focused Cargo reuse](#focused-cargo-checks)
is tied to a checkout. The full profile and separate Web checks still need
the prerequisites below. Cold setup, reuse across clones and automatic
space recovery have yet to be demonstrated together.

### Execution environment

Before starting tools, both focused and full runs set the group of their new private directory under `/tmp` to the process's effective group. On macOS files can inherit a parent group the caller does not belong to. This step keeps the short paths and applies to all commands. It leaves the shared parent and existing files untouched. Setup errors stop the run. Plan-only `--quick` creates no private directory.

Use Python 3 on native macOS with Git, process inventory (`ps` including environments), permission to clean up owned processes and sufficient free disk for a fresh checkout, install and builds. Full and focused modes construct private tool links on a restricted PATH. Plan-only preflight skips discovery. Actual execution requires Bash >=5, Bun 1.4.4 and Node exactly `v26.4.0` (`REQUIRED_NODE_VERSION`, aligned with `packages/cli/script/build-node.ts`). Bash searches Homebrew then the recipe PATH. Bun uses that PATH. Node checks `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-<arch>/bin/node` then that PATH. An explicit `BASH_BIN`, `BUN_BIN` or `NODE_BIN` replaces its search and must pass the version check. A checkout-local Node cache cannot qualify the CLI network gates.

Direct operator runs can set `BUN_CACHE_DIR` (an existing public install cache), `PLAYWRIGHT_CACHE_DIR` and `FORKSYNC_VALIDATION_RESULTS_DIR` (additional ZIP copy, verify it exists). These are outside Scala’s public executable map. Each lane has private HOME, XDG and TMPDIR. The full run needs access to locked dependencies and Cargo sources in fresh homes. Check which Cargo and rustc are actually selected. AI-RS and Desktop pin 1.99.1 in their toolchain files. A direct Homebrew binary can ignore a rustup pin. Verify native build tools, Git dependencies and target-specific assets. Browser provision is separate when PLAN has no Playwright lane. The recipe is environment hygiene, not a sandbox.

`PLAN`, `EXCLUSIONS`, `BASELINE_EXCLUSIONS` and the separately evidence-bound known-flaky quarantine in the recipe are the maintained command inventory and scoped exclusions. Do not maintain a second command list here. Review changed entrypoints, package manifests and GUI inventory before a full run. For readiness after manifest or recipe changes, run the existing `--quick` preflight on the committed candidate. `REVIEWED_SCRIPTS` compares actual script definitions, including setup and helper commands. Package versions, dependency changes and other manifest metadata do not require refreshing command identities. Inspect any changed script definitions and adapt the reviewed inventory only after checking its coverage. The locked install, exact source and recipe identities, native results and independent acceptance remain required. Check actual selections against the frozen recipe. For example, the Rust AI test command and Desktop examples have different coverage. Old `packages/app` entries require their recorded premises. They convey no exemption to a successor Web implementation. Excluded results never count as PASS.

## Exclusions and reference failures

Preserve only previously authorized exclusions and quarantine within their recorded scope and evidence requirements. Recheck test ownership, harness, toolchain, platform and source. A comparable pass or changed premise reopens the disposition. A modified diagnostic fixture does not establish a comparable pass. Keep original tests and native invocations available. Report excluded checks as NOT_RUN. The [historical observations](history/validation-2026-12.md) explain the original consistent failures and separate `openFileLauncher` quarantine. At the maintained base the historical baseline exclusions and quarantine are inactive. No permission transfers to successor Web owners.

Never introduce, expand or repurpose an exclusion during migration. After a complete failed profile, reuse applicable comparisons. If needed, the controller or operator runs only the affected check on clean E in an isolated checkout under the approved procedure. This grants no extra model permissions. Compare the unmodified test, selection, fixtures, dependencies, platform, filesystem and toolchain. Keep both source identities, commands, actual exits and raw failures, including intermittent results. Record **reproduced on upstream** only for the same failing assertion or equivalent failure under comparable conditions. A matching lane name, timeout or intermittent result is insufficient.

Finish the remaining checks and investigate any additional fork regressions. Use the existing evidence for [operator review](contract.md#3-evidence-limits) without rerunning an unchanged profile. The current Scala CLI still requires a green receipt for promotion.

## Maintenance of the recipe

Treat this recipe and guide as maintained validation obligations, not disposable setup instructions. Preserve causal environment fixes, scope, assertions and honest results while allowing native commands and tool versions to evolve. Freeze the approved recipe and knowledge during a batch. If premises change, independently assess the replacement and its actual coverage on the exact final result before publishing the next accepted recipe. A passing old recipe does not establish that its replacement works. Changes reducing required coverage need operator approval. Do not restore obsolete flags just for textual compatibility. No separate Spec Kit feature, test DSL or validation agent is required.

## Fixture assumptions worth preserving

- Run the real CLI TLS bootstrap before any trusted transform or CLI entry. Recovery deliberately drops unapproved startup options, including `--config`. Preserve hostile-preload controls and verify the actual served entry point.
- For a CA badge, establish which navigation branch mounted, the exact displayed server, visibility and whether anything persisted (K-TLS-04). Wait for independent terminal capability requests to settle before measuring polling.
- Exercise historical malformed compaction rows separately from rejecting a new invalid publication. Recorded HTTP fixtures retain the physical sender and request-local generation claim, replacing only the final fetch. Preserve attempt span uniqueness, ancestry under the stream, attributes and completion.
- macOS system Bash 3.2 caused shell failures. Keep the reviewed Bash, real process tools and canonical paths (`/var` may resolve to `/private/var`). Check the fixture working directory before attributing a startup failure to the product.

Earlier measurements and corrections are [archived by source](history/validation-2026-12.md). Revisit a record when its premise matters to the current change.
