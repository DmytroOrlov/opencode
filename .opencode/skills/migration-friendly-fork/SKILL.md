---
name: migration-friendly-fork
description: One-time preparation of this fork for future maintenance by a less capable model. Use only when explicitly preparing the fork, never during a migration, rebase or acceptance review.
---

# Prepare the fork once

Leave a fork that a maintainer can update from a fresh checkout without
this skill, prior conversations or a custom environment. Use this skill
only for preparation.

Fix defects the fork introduced. Keep a regression test and verify the
repair on the delivery branch. Never patch independent upstream defects.
Use the [Mac failure policy](../../../docs/fork/validation.md#exclusions-and-reference-failures)
to distinguish an upstream failure from a broken check or a fork regression.

Prepare the local baseline once on clean upstream. Reuse existing evidence.
Document stable failures and flakes separately with the test, failure,
conditions and command that reproduces it. Leave a focused check for each
affected behavior. Ordinary migrations run no full profiles. For a new
unexplained failure compare only the disputed test on the clean selected
upstream. Carry matching failures forward with their real exits.

Start with a user action and the result the [contract](../../../docs/fork/contract.md#product-priorities) promises.

## What does upstream already provide?

Use the [topic index](../../../docs/fork/contract.md#topic-index) to find the relevant obligations. Compare the fork with its actual upstream base. Keep legitimate upstream changes and implement only the missing behavior. Before dropping redundant fork code, verify the guarantee on each affected runtime and preserve its regression coverage.

Follow the action to the code that actually sends, persists or displays the result. [Seams](../../../docs/fork/seams.md#current-owners) gives starting points. Check the build target and callers when a boundary moves. Web, for example, runs shared code under `packages/desktop`. An old path can still pass its tests while a new caller bypasses it.

## Who can make the decision?

Put the decision where the facts are available. Let other callers use the answer directly. For example, the publisher knows whether every tool call produced a result. The runner can use that answer and still veto a retry because a worker failed.

After a delay, recheck any facts that could have changed before sending or publishing. Follow the relevant failure and cancellation paths. Who finishes an accepted operation after disconnect? Can a late callback publish into a replacement session?

Keep a working design when the alternative just moves branches into a helper. A useful simplification removes a rule the next maintainer would otherwise have to reconstruct.

## What would catch a plausible mistake?

Use [Keepers](../../../docs/fork/keepers.md) to pair a failure case with a legitimate success. Look for an observable difference that survives changes to the implementation.

- For service replacement, reuse the same address and release a delayed callback. The new client should work while queued requests from the retired client send no bytes.
- For config recovery, let a write reach disk, fail the reader refresh, then interrupt the first notification during a rescan. Count successful deliveries and renames separately. Recovery should deliver the pending update once without rewriting the file.

Use a barrier or controlled clock for ordering. Confirm the fault actually fired. Keep decisive assertions outside callbacks that swallow errors. If another guard masks the defect, test the disputed decision directly and preserve the guard. Follow integration checks to the final effect. A recorded request can precede the actual send.

Apply [Constitution IX](../../../.specify/memory/constitution.md#ix-preservation-of-existing-test-assertions) to inherited test edits too. Preserve identities, ordering, failure classes and negative controls.

## What can the next engineer do unaided?

Keep the owner in Seams and the decisive check in Keepers. Link to
[the test commands](../../../docs/fork/validation.md#running-tests).
Keep setup and its tests in `script/n.py`. After a setup change, run
`python3 script/n.py --self-test`. Check the [delivery series](../../../docs/fork/contract.md#5-delivery-history)
against the tested tree.

Can a maintainer with only a fresh checkout find the owner, reproduce a
failure and verify the repair? Correct missing guidance in the relevant
guide. Keep this preparation skill out of the update.
