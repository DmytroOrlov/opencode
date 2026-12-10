# S1 targeted close-hold execution record

Date: 2026-12-01
Working directory: `~/git/opencode`
Branch: `rebase`
HEAD: `8b66b7f11da8ee62708829e0dea7bbcb2385aaed`
Pinned upstream U: `9e65f320a08ceb93528a22d718a4b3504a6a09b5`
Pinned functional baseline L: `75eac78b27f20096e95b832034208aab0882693f`

T029 remains unchecked. This record is execution evidence for the coordinator's targeted closure; it is not an independent S1 review verdict, an Analyze PASS, S2–S6 completion, global readiness or Convergence.

No Git state-changing operation was performed. No commit, staging, reset, checkout, switch, worktree, stash, clean, rebase, cherry-pick, merge, branch change, update-ref or push was used. Existing S1 source files were not reconstructed or replaced; the first edit script below is a bounded close-hold patch.

## First executable edit

The supplied script was executed verbatim from the repository root (written to the approved temporary directory only to avoid the shell permission layer, with identical contents). It validated all five original SHA256 values before writing and all five resulting values after editing.

Result: `S1_CLOSE_HOLD_FIRST_EDIT_APPLIED: 5 files`

Files changed:

- `packages/ai/src/telemetry/mlx.ts`
- `packages/ai/test/mlx-telemetry.test.ts`
- `packages/core/test/effect-app-node-platform.test.ts`
- `packages/core/test/aisdk.test.ts`
- `packages/ai/test/http-timeout.test.ts`

After the first edit the focused MLX suite passed: 13 pass, 0 fail, 65 expect() calls.

## R01 — MLX RequestInit custody and false-positive assertion

### Source changes

- `packages/ai/src/telemetry/mlx.ts` captures the caller's `FetchHttpClient.RequestInit` at `attachMlxObserver` and stores it on the watcher.
- Watcher reuse compares `requestInit` identity in addition to auth, endpoint, executor, middleware, fetch and headers.
- `run(watcher)` supplies the captured value across the separate `Effect.runPromise` boundary through `RequestExecutor.withRequestInit`.
- To keep the package's HTTP-import boundary, `packages/ai/src/route/executor.ts` now exposes `currentRequestInit` and `withRequestInit`; MLX no longer imports `FetchHttpClient` directly.
- Mandatory `timeout:false` and `redirect:error` still merge over the caller's options.

### Why the original was insufficient

The watcher crossed an execution boundary that did not carry the caller's RequestInit. The previous assertion was inside the injected fetch callback; the watcher's feed failure is caught and can return a poisoned observer, so a failed assertion there could be swallowed.

### New test

`packages/ai/test/mlx-telemetry.test.ts`, "reuses a shared feed only while the caller's RequestInit identity matches":

- Identical auth, endpoint, executor, middleware, injected fetch and RequestInit object reuse the sequential feed.
- A different RequestInit identity replaces the feed even when every other transport identity is unchanged.
- The previous feed actually cancels.
- The replacement sender observes its own `cache`/`credentials` values.
- `redirect:error` and `timeout:false` still win.
- Assertions run outside the fetch callback and all cleanup is in `finally`.

Actual result: 14 pass, 0 fail, 77 expect() calls.

## R02 — actual response provenance

### Source changes

- `packages/ai/src/route/sse.ts` extends `SenderEvidence` with the terminal response identity, adds a narrow response-provenance WeakMap and `senderResponseProven`. `preserveResponseProvenance` is exported through `RequestExecutor`.
- `packages/ai/src/route/executor.ts` acquires the terminal response through `HttpClient.withScope` for applicable SSE, hands the actual Web body over with `HttpClientResponse.toWeb`, records the actual Web `Response.url` without substituting the request URL, and reconstructs the consumed response with `HttpClientResponse.fromWeb`.
- Adaptive eligibility now requires both `senderResponseProven` (selected response is the recorded terminal response or an attributable wrapper) and `senderOriginProven` (actual request/response loopback origin).
- `withFetch` shares the request-local recorder scope, applies the same scoped ownership and does not record a second wire send.
- `packages/core/src/session/model-request.ts` names the intermediate Web Response, preserves provenance only when the hook returns the same body (or unchanged response), and registers the bridge stream for scope release.
- Non-SSE requests keep the existing executor, wrapper, timeout and upstream client path.

### Why the original was insufficient

`HttpClientResponse.url` falls back to the request URL when the actual Web response has no URL. A helper-level `responseUrl:""` case did not exercise that conversion. Separately, one sender record plus matching URL strings could not prove that the selected response came from that sender; middleware could discard the terminal response and return an unrelated same-origin response.

### Positive and negative evidence

Added or retained in `packages/ai/test/http-timeout.test.ts`:

- Actual injected Web response with no URL: fixed default 900,000 ms.
- Injected same-origin resolved URL: adaptive initial 300,000 ms.
- Real same-origin loopback server through the production HTTP path: adaptive.
- Middleware sends once, discards the response and returns an unrelated same-origin response: fixed.
- Recursive executor request does not contribute provenance: outer attributable response remains adaptive.
- Real redirect to another origin: fixed.
- Middleware with no sender, ambiguous multiple sender evidence and hook-rewritten request: fixed.

