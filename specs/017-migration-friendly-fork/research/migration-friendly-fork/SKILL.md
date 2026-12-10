---
name: migration-friendly-fork
description: Design a new private-fork feature or refactor an existing one so future upstream changes are easier to integrate while preserving product behavior. Use for choosing owners, removing semantic dependencies and designing portable regression witnesses.
---

# Migration-friendly fork development

Start with the behavior the fork owes its users and the behavior the pinned upstream already provides. Use the project's accepted scope decisions, including supported old data, runtime boundaries and known evidence limits.

For a new feature, follow the normal upstream entry point to the owner that can establish the required fact. For an existing feature, start with a concrete maintenance burden. Find a decision that another component must currently reconstruct, or an ordering rule that repeatedly breaks when upstream moves an await, sender, reader or publisher. Retaining the implementation is a valid outcome.

## Choose the owner with the evidence

Ask what makes the fact true. A caller can request trust, a process can verify it, and a client can authenticate an observation of it. A tool can finish before its result is durable. A stream can end before its attempt settles. Place a decision where the necessary evidence exists. Let adjacent owners consume the smallest meaningful answer and keep their own responsibilities.

Inspect success and the consequential exits. Who consumes an error body? Who owns an accepted operation after its caller disconnects? What happens after a hook suspends, a consumer returns early, a credential rotates or an old callback arrives after recovery? Follow the real runtime path far enough to answer the question that changes the design.

When upstream absorbs part of a feature, identify its guarantees for the relevant paths. Preserve legitimate upstream behavior and add the remaining fork-specific policy at the applicable owner. A replacement is reasonable when the upstream owner cannot provide the guarantee. Count the authorities, state transitions and assumptions a future change must keep consistent. Diff size alone offers little guidance.

## Remove a dependency when possible

Compare the current implementation with a concrete alternative under a plausible upstream change. Name the rule the next maintainer could stop knowing. A helper earns its place when an owner can answer a question once, or when invalid combinations of state cease to be representable. Moving branches behind another name leaves their callers responsible for the same reasoning if callers must still reconstruct the answer.

Keep genuinely independent facts separate. Authorization to send, evidence of delivery, durable publication and permission to retry can have different owners. A cross-process notification has an observation interval. A persisted event needs to carry the evidence a later reader can recover. An adapter that invents missing evidence changes the product.

## Preserve a witness that can move

Choose a locally plausible wrong implementation. Construct a small case that reaches the actual owner and produces a different observable result. Pair it with a legitimate case that must still succeed. Useful observations include a physical send, an external execution count, committed bytes after reopen, a missing notification on rollback, or a retained client's refusal after same-address recovery.

Hold the relevant operation with a barrier or controlled clock. Verify that the timer fired or the injection ran. Put decisive assertions outside callbacks whose errors are deliberately swallowed. Compare with the old fork for retained behavior and with upstream for inherited behavior. Preserve exact wire or durable shape where consumers rely on it. Private helper names and incidental serialization order can usually vary.

## Keep causal knowledge where it belongs

Use the repository's existing authorities. A Contract records required outcomes and approved limits. Keepers retain a tempting alternative, the condition that triggers its failure, the mechanism, the observable wrong result, the assertion that distinguishes it and a safe approach. Seams locate today's owner, API and runtime. Other projects can use their existing equivalents.

Explain an unexpected rejected alternative in the feature commit while the evidence is fresh. Link the existing Keeper when it already captures the lesson. Update the maintained record only when the behavior, causal knowledge or owner actually changes. When a dependency disappears, preserve the historical reason and the still-applicable product witness. A future migrator should be able to tell which part the implementation now guarantees directly.

## OpenCode examples

- In `specs/007-splash-adaptive-sse-timeout/research.md` the read policy belonged to the V1 fetch wrapper. At the 016 endpoint the native executor owns timed body consumption. The transferable rule is one policy per eligible pending read. The old wrapper location is historical.
- The original resilience commit explains how successful-looking summary text or an ordinary update could make incomplete work hide history. K-CMP-01 and K-CMP-04 retain the causal lesson. The exact publication pair and durable retained-range evidence are observable in `packages/core/test/session-compaction-publication.test.ts`.
- The original telemetry commit explains why prefill cannot suppress a decode estimate and why asynchronous publication order cannot decide source authority. K-TEL-01 preserves the retry/late-callback case. The original messages are in `specs/016-upstream-contract-preservation/audit/original-commit-messages.txt`, and the active Keepers are in the sibling `maintenance/fork-keepers.md`.
- `specs/v2/event-stream-architecture.md` shares encoded frames while retaining a separate overflow outcome per connection. Sharing the expensive work preserves independent subscriber failure boundaries.

An untested design idea from the OpenCode study is to let the owner that resolves a versioned choice also supply its recheck. Consider it when another component currently decodes the owner's private revisions. Verify that it removes that dependency and that the physical consumer still checks at the right time. It is an option, not a required feature architecture.
