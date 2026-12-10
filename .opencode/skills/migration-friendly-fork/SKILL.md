---
name: migration-friendly-fork
description: Use for fork migrations, rebase reviews and private-fork feature design. Preserve observable behavior when upstream moves, replaces or adds a runtime. Use for code and the documentation that carries its guarantees.
---

# Migration-friendly fork development

Read [the fork priorities](../../../docs/fork/contract.md#product-priorities) first. In a directed ForkSync run use the frozen `fork-contract.md`. Follow its topic index for the behavior you are changing. Compare that behavior with what the pinned upstream already provides. For documentation changes, see [where the knowledge goes](#when-the-documentation-needs-to-travel).

For a new feature, follow the normal upstream entry point to the owner that can establish the required fact. For an existing feature, start with a concrete maintenance burden. Find a decision that another component must currently reconstruct, or an ordering rule that repeatedly breaks when upstream moves an await, sender, reader or publisher. Retaining the implementation is a valid outcome when sharing would add modes, competing authority or more coupling than it removes.

## When the implementation disappears or splits

Ask which user action and result would still distinguish the fork if this implementation disappeared. Start from either end of that behavior. A new consumer can bypass a correct shared helper. A parallel implementation can appear while every old path still works. Check the actual target, entry point and consequential effect wherever they change the answer.

For code, prefer a boundary where the caller can use an established fact directly. Carry enough identity to reject a stale result after a delay or replacement. Let the owner of the final effect check facts that can change in transit. Separate intent from admission, completion from publication, and visibility from eligibility when those distinctions matter. Reuse upstream where it already gives the guarantee.

Keep a failure case and a legitimate success that can survive a change of test harness. For example, after replacement at the same address, old work stays retired and new work succeeds. An equivalent observation through a different route is fine. Choose the design, investigation order and size of the change to fit the evidence. These questions are prompts for investigation. No particular sequence, format or abstraction is required.

## Choose the owner with the evidence

Ask what makes the fact true. A caller can request trust, a process can verify it, and a client can authenticate an observation of it. A tool can finish before its result is durable. A stream can end before its attempt settles. Place a decision where the necessary evidence exists. Let adjacent owners consume the smallest meaningful answer and keep their own responsibilities.

Inspect success and the consequential exits. Who consumes an error body? Who owns an accepted operation after its caller disconnects? What happens after a hook suspends, a consumer returns early, a credential rotates or an old callback arrives after recovery? Follow the real runtime path far enough to answer the question that changes the design.

When upstream absorbs part of a feature, identify its guarantees for the relevant paths. Preserve legitimate upstream behavior and add the remaining fork-specific policy at the applicable owner. A replacement is reasonable when the upstream owner cannot provide the guarantee. Count the authorities, state transitions and assumptions a future change must keep consistent. Diff size alone offers little guidance.

## Remove a dependency when possible

Compare the current implementation with a concrete alternative under a plausible upstream change. Name the rule the next maintainer could stop knowing. A helper earns its place when an owner can answer a question once, or when invalid combinations of state cease to be representable. Moving branches behind another name leaves their callers responsible for the same reasoning if callers must still reconstruct the answer.

Keep independent decisions separate. A publisher can attest that all results are durable. The caller may still know that a worker failed and veto retry. Sharing a rule for interpreting a completed observation can help two implementations agree while leaving each responsible for its own side effects. Preserve checks that have to happen again just before sending, replacing or publishing. Keep details local when sharing would require new modes. Never invent missing evidence in an adapter.

## Preserve a witness that can move

Choose a locally plausible wrong implementation. Construct a small case that reaches the actual owner and produces a different observable result. Pair it with a legitimate case that must still succeed. Useful observations include a physical send, an external execution count, committed bytes after reopen, a missing notification on rollback, or a retained client's refusal after same-address recovery.

Hold the relevant operation with a barrier or controlled clock. Verify that the timer fired or the injection ran. Put decisive assertions outside callbacks whose errors are deliberately swallowed. Compare with the old fork for retained behavior and with upstream for inherited behavior. Preserve exact wire or durable shape where consumers rely on it. Private helper names and incidental serialization order can usually vary.

Keep assertions about exact identities, ordering and failure classes when callers depend on them. For a URL whose parameter order is incidental, check its origin, path and complete parameter multiset, including duplicates and exclusions. Only retire an assertion when an equivalent or stronger observation covers it.

## Do not adapt upstream tests to the local machine

Never edit an upstream test's setup, preconditions, fixtures, assertions, or selection to suit OS, filesystem, toolchain, CI, local setup, or flakiness, and never obtain green with skips, failure-erasing retries, weaker equivalents, production workarounds, new exclusions or quarantine, or recipe changes (Constitution Principle IX; see [Validation](../../../docs/fork/validation.md#upstream-tests-are-not-adapted-locally)). Keep legitimate upstream changes. Change a test only for a specific approved fork behavior or revert that requires the difference, reviewing positive and negative coverage and preserving unaffected assertions — including inherited edits. A red platform test is recorded evidence (platform, filesystem, toolchain, raw failure), attributed only from comparable unmodified upstream runs; a blocked required result stays HOLD and an unavailable check is NOT_RUN.

## Check that the observation can catch the error

A recorded request can precede dispatch. A queued event can precede consumption. An independent veto can mask a broken decision. Observe the owner of the disputed fact and follow through to the effect when the risk is in integration. For delayed work, release an old callback after replacement, including reuse of the same visible identity.

For native admission and mounted Web changes, use the [focused observations](../../../docs/fork/validation.md#evidence-after-a-runtime-change). Rebuild first and follow the active sender or UI. Check whether a neighbouring failure class or a second guard masks the regression. Preserve the barrier, result class and external effect separately.

Where a command's own output is reused as evidence, prefer a line the project emits only after its assertions succeeded, and keep durations, pids and paths in separate diagnostics. A copied diagnostic line can change between executions that demonstrate identical behavior. [The native single-probe controls](../../../docs/fork/validation.md#stable-single-probe-controls) pair successful recovery with refusal. The documented body-classification reversal breaks `stall` and leaves `silent` intact.

Trace compound checks through their last stage. If an early failure prevented a later check, run the blocked check separately where possible, then rerun the intact chain. Verify that a changed-file selector includes the candidate you actually reviewed.

When in doubt, try a reversible negative control in isolation. Restore it and rerun the affected check. Reuse existing evidence when it already distinguishes the wrong implementation. Respect the target's validation rules.

## When the documentation needs to travel

Update only the knowledge that changed. Use existing project equivalents of these four locations.

- **Contract** keeps user outcomes and authorized limits. Check the origin of a claimed exception. A candidate can document a limitation without changing its obligations.
- **Keepers** retain a consequential counterexample and the success that rules out a trivial refusal. Preserve the old observation even if the test harness disappears.
- **Seams** point to the current producers, consumers and targets. A missing path is a lead. Surviving paths can still miss a second implementation.
- **Validation** records what the check can distinguish, where it ran and what remains open. Put dated run details in existing history. Keep private traces outside the repository.

Leave an explanation in the feature commit when the rejected alternative would be tempting again. Reuse existing evidence as long as its premises hold. Avoid duplicate records, a compulsory checklist or a prescribed architecture.

## What 017 established

[Feature 017](../../../specs/017-migration-friendly-fork/evidence/g9-acceptance.md) preserved behavior in the reviewed scope. Its four decisions were still identifiable in the subsequent TypeScript migration. The [comparison design](../../../specs/017-migration-friendly-fork/evidence/migration-experiment.md) separates aggregate effects from individual contributions. The assisted migration provides no matched estimate of reliability, cost or skill benefit.

The [original worked examples](../../../specs/017-migration-friendly-fork/skill/migration-friendly-fork/SKILL.md#opencode-examples) explain the tradeoffs behind 017. They include cases where a local implementation or an exact assertion earned its place. That snapshot records the accepted study. The guidance for replacement runtimes above is a subsequent proposal for improving migrations.

Check [the active release conditions](../../../docs/fork/contract.md#original-acceptance-and-open-release-gate) separately. F04 remains open.
