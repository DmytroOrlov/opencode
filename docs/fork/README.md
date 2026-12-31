# Maintaining the OpenCode fork

Start with the [product priorities](contract.md#product-priorities). Use the
[topic index](contract.md#topic-index) to find one user action, its
[implementation](seams.md#current-owners) and the [test that exposes a mistake](keepers.md).
Read the relevant cases. [History](history/) records previous results only.

**Test on macOS.** Use [`script/n.py`](validation.md#running-tests) for every
local test. In a fresh checkout, follow the [Mac setup](validation.md#preparing-macos-once).
To see what happens when a tool result is lost, run [one test and its
negative control](validation.md#one-tool-result). Bare `--quick` runs no tests.

**When a check fails**, fix a defect the fork introduced. Keep the regression
test with the feature. Never patch an independent upstream defect in this fork.
Apply the [local failure policy](validation.md#exclusions-and-reference-failures)
before spending time on a failing browser check.

**When updating**, test the combined change on the selected upstream.
Keep the code map, regression cases and commands accurate where behavior
moves. Do not use the one-time preparation skill for migration or review.
Check the [delivery history](contract.md#5-delivery-history) and
[qualify the exact result](validation.md#qualification-points).
