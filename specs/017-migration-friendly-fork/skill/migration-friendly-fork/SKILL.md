---
name: migration-friendly-fork
description: Design a new private-fork feature or refactor an existing one so future upstream changes are easier to integrate while preserving product behavior. Use for choosing owners, removing semantic dependencies and designing portable regression witnesses.
---

# Migration-friendly fork development

Start with the behavior the fork owes its users and the behavior the pinned upstream already provides. Use the project's accepted scope decisions, including supported old data, runtime boundaries and known evidence limits.

For a new feature, follow the normal upstream entry point to the owner that can establish the required fact. For an existing feature, start with a concrete maintenance burden. Find a decision that another component must currently reconstruct, or an ordering rule that repeatedly breaks when upstream moves an await, sender, reader or publisher. Retaining the implementation is a valid outcome when sharing would add modes, competing authority or more coupling than it removes.

## Choose the owner with the evidence

Ask what makes the fact true. A caller can request trust, a process can verify it, and a client can authenticate an observation of it. A tool can finish before its result is durable. A stream can end before its attempt settles. Place a decision where the necessary evidence exists. Let adjacent owners consume the smallest meaningful answer and keep their own responsibilities.

Inspect success and the consequential exits. Who consumes an error body? Who owns an accepted operation after its caller disconnects? What happens after a hook suspends, a consumer returns early, a credential rotates or an old callback arrives after recovery? Follow the real runtime path far enough to answer the question that changes the design.

When upstream absorbs part of a feature, identify its guarantees for the relevant paths. Preserve legitimate upstream behavior and add the remaining fork-specific policy at the applicable owner. A replacement is reasonable when the upstream owner cannot provide the guarantee. Count the authorities, state transitions and assumptions a future change must keep consistent. Diff size alone offers little guidance.

Demonstrated examples from feature 017:

- Config, not the recovery runner, answers whether a fallback observation is still current. The runner consumes the selection, a per-execution currency recheck and a preparation identity, and no longer reconstructs staged/committed provenance or revision rules.
- The tool publisher, not the runner, answers whether every called tool has a durable result. The runner consumes that affirmative fact and keeps its own retry/fallback/cancellation decisions.
- The generation attempt keeps one representation of accepted provider-native decode (the accepted measurement itself), so no duplicate acceptance flag can drift from it.

## Remove a dependency when possible

Compare the current implementation with a concrete alternative under a plausible upstream change. Name the rule the next maintainer could stop knowing. A helper earns its place when an owner can answer a question once, or when invalid combinations of state cease to be representable. Moving branches behind another name leaves their callers responsible for the same reasoning if callers must still reconstruct the answer.

In 017 the forgettable rules were concrete: a replacement runner no longer needs Config's staged/committed freshness protocol; a replacement runner no longer decodes settlement counts into durable-result evidence; both managed-service clients no longer independently order stale-observation rejection, policy refusal and timeout recovery; a telemetry editor no longer updates an accepted-decode boolean beside the measurement it duplicates. Each removal was justified by the burden disappearing from the consumer, not by a smaller diff.

Keep genuinely independent facts separate. Authorization to send, evidence of delivery, durable publication and permission to retry can have different owners. A joined tool-fiber defect vetoes recovery independently of what a publisher recorded; a publisher fact alone never authorizes retry. A cross-process notification has an observation interval. A persisted event needs to carry the evidence a later reader can recover. An adapter that invents missing evidence changes the product.

## Share interpretation narrowly; keep effects at their owners

When two implementations interpret the same completed evidence, sharing the synchronous interpretation can remove duplicated ordering reasoning — in 017, one stale/refused/current decision over a completed probe and a fresh registration reread, shared by the Promise and Effect clients. The boundaries matter:

