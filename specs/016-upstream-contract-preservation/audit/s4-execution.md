# Feature 016 S4 execution

Executed 2026-12-02 on `rebase`. The accepted S3 package tree was `090b882a7fcf4c5b8587bd52190cd049fe5ea298`; the working HEAD was `0e5750a97a` (the two Spec Kit commits above S3). The pinned upstream/local bases remained `9e65f320a08ceb93528a22d718a4b3504a6a09b5` and `75eac78b27f20096e95b832034208aab0882693f`. Spec Kit prerequisites resolved this feature and its supporting artifacts. No implementation hook is registered.

## First edit and transactional owner

The first substantive source edit was the prepared seed over exactly five files:

- `packages/schema/src/session-event.ts`
- `packages/schema/src/session-message.ts`
- `packages/core/src/session/compaction.ts`
- `packages/core/src/session/runner/llm.ts`
- `packages/core/src/session/message-updater.ts`

It restored the historical `Compaction.Published` event, the candidate/summary/published row markers, candidate ownership, terminal writer pair and real manual admission call sites, while retaining upstream background/job/subagent/native compaction behavior. The seed verified the eight source identities before writing.

The transaction owner is the existing `Bus.publishAll` immediate SQLite transaction. Every identity claim, message insert/update, published flag and instruction-epoch advance runs inside that transaction. `Bus` notifies only after commit. A later projector rejection therefore rolls back event rows, aggregate sequence, message row, checkpoint and newly claimed identities together; no precommit notification exists.

## Durable identity registry

`SessionCompactionIdentityTable` is a narrow SQLite registry in `packages/core/src/session/sql.ts`. It records used identities only; it is not a second publication state machine and carries no publication or checkpoint authority. Its primary key makes candidate and summary IDs one global uniqueness namespace. It deliberately has no foreign key to `SessionTable` or `SessionMessageTable`, so session deletion, revert, message deletion, cascade deletion, `Bus.remove` and reprojection cannot release an identity.

Claims happen only in the projection transaction:

- `Compaction.Started` claims its candidate and inserts the running row in the same step.
- `Compaction.Ended` claims the exact distinct summary identity for that candidate.
- `Compaction.Published` validates the exact reserved pair before setting `published: true`.
- Fork claims both destination identities before its copied rows commit.
- `insertMessage` rejects a reserved identity unless it is the Started event's own exact candidate insertion.
- Message updates remain session- and type-qualified and cannot recreate a missing row or retype a reserved identity.

The decisive control is a new Started at a fresh sequence after deleting the row and aggregate event history, then closing and reopening a real persistent SQLite file with `persist:false`. It rejects from the durable registry; optional `EventTable` retention is never consulted.

## Retained-range evidence and replay

`Compaction.Ended.data.checkpointMetadata` is additive evidence in the existing terminal event. The writer writes an explicit object, including `{}` for a proven full summary, and the projector stores the merged metadata on the row. Outer event metadata is still validated when present; contradictory `keepID` or recent text rejects transactionally.

Projection validates that a required `keepID` is a valid message ID, belongs to the same session, is earlier than the candidate row, and is not another checkpoint. Invalid, missing or later references cannot silently become a full summary.

`Compaction.Ended` is preparation only for a candidate-bearing result: it creates a completed `published:false` row and does not advance the instruction epoch. `Compaction.Published` alone promotes that exact completed, unpublished pair and advances the epoch at the Published sequence.

An old event-only replay without retained-range evidence is marked with local projection evidence (`legacy-replay-unproven`) through the narrow `Bus.Replay` context. It remains nonauthoritative, does not advance the epoch and cannot suppress the prior transcript or an earlier valid checkpoint. An explicit `{}` from the new writer is different from absent evidence. Stored genuine full legacy rows and native windows with their own evidence remain usable.

## Migration and reopen proof

The forward migration `20261202122935_compaction_identity` creates the registry and its owner index. It backfills only exact evidence:

- retained message rows whose candidate ID equals the row ID;
- completed message rows with a distinct exact summary ID;
- retained event candidates and Ended/Published summary pairs when `EventTable` evidence still exists.

A row without markers cannot acquire an invented historical identity. If both message-row and event evidence were lost before migration, that identity is unrecoverable; it is documented rather than fabricated. The migration has no cascading foreign key to sessions or messages.

`bun run migration --check` passed. `database-migration.test.ts` applies the migration to seeded message/event rows and asserts exact backfill and an empty `PRAGMA foreign_key_list`. The publication suite reopens a real temporary SQLite file and proves `persist:false` deletion plus reopen cannot resurrect a claimed identity. Database creation and migration paths both passed.

## History eligibility

One policy in `history.ts` classifies raw rows before decoding:

- genuine legacy: all of `candidateID`, `summaryID`, `published` absent;
- new authoritative: valid distinct candidate and summary IDs, candidate equals the row ID, `published === true`, completed and readable;
- every other marker combination, including explicit nulls, is nonauthoritative.

Absence is checked by property existence, not `json_extract(...) IS NULL`. Text usability uses JavaScript `trim`, including Unicode whitespace. Native content uses the existing `NativeWindow` decode and model-compatibility rules.

`latestCompaction` keeps the indexed session/type/sequence lookup, inspects only checkpoint rows newest first and falls back before an invalid candidate. `messageEntries` applies the same predicate, skips completed nonauthoritative candidates without breaking the rest of the transcript, and keeps failed/unsettled rows as non-summary entries. Synthetics, incomplete assistants and direct runner conversion use the same authority/content rules. Native fallback, part hydration, blob refs, instruction baseline and pending tools are retained.

