# Quickstart Validation: Composer Generation Telemetry

**Feature**: `specs/014-composer-generation-telemetry`
**Date**: 2026-11-28 (post-Analyze remediation)
**Scope**: Validate the deterministic presentation correction, the attempt-qualified lifecycle extension, and the existing response-metadata contract. No live inference or GPU is required.

## Prerequisites

- Current checkout at feature 014.
- Bun and repository dependencies already installed.
- For component tests, Playwright browsers already installed.
- Do not start a second story server unless the component test command requires it; the existing Playwright configuration starts one on demand.
- Do not submit inference requests to the user’s Splash/OpenCode session for these checks.
- Do not run unrelated full package suites by default. Broader mandatory workflow checks remain required where the repository workflow requires them.

## 1. Type, schema, and generated-client checks

```sh
bun run --cwd packages/schema typecheck
bun run --cwd packages/core typecheck
bun run --cwd packages/client typecheck
bun run --cwd packages/app typecheck
bun run --cwd packages/session-ui typecheck
```

Generated-client validation during the intentional uncommitted schema change:

```sh
(cd packages/client && bun run generate)
grep -n "generationState" packages/client/src/promise/generated/types.ts
git status --short -- packages/client/src/promise/generated packages/client/src/effect/generated packages/client/src/effect/api
git diff --stat -- packages/client/src/promise/generated packages/client/src/effect/generated packages/client/src/effect/api
(cd packages/client && find src/promise/generated src/effect/generated src/effect/api -type f -print0 | sort -z | xargs -0 shasum -a 256) > "${TMPDIR:-/tmp}/feature-014-generated.before"
(cd packages/client && bun run generate)
(cd packages/client && find src/promise/generated src/effect/generated src/effect/api -type f -print0 | sort -z | xargs -0 shasum -a 256) > "${TMPDIR:-/tmp}/feature-014-generated.after"
diff -u "${TMPDIR:-/tmp}/feature-014-generated.before" "${TMPDIR:-/tmp}/feature-014-generated.after"
(cd packages/client && bun run typecheck && bun test)
(cd packages/schema && bun test test/event.test.ts test/session-event.test.ts)
```

Verify the generated `SessionTelemetry.data` type contains optional `generationState` with exactly `awaiting-output | output-started | stream-ended`; inspect the diff for scope and unrelated drift. The hash comparison covers the generated file set, including untracked files, and must produce no additional changes on the second generation. The ordinary `check:generated` command compares against the Git index and is only valid when its clean-index preconditions are actually satisfied; do not stage or commit files merely to make it green, and do not hand-maintain competing generated event types.

## 2. Focused unit, schema, and producer checks

```sh
(cd packages/app && bun test --conditions=solid \
  --preload ../ui/test/solid-jsx.ts --preload ./happydom.ts \
  src/session/telemetry.test.ts src/session/telemetry-owner.test.ts src/session/timeline/telemetry.test.ts)
(cd packages/session-ui && bun test src/timeline/generation-telemetry.test.ts)
(cd packages/util && bun test src/session-turn.test.ts)
(cd packages/core && bun run test test/session-telemetry.test.ts test/session-runner.test.ts)
(cd packages/ai && bun test test/mlx-telemetry.test.ts test/splash-telemetry.test.ts)
(cd packages/schema && bun test test/event.test.ts test/session-event.test.ts)
```

Expected:

- The schema accepts `awaiting-output`, `output-started`, and `stream-ended`; rejects unknown values; decodes a legacy payload without the optional field; preserves phase/measurement validation and ephemeral durability.
- The real runner lifecycle test observes one attempt: `start/awaiting-output`, prefill/`awaiting-output`, `output-started` possibly without TPS, `stream-ended` before a blocked local tool is released, and `complete` after successful settlement. A late terminal native measurement is exercised through the existing provider observation fixture if the mock runner supports it, otherwise through the smallest existing compatible seam or complementary deterministic tests, with the production boundary documented. Attempt identity is unchanged; no additional provider request is created.
- The migrated two-attempt retry test preserves every listed assertion (first start/discard identity, second start/complete identity, same AssistantMessage, distinct attempt IDs, increasing sequence, two provider requests) and separately asserts the new intermediate lifecycle snapshots and their ownership.
- The existing observational-failure tests remain passing: `keeps telemetry publication failure observational` and `does not wait for a stalled telemetry completion publisher`. Lifecycle boundary publication failure/stall is covered where applicable without changing inference outcomes.
- The active selector uses `attemptSequence` + `generationState`, never `admittedAt`, `retry.at`, projected message timestamps, or event-ID order. It allows prefill before assistant materialization, shows a valid decode rate over prefill, returns the gap when output has started without a rate, suppresses at `stream-ended`, and never falls back to an older attempt.
- No established `generationState` produces no live value; completed telemetry with a valid terminal rate remains usable for final metadata.
- A start snapshot carrying buffered measurements and generation state preserves both; delayed prefill cannot displace a valid decode rate. Cancellation during prefill or decode removes live presentation and does not become final authority.
- Reducer tests keep complete measurements, discard tombstones, monotonic generation state, and connection reset assertions.
- Formatting preserves locale, one decimal, `~` for estimated/approximate, and rejects invalid values. Formatting tests do not duplicate lifecycle selection.
- `SessionTurn.tokensPerSecond` arithmetic tests remain unchanged.

## 3. Component browser checks

```sh
(cd packages/app && bun run test:components -- component-tests/composer.spec.ts)
(cd packages/session-ui && bun run test:components -- \
  component-tests/session-message-projection.spec.ts \
  component-tests/session-timeline-mobile.spec.ts)
```

Expected composer behavior:

- Prefill at 12/37/91% appears in the single slot while the normal composer is rendered; an accepted `context 100%` remains visible while `awaiting-output` and is not hidden solely because it reached 100%.
- Decode estimate shows `~46.9 tok/s`; native shows `46.9 tok/s`; approximate-native retains `~`.
- After `output-started` but before the first accepted TPS sample, the slot is absent; no `0 tok/s`, placeholder, or retained prefill.
- `stream-ended` removes live telemetry; a late terminal native sample does not restore it.
- Desktop slot is before submit; touch slot is pinned outside the model-controls scroll content. Full formatted telemetry remains visible; existing selector scrolling is preserved.
- Touch action bar controls and labels remain unchanged.
- No reserved width after completion; no new control row; existing model/fallback/variant/attachment/Send/Stop/queue/steer controls remain reachable.
- Optional conventional inline telemetry, when visible, shows the same value; `showWorking()` is unchanged.
- Bounded reproduction does not produce token-by-token or repeated numeric-width churn; one-time appearance reflow is allowed.

Expected final metadata:

- Fixture B's reply footer shows `46.9 tok/s`, does not borrow the earlier request's own `48.0 tok/s`, and omits the old `60.0 tok/s` turn aggregate. The permanent rate row is absent.
- Estimated-only shows `~` and a one-decimal value.
- Missing/invalid/discarded/incomplete/ambiguous rates omit the speed.
- An ordinary single footer never selects the turn’s last assistant; it uses its owning message.
- A genuine grouped row selects the latest successfully completed represented request. A newer successful request with no telemetry causes omission, not an older rate.
- An unrelated later tool-only request is not attached to an earlier text footer.
- Grouped rows use the latest successful relevant attempt without averaging or fallback.
- Duration, Copy, hover/focus behavior, and metadata bounds remain.
- Touch metadata still contains the correctly formatted request-local speed in the DOM and keeps it hidden; `toBeHidden()` alone is not accepted as proof of the value. Absent telemetry is a separate case.
- Optional existing `Used N Thought` header and hover metadata, when both represent the same request, show the same completed final measurement and provenance. The header may retain the final rate after live telemetry ends; an active composer rate does not overwrite it; different represented requests may differ. No new header, row, or tool-only surface exists.
- No permanent `session-generation-rate` row exists.

Expected owner/cache/consumer behavior:

