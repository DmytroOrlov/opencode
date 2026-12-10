# Fork validation

Start with the [product priorities](contract.md#product-priorities). Match the changed behavior to its [runtime path](seams.md) and [decisive assertion](keepers.md). In ForkSync these are `fork-contract.md`, `fork-seams.md` and `fork-keepers.md`. This guide is `validation-authority.md`.

## What a result establishes

| Question | Useful evidence | What remains open |
| --- | --- | --- |
| Is TLS policy enforced? | Observe the effective mode and the first protected action, including during refusal, startup and registration change (K-TLS). | A badge, successful connection or TypeScript client check cannot establish Rust managed admission. Packaged Desktop F04 still needs release evidence. |
| Does Web expose the behavior? | Follow an actual browser action through the mounted branch to its observable result, such as the persisted fallback or an attempt's displayed rate (K-MP, K-TEL). | Touch coverage leaves ordinary pointer and keyboard paths open. An isolated function cannot establish UI wiring. |
| Did the check cover this target? | Inspect the actual command, selected targets, assertions and exit. | Native examples, an unrelated target or an old browser suite cannot establish current Web behavior. |

[The recipe](../../script/n.py) selects Desktop guardrails and a Cargo check with `--examples`. Verify which targets Cargo selected. The plan does not exercise the Web UI. [The Desktop workspace](../../packages/desktop/AGENTS.md) documents `pwsh scripts/web.ps1 -Check` from `packages/desktop` for the Web build and clock check. A successful build alone says nothing about a user action. Respect the workspace's restriction on automated tests there.

Choose evidence that can distinguish the expected behavior from the failure. Reuse it when the relevant assumptions hold. If a required path remains unverified, say which one. A native-only UI omission within [the approved scope](contract.md#product-priorities) requires only a brief description of the gap. It does not justify skipping a required check.

## Script inventory and archived observers

`script/n.py` is the only fork-maintained script under `script/`. All other tracked entries under `script/` are upstream scripts preserved unchanged. Experimental observers and observer/recipe self-tests are not maintained in the checkout, in any other directory of this repository, or inside `n.py`.

Archived observers run in three strictly separated steps: **temporary preparation**, **direct `n.py` execution** of one literal command, and **owned cleanup**. Each step is a separate foreground operation with its stated working directory, run **strictly sequentially** — never run cleanup or preparation concurrently with an execution (concurrent cleanup removes the staged script and makes the execution fail with exit `127`, which is harness misuse, not observer evidence). Preparation and cleanup never establish behavioral success; only the individual `n.py` execution command's own exit and output count.

All archived observers come from one immutable commit and fixed Git tree identities (never branch names and never unverified tag names):

- Archive commit: `d5a5880a76126c140a9ece1b9f8f295eb45b842b` (`chore(validation): record served Web reconnect observation`).
- `script/observations/native-admission` tree: `b72f362af33807d071d1eee10b0b28a2188c8928` (`run.sh`, `main.rs`, `observe.py`; K-TLS-01/02/03).
- `script/observations/served-web` tree: `040c1e4f9fd177fa284a4286322ef1a6a078d3a6` (`observe.mjs`, `cli.mjs`, `models.mjs`, `telemetry.mjs`, `reconnect.mjs`; K-MP, K-TEL, clauses 42–52, reconnect).
- `script/test_native_admission_observer.py` (synthetic output-format fixture, never product evidence) and `script/test_n.py` (recipe fixture, never product qualification) survive in the same commit; `test_n.py` was introduced in `3278477fe90529e05df8de55e2619b71ad0a5dbc`, native admission in `e15cf1c94955ef685288f41f84d2b1ed713b7ae4`, and `served-web` in `1209e2be80f687b076020b7affd2773c5af17bed` and `07302d02b6e302a241b542e2010d900b2b4692fa`. Neither test fixture is needed for product qualification.

### Archive durability and availability prerequisite

Maintained branch history can be reconstructed, so commit `d5a5880a76126c140a9ece1b9f8f295eb45b842b` is not assumed to remain an ancestor of `dev`. The operator must retain and publish a dedicated archival tag pointing to this exact commit (proposed tag: **`archive/fork-observers-d5a5880a`**). Creating or pushing a tag requires operator authorization and is never part of controlled verification:

```sh
git tag -a archive/fork-observers-d5a5880a d5a5880a76126c140a9ece1b9f8f295eb45b842b -m "Archived fork observation scripts and fixtures from d5a5880a76126c140a9ece1b9f8f295eb45b842b"
git push origin refs/tags/archive/fork-observers-d5a5880a:refs/tags/archive/fork-observers-d5a5880a
```

Never move or force-update the tag. Non-forcing `git push` refuses a conflicting remote tag. After a fetch, `git rev-parse archive/fork-observers-d5a5880a^{commit}` must print `d5a5880a76126c140a9ece1b9f8f295eb45b842b` before the tag name may be trusted.

**Fresh-clone prerequisite.** Controlled verification never runs `git fetch`, `git clone`, `git pull` or any remote download of the archive. Before starting controlled verification, the operator ensures commit `d5a5880a76126c140a9ece1b9f8f295eb45b842b` and its objects exist in the local `.git` object database (full clones from a remote that has the tag include it; shallow or blob-filtered clones and clones made before the tag is published may not). Outside controlled verification, the operator can obtain it non-forcing with:

```sh
git fetch origin refs/tags/archive/fork-observers-d5a5880a:refs/tags/archive/fork-observers-d5a5880a
git rev-parse archive/fork-observers-d5a5880a^{commit}
```

**Missing-object behavior.** Every preparation block checks `git cat-file -e` on the exact commit and `git rev-parse` of the exact tree ID offline before creating any directory. If the commit or tree is absent locally, preparation prints `ARCHIVE MISSING` to stderr and exits nonzero **without creating or removing anything and without contacting the network**. A missing archive never yields a PASS, a skipped-as-PASS result or a substituted archive source.

### Staging, execution and ownership rules

- **Staging location.** Temporary materials live only under `.cache/fork-observations/` in the checkout root. `.cache` is already ignored by upstream `.gitignore` (`.cache`), outside tracked product source, controller inputs and maintained validation infrastructure, and is never removed by cleanup. Each observer uses one fixed leaf (`.cache/fork-observations/native-admission` or `.cache/fork-observations/served-web`). The leaf of `served-web` is three path components below the checkout root (`.cache/fork-observations/served-web`), which preserves `observe.mjs`'s `import.meta.dirname` `../../..` candidate root and `cli.mjs`'s `../../../packages/cli/src/bootstrap.ts` import.
- **Exclusive ownership.** Preparation creates the leaf with atomic `mkdir` only after proving it and its receipt do not exist (even as symlinks). It writes a random owner token file `.fork-observation-owner` inside the leaf and a receipt `.cache/fork-observations/.<role>.receipt` recording that token and the leaf's `device:inode`. Pre-existing leaves, receipts, parent files or parent symlinks cause an immediate nonzero refusal before touching anything.
- **Cleanup.** Cleanup runs only from its separate command. It requires a matching receipt, real non-symlink directory, identical `device:inode`, identical owner token and the exact expected entry list; it then deletes only those named files and removes directories with `rmdir` (never `rm -rf`). Unknown files, symlinks or inode/token mismatches cause `UNRESOLVED CLEANUP` on stderr and a nonzero exit with files left in place. An interrupted preparation removes only its own token-verified partial leaf; an interrupted `n.py` run is reaped by `n.py` and its already-staged leaf is removed later by the normal owned cleanup command. Preparation and cleanup exit 0 never count as behavioral PASS.

Reports under `docs/fork/history/` and `specs/` are historical records of past revisions and keep their original text and script paths. Read those paths at their recorded revisions (or at `d5a5880a76126c140a9ece1b9f8f295eb45b842b` for the retired scripts), not as current working-tree files.

## Evidence after a runtime change

Use the earlier case to recover the observable distinction. The target may provide a different way to establish it. Check which artifact ran, including the served browser build when a cache or service worker can retain a previous one. An unchanged test in a surviving runtime says little about a parallel sender. Keep a missing observation visible even when its old command has gone.

### Native managed service

Use [S2](seams.md#s2-tls-ca-and-managed-service) and K-TLS-02/03. Keep observers outside Desktop. Use disposable HOME, XDG roots and project. Never address the installed service. On the maintained macOS environment use Python 3, Bash, the same native Cargo and rustc with Desktop’s build prerequisites, default debug target and locked dependencies. Rebuild on the exact candidate first. An existing rlib or binary has no source identity of its own. For offline Desktop builds, pass a matching [Ghostty archive](../../packages/desktop/crates/terminal/build.rs) with `env GHOSTTY_VT_LIB="$archive" CARGO_HOME="$cargo_home"` before `cargo` inside the wrapper, using an isolated populated dependency directory.

Run builds, preparation, executions and cleanup as separate foreground commands, strictly sequentially and in the order below. Keep them sequential in one target directory, never concurrent with `guardrails.sh` or another Cargo command: Cargo rebuilds `target/debug` rlibs under different feature unifications, which breaks external `rustc` linking (`can't find crate`). `cargo build -p opencode-desktop` and `guardrails.sh` also overwrite `libopencode_kit.rlib` with a different feature set, so **run the kit build last, immediately before the `run.sh` executions**, and run no Cargo command between kit build and observation.

If the `--only desktop` process lane is required, build the binary first (working directory `packages/desktop`). In `n.py`'s isolated HOME the Ghostty cache is not inherited, so for offline builds pass the matching prebuilt `libghostty-vt.a` (`~/.cache/seer/ghostty-vt/<key>/libghostty-vt.a`, version key from `crates/terminal/build.rs`) via `env GHOSTTY_VT_LIB=` as documented above:

```sh
python3 ../../script/n.py --extended env GHOSTTY_VT_LIB=/absolute/path/to/libghostty-vt.a cargo build --locked -p opencode-desktop
```

Run `bash scripts/guardrails.sh` via `python3 ../../script/n.py --extended bash scripts/guardrails.sh` from `packages/desktop` only when applicable, before (never during or after, without a kit rebuild) observation runs.

Kit build last, immediately before native admission observations (working directory `packages/desktop`):

```sh
python3 ../../script/n.py --extended cargo build --locked -p opencode-kit -p opencode-servers -p rune-core
```

**Preparation** (working directory: repository root; run once as one Bash block). Prepares only; establishes no behavioral success:

```bash
set -euo pipefail
commit=d5a5880a76126c140a9ece1b9f8f295eb45b842b
tree=b72f362af33807d071d1eee10b0b28a2188c8928
leaf=.cache/fork-observations/native-admission
receipt=.cache/fork-observations/.native-admission.receipt
marker=.fork-observation-owner
git cat-file -e "$commit^{commit}" || { echo "ARCHIVE MISSING: commit $commit absent locally; fetch tag archive/fork-observers-d5a5880a outside controlled verification" >&2; exit 1; }
[ "$(git rev-parse "$commit:script/observations/native-admission")" = "$tree" ] || { echo "ARCHIVE TREE MISMATCH" >&2; exit 1; }
for p in .cache .cache/fork-observations; do
  if [ -L "$p" ] || { [ -e "$p" ] && [ ! -d "$p" ]; }; then echo "REFUSED non-directory or symlink parent: $p" >&2; exit 1; fi
done
mkdir -p .cache/fork-observations
if [ -e "$leaf" ] || [ -L "$leaf" ] || [ -e "$receipt" ] || [ -L "$receipt" ]; then
  echo "COLLISION: $leaf or its receipt already exists; nothing changed" >&2
  exit 1
fi
mkdir "$leaf"
token=$(uuidgen)
printf 'token=%s\ninode=%s\n' "$token" "$(stat -f '%d:%i' "$leaf")" > "$receipt"
printf '%s\n' "$token" > "$leaf/$marker"
cleanup_partial() {
  status=$?
  trap - EXIT INT TERM
  if [ -d "$leaf" ] && [ ! -L "$leaf" ] && [ -f "$leaf/$marker" ] && [ ! -L "$leaf/$marker" ] && [ "$(cat "$leaf/$marker")" = "$token" ] && [ -f "$receipt" ] && [ "$(stat -f '%d:%i' "$leaf")" = "$(sed -n 's/^inode=//p' "$receipt")" ]; then
    rm -f -- "$leaf/run.sh" "$leaf/main.rs" "$leaf/observe.py" "$leaf/$marker"
    if rmdir "$leaf" 2>/dev/null; then rm -f -- "$receipt"; else echo "PARTIAL CLEANUP INCOMPLETE: unexpected entries kept in $leaf" >&2; status=1; fi
  else
    echo "PARTIAL CLEANUP UNRESOLVED: ownership unverified at $leaf; nothing removed" >&2; status=1
  fi
  exit "$status"
}
trap cleanup_partial EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
git archive "$commit" script/observations/native-admission | tar -x --strip-components=3 -C "$leaf"
for name in run.sh main.rs observe.py; do
  [ -f "$leaf/$name" ] && [ ! -L "$leaf/$name" ] || { echo "EXTRACTION MISSING: $name" >&2; exit 1; }
  [ "$(git hash-object "$leaf/$name")" = "$(git rev-parse "$commit:script/observations/native-admission/$name")" ] || { echo "BLOB MISMATCH: $name" >&2; exit 1; }
done
printf 'candidate=%s\n' "$(git rev-parse HEAD)" >> "$receipt"
trap - EXIT INT TERM
echo "PREPARED ONLY (no behavioral run): $leaf at tree $tree against candidate $(git rev-parse HEAD)"
```

**Direct execution.** Run each observation as its own individual foreground `n.py` invocation, with working directory `packages/desktop`. These commands have literal arguments and contain no chains, pipelines, redirections, command substitution, environment expansion or cleanup wrappers. Their own exit and output are the only behavioral evidence.

Combined kit observation (working directory `packages/desktop`):

```sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh
```

Desktop multi-acquisition process observation (working directory `packages/desktop`):

```sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh --only desktop
```

**Owned cleanup** (working directory: repository root; separate foreground command, after all `native-admission` executions). Removes only its verified leaf and receipt, never unknown files:

```bash
set -euo pipefail
leaf=.cache/fork-observations/native-admission
receipt=.cache/fork-observations/.native-admission.receipt
obs_root=.cache/fork-observations
marker=.fork-observation-owner
fail() { echo "UNRESOLVED CLEANUP: $*" >&2; exit 1; }
[ -f "$receipt" ] && [ ! -L "$receipt" ] || fail "no regular receipt $receipt; nothing removed"
token=$(sed -n 's/^token=//p' "$receipt")
expected_id=$(sed -n 's/^inode=//p' "$receipt")
[ -n "$token" ] && [ -n "$expected_id" ] || fail "malformed receipt; nothing removed"
if [ ! -e "$leaf" ] && [ ! -L "$leaf" ]; then
  rm -f -- "$receipt"
  rmdir "$obs_root" 2>/dev/null || true
  echo "CLEANUP COMPLETE ($leaf already absent); not behavioral evidence"
  exit 0
fi
[ -d "$leaf" ] && [ ! -L "$leaf" ] || fail "$leaf is not a real directory (symlink or file); left untouched"
[ "$(stat -f '%d:%i' "$leaf")" = "$expected_id" ] || fail "$leaf inode differs from receipt; left untouched"
[ -f "$leaf/$marker" ] && [ ! -L "$leaf/$marker" ] || fail "missing regular owner marker in $leaf; left untouched"
[ "$(cat "$leaf/$marker")" = "$token" ] || fail "owner token mismatch in $leaf; left untouched"
[ "$(ls -A "$leaf" | sort)" = "$(printf '%s\n' main.rs observe.py run.sh "$marker" | sort)" ] || fail "$leaf entries differ from staged set; nothing removed"
rm -f -- "$leaf/run.sh" "$leaf/main.rs" "$leaf/observe.py" "$leaf/$marker"
rmdir "$leaf" || fail "could not rmdir $leaf"
rm -f -- "$receipt"
rmdir "$obs_root" 2>/dev/null || true
echo "CLEANUP COMPLETE (owned staging removed); not behavioral evidence"
```

The archived launcher (`run.sh` at `d5a5880a76126c140a9ece1b9f8f295eb45b842b`) links the selected top-level Cargo products in a temporary directory. It imports the unchanged restricted `workspace/servers/health/probe.rs` with its native parent timeout binding and Rune reexports from rune-core. Recheck that binding, visibility, features and actual sender after a move. The default runs the following cheap observations (~6 s after build). Append `--only` and one named case for diagnosis.

| Cases | Required observations |
| --- | --- |
| `healthy`, `silent` | One authenticated probe. Match PID, version and bundled mode. Expect one request normally, exactly two after withholding the first headers through the managed two-second deadline. |
| `stall`, `cut` | Flush headers and three promised body bytes, then hold past the deadline or close. Require the barrier, observed refusal (`Some(Unreachable, None)`), one request and the valid next response unused. Absence, early harness release or a second request fails. |
| `unauthorized`, `malformed`, `html`, `system` | Distinguish unauthorized, invalid evidence and an attested opposite mode. A healthy transport reporting System still needs the policy decision. |
| `same`, `rotate` | Hold A after wire receipt, prepare unpolled A work, retire A and grant B at the same address. B must probe and read before release. Held, queued and new A calls must all report `AuthorityRetired`. No queued or new A bytes. B must still read, download media, obtain a file ticket and HEAD the signed URL without Basic auth. Deny these operations on A. |
| `health` | Drive the actual health and sidecar reducers. Ignore stale completion, preserve the pending attempt on equal credentials, replace it on rotation, resolve both waiters once. Separate classified denial, revocation and absence. |

Run both default and `--only desktop` when admission, attestation, native HTTP, authority lifetime or the active build path changes. The latter (~6 s after **both** builds) launches the actual read-only `--live --tree` process with a fresh authenticated loopback registration in `$XDG_STATE_HOME/opencode/service.json`, project and state per case. Record probe time and credential identity without logging secrets. Require a tree and authenticated project and session reads on success. Sustain each refusal across acquisitions, including unknown mode, PID/version mismatch and repeated credential replacement. Require probes and zero protected requests. One replacement followed by a stable registration must allow later reads with the new credentials. Process totals vary and cannot prove retry counts within one probe.

Trace window polling, stop/spawn/handoff, SSE, upgrades and PTY attachment/frame retirement separately. The direct grant, reducer and headless observations do not drive these paths. See [the controls and limitations](history/observations-5b621b4.md) for masked guard failures and F04.

#### Stable single-probe controls

Each kit case emits its exact line after the child and all case assertions succeed.
Keep the examples labelled so reading this guide cannot reproduce a complete result line.

- Recovery prints `kit silent recovered requests=2`.
- Refusal prints `kit stall refused requests=1 spare=unused`.

`silent` establishes recovery after a managed request received no response headers before
its deadline: the managed deadline and retry path ran, exactly two authenticated requests
arrived, and the second answered with the expected healthy identity and bundled policy.
`stall` establishes refusal after a responder flushed successful headers and part of a
promised body and then stalled past the managed read deadline: the partial-body barrier was
reached, the result was `Unreachable`, exactly one authenticated request arrived, and a
valid later reply stayed available and unused.

Use the text inside the backticks verbatim. Verify the invocation, candidate build,
actual exit and behavior. Reading examples or old logs supplies no execution evidence.
Durations, pids and paths belong in the diagnostics.

A line means one individual observation succeeded; the command's own exit status remains
authoritative. A later failing case, an interruption or a timeout still fails the command
even when an earlier case already printed its line, and a failed, skipped or unexecuted case
never prints one. These lines belong to the single-probe kit observations only. `--only
desktop` runs multi-acquisition process observations over the same responder and never
prints them, so a Desktop run cannot stand in for either control.

`cut` also refuses and must stay distinct. Removing only the guarded managed
incomplete-body arm in `crates/opencode-kit/src/client/http/native.rs` makes `stall` retry,
consume the valid second reply and report Healthy: the observer then reaches the barrier,
exits nonzero and prints no stall line, while `cut` still passes with one request. Rerun
that negative control whenever the native body reader, its admission condition or the
probe's retry path moves, using a disposable copy outside the checkout. Rebuild on the
exact candidate first: compilation and source inspection cannot establish the managed body
classification on the compiled target.

When collecting both observations for one review, run the default kit group above
once from `packages/desktop`. Each line must identify a single successful command.
Keep build and observation as separate foreground commands. Use the tool's working
directory setting. Read this guide with the file reader.

For a focused diagnosis, either case can also run alone. If only the pair is needed,
the two isolated commands can supply it instead of the group. Running all three
in one review duplicates both results. Retain the full group and Desktop requirements
above whenever they apply.

Run these as two separate foreground commands from working directory `packages/desktop`, with the native-admission preparation above already completed (and the owned cleanup after):

Individual `silent` (working directory `packages/desktop`):

```sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh --only silent
```

Individual `stall` (working directory `packages/desktop`):

```sh
python3 ../../script/n.py --quick bash ../../.cache/fork-observations/native-admission/run.sh --only stall
```

The synthetic output-format fixture formerly at `script/test_native_admission_observer.py`
drove `observe.py` with a scripted loopback client to check only that lines appear when the
observer's assertions succeed; it never qualified a candidate. It is retired from active
instructions and survives at the [archive commit](#script-inventory-and-archived-observers).
The line contract above is established by the real Rust single-probe runs.

### Served Web

Use locked workspace dependencies (`bun install --frozen-lockfile` from the root), the maintained Node and Bun, PowerShell and [Desktop Web prerequisites](../../packages/desktop/scripts/web.ps1), including the wasm32-unknown-unknown target and wasm-bindgen-cli matching Cargo.lock. From `packages/desktop` check and build the current source, without starting a development server.

```sh
set -e
python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Check
python3 ../../script/n.py --extended pwsh -NoProfile -File scripts/web.ps1 -Dev -NoServe
```

Focused commands have fresh homes and a restricted PATH. Only direct Cargo calls get the [focused cache](#focused-cargo-checks). For tools outside that PATH, insert e.g. `env PATH="$tools:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin" CARGO_HOME="$cargo_home" RUSTUP_HOME="$rustup_home"` after `--extended`, using absolute paths to prepared tools, isolated dependencies and toolchain. Never import personal configuration or credentials. Prepare dependencies before offline use.

Browser modes use the locked `services/site` playwright-core. Outside controlled verification, provision its matching headless shell into `n.py`'s default browser cache (`~/Library/Caches/ForkSync/opencode/playwright`) so the verification commands below need no environment prefix: run `python3 script/n.py --extended node services/site/node_modules/playwright-core/cli.js install chromium --only-shell` from the repository root (working directory `repo root`), or copy the matching `chromium_headless_shell-<revision>` from another local Playwright cache into that directory (from the repository root) without overwriting an existing directory. `n.py` puts `/opt/homebrew/bin` on the focused PATH, where Tesseract 5 (`tesseract`, with English trained data) must be present for telemetry.

`observe.mjs` and `cli.mjs` resolve the candidate root and candidate CLI imports relative to their own directory (`import.meta.dirname` `../../..` and `../../../packages/cli/src/bootstrap.ts`). Staging at `.cache/fork-observations/served-web` keeps them exactly three directory levels below the checkout root.

**Preparation** (working directory: repository root; one Bash block). Verifies archive tree, extracted blobs and candidate prerequisites; establishes no behavioral success:

```bash
set -euo pipefail
commit=d5a5880a76126c140a9ece1b9f8f295eb45b842b
tree=040c1e4f9fd177fa284a4286322ef1a6a078d3a6
leaf=.cache/fork-observations/served-web
receipt=.cache/fork-observations/.served-web.receipt
marker=.fork-observation-owner
git cat-file -e "$commit^{commit}" || { echo "ARCHIVE MISSING: commit $commit absent locally; fetch tag archive/fork-observers-d5a5880a outside controlled verification" >&2; exit 1; }
[ "$(git rev-parse "$commit:script/observations/served-web")" = "$tree" ] || { echo "ARCHIVE TREE MISMATCH" >&2; exit 1; }
for req in packages/cli/src/bootstrap.ts packages/desktop/target/web/app_bg.wasm services/site/package.json; do
  [ -f "$req" ] && [ ! -L "$req" ] || { echo "CANDIDATE INPUT MISSING: $req (build Web first)" >&2; exit 1; }
done
for p in .cache .cache/fork-observations; do
  if [ -L "$p" ] || { [ -e "$p" ] && [ ! -d "$p" ]; }; then echo "REFUSED non-directory or symlink parent: $p" >&2; exit 1; fi
done
mkdir -p .cache/fork-observations
if [ -e "$leaf" ] || [ -L "$leaf" ] || [ -e "$receipt" ] || [ -L "$receipt" ]; then
  echo "COLLISION: $leaf or its receipt already exists; nothing changed" >&2
  exit 1
fi
mkdir "$leaf"
token=$(uuidgen)
printf 'token=%s\ninode=%s\n' "$token" "$(stat -f '%d:%i' "$leaf")" > "$receipt"
printf '%s\n' "$token" > "$leaf/$marker"
cleanup_partial() {
  status=$?
  trap - EXIT INT TERM
  if [ -d "$leaf" ] && [ ! -L "$leaf" ] && [ -f "$leaf/$marker" ] && [ ! -L "$leaf/$marker" ] && [ "$(cat "$leaf/$marker")" = "$token" ] && [ -f "$receipt" ] && [ "$(stat -f '%d:%i' "$leaf")" = "$(sed -n 's/^inode=//p' "$receipt")" ]; then
    rm -f -- "$leaf/cli.mjs" "$leaf/models.mjs" "$leaf/observe.mjs" "$leaf/reconnect.mjs" "$leaf/telemetry.mjs" "$leaf/$marker"
    if rmdir "$leaf" 2>/dev/null; then rm -f -- "$receipt"; else echo "PARTIAL CLEANUP INCOMPLETE: unexpected entries kept in $leaf" >&2; status=1; fi
  else
    echo "PARTIAL CLEANUP UNRESOLVED: ownership unverified at $leaf; nothing removed" >&2; status=1
  fi
  exit "$status"
}
trap cleanup_partial EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
git archive "$commit" script/observations/served-web | tar -x --strip-components=3 -C "$leaf"
for name in cli.mjs models.mjs observe.mjs reconnect.mjs telemetry.mjs; do
  [ -f "$leaf/$name" ] && [ ! -L "$leaf/$name" ] || { echo "EXTRACTION MISSING: $name" >&2; exit 1; }
  [ "$(git hash-object "$leaf/$name")" = "$(git rev-parse "$commit:script/observations/served-web/$name")" ] || { echo "BLOB MISMATCH: $name" >&2; exit 1; }
done
printf 'candidate=%s\n' "$(git rev-parse HEAD)" >> "$receipt"
trap - EXIT INT TERM
echo "PREPARED ONLY (no behavioral run): $leaf at tree $tree against candidate $(git rev-parse HEAD)"
```

**Direct execution.** Each line below is run alone as an individual foreground `n.py` invocation with working directory the **repository root**. No command contains shell chains, pipelines, redirections, command substitution, environment expansion or cleanup wrappers. Repeat them with the exact same literal arguments and working directory after repeating preparation; only each `n.py` command's own exit and output count.

`identity` (working directory: repository root):

```sh
python3 script/n.py --quick node .cache/fork-observations/served-web/observe.mjs identity
```

`models` (working directory: repository root):

```sh
python3 script/n.py --extended node .cache/fork-observations/served-web/observe.mjs models
```

`telemetry` (working directory: repository root):

```sh
python3 script/n.py --extended node .cache/fork-observations/served-web/observe.mjs telemetry
```

When reconnect / connection-epoch behavior is affected, also run the archived `reconnect.mjs` ([report](history/reconnect-6bf8b54.md)) individually from the same prepared `served-web` leaf (working directory: repository root):

```sh
python3 script/n.py --extended node .cache/fork-observations/served-web/reconnect.mjs
```

**Owned cleanup** (working directory: repository root; separate foreground command, after all `served-web` executions):

```bash
set -euo pipefail
leaf=.cache/fork-observations/served-web
receipt=.cache/fork-observations/.served-web.receipt
obs_root=.cache/fork-observations
marker=.fork-observation-owner
fail() { echo "UNRESOLVED CLEANUP: $*" >&2; exit 1; }
[ -f "$receipt" ] && [ ! -L "$receipt" ] || fail "no regular receipt $receipt; nothing removed"
token=$(sed -n 's/^token=//p' "$receipt")
expected_id=$(sed -n 's/^inode=//p' "$receipt")
[ -n "$token" ] && [ -n "$expected_id" ] || fail "malformed receipt; nothing removed"
if [ ! -e "$leaf" ] && [ ! -L "$leaf" ]; then
  rm -f -- "$receipt"
  rmdir "$obs_root" 2>/dev/null || true
  echo "CLEANUP COMPLETE ($leaf already absent); not behavioral evidence"
  exit 0
fi
[ -d "$leaf" ] && [ ! -L "$leaf" ] || fail "$leaf is not a real directory (symlink or file); left untouched"
[ "$(stat -f '%d:%i' "$leaf")" = "$expected_id" ] || fail "$leaf inode differs from receipt; left untouched"
[ -f "$leaf/$marker" ] && [ ! -L "$leaf/$marker" ] || fail "missing regular owner marker in $leaf; left untouched"
[ "$(cat "$leaf/$marker")" = "$token" ] || fail "owner token mismatch in $leaf; left untouched"
[ "$(ls -A "$leaf" | sort)" = "$(printf '%s\n' cli.mjs models.mjs observe.mjs reconnect.mjs telemetry.mjs "$marker" | sort)" ] || fail "$leaf entries differ from staged set; nothing removed"
rm -f -- "$leaf/cli.mjs" "$leaf/models.mjs" "$leaf/observe.mjs" "$leaf/reconnect.mjs" "$leaf/telemetry.mjs" "$leaf/$marker"
rmdir "$leaf" || fail "could not rmdir $leaf"
rm -f -- "$receipt"
rmdir "$obs_root" 2>/dev/null || true
echo "CLEANUP COMPLETE (owned staging removed); not behavioral evidence"
```

The archived observer (`observe.mjs` in that `served-web` directory) starts a new loopback CLI with TLS bootstrap before the Solid preload and main, a disposable project and synthetic local catalog. `identity` (~4 s) verifies the shell references and SHA-256 of index, boot, glue and Wasm against `target/web`. It cannot establish UI behavior. Each browser navigation needs a fresh transfer of the expected decoded Wasm size from the private origin and a matching digest on an uncached fetch of that exact URL. Chromium runs headless with fresh contexts, blocked service workers, off-origin requests blocked and HTTP cache disabled.

- Run `models` (~24 s) for changes to model ownership, picker input, catalog, persistence or localization. Check the mounted primary and fallback, keyboard, mouse, narrow touch, hidden and unavailable opposites, two variants, exchanges, reload, inherited fallback, explicit None, reselection, Arabic RTL and inactive collision. Compare ordered PATCH bodies, 204 responses, config readback and disk. Hold Beta, select Gamma and fail each in turn. Only a current failure should surface a notice and reconcile to Beta. A superseded failure must allow Gamma to persist quietly.
- Run `telemetry` (~21 s) for changes to provider timing, retry, attribution, stream delivery or presentation. Require a failed primary and retry, separate title, progress, paced output, one estimated live rate, removal, completed duration and distinct localized terminal hover. Reject private options on the provider wire. Rune hides the painted footer from accessibility, so read its pixels relative to the accessible Copy control and hover the recognized duration. OCR failure is inconclusive evidence and fails the command. No golden images.
- Run both after shared Web entry, CLI serving, bootstrap, renderer or build changes. Revisit the scenarios when inputs or the active execution path move. Paid presets, all compensation classes, reconnect, simultaneous servers, actual MLX and packaged F04 require separate evidence. See [observed outcomes](history/observations-5b621b4.md) and [earlier evidence](history/maintenance-9b31ad.md), including the [v2.6.4 follow-up](history/follow-up-v264.md).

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

If a required upstream test is red, it is FAIL: preserve its raw exit and record the platform, filesystem, toolchain, and actual failure. Attribute it only from comparable unmodified upstream execution on the same premises; a local workaround or automatic waiver does not follow. The failure retains its actual nonzero result even when independently established as inherited, and delivery is HOLD unless the existing explicitly authorized inherited-failure assessment permits it with the applicable complete nonzero receipt. A required check that did not execute is NOT_RUN and blocks delivery; missing mandatory execution, unknown exit, unresolved cleanup and lost required coverage remain blocking. Exclusions and quarantine already explicitly approved and recorded in `script/n.py` retain their existing scope, evidence requirements and invalidation conditions; ordinary maintenance and migration must never introduce, expand or repurpose them to accommodate an upstream failure, they confer no permission to edit a test, and separate operator-approved policy changes require a distinct decision outside the migration.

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

The signal handler records the first signal. Child waits check it at intervals of at most 250 ms, including commands without deadlines. Cleanup and exit recording still run. The full result becomes final when the recipe checks the signal after closing the ZIP. A signal observed through that check produces HOLD and exit 1, rewriting the unpublished archive once if needed. Later signals during copying or path output leave the finalized receipt and exit together.

Validate recipe changes by executing `script/n.py` itself: `--quick` preflight on a clean committed candidate, focused runs preserving a native nonzero exit, deadline exit `124`, signal exit `128 + signal` and cleanup exit `125`, and a profile run that writes the receipt ZIP. The historical `script/test_n.py` fixture (disposable two-lane receipt check plus timeout, signal and cleanup unit tests; see the [interruption and merge observations](history/review-fe9b7066.md)) never qualified a product commit and is not maintained in `script/`. It survives at `d5a5880a76126c140a9ece1b9f8f295eb45b842b` (introduced in `3278477fe90529e05df8de55e2619b71ad0a5dbc`). If an operator deliberately audits it, use a separate ignored staging leaf `.cache/fork-observations/recipe-test` (created exclusively with `mkdir` after checking nonexistence, receipt and token handling identical to the blocks above; `git cat-file -e` first, `git archive <immutable-commit> script/n.py script/test_n.py | tar -x --strip-components=1 -C .cache/fork-observations/recipe-test`, verify both files with `git hash-object` against `git rev-parse <immutable-commit>:script/n.py` and `:script/test_n.py`). Then run the individual direct command `PYTHONPATH=.cache/fork-observations/recipe-test python3 -B -m unittest test_n` from the repository root, and finish with its owned cleanup (removing only `n.py`, `test_n.py` and `.fork-observation-owner` after marker/inode check, then `rmdir`). Fixture success never qualifies a product commit.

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

### Execution environment

Before starting tools, both focused and full runs set the group of their new private directory under `/tmp` to the process's effective group. On macOS files can inherit a parent group the caller does not belong to. This step keeps the short paths and applies to all commands. It leaves the shared parent and existing files untouched. Setup errors stop the run. Plan-only `--quick` creates no private directory.

The focused command preserves argv, working directory and completed native outcomes as described above. It does not apply the full-run exclusions or known-flaky quarantine, or rewrite tests. Do not select real Electron/VS Code or headed/UI/debug operations. This is environment hygiene, not an OS sandbox. Full runs use the same normalizer. ForkSync resolves `validation.recipe` (default `script/n.py`) from an exact approved Git commit, freezes that self-contained script in existing batch inputs, and returns the same executable argv and shell command to the controller and the agent. Optional `validation.environment` supplies public tool/cache overrides. Both model roles append unchanged native argv for focused foreground checks in the package directory. For a directed run follow the batch state. If recipe evolution is enabled, review the candidate recipe separately and bind the final result to the recipe actually run on that candidate.

Bash >=5, Bun 1.4.4 and Node exactly `v26.4.0` (`REQUIRED_NODE_VERSION` in `script/n.py`, the maintained project's pin in `packages/cli/script/build-node.ts`) are required. Node is selected via explicit `NODE_BIN` or the durable cache `~/Library/Caches/ForkSync/opencode/node-v26.4.0-darwin-<arch>/bin/node` outside the checkout, then PATH; an incompatible or missing Node fails before expensive execution with no fallback to another version and no checkout-local cache. Explicit `BASH_BIN`, `BUN_BIN`, `NODE_BIN` override discovery and are checked, not silently ignored. Optional `BUN_CACHE_DIR`, `PLAYWRIGHT_CACHE_DIR`, and `FORKSYNC_VALIDATION_RESULTS_DIR` select public caches and local receipt storage. ForkSync can provide these same public settings through its project validation configuration. No global installs, Docker, or separate suite namespace. Update `REQUIRED_NODE_VERSION` deliberately only when the maintained project's actual runtime requirement changes.

`PLAN`, `EXCLUSIONS`, `BASELINE_EXCLUSIONS` and the separately evidence-bound known-flaky quarantine in the recipe are the maintained command inventory and scoped exclusions. Do not maintain a second command list here. Review changed entrypoints, package manifests and GUI inventory before a full run. For readiness after manifest or recipe changes, run the existing `--quick` preflight on the committed candidate. `REVIEWED_SCRIPTS` compares actual script definitions, including setup and helper commands. Package versions, dependency changes and other manifest metadata do not require refreshing command identities. Inspect any changed script definitions and adapt the reviewed inventory only after checking its coverage. The locked install, exact source and recipe identities, native results and independent acceptance remain required. Check actual selections against the frozen recipe. For example, the Rust AI test command and Desktop examples have different coverage. Old `packages/app` entries require their recorded premises. They convey no exemption to a successor Web implementation. Excluded results never count as PASS.

Do not repair unrelated upstream tests merely to make a local profile green. Normalize environment first; repair failures introduced by fork changes; defer documented preexisting native failures outside required fork behavior. No new failure is automatically added to the blacklist. Never exclude a required fork witness merely because it fails.

## Exclusions and reference failures

Exclusions already explicitly approved retain their existing scope, evidence requirements and invalidation conditions: GUI operations and narrowly identified consistent local failures recorded with evidence, a reason and operator-approved scope. Ordinary maintenance and migration must never introduce, expand or repurpose an exclusion or quarantine to accommodate an upstream failure, and an existing exclusion authorizes no edit to an upstream test. A comparable pass reopens an exclusion. A diagnostic with a modified fixture does not. Recheck the owner, harness, test, toolchain and platform. The [historical observations](history/validation-2026-12.md) explain the original exclusions, specific `openFileLauncher` quarantine and references.

Normally run intermittently failing and other still-useful tests. Preserve their actual outcomes and exits; do not retry away failures. A quarantine already explicitly approved and recorded retains its existing scope, evidence requirements and invalidation conditions, kept separate from the consistently failing baseline exclusions; ordinary maintenance and migration must never introduce, expand or repurpose it to accommodate an upstream failure. A quarantined check did not execute in that profile, so it is NOT_RUN, never PASS; retain the original test and focused native invocation, and automatically reopen it when its recorded premises change. Do not use any existing quarantine for a newly red candidate or to suppress a required fork witness. Freeze any applicable retained source-bound receipt and necessary failure observations in the existing batch inputs so the controller and both agents use the same reference, rather than separate lists or aggregate-count comparisons. When no baseline receipt exists, collect only comparisons material to the actual failure. A reference failure is not an exclusion and not automatic permission to accept a red result: it remains FAIL with its raw nonzero exit even when independently established as inherited, and only the existing explicitly authorized inherited-failure assessment may permit delivery with the applicable complete nonzero receipt, after establishing that the same observation and applicable premises hold, required behavior remains supported, and the operator-approved validation scope permits it. Changed behavior, assertions, test ownership, harness or environment reopen the disposition. New failures, missing execution, missing tests, infrastructure errors and unexplained changes remain blocking when material. Preserve the raw nonzero exit; any separately justified acceptance outcome is explicitly distinct from PASS or a green suite, and must never silently convert a failed test into PASS or remove it from execution. Do not add another test DSL, model role or retry policy for this purpose.

## Maintenance of the recipe

Treat this recipe and guide as maintained validation obligations, not disposable setup instructions. Preserve causal environment fixes, scope, assertions and honest results while allowing native commands and tool versions to evolve. Freeze the approved recipe and knowledge during a batch. If premises change, independently assess the replacement and its actual coverage on the exact final result before publishing the next accepted recipe. A passing old recipe does not establish that its replacement works. Changes reducing required coverage need operator approval. Do not restore obsolete flags just for textual compatibility. No separate Spec Kit feature, test DSL or validation agent is required.

## Fixture assumptions worth preserving

- Run the real CLI TLS bootstrap before any trusted transform or CLI entry. Recovery deliberately drops unapproved startup options, including `--config`. Preserve hostile-preload controls and verify the actual served entry point.
- For a CA badge, establish which navigation branch mounted, the exact displayed server, visibility and whether anything persisted (K-TLS-04). Wait for independent terminal capability requests to settle before measuring polling.
- Exercise historical malformed compaction rows separately from rejecting a new invalid publication. Recorded HTTP fixtures retain the physical sender and request-local generation claim, replacing only the final fetch. Preserve attempt span uniqueness, ancestry under the stream, attributes and completion.
- macOS system Bash 3.2 caused shell failures. Keep the reviewed Bash, real process tools and canonical paths (`/var` may resolve to `/private/var`). Check the fixture working directory before attributing a startup failure to the product.

Earlier measurements and corrections are [archived by source](history/validation-2026-12.md). Revisit a record when its premise matters to the current change.