A completed but unpublished row can remain physical while model history keeps the prior checkpoint. Pending work remains inbox-owned and current-response selection still ignores preparation.

## Writer completion

Textual compaction now requires an explicit successful `stop` finish. A text-bearing EOF without a successful finish, `tool-calls`, unknown/error, length and content-filter finishes cannot become a textual summary. Hook-supplied summaries and native replacement windows each validate reader-equivalent content before acceptance. Existing provider-error retry classification is unchanged.

Started and interruption-handler installation remain under one uninterruptible boundary. Automatic interruption publishes one failure naming the exact candidate. The manual runner owns its delivered inbox item; before cancellation cleanup publishes a failure, it verifies that the same candidate row is still running. A committed successful pair is therefore never downgraded by a late interrupt. A skipped compaction opens no candidate and gets no failure row. Stale-running settlement uses the historical candidate when present and the genuine legacy lane otherwise.

## Fork and client

Fork retains upstream `projectFork`, batch copying, split parts, blob externalization and deterministic destination IDs. It copies only settled, authoritative checkpoints. A published pair gets a destination candidate derived from the copied row identity and a distinct deterministic summary identity; both are claimed before insertion. `keepID` remaps only through a parent-to-child map of rows actually copied. An unmappable keepID stays dangling, so the child checkpoint is nonauthoritative and cannot suppress copied ordinary history or an earlier checkpoint. Parent-only subagents/background lists are stripped; native provenance is retained.

The Solid reducer records the exact candidate on Started with `published:false`, treats Ended as an unpublished preparation, and adds `session.compaction.published` as the only promotion. Wrong/missing pairs use the existing message refresh/invalidation owner instead of fabricating a row. Repeated Ended cannot downgrade a published row. Existing pending inbox removal, optimistic sends and unrelated upstream behavior are retained.

## Targeted closure (F01/F02)

F01 replaces the duplicated replay/epoch rules with one local evidence predicate. A replayed `Ended` is evidence-bearing only when it has explicitly validated `checkpointMetadata` or a usable self-contained native window with its producer model identity. Missing metadata still never implies a full textual summary. A genuine legacy native replay restores its replacement window and epoch; a candidate-bearing native replay remains preparation until its exact `Published`.

Within `Bus.Replay` only, the exact historical `Published` for an evidence-unproven textual pair is consumed after the ordinary pair, session, content and state checks. It records `published:true` on the existing row while retaining `UNPROVEN_LEGACY_EVIDENCE`, does not advance the epoch, and remains excluded from history, direct model conversion and fork authority. Live publication of that marker still rejects, as do fresh duplicate or wrong-pair publications. Subsequent legitimate events replay at the next sequence. The Solid reducer refreshes authoritative stored state instead of locally completing a candidate without durable evidence or promoting an evidence-unproven row.

F02 applies the existing reserved-identity guard to ordinary fork rows, which bypass `insertMessage`. A deterministic destination identity reserved before the fork now makes the actual copied-row batch fail and roll back the child session and rows. The existing published-pair claims, split parts and blob refs remain unchanged. The fork keeper now also exercises a `keepID` that exists in the parent but is excluded from the child copy because its assistant row is unsettled; the copied checkpoint remains physically present but nonauthoritative, preserving the ordinary child prefix.

## Validation

Evidence directory: `/private/var/folders/yg/jt10cw_114z0fdrh_bmbzlsh0000gn/T/opencode-016-s4-run`. Every raw log records argv, cwd, Bun version, start/finish, exit code, stdout and stderr. The focused restored/publication keepers are in `targeted-closure/core-targeted.*` (128 pass / 0 fail / 559 assertions) and `targeted-closure/client-targeted.*` (27 pass / 0 fail / 103 assertions).

| Gate | Pass | Fail | Assertions | Evidence |
| --- | ---: | ---: | ---: | --- |
| Core final S4 focused gate (11 files) | 283 | 0 | 1067 | `logs/core-final.*` |
| Database creation/migration paths | 27 | 0 | 46 | `logs/database-creation.*` |
| Schema event/manifest gate | 13 | 0 | 96 | `logs/schema-final.*` |
| Client reducer gate | 76 | 0 | 314 | `logs/client-final.*` |
| **Total** | **399** | **0** | **1523** | |

Six affected package typechecks passed: core (1,109 files), schema (136), client (188), protocol (163), server (513) and app (2,563). `migration --check`, focused Prettier, oxlint and `git diff --check` passed.

The authoritative protocol/client generators ran twice. Both runs produced 45 stable generated paths with an empty hash diff (`generated/gen-1.hashes`, `gen-2.hashes`, `hashes.diff`, exit 0). Their schema inputs were unchanged by the targeted closure, so that evidence is reused.

The targeted-closure package snapshot contains 6 changed paths over base `fbfb9715ba431e9a3d0d69d0310a2659a76560a0` with digest `e3e13c84cb00a25a212f800af46535e7f4ba4e08036c43330127443e094a5736` (`targeted-closure/source-snapshot.json`, `targeted-closure/source-hashes.txt`). The structural traceability validator passed after the S4 task/evidence update.

## Limits

- T065 independent S4 review remains open. This execution does not self-accept the slice.
- Live fallback dispatch, recovery and attempt telemetry remain S5.
- Packaged Desktop F04 remains deferred to Convergence.
- An identity whose message row and retained event evidence were both lost before this migration cannot be reconstructed; no identity is invented.
