# Maintaining the OpenCode fork

**[Start with product priorities](contract.md#product-priorities)** for TLS CA policy, Web and native Desktop. The [topic index](contract.md#topic-index) connects each behavior to its code and regression cases.

| Question | Repository | Frozen ForkSync input |
| --- | --- | --- |
| What must the user observe? | [Contract](contract.md) | `fork-contract.md` |
| Which code runs on this target? | [Seams](seams.md) | `fork-seams.md` |
| What failure would a plausible implementation miss? | [Keepers](keepers.md) | `fork-keepers.md` |
| What does a check prove? | [Validation](validation.md) | `validation-authority.md` |

For a directed run use the copies frozen from its accepted fork. Changes here take effect when a new batch freezes a revision containing them. [History](history/) records earlier implementations and results.

For repeatable external checks of [native admission](validation.md#native-managed-service) and [served Web](validation.md#served-web), start with the focused commands in Validation. `script/n.py` is the only fork-maintained script under `script/`; archived observers run temporarily from Git history per [Script inventory and archived observers](validation.md#script-inventory-and-archived-observers). The [engineering record](history/observations-5b621b4.md) includes regression controls and timing measurements. [Stable single-probe controls](validation.md#stable-single-probe-controls) give the managed recovery and refusal cases one exact line each.
