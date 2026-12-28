---
name: migration-friendly-fork
description: One-time preparation of this fork for future maintenance by a less capable model. Use only when explicitly preparing the fork, never during a migration, rebase or acceptance review.
---

# Prepare the fork once

A maintainer, coordinator or strong model does this work outside ForkSync.
Leave a fork that someone with a smaller model can update without this skill,
the previous chat or a hand-built environment. Never add a hook that loads
this skill during migration.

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

[Constitution IX](../../../.specify/memory/constitution.md#ix-preservation-of-existing-test-assertions) covers inherited test edits too. Never adapt upstream tests to the machine or retry away a failure. Change an upstream test only when a specific approved fork behavior or revert requires it. Preserve unaffected assertions, including exact identities, ordering and failure classes that callers rely on.

## What can the next engineer do unaided?

Simplify the fork delta where it removes a decision or a conflict the next
engineer would otherwise repeat. Keep the agreed [commit responsibilities](../../../docs/fork/contract.md#5-delivery-history).
Leave the owner in Seams and the decisive check in Keepers. Reuse accurate
entries. Link to the exact runnable command in [Validation](../../../docs/fork/validation.md#running-tests).
Keep examples short enough to follow without reconstructing the design.

Prepare [`script/n.py`](../../../script/n.py) for every test on macOS, including
a single affected file. Follow the [CI and cache requirements](../../../docs/fork/validation.md#preparing-macos-once).
Have another engineer use only the resulting project files. Can they find
the owner, reproduce a plausible failure and verify the fix in a fresh clone?
Record remaining gaps in the relevant guide. Do not send this skill along
as an extra migration instruction.