- Keep absence/shortcut semantics at the caller when they differ, and keep every later reread before a consequential effect (spawn, signal, handoff, termination, credential publication) at its existing owner. A shared interpretation of completed evidence is not a universal lifecycle interpreter.
- Do not reinterpret one fact as another: an observed response with an unusable or timed-out body is not genuine absence; policy refusal precedes timeout recovery.
- Leave trivial runtime-local arithmetic local when sharing it would need a new state shape or lifecycle abstraction. Owner-qualified identity (`sameOwner`, password included) was already the shared fact; the counter stayed with each runtime.
- Distinct administrative operations (expected-address incumbent checks, checked administrative stop) are not modes of the shared helper.

Retaining both implementations is the correct disposition when the shared shape would require special cases that recreate the coupling it removes. Record the contradiction with source evidence rather than forcing the abstraction.

## Preserve a witness that can move

Choose a locally plausible wrong implementation. Construct a small case that reaches the actual owner and produces a different observable result. Pair it with a legitimate case that must still succeed. Useful observations include a physical send, an external execution count, committed bytes after reopen, a missing notification on rollback, or a retained client's refusal after same-address recovery.

Hold the relevant operation with a barrier or controlled clock. Verify that the timer fired or the injection ran. Put decisive assertions outside callbacks whose errors are deliberately swallowed. Compare with the old fork for retained behavior and with upstream for inherited behavior. Preserve exact wire or durable shape where consumers rely on it. Private helper names and incidental serialization order can usually vary.

Portable assertions, demonstrated in 017:

- A serialized handshake URL depends on query-parameter ordering, which is incidental. Assert semantics instead: protocol, exact origin, exact (prefixed) pathname, empty userinfo/fragment, and the complete sorted parameter entries — names, values and multiplicities, no extras. That accepts reordered equivalent parameters and rejects wrong, missing, duplicate or extra parameters, wrong path/origin and credential leakage, while ticket/header/socket behavior assertions stay unchanged.
- Replace an implementation-shaped assertion only where an existing fixture proves the same guarantee behaviorally at an equal or stronger strength. In 017 the composer reducer's state/effect objects were retained: they are the pure transition's output contract to its driver (exact displaced restoration, one-time reporting and failure identity, no restoration after committed/ambiguous outcomes, no superseded writes/reports, one-time revert accounting, no cross-owner restoration for primary-side failures). A driver-level browser fixture proved some of these guarantees, but not the failure-class distinctions, variant-exact restoration or attempt/claims scoping the reducer assertions pin, and no equivalent fixture existed that could replace them without substantial new harness. Retention with a recorded reason beats a weaker replacement.
- Exact contract surfaces (terminal event identities and ordering, versioned wire fields, persisted shapes) stay exact. Portability applies to incidental representation, not to contracts consumers rely on.

A helper-level PASS is insufficient where correctness depends on a physical send, persistence, a lifecycle effect or publication ordering. Reach the actual owner and its consequential effect: accepted-attempt spans/telemetry, real spawn/signal/PTY counts, durable config values, report counts.

## Prove sensitivity at the fact owner

When a decisive witness is missing, establish the expected existing behavior first, then show the assertion distinguishes a plausible incorrect implementation — for example with a bounded temporary negative control, restored afterwards with the affected cases re-run. Lessons demonstrated in 017:

- Request recording can precede physical acceptance: a test double that records at script-take time is not proof of dispatch. Accepted-attempt evidence must come from the acceptance owner (spans, telemetry identities, selected-sender attribution).
- Settlement publication is not dispatch credit: a step-started event published at settlement does not prove which preparation was physically accepted.
- An output-started telemetry event can be queued before the downstream consumer runs; it is not proof the estimator consumed output. Barrier on the actual consumption point.
- A separate independent veto can mask a defective predicate at a downstream boundary. In 017 a settled-as-resulted publisher mutation was invisible at the runner because the joined-fiber defect independently vetoed recovery. Prove sensitivity at the fact owner (the publisher) without weakening the independent veto.
- Late producer callbacks must be exercised after discard and replacement — including a replacement sharing the same identity — not inferred from sequential successful attempts.

