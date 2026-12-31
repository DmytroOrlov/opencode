# Follow-up to fe9b7066, 2026-12-21

Focused working-tree review on macOS arm64 over `fe9b7066` and upstream `9b31adad`. The [earlier maintenance record](maintenance-9b31ad.md) describes the previous client split and interruption mechanism.

## AI

The live transport fixture started an independent WebSocket call inside HTTP middleware. On the original revision the outer veto ran before the socket could send (suite exit 1). With the fix the server observes one frame, the nested reply completes and only then the outer HTTP claim rejects with zero HTTP sends. The executor keeps the stream claim cleared in middleware. Only its custom fetch path reads the private fetch claim. Same-generation HTTP replacement still rechecks freshness.

A variable carrying legacy recorder options reached a counting fetch once before the fix (suite exit 1). Construction now throws with guidance to use `makeWithLayer`. The testing-only factory passes an unexported package key to the original lazy runtime. The emitted root declaration contains neither the key nor an Effect layer option.

## Client merge experiment

Used Git 2.56 in an isolated bare repository with trees of the real client files. Ran `git merge-tree --write-tree --merge-base=<upstream-tree> <fork-tree> <edited-upstream-tree>` separately for each change. Compared the same upstream index at `9b31adad` against three fork layouts. Checked clean results for the incoming edit and the revised client for the layer guard and SSE return handling.

| Independent upstream edit | 77c811be | fe9b7066 | Revised |
| --- | --- | --- | --- |
| Change fetch documentation from every to each | Conflict | Conflict | Clean |
| Add explicit undefined to the optional signal type | Clean | Conflict | Clean |
| Default the options passed to run in generate to an empty object | Clean | Conflict | Clean |
| Change bytes documentation to decoded binary asset bytes | Clean | Conflict | Clean |

These four probes demonstrate the cost of relocating an upstream implementation. They do not predict future conflict rates.

## Validation

With Python 3.15.3, SIGTERM at the old wait entry and finally lines escaped as `WaitCancelled`. During receipt writing it left an exit-zero archive. The revised wait records signals without raising from the handler. See the [archive boundary](../validation.md#executable-native-profile).

A two-lane fixture used real process groups and the recipe ZIP writer. ForkSync’s read-only `extract_archive` at `71015aa` recognized complete green (0), complete red after typecheck 7 and test 0 (1), and incomplete HOLD (1) after SIGTERM during either receipt or ZIP writing. All four had verified cleanup. A separate signal during evidence copy left identical finalized archives. No batch ran.

The AI typecheck including scanner, TSC equivalent, declaration build, 2,868 AI tests, 672 focused Core tests, Rust AI (734), examples (55) and all-features package (185) passed. The pre-push hook completed 35 uncached tasks. Repository lint reported 68 warnings, zero errors. Oxlint on all six changed TypeScript files reported none. The existing 42-lane selection is unchanged. Full qualification and independent review remain separate.
