# S4 Contract — Durable Compaction Publication (Option B)

**Slice**: S4
**Primary owners**: `packages/core/src/session/{compaction.ts,projector.ts,history.ts,compaction-background.ts,compaction-subagents.ts}`, `packages/core/src/bus.ts`, `packages/schema/src/session-event.ts`, `packages/client/src/solid/data.ts`, session/fork owners.

## Representation decision

- Retain the exact existing `SessionEvent.Compaction.Ended` and `SessionEvent.Compaction.Published` pair. Do not add a new terminal event, discriminator or transaction subsystem.
- The candidate compaction row is the one physical row. It holds summary, native data, `candidateID`, `summaryID` and `published` state. The pair is a logical publication representation, not two physical message rows.
- New successful writes use the existing `Bus.publishAll` durable tuple transaction:

```typescript
yield* bus.publishAll([
  [SessionEvent.Compaction.Ended, endedData],
  [SessionEvent.Compaction.Published, { sessionID, candidateID, summaryID }],
])
```

- `endedData` carries the existing terminal fields plus projection-required checkpoint evidence additively under the authoritative schema. This is an event-topology requirement, not a complete production patch.
- Individual delivery and replay keep their sequence semantics. The batch does not introduce a batch marker into stored rows.

## Required invariants

1. Durable preparation identity exists before summary recognition; manual `InboxDelivered`+`Started` admission and auto `Started` remain exact.
2. `Ended` completes the exact candidate row with `published:false`; it does not advance checkpoint authority or instruction epoch.
3. `Published` alone validates the exact candidate/summary pair, flips the row to published and advances checkpoint authority/epoch at its sequence.
4. Successful summary generation, readable text, `tail_start_id`, completion or an ordinary later update is not publication.
5. Strict successful finish; `finish:"error"` is not success. Eligibility has one meaning across history, durable row decoding, fork and client projection.
6. Genuine legacy requires all new-format markers absent (`candidateID`, `summaryID`, `published`). Malformed, null, inconsistent, incomplete and `published:false` marker combinations are not legacy and not authority.
7. Model-visible, pending-work and current-response projections remain separate. An early client `Ended` display may show an exact unpublished preparation, never an authoritative checkpoint. Genuine legacy behavior and supported older clients are tested explicitly; automatic compatibility is not claimed from the shared event shape alone.
8. Projector validation is transactional for the whole batch; a second-projector rejection rolls back projection, event log and aggregate sequence together. No precommit notification escapes.
9. Deletion remains an operation-level durable decision. The removal guard survives `persist:false`, fresh sequences and process reopen without enabling the optional event log. Prefer an existing durable record only when its retention and identity semantics are proven; otherwise use a narrow compaction-specific identity/removal record.
10. Fork allocates destination IDs, remaps published-pair references, persists content, then publishes. `keepID` must belong to the actual eligible copied child set; parent-only, beyond-boundary or unsettled references do not preserve a cutoff. Parent-only jobs/subagents are stripped; native provenance is retained.
11. Projection-required retained-range/checkpoint evidence lives in the additive durable `Ended` payload for new writes. Metadata decoding remains for inputs where metadata is actually present; conflicting evidence is rejected.
12. Reader-equivalent content validation includes Unicode whitespace; a full summary without tail is valid; `context: 0` is unknown.
13. Background/subagent/native checkpoint functionality is retained but is not publication authority.
14. Rare consistency checks do not run per token.

## Required positive controls

- Exact pair publication, separate delivery, individual replay and idempotence.
- `Ended` completes an unpublished row; `Published` makes it authoritative; epoch advances only at `Published`.
- Failed/unpublished candidate leaves earlier valid checkpoint usable.
- Durable payload replay reconstructs the intended retained range.
- Genuine full legacy checkpoint remains usable.
- Child-copy remap with a valid `keepID`.
- Background, subagent and native checkpoint content survives.

## Required negative controls

- Second-projector rejection rolls back the whole local terminal batch, including event log and sequence.
- No precommit history/notification or epoch advance.
- `Ended`-only or ended-stream replay never advances authority or epoch.
- Wrong/missing/stale/deleted identity at a fresh sequence rejects.
- Deletion resurrection fails with the event log on and off, after process reopen, and when the deletion transaction fails; removal evidence rolls back with it.
- Malformed marker combinations, `published:true` without a complete pair, and `published:false` without identities never become authority.
- Fork `keepID` absent from the child copy, outside the boundary or excluded as unsettled does not suppress child history.
- Old event-only records with missing `keepID` are not guessed; an uncertain cutoff is not authoritative.
- No per-token consistency work; no new event representation or duplicate authority.

## Validation

Core `session-compaction`, `session-native-compaction`, `session-compaction-transport`, `session-projector`, `session-create`, `session-history`, `session-fork`, `event-manifest`; schema `session-event`; client Solid reducer. Exact commands in `quickstart.md`.

## Unresolved

- Existing durable record choice for the removal guard.
- Trusted legacy snapshot/export availability for old retained-range evidence.
- Exact generated client/Solid reducer ownership.
- No crash/replay/runtime claim.