Added in `packages/core/test/session-model-request-hooks.test.ts` using the production `SessionModelRequest` hook bridge:

- Header-editing hook that preserves the body: adaptive.
- Hook that replaces the body: fixed.
- Hook that abandons the body: fixed, request fails but the summary is fixed timing.

Synthetic positive SSE fixtures now explicitly provide their simulated resolved URL; genuinely empty negative fixtures stay empty. Focused AI gate: 125 pass, 0 fail. Full AI suite: 2401 pass, 29 skip, 0 fail.

## R03 — scope ownership before first read

### Source changes

- `packages/ai/src/route/transport/http.ts` registers the single diagnostic finalizer with `Scope.addFinalizerExit` before restoring interruptibility for the send. It reads the observation from the policy when the scope closes.
- `packages/ai/src/route/executor.ts` registers the SSE bridge and owned Web body release against the transport execution scope. Downstream bridge/body finalizers run before the diagnostic finalizer because the diagnostic finalizer is registered first.
- The bridge/body release cancels an unconsumed body directly; if the bridge already owns the reader, it cancels the bridge first and lets the reader-release finalizer cancel the source. No second reader is acquired.
- The Core response-hook bridge stream is also registered with the execution scope and is canceled if abandoned.

### Why the original was insufficient

The executor created a Web stream from the timed body, but the diagnostic finalizer was registered after the awaited send. With `highWaterMark: 0`, an acquired but never-consumed bridge did not run the normal downstream reader finalizer, so an interruption before the first downstream frame could skip classification and leave the owned body unowned.

### Decisive fixture

`packages/ai/test/http-timeout.test.ts`, "SSE transport scope lifetime", uses the actual `sseJson`/`httpJson` transport over a synthetic cancellable `ReadableStream` with read and cancel counters:

- Acquire a successful transport response inside `Effect.scoped`, do not consume `execution.frames`, exit the scope.
- Source cancellation occurs; the source reader lock is released; no additional read is manufactured after cancellation; exactly one summary is attempted.
- Without abort or a protocol terminal frame the classification is `consumer_cancel`.
- Explicit interruption after establishment but before a downstream frame is `abort`.
- Pre-establishment failure emits no summary.

Actual: 3 pass, 0 fail, 15 expect() calls. Existing protocol-terminal-before-EOF, pending-read timeout, late-abort precedence, delayed reader cleanup and iterator-return tests remain green.

## R04 — restored historical keeper assertions

Restored through the first edit:

- `packages/core/test/effect-app-node-platform.test.ts`: production `AppNodeBuilder.build(LayerNodePlatform.llmClient)` native inference without an explicit fetch; exactly one `/v1/chat/completions` request, correct model and prompt, decoded `production-default` output.
- `packages/core/test/aisdk.test.ts`: data-only AI SDK authentication classification (Authentication, nonretryable). The malformed response-body scenario is restored in the same `Object.entries` table by the first edit.
- The existing effective telemetry-control test was not duplicated; it already preserves the relevant assertions and adaptive control.

The old Splash route-level throwing-observer assertion remains deliberately rehomed to S5; the standalone throwing publication-observer assertion remains S1.

Core focused gate: 169 pass, 0 fail across 8 files. Core typecheck: exit 0.

## R05 — supplementary Core failures

Actual `/bin/bash`: `GNU bash, version 3.2.57(1)-release (arm64-apple-darwin25)`.

Reproduction from a temporary directory outside the repository:

```text
[[ -n <(printf reached > marker) ]]; wait "$!"
/bin/bash: wait: pid 137 is not a child of this shell
exit 127; marker content: reached
```

```text
scan_probe() { printf "executed\n" >&2; }; printf "%s" "$(probe() case value in value) scan_probe;; *) scan_other;; esac; probe)"; wait
/bin/bash: command substitution: line 0: syntax error near unexpected token `newline'
/bin/bash: command substitution: line 0: `probe() case value in value'
```

Affected suites with the current package-local Core test runner:

- `test/tool-shell.test.ts`: 84 pass, 6 skip, 1 fail. The failing "conditional substitutions respect always" case reports `wait: pid ... is not a child of this shell`, exit 127 instead of 0.
- `test/shell-scan/compound-parity.test.ts`: 576 pass, 1 fail. The failing bash compound fixture reports the command-substitution syntax error shown above.

The fixture sources are byte-identical to pinned U (`git diff 9e65f320...` produced no output for both files). The failures are recorded as environment/fixture limitations on macOS Bash 3.2.57; they are unresolved and are not approved as exclusions. No full-Core PASS is claimed.

## Validation summary