- The focused integration test exercises the actual owner factory and cache/consumer boundary, not only disconnected fake accessors.
- Identity reset, one subscription set, cleanup on disposal, scope-token rejection, active cached live access, inactive/cross-session isolation, timeline-remount preservation, and composer/Working agreement are covered.
- A callback captured during A cannot write into a re-created A after A→B→A.
- The deterministic reconnect sequence is covered: owner selected; `server.connected`; attempt A starts and displays; `server.connected`; A clears; attempt B starts and displays normally; an obsolete identity-scope callback is invoked; B remains unchanged. The owner remains functional after reconnect, not merely empty.
- If a telemetry callback captures the connection epoch, it is renewed when the epoch advances. No per-event transport epoch is invented.
- Switching timelines or remounting does not reset the common owner. Fixture E covers collapse/expand, scroll away/back, and the fifty-switch subscription invariant.

## 4. Deterministic fixture checks

| Fixture | Input | Expected |
|---|---|---|
| A | start/awaiting-output, prefill 12/37/91, estimated 46.9/47.5, native 48.0, complete | Same slot transition; `~` estimates; native precedence; complete removes live; final metadata retains native |
| B | Earlier request-local 48.0, reply-local native 46.9, old turn aggregate 60.0 | Reply footer shows 46.9, does not borrow 48.0, and omits 60.0; permanent row absent |
| C | old attempt followed by new; late old events | Old events affect neither live nor new final metadata |
| D | prefill, decode/output-started, stream-ended, blocked tool, late native, complete, discard/retry/replacement | Live ends at stream-ended; late native no resurrection; discarded not final; replacement final |
| E | timeline switch, reasoning collapse/expand, scroll away/back, fifty switches | Composer stable; one owner/subscription set; no duplicate transcript telemetry |
| F | prefill 91%/awaiting-output, output-started, no accepted TPS, estimated 46.9/output-started | Slot absent in gap; no placeholder; first rate appears without artificial delay |
| G | A fails pre-output and is discarded; retry on M; B admitted/awaiting-output; B prefill; B output-started; B stream-ended; B complete | B prefill not suppressed by A’s projected facts; B output start suppresses prefill; B stream end suppresses live; late A cannot affect B; B final rate attributable |
| Legacy | completed payload without `generationState` | Zero live values; completed final rate remains usable |

These are controlled presentation/lifecycle fixtures. They do not prove which historical Splash frame produced the observed 48.0/46.9 values.

## 5. Manual layout spot check

If the component suite is unavailable, inspect the existing story IDs after starting the story server separately:

```sh
bun run --cwd packages/stories dev --port 6106
```

Then check:

- `opencode-composer-flow--empty-draft`
- `opencode-composer-flow--toolbar-overflow`
- `opencode-composer-flow--narrow-layout`
- `opencode-composer-flow--right-to-left`
- `opencode-composer-touch--states` with `state=working`, `state=steer`, `state=queue`
- `current-session-timeline-rows--response-speed`
- `timeline-compare--compare`

Do not claim a rendered telemetry slot until the story fixture supplies deterministic telemetry.

## 6. Real Splash evidence (deferred, supplementary)

Real-provider correlation remains EQ-2/EQ-3:

- Use an existing safe capture if available.
- Do not submit a new inference request solely for evidence.
- Do not claim the historical 48.0/46.9 values have been reproduced.
- Do not use this as a substitute for the deterministic producer lifecycle test.
- If no capture exists, record the gap and retain a real Splash smoke-validation item for implementation review.
- A speculative measurement/timing backend change requires concrete evidence of an additional calculation, timing, lifecycle, or attribution defect. The narrow `generationState` extension is separately authorized and does not depend on EQ-2/EQ-3.

## 7. S4 final implementation evidence (2026-11-29)

S4 (`T013`–`T022`) was validated on the final source identities. Commands
below are the actual final runs; logs and direct exit codes are retained in
`/tmp/opencode-014-S4-review/checks/`.