These are diagnostic techniques for establishing witness sensitivity, not a mandatory ceremony for every change. Where existing executed evidence already distinguishes the plausible wrong implementation, reuse it.

## Keep causal knowledge where it belongs

Use the repository's existing authorities. A Contract records required outcomes and approved limits. Keepers retain a tempting alternative, the condition that triggers its failure, the mechanism, the observable wrong result, the assertion that distinguishes it and a safe approach. Seams locate today's owner, API and runtime. Other projects can use their existing equivalents.

Explain an unexpected rejected alternative in the feature commit while the evidence is fresh. Link the existing Keeper when it already captures the lesson. Update the maintained record only when the behavior, causal knowledge or owner actually changes. When a dependency disappears, preserve the historical reason and the still-applicable product witness, and make clear which rule future consumers no longer need to reconstruct.

## Demonstrated lessons vs. open hypotheses

Keep these distinct in every report:

- **Demonstrated in 017**: the four ownership changes preserved required behavior under the executed both-runtime, publisher/runner, attempt-level and transport witnesses named in its validation record, with no assertion weakened beyond the recorded equivalent-or-stronger PTY replacements. That is evidence about this change, on this baseline.
- **Still a hypothesis**: that removing these reasoning burdens improves future upstream-migration reliability. No migration comparison has measured it yet, and no percentage of future migration success is an acceptance criterion. The first post-qualification comparison (original fork vs. the complete qualified feature, skill withheld from both arms, equivalent non-treatment inputs) estimates only the aggregate effect of the source/test changes; it establishes no individual causal contribution. Opportunity-isolation and skill-contribution questions require separately designed comparisons.

Do not let the hypothesis inflate the claim, and do not let the absence of a migration experiment block a change whose preservation is demonstrated.

## OpenCode examples

- In `specs/007-splash-adaptive-sse-timeout/research.md` the read policy belonged to the V1 fetch wrapper. At the 016 endpoint the native executor owns timed body consumption. The transferable rule is one policy per eligible pending read. The old wrapper location is historical. Feature 017 added the missing witness for the unsuccessful-body case inside that retained executor (`packages/ai/test/http-timeout.test.ts`): prompt rejected status, executor consumption begun, a controlled pending read, the finite chunk deadline (no competing header/total deadline) completing the request while held, and HTTP status semantics preserved.
- The original resilience commit explains how successful-looking summary text or an ordinary update could make incomplete work hide history. K-CMP-01 and K-CMP-04 retain the causal lesson. The exact publication pair and durable retained-range evidence are observable in `packages/core/test/session-compaction-publication.test.ts`.
- The original telemetry commit explains why prefill cannot suppress a decode estimate and why asynchronous publication order cannot decide source authority. K-TEL-01 preserves the retry/late-callback case. The original messages are in `specs/016-upstream-contract-preservation/audit/original-commit-messages.txt`, and the active Keepers are in the sibling `maintenance/fork-keepers.md`.
- `specs/v2/event-stream-architecture.md` shares encoded frames while retaining a separate overflow outcome per connection. Sharing the expensive work preserves independent subscriber failure boundaries.
- Feature 017 implemented the study's Config-observation idea: the owner that resolves the effective fallback selection also supplies its currency recheck and preparation identity (`observeRuntime` in `packages/core/src/config/fallback.ts`), while the runner keeps served-model identity, recheck timing at preparation/send boundaries, and dispatch credit. The transferable rule is to move the recheck question to the evidence owner — not this exact API, which a more capable future design may supersede with a simpler proven shape.
- Feature 017 also showed the retention path: composer reducer assertions stayed because no existing fixture proved them equivalently, and timeout arithmetic stayed runtime-local because the shared interpretation already removed the duplicated reasoning. A simpler proven solution, a different harness, or no change at all can each be the right outcome; the evidence decides.

Residual release gate F04 remains OPEN. Nothing in this skill closes it or substitutes deterministic lanes for the unexecuted packaged evidence.
