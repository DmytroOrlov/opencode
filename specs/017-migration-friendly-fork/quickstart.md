# Quickstart: Migration-Friendly Fork (017) Validation

Package-native validation guide for implementation. Planning executed none of these commands; record actual commands, exit codes, counts, named cases, failures, skips and limitations — never mask failures through pipelines (no `| tail`/`| grep` exit capture). Run from package directories only; do not use bare root `bun test`.

## Prerequisites

- Repository `~/git/opencode`, branch `dev-v2.4.2`, starting HEAD `33681ab40c65a3d62a33ad35f25e6a5f0fff772c`. Preserve the operator's staged Constitution amendment and feature documentation; the implementing agent stages/commits nothing.
- Bun `1.4.4` (`package.json` `packageManager`). Dependencies already installed per package conventions.
- Read [plan.md](plan.md) Evidence Gates G0–G9 and execute existing-behavior reference witnesses **before and after** each corresponding production edit. Write new owner-API tests first and execute them once the API exists; missing new APIs on baseline are not product failures. Sensitivity controls (cached `isCurrent`, unprotected body, wrong URL params, spurious composer restore) are temporary and must be removed before completion.

## S1 — Core (opportunities 1, 2, 4)

```sh
cd packages/core
bun run test test/config/fallback-runtime-intent.test.ts test/session-runner-tool-events.test.ts test/session-runner.test.ts test/session-step.test.ts test/session-telemetry.test.ts test/session-handoff-real.test.ts
bun run typecheck
```

Use named scenario selectors where useful and confirm decisive cases actually execute (non-zero selected count). Expected observable outcomes:

- Config owner: retained observation goes stale on newer identical stage / variant change / matching clear / commit-revision change; `preparationKey` distinct per material change, stable when unchanged; zero protected reads on recheck (staged reads: zero).
- Runner: stale preparation suspended before send ⇒ zero stale physical send, zero `Step.Started`/attempt/telemetry, zero attempt credit; no-eligible decision later superseded ⇒ accepted request uses newer model **and variant**; accepted attribution immutable.
- K-REC-02 witnesses (newer variant and newer identical selection): exactly two preparations, exact second failure, one primary physical request, zero fallback executions, one physical attempt + telemetry; unchanged observation terminates without re-preparation.
- Publisher: uncalled ignored; unresolved false; provider-returned error true; synthetic repair false; failed publication false.
- Recovery veto: separate otherwise-eligible ordinary-retry and distinct-fallback controls each show one physical request, one external execution, zero retry/fallback dispatch, zero durable success, one terminal step failure, repair before step failure, original provider identity preserved; matching positive counterparts show recovery would otherwise occur.
- Decode authority: prefill-only allows estimate; invalid/ambiguous native allows estimate; accepted native during delayed publication blocks later estimates; discarded attempt publishes nothing into same-assistant replacement.
- Regressions: sibling staging, queued-writer cancellation, real handoff, held-MLX-auth no-delay, settlement/continuation without re-execution.

Mandatory SDK regressions on baseline and candidate: run the sibling-host staged fallback variant case (`embedded.test.ts:2333`, actual request while temp writes and renames are zero) and queued-writer cancellation case (`:2468`, host remains open, recovery uses committed state). Confirm named cases actually execute; retain the real handoff case in the Core command above. The full embedded suite is a valid gate; targeted native selectors may be used for pre-edit references:

```sh
cd packages/sdk
bun run test test/embedded.test.ts
bun run typecheck
```

## S1 — FR-054 HTTP witness (AI, test-only)

Strict-bar check first (record result): an existing witness counts only if it combines promptly rejected status + pending body read + executor consumption begun + chunk deadline fired + bounded completion with correct status/error semantics. Located prompt-rejection and successful-stall tests do not meet the bar; reuse them as companions.

```sh
cd packages/ai
bun run test test/http-timeout.test.ts
bun run typecheck
```

Expected: if the gap check so finds, the new test shows prompt 500 headers, pending read reached, still pending before deadline, finite chunk deadline (`chunk: 1_000`, headers/total disabled) completing the request while held, HTTP 500 semantics preserved through `statusError`, clean cleanup. A deliberately unprotected-body diagnostic control must hang (watchdog detection only) to prove sensitivity. Any baseline contract violation: stop and report — do not change production transport. Never attribute the historical pilot finding to HEAD.

## S2 — Managed service (opportunity 3)