| Check | Working directory | Result | Exit | Evidence |
|---|---|---|---:|---|
| `bun test src/timeline/generation-telemetry.test.ts` | `packages/session-ui` | 17 passed, 0 failed, 90 `expect()` calls | 0 | `formatter-final.log` / `.exit` |
| `bun run test:components -- component-tests/session-message-projection.spec.ts component-tests/session-timeline-mobile.spec.ts` | `packages/session-ui` | 26 passed, 0 failed | 0 | `components-final.log` / `.exit` |
| `bun run typecheck` | `packages/session-ui` | No type errors in 379 files | 0 | `session-ui-typecheck-final.log` / `.exit` |
| `bun run typecheck` | `packages/app` | No type errors in 2,438 files | 0 | `app-typecheck-final.log` / `.exit` |
| `bunx prettier --check packages/session-ui/component-tests/session-message-projection.spec.ts packages/session-ui/component-tests/session-timeline-mobile.spec.ts packages/session-ui/src/message/current-message.tsx packages/session-ui/src/message/message-content.tsx packages/session-ui/src/storybook/current-session-story.tsx packages/session-ui/src/timeline-next/row.tsx packages/session-ui/src/timeline-next/stories/session-timeline.tsx packages/session-ui/src/timeline-next/tools/assistant-content.tsx packages/session-ui/src/timeline/generation-telemetry.test.ts packages/session-ui/src/timeline/generation-telemetry.ts packages/session-ui/src/timeline/session-timeline-row.tsx packages/session-ui/src/timeline/session-timeline.tsx packages/session-ui/src/timeline/timeline-row.stories.tsx` | repository root | All matched files use Prettier style | 0 | `prettier-check-final.log` / `.exit` |
| `bunx oxlint packages/session-ui/component-tests/session-message-projection.spec.ts packages/session-ui/component-tests/session-timeline-mobile.spec.ts packages/session-ui/src/message/current-message.tsx packages/session-ui/src/message/message-content.tsx packages/session-ui/src/storybook/current-session-story.tsx packages/session-ui/src/timeline-next/row.tsx packages/session-ui/src/timeline-next/stories/session-timeline.tsx packages/session-ui/src/timeline-next/tools/assistant-content.tsx packages/session-ui/src/timeline/generation-telemetry.test.ts packages/session-ui/src/timeline/generation-telemetry.ts packages/session-ui/src/timeline/session-timeline-row.tsx packages/session-ui/src/timeline/session-timeline.tsx packages/session-ui/src/timeline/timeline-row.stories.tsx` | repository root | No diagnostics | 0 | `oxlint-final.log` / `.exit` |
| `GIT_OPTIONAL_LOCKS=0 git diff --check` | repository root | No whitespace errors | 0 | `git-diff-check-final.log` / `.exit` |

Retained accepted evidence for unchanged dependencies (not rerun for S4):

- S3 composer suite: 50 passed, 0 failed; final narrow-composer tests:
  3 passed, 0 failed.
- S3 shared formatter: 6 passed, 46 expectations.
- S3 final app typecheck: 2,437 files clean, exit 0, final test-file SHA-256
  `895074a30b17dee283d96a88989cb51a3d0345df11669dd4c3429e89e6027ae4`.
- S3 session-ui typecheck, targeted lint/format, 92px slot, 88px composer,
  44px touch row, keyboard operability at 372px/292px/280px.
- S1 schema/producer/generated-client evidence; S2 reducer/selector/owner/
  cache/reconnect evidence; existing `SessionTurn` arithmetic tests.
- S4 did not run Strobe, inference, SDK generation, broad lint, full
  monorepo tests, or unrelated component suites.

### S4 final-rate behavior

- Both renderers use the ordinary footer part's owning `ref().messageID`, not
  the turn's last AssistantMessage.
- The selector selects the latest successfully completed represented request
  before looking up telemetry, requires its own `phase === "complete"` and a
  finite positive decode measurement, and never falls back to an older rate.
- The fixture's reply footer shows `·46.9 tok/s`; it does not borrow
  the earlier request's own 48.0 rate, and the old controlled turn
  aggregate of 60.0 is absent from that footer.
- Estimated and approximate-native values retain `~`.
- A missing owning telemetry lookup omits speed even though the earlier
  response input remains available.
- A later tool-only completed message does not override the text footer and
  gains no rate surface.
