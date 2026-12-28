# Maintaining the OpenCode fork

**Preparing the fork for the first time?** A maintainer, coordinator or strong
model uses the [preparation skill](../../.opencode/skills/migration-friendly-fork/SKILL.md)
once outside migration to simplify the code, explain the decisions and
make the test environment reproducible for a less capable model.

**Running a test?** Use [`script/n.py` for every local test](validation.md#running-tests).
Read [current macOS limitations](validation.md#preparing-macos-once) before relying on a fresh machine.

**Updating the fork?** Leave the preparation skill out. Start with the
[product priorities](contract.md#product-priorities) and [topic index](contract.md#topic-index).
In ForkSync use the frozen copies and only the commands approved for this invocation.
Edits here take effect when a new batch freezes a revision containing them.

| Question | Authority or guide |
| --- | --- |
| What must the user observe? | [Contract](contract.md) |
| Which code runs on this target? | [Seams](seams.md) |
| What failure would a plausible implementation miss? | [Keepers](keepers.md) |
| What can I execute and what does it prove? | [Validation](validation.md#focused-approvals-for-forksync-scala) |

The selected profile leaves [native managed admission](validation.md#native-managed-service)
and [served Web](validation.md#served-web) to separate checks. The [archived observers](validation.md#script-inventory-and-archived-observers)
cover additional cases. Consult [earlier measurements](history/observations-5b621b4.md)
and [history](history/) only to check a past result.
