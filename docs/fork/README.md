# Maintaining the OpenCode fork

Start with the [product priorities](contract.md#product-priorities). Use the
[topic index](contract.md#topic-index) to find one user action, its
[implementation](seams.md#current-owners) and the [test that exposes a mistake](keepers.md).
Read the relevant cases. [History](history/) records previous results only.

**Test on macOS.** Use [`script/n.py`](validation.md#running-tests) for every
local test. In a fresh checkout, follow the [Mac setup](validation.md#preparing-macos-once).
To see what happens when a tool result is lost, run [one test and its
negative control](validation.md#one-tool-result). Bare `--quick` runs no tests.

**When updating**, [test the affected behavior](validation.md#qualification-points)
on the combined change. Use the recorded Mac baseline. Ordinary updates
run no full profiles. A full profile requires an explicit `--full` and a
specific risk that focused checks cannot resolve.

**When a test fails**, compare the [known failures and flakes](validation.md#exclusions-and-reference-failures).
For a new unexplained failure, run only that test on the clean target
upstream under matching conditions. Record a matching failure and continue.
Fix fork regressions and keep their tests. Leave independent upstream defects alone.

Keep the code map, regression cases and commands accurate where behavior
moves. Do not use the one-time preparation skill for migration or review.
Check the [delivery history](contract.md#5-delivery-history) and
[qualify the exact result](validation.md#qualification-points).
