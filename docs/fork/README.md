# Maintaining the OpenCode fork

**[Start with product priorities](contract.md#product-priorities)** for TLS CA policy, Web and native Desktop. The [topic index](contract.md#topic-index) connects each behavior to its code and regression cases.

| Question | Authority or guide |
| --- | --- |
| What must the user observe? | [Contract](contract.md) |
| Which code runs on this target? | [Seams](seams.md) |
| What failure would a plausible implementation miss? | [Keepers](keepers.md) |
| What can I execute and what does it prove? | [Validation](validation.md#focused-approvals-for-forksync-scala) |

For a directed run use the copies frozen from its accepted fork. Changes here take effect when a new batch freezes a revision containing them. [History](history/) records earlier implementations and results.

The CLI test fixtures include [native managed admission](validation.md#native-managed-service) and [served Web](validation.md#served-web) observations. They run separately from the selected profile. [Archived observers](validation.md#script-inventory-and-archived-observers) cover additional cases. Check the [engineering record](history/observations-5b621b4.md) for what earlier runs actually measured.
