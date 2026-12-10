# Observations before the 9b31adad update

Moved from the validation guide. Status and references below are historical.

**2.6.4 evidence boundary.** ForkSync accepted draft `f1c5c1e8` after an authorized inherited-failure review. Its final complete receipt remained red on `packages-tui`. The published port changed the recipe. Neither that receipt nor the exception transfers to the later repair. [The engineering observations](repair-v264.md) describe the work captured at `f23f3182`. They include headless native reads, served Web interactions and package diagnostics. The browser observation preceded the final native page guard. The notes describe the author's session, including the then-current HEAD.

Windowed replacement and termination, concurrent waiters, queued sends and live PTY revocation still need runtime evidence. Check identity changes during saves, concurrent servers and reconnects, MLX attribution and the live interval between completion and publication. See K-TLS-02/03, K-MP-04, K-TEL-01, K-TRN-01 and K-CMP-05. No independent acceptance or full-profile result is recorded for this repair. F04 remains open. Extra native-only picker and telemetry polish was omitted under the approved scope.

**Source review of `f23f3182`.** The reported successful cases leave discrepancies with the original fork. Before claiming parity, check late registration during implicit discovery, pre-header silence, same-credential health settlement, inherited fallback, unavailable and hidden exchange targets, variant controls and reselection, superseded failure notices and locale-sensitive output. The review observations are leads for checking the next revision. See K-MP-02, K-MP-04/05 and the linked specifications. A stock Rust HTTP redirect and a custom transport that supplies no final URL have different evidence.

### Focused review follow-up on macOS arm64

These observations use the local changes following `902d8f96`. They supplement the [earlier record](repair-v264.md). Use fresh temporary HOME, XDG and project directories, a loopback CLI, synthetic models and no external provider calls. Inspect the requests and persisted document. A zero exit from the headless renderer alone cannot distinguish refusal from admission.

| Boundary | Observation |
| --- | --- |
| Native `--live --tree <path>` | A loopback relay installed the state registration during the first standalone info request. A mismatched PID yielded only info requests. Matching bundled evidence allowed project and session reads. Silence before the first headers followed by a valid reply also allowed reads. A stall after headers yielded only info requests. |
| Web config and admission | Chromium showed Qwen local / XHigh for omitted fallback without a PATCH. With MLX disabled, picking the primary in Fallback kept Alpha / Slow and the unavailable MLX selection with zero PATCHes. |
| Web actions | Keyboard selection in the independent fallback variant menu persisted Beta / Slow. Repeating Beta and repeating explicit None issued no additional PATCH. Choosing Gamma without a variant survived reload. At 375 px the touch drawer saved Gamma / Fast. |
| Presets and drawer | Before the preset correction a plain Gamma click promoted Gamma / Default despite Gamma / Fast in fallback. The rebuilt account row previewed Fast, promoted Gamma / Fast and saved Alpha / Slow. Reversing the exchange restored the pair. At 390 px the empty-query drawer offered recent Gamma and then hidden Gamma. Manage models still showed it hidden after promotion. |
| RTL | An Arabic browser showed the four controls in reading order. An Alpha collision showed the localized inactive label. Changing primary to Beta restored Alpha / Slow in fallback without altering its saved value. |
| Save ordering | Holding the Beta request, choosing Gamma and aborting Beta left Gamma on disk with no stale failure notice observed. Aborting a current Beta request showed a request failure and retained Gamma. |
| AI | Package-local `script/n.py --extended` runs passed Rust AI (734), examples (55), library Clippy with all features and warnings denied, and TypeScript AI (2866). The Rust sender check includes a send-only wrapper and an attested local response. |
| Localization | All 63 official catalogs parse and contain the five fallback keys. Existing translations compared equal to HEAD. Translation quality and live provider-rate rendering still need independent observation. |

Desktop validation used `cargo build --locked -p opencode-desktop`, the focused wrapper with `cargo check --locked -p opencode-desktop`, `pwsh scripts/web.ps1 -Check` and `bash scripts/guardrails.sh`. Initial compilation exposed a borrowed rate value. The first guardrail pass caught an 801-line picker module. After correction all four commands exited 0, including 14/14 guardrails. Web packaging used an isolated copy of the build script with a local Cargo cache path adjustment and `-Dev -NoServe`. Chromium fetched the served Wasm URL with service workers blocked. Its SHA-256 matched the local file on both builds, including final build `85f7f045668c` (`29ce97c5bca758b7330467a4c5e633b6fdc57a682cdee997570a9d9732e696d0`).

Same-credential health settlement was reviewed at the attempt and generation guards. The precise windowed poll interleaving remains unobserved. These focused checks leave full qualification and F04 open.
