# S6 Contract — Composer, Model-Pair and Timeline

**Slice**: S6
**Primary owners**: `packages/app/src/composer/selection.ts`, `packages/app/src/session/composer/selection.ts`, `packages/app/src/providers/models/{fallback-update.ts,selection.tsx}`, `packages/app/src/session/telemetry*.ts`, `packages/app/src/session/timeline/telemetry.ts`, `packages/session-ui/src/timeline/generation-telemetry.ts`, Lab fixtures.

## Required invariants

1. Provider-plus-model identity, ignoring variant; same identity never both slots after one selection.
2. Symmetric exchange from either picker; no swap/clear control; selecting a neither-slot model changes only that slot.
3. Variant preservation/clearing; named variant wins; model-only selection writes no variant; preview agrees.
4. Explicit `None` vs inactive `Same model`; accessible description; saved fallback not rewritten; reverts when collision ends; composer/recovery effectiveness agree.
5. FR-070: immediate user-action-order display; newer selection accepted without waiting for earlier persistence and supersedes pending exchange compensation; per-owner persistence ordering/stale suppression; fallback owner serializes without late overwrite; no global action queue or cross-owner settlement barrier.
6. FR-071/D-M failure classes remain distinct:
   - Direct fallback-only failure does not alter primary.
   - Direct primary failure uses owner-local rollback and does not alter fallback.
   - A still-current exchange may compensate only after the relevant fallback write is positively established as precommit, or authoritative reconciliation establishes validity.
   - Uncoded network rejection or client cancellation is not precommit proof.
   - Committed or ambiguous server outcomes are reconciled against the authoritative owner, not rolled back as if uncommitted.
   - A superseded exchange restores nothing.
   - An asynchronous coalesced primary workspace save failure is reconciled by the primary owner alone and may leave a different valid pair requiring manual correction.
7. One report; bounded compensation; no retry loop; no false durable restoration; newer intent wins. Documented A/B → exchange B/A → primary C → older fallback precommit rejection = C/B unless a later fallback write succeeded.
8. One non-durable action-scoped exchange phase; no second store/queue/lock/transaction/durable pair.
9. Primary session/draft scoped; fallback/None global; reload only confirmed values; acknowledgment-window expiry not failure.
10. One session telemetry owner; one compact composer slot; prefill/decode share; live ends at `stream-ended` with no reserved space; no permanent completed-rate row. Working itself remains; the optional duplicated live rate beside Working is omitted.
11. Final metadata: latest successfully completed represented physical attempt; approximation marker; Copy/duration/touch preserved; no turn aggregate/average/borrow; ambiguous omitted. The optional redundant completed-header rate presentation is omitted.
12. Both timelines, keyboard, focus, responsive/touch, RTL/LTR, Lab fixtures.

## Historical evidence retained

The L implementation's full predicate is retained as causal evidence: monotonic workspace save failure ID, exact failed payload, exact session model/variant, current exchange ownership, and no superseding successful save. The primary-workspace-save-triggered two-owner restoration is retired by D-M; its causal record remains in `maintenance/fork-keepers.md` and the historical assertion record. The removed production shapes are the `recordFailure` plumbing in `providers/models/selection.tsx:578,764–769`, payload matching and workspace observation/compensation-settlement in the L composer owners (`session/composer/selection.ts` and `composer/selection.ts:515–574,687,830`). Direct owner rollback, fallback-triggered compensation, the persistence serializer, authoritative reconciliation and C/B remain.

## Required positive controls

- Exchange both directions; identity collision; variants; None/Same model; hidden/default; newer selection supersedes pending exchange; fallback serialization without late overwrite; C/B sequence; direct failure isolation; proven precommit compensation; ambiguous-outcome reconciliation; superseded non-restoration; one report.
- Telemetry slot continuity; stream-end cleanup; final rate; both timelines; accessibility/layout; Lab fixtures.

## Required negative controls

- No same model both slots, separate swap/clear, variant borrowing, named-variant override, model-only variant write, preview disagreement.
- No global action queue/cross-owner barrier, second store, late overwrite, superseded compensation restore, multiple reports, false durable restoration, ambiguous-commit-as-rollback.
- No cross-owner restore from a coalesced primary workspace save failure.
- No None/Same-model conflation, composer/recovery divergence, permanent rate row, Working-dependent live telemetry, duplicated live rate beside Working, redundant completed-header rate, turn aggregate/average/borrowed rate, reserved layout, control loss.
- Working indication, hover, Copy, duration and touch behavior remain.

## Validation

App selection/variant/telemetry/timeline; component composer; browser model selection; session-ui generation-telemetry/projection/mobile; Lab fixtures. Exact commands in `quickstart.md`.

## Unresolved

- Exact Lab fixture mapping.
- App unit harness condition (`--conditions=browser` instruction vs current local `package.json` `--conditions=solid`).
- No app/component/browser runtime claim.