- The permanent `session-generation-rate` row is absent in both timelines, and
  no exclusive CSS existed for it. The shared `session-turn-assistant-content`
  spacing remains because it is not exclusively owned by the removed row.

### Fixture A–G / legacy mapping

| Fixture | S4 evidence mapping |
|---|---|
| A | S3 composer sequence retained: prefill 12/37/91, estimated 46.9/47.5, native 48.0, completion cleanup. |
| B | Both renderers: reply-local `46.9`, earlier request-local 48.0 not borrowed, old turn aggregate 60.0 absent from the reply footer; permanent row absent. |
| C | S2 owner/selector retained for stale attempts; S4 selector test places the newer represented request before the older complete. |
| D | S1 producer/S2 reducer and owner retained for `stream-ended`, late native, discard, and replacement; S4 final selector requires completed telemetry, so a `decode`/`stream-ended` attempt cannot supply a final rate. |
| E | S2 owner/cache/remount and fifty-switch subscription evidence retained; S4 static story does not claim real reconnect. |
| F | S2 output-start gap retained; S4 prefill-only complete telemetry omits the final rate. |
| G | S1/S2 retry lifecycle retained; S4 selector attributes the selected physical attempt's own measurement and rejects contradictory duplicate identity. |
| Legacy | S4 selector keeps completed telemetry usable without `generationState`; S2 live selection remains fail-closed. |

### Intentional assertion migrations

- Response footer turn aggregate `60.0 tok/s` → request-local `46.9 tok/s` in
  both renderers, with reply-footer assertions against borrowing the earlier request's own 48.0 rate or displaying the old 60.0 turn aggregate, plus permanent-row absence assertions.
- Missing upstream streaming time → missing owning-request retained telemetry.
  The fixture now keeps both messages' valid streaming timestamps, retains the
  earlier 48.0 telemetry input, and still omits the reply speed. Duration
  `5m 2s` remains.
- The obsolete `selectGenerationRateTarget` test is retired with its last
  permanent-row consumer. Attribution coverage moves to
  `selectFinalGenerationRate` tests for ordinary ownership, genuine-group
  order, duplicates, ambiguity, no-borrow, retry identity, and provenance,
  plus rendered permanent-row absence.
- Mobile formatted value changes from `·60.0 tok/s` to `·46.9 tok/s` while
  `toBeHidden()` is preserved. Absent telemetry remains a separate scenario.

### Preserved rendered assertions

- Response duration `5m 2s`, footer hover opacity/visibility, Copy response
  hover, and metadata bounds at 1000px and 390px in both renderers.
- Touch metadata keeps duration and Copy, keeps the formatted speed in the DOM,
  and keeps it hidden.
- No permanent generation-rate row and no new tool-only rate presentation.
- A static story with an absent lookup represents telemetry loss after
  reset/reload; it does not claim to prove real reconnect behavior. The S2
  owner tests remain the evidence for that boundary.

### Approved exceptions and remaining limitations

- The incomplete Strobe comparison is an operator-approved nonblocking
  exception, not a performance PASS. S4 did not execute Strobe.
- The 280px composer stress-case partial visibility with keyboard reachability
  remains accepted from S3.
- EQ-2/EQ-3 real-provider correlation remains open; no historical Splash frame
  reproduction is claimed.
- The optional completed `Used N Thought` header is omitted because the
  thoughts-only branch renders individual `ThoughtRow`s and the existing
  `UsedTitle` is in a different, unreachable branch. The precise structural
  rationale is in `plan.md`.

## 8. Completion evidence to record

- Schema and generated-client check results.
- Focused unit/producer test results, including the deliberate retry-test migration and preserved assertions.
- Component test results and any intentionally migrated assertion.
- Manual layout result for desktop, narrow desktop, touch, docked/undocked touch, and RTL.
- Confirmation that no `session-generation-rate` element remains.
- Confirmation that touch speed remains hidden with its formatted DOM value preserved.
- Confirmation that missing `generationState` fails closed for live and does not break completed final metadata.
- Evidence disposition for EQ-2/EQ-3/EQ-4 and any new finding.
- Confirmation that no claim of historical Splash frame reproduction is made.