- Focused AI gate: 125 pass, 0 fail, exit 0.
- Full AI suite: 2401 pass, 29 skip, 0 fail, exit 0.
- AI typecheck: both projects clean, exit 0.
- Focused Core gate: 169 pass, 0 fail, exit 0.
- Core typecheck: 0 errors across 2,058 files, exit 0.
- MLX focused: 14 pass, 0 fail.
- R03 scope lifetime: 3 pass, 0 fail.
- Focused oxlint on touched source/test files: no findings.
- Prettier check on touched source/test files: clean.
- `git diff --check`: clean.
- Traceability validator: structurally valid (not semantic correctness or Analyze closure).
- Full Core suite was not rerun because only the supplementary two failures were requested and their inputs remain unchanged; the focused Core gate covered the changed shared response-lifetime owner.

Validation logs are stored outside the repository at `Path(tempfile.gettempdir()) / "opencode-016-s1-close-hold"`.

## Governance

- Active topology synchronized to `~/git/opencode`, branch `rebase`, HEAD `8b66b7f11d`, no additional integration worktree.
- Root `AGENTS.md` deletion is an explicit operator decision and remains preserved. No restore, regeneration, relocation or duplication was performed. The conflicting active recommendation in `plan.md`, `research.md`, `spec.md`, `tasks.md`, `maintenance/fork-seams.md` and `contracts/source-ownership-map.md` was amended. Historical audit reports were left as historical evidence.
- Active assertion-preservation rows AF-15, AF-16, AF-28, AF-30, AF-31, AF-33, AF-36 and AF-37 were updated; AF-38–AF-41 record R03, R04 and the Core provenance bridge.
- `s1Execution` now records the actual close-hold worktree, branch, HEAD, commands, counts and limitations.
- T029 remains unchecked. No S2–S6 task, global readiness or Convergence is marked complete.
- No commit or staging was performed.

## Independent targeted S1 closure — 2026-12-01

**Verdict: PASS within S1 scope, with explicit R05 environment limitation.**

The coordinator independently inspected the S1 close-hold source and
negative controls, identified the remaining R03 bridge lifetime defect,
and verified its final correction against the actual execution bundles.

- R01: RequestInit custody, mandatory redirect/timeout policy and
  transport identity are preserved.
- R02: actual response provenance and fixed fallback for unproven
  origin or response lineage are preserved.
- R03: the earlier negative control failed specifically with
  R03_BRIDGE_SETUP_NOT_RELEASED. Final implementation cancels the
  bridge, registers its release without an interruption window,
  and defers timed SSE channel acquisition until downstream demand.
- R04: historical production-graph and AI SDK error-classification
  keepers are restored. Earlier unaffected evidence is retained.
- R05: the operator explicitly accepts the two documented supplementary
  failures on macOS GNU Bash 3.2.57 as environment/fixture limitations:
  tool-shell.test.ts, conditional substitutions respect always
  (process-substitution wait exits 127); and
  shell-scan/compound-parity.test.ts, Bash compound substitution
  syntax error. The underlying shell failures were independently
  reproduced outside OpenCode and affected fixture sources match U.
  No test deletion, assertion weakening, scanner modification or
  Full Core PASS is authorized.

### Final R03 keeper evidence

The final scope-lifetime scenarios distinguish:

- no demand: source acquisition never begins;
- actual demand: interrupted acquisition releases its scope;
- acquired but unread body: zero reads, one cancel, unlocked reader,
  one consumer_cancel summary, zero chunks and no invented deadline;
- interruption before first frame without demand: abort summary,
  zero reads/chunks, one cancel and unlocked reader;
- failure before SSE establishment: no summary.

Final validation:
- AI http-timeout/promise/http-hooks: 105 pass, 0 fail,
  390 expect calls, exit 0.
- AI typecheck: both projects clean, 359 and 322 files, exit 0.
- Core session-model-request-hooks: 9 pass, 0 fail,
  33 expect calls, exit 0.
- git diff --check: exit 0.
- Previous full AI run: 2401 pass, 29 skip, 0 fail before
  the final two-file R03 correction; affected tests rerun afterward.
- Previous focused Core run: 169 pass, 0 fail before final R03
  correction; the affected response-hook suite rerun afterward.

Evidence archives:
- opencode-016-S1-final-closure-_0ezvl48.zip
- opencode-016-S1-R03-positive-yhkyirsj.zip
- opencode-016-S1-R03-demand-wl_88is6.zip

Final archive SHA256:
4760cb417962c3bebd72a0b302fc2ed53a41b96efb89888725be5066b1714be0

The final archive passed checksum and archive-integrity verification.
HEAD, index and refs were unchanged across the correction.

S1 T029 is closed. This supersedes the pending T029/R03/R05
dispositions in earlier execution records, which remain historical
evidence.

No global Analyze PASS, full-Core PASS, adaptive default promotion,
S2-S6 acceptance or final Convergence is claimed.
S5 actual-sender freshness, attempt-local observational isolation,
MLX held-readiness independence and runner attachment remain required.
All later slices retain their own static prerequisites and gates.

Active checkout: ~/git/opencode, branch rebase.
No additional worktree or automated Git state change is authorized.