```sh
cd packages/client
bun run test test/service-decision.test.ts test/service-reconnect.test.ts test/service-fallback.test.ts test/solid-pty.test.ts
bun run typecheck
```

Expected for **both** Promise and Effect clients: matching-policy adoption; genuine no-response recovery; credential rotation (during probe / between timeouts) invalidates prior observations; timeout evidence never accumulates across owners/credentials; registration change during preparation blocks spawn/terminate/handoff/credential publication; absent→present and present→absent correct; observed-but-unusable refuses with zero signal/handoff/started artifacts; actual spawn/signal/PTY counts observed. If planning disposition flips to retention (FR-030), the same matrix must pass on retained code with the contradiction recorded. No packaged Desktop/F04 claim results from these lanes.

## S2 — FR-037 portable assertions

PTY (`packages/client/test/solid-pty.test.ts`, included above): both replaced URL assertions check protocol, exact origin, exact (prefixed) pathname, empty userinfo/hash and complete sorted parameter entries; accepts reordered parameters, rejects wrong/missing/duplicate/extra parameters, wrong path/origin and credential leakage (sensitivity controls temporary). All other socket/admission/frame assertions unchanged.

Composer (native browser conditions mandatory):

```sh
cd packages/app
bun test --conditions=browser --isolate --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts ./src/session/composer/selection.test.ts
bun run typecheck
```

Expected: only equivalence-proven expectations replaced (actual selected values/writes/failures/report counts); meaningful guarantees retained (exact displaced restore, one report/identity, no committed/ambiguous restore, no superseded write/report, C/B preservation, one-time revert accounting, no D-M cross-owner restore); any unprovable expectation retained with recorded reason; assertion inventory shows no unexplained reduction and no padding.

## Completion gates (after focused passes)

1. Broader affected-package validation where the changed seams require it — once, not repeated unchanged. Record every skip/limitation.
2. Per-group attribution record: after each targeted gate and restoration of all temporary controls, save the **cumulative** source/test patch against pinned HEAD. Run from repository root, once for each group in order (`01-config`, `02-publisher`, `03-decode`, `04-http-witness`, `05-managed-service`, `06-portable-tests`). For example, after Opp 1:

   ```sh
   (
     set -e
     group=01-config
     out=specs/017-migration-friendly-fork/evidence/patches
     mkdir -p "$out"
     git --no-optional-locks -c diff.autoRefreshIndex=false diff --binary --full-index --no-ext-diff --no-textconv 33681ab40c65a3d62a33ad35f25e6a5f0fff772c -- packages/core packages/ai packages/client packages/app packages/sdk > "$out/$group.patch.tmp"
     mv "$out/$group.patch.tmp" "$out/$group.patch"
     shasum -a 256 "$out/$group.patch"
   )
   ```

   Use the matching fixed group name for each subsequent capture. Verify the patch contains only the allowed completed product/test changes; no staged-doc changes are included. Check untracked source/test paths via `git --no-optional-locks ls-files --others --exclude-standard -- packages/core packages/ai packages/client packages/app packages/sdk`; if any authorized new source/test file is absent from the diff, preserve its path and exact bytes alongside that prefix, never silently omit it. Record group disposition, patch path/hash and the relevant validation outcome. Each patch applies to the original pinned tree, not the preceding patch; the first reconstructs Opp-1-only. Later cumulative snapshots preserve overlapping changes without new commits or a new orchestration mechanism. A no-change disposition may repeat the prior bytes.
3. Prepare narrow Keeper/Seam updates reflecting actual ownership and a final skill candidate at `skill/migration-friendly-fork/SKILL.md` within the feature; historical lessons and F04 limits preserved; original study/draft byte-untouched. Include these deliverables in the review candidate, without asserting acceptance in advance.
4. One independent final acceptance over both slices and all deliverables, including the prepared Keeper/Seam updates and final skill bytes (G9). Only after ACCEPT record the accepted identity and make those reviewed skill bytes available for relevant ordinary development (FR-056); do not install before acceptance. Any substantive post-review change needs targeted review.
5. Post-acceptance experiment (FR-055, non-gating): original vs complete qualified feature, skill withheld from both arms; report aggregate effect only.

**Known limits**: deterministic lanes do not close F04 packaged Electron/renderer evidence; helper-level PASS never substitutes for actual send/persistence/lifecycle/ordering evidence; unexecuted controls must be listed as unexecuted.
