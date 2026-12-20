# Where fork behavior runs

Use the [contract](contract.md#product-priorities) for scope and [keepers](keepers.md) for failure cases. During directed implementation and acceptance search `fork-contract.md` and `fork-keepers.md` by clause or ID. For endpoint advice use `evidence/contract.md` and `evidence/keepers.md`. These are starting points at fork `a94a293422cd7d71cb9a6a1b6ccb8ba8b122afb7` over upstream `ac31884e0c86bb879844f2832257c6fa8d503314`. Recheck callers on the target revision. The map describes source paths and makes no claim that a path passes.

## Web or native Desktop?

[Web's Cargo manifest](../../packages/desktop/apps/web/Cargo.toml) depends on the shared `opencode-desktop` library for `wasm32`. [Web startup](../../packages/desktop/apps/web/src/web.rs) imports its app. Classify behavior by callers, build target and runtime conditions.

| Path under `packages/desktop/` | Reachability | What matters |
| --- | --- | --- |
| `apps/desktop/src/shell/view/composer.rs` and `composer/toolbar.rs` | Includes ordinary Web | Can a mouse or keyboard user open the right picker? |
| `apps/desktop/src/shell/view/composer/touch.rs` | Web touch dock when mounted | Does the touch action work independently of the toolbar? |
| `crates/opencode-pickers/` and `crates/session-view/` | Shared with Web | Which menu, callback or row actually runs on the browser target? |
| `apps/desktop/src/workspace/servers/sidecar/` | Native managed service | TLS admission remains mandatory on this native-only path. |

Follow the target configuration, runtime condition and actual caller. For CLI-served Web, check which assets `packages/cli/src/app-assets.ts` selects before attributing an observation to the local build.

## Migration from dev-v2.5.0 to dev-v2.6.4

The old series starts at `2a8604cc`. The migration used `61ff932d` as F0. The later tip `2e84afa9` has the same `packages/` tree and two additional validation commits. The new series starts at `ac31884e` and ends at `a94a2934`. Compare each fork with its own base. Use `git show 2e84afa9:<path>` to read an old implementation or assertion when that history is available.

| Before, under `packages/` | Where to look now | Observable behavior to compare |
| --- | --- | --- |
| `desktop/src/main/service/background-service.ts`, `desktop/src/main/windows/security.ts`, `client/src/solid/pty.ts` | S2 Rune startup, client send and PTY | No early authority, no renewal of a denied attachment |
| `app/src/composer/selection.ts`, `app/src/providers/models/fallback-update.ts`, `app/e2e/regression/composer.spec.ts` | S6 and S3 | Target slot, variants, write ordering and effective configuration |
| `app/src/session/telemetry.ts`, `session-ui/src/timeline/generation-telemetry.ts` | S5 and S6 | Attempt attribution in the live slot and completed hover |
| `client/src/solid/data.ts` | S4 and the current consumers | Only published compaction establishes a checkpoint |
| `core/src/session/runner/publish-stream-event.ts`, `core/src/session/model-transport.ts` | S5 publisher and S1 transport | Durable tool results, selected send and ambiguous delivery |

Rust AI parity work also belongs to the new series. Its API can fail independently of TypeScript. Check the consumer before attributing an API result to the running product.

## Current owners

Paths in the second column are relative to `packages/`. ForkSync's optional `directed recommend` reads exact, backticked files from that column under `###` headings. Keep the full relative path for each file. The map supplies hints, so follow indirect dependencies too.

### S2 TLS CA and managed service

**Clauses 1–8 · K-TLS · F04.** Trace the first protected action and the last check before a side effect.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Effective CA set | `util/src/tls-ca.ts`, `cli/src/bootstrap.ts`, `cli/src/main.ts`, `cli/script/build.ts`, `cli/src/node/target.ts`, `cli/src/util/process.ts` | Check initial trust, child launch and packaging separately. |
| Managed clients | `cli/src/services/server-connection.ts`, `client/src/service-probe.ts`, `client/src/promise/service.ts`, `client/src/effect/service.ts` | Distinguish policy refusal from transport absence. |
| Native startup | `desktop/apps/desktop/src/lib.rs`, `desktop/apps/desktop/src/workspace/lifecycle/launch/boot.rs`, `desktop/crates/opencode-kit/src/local_service.rs` | Compare first reads from `head_start` and normal startup with checked admission. |
| Acquisition | `desktop/apps/desktop/src/workspace/servers/sidecar/mod.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/admission.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/probe.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/service.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/pty_handoff.rs` | Check registration including credentials after awaits, before PTY effects and termination. |
| Publishing readiness | `desktop/apps/desktop/src/workspace/servers/adapter/sidecar.rs`, `desktop/crates/opencode-servers/src/sidecar.rs`, `desktop/crates/opencode-kit/src/servers/probe.rs` | A lookup alone grants no credentials, readiness or protected reads. |
| Actual use | `desktop/crates/opencode-kit/src/client.rs`, `desktop/crates/opencode-kit/src/client/http.rs`, `desktop/crates/opencode-kit/src/client/media.rs`, `desktop/crates/opencode-kit/src/client/sse/dial.rs`, `desktop/crates/opencode-kit/src/client/web.rs` | Inspect the applicable sender, including queued work and direct media. |
| PTY | `client/src/solid/pty.ts`, `desktop/crates/terminal/src/persistent_pty.rs`, `desktop/crates/terminal/src/persistent_pty_web.rs` | Check ticket, upgrade, frame and retirement boundaries. |
| Badge | `desktop/apps/desktop/src/workspace/servers/health.rs`, `desktop/apps/desktop/src/workspace/servers/runtime.rs`, `desktop/apps/desktop/src/shell/view/titlebar.rs` | Verify displayed server identity and visibility separately from admission. |

Distinguish browser trust, native client trust and the managed service's CA policy. Check each applicable HTTP, WSS, custom SDK/mTLS, MCP, npm, Bun and Node SEA boundary. For a replaced shell, map the old request and credential checks to the actual calls in the new shell. The [packaged release gate](contract.md#original-acceptance-and-open-release-gate) remains open.

### S6 Web composer, model pair and timeline

**Clauses 42–52 · K-MP, K-TEL.** Start with the mounted browser branch. See S3 for configuration and S5 for production.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Web entry | `cli/src/app-assets.ts`, `desktop/apps/web/Cargo.toml`, `desktop/apps/web/src/web.rs` | Identify the actual served build and target. |
| Composer | `desktop/apps/desktop/src/shell/view/composer.rs`, `desktop/apps/desktop/src/shell/view/composer/toolbar.rs`, `desktop/apps/desktop/src/shell/view/composer/touch.rs` | Check non-touch and touch actions separately. |
| Selection | `desktop/crates/opencode-pickers/src/view.rs`, `desktop/crates/opencode-pickers/src/menu.rs`, `desktop/crates/opencode-pickers/src/host.rs`, `desktop/crates/opencode-pickers/src/host/selection.rs`, `desktop/crates/opencode-pickers/src/pair.rs`, `desktop/crates/opencode-pickers/src/lib.rs` | Follow the intended slot through menu, variant and commit. |
| Persistence | `desktop/apps/desktop/src/session/composer/pickers/mod.rs`, `desktop/crates/opencode-kit/src/client/config.rs` | Match each response and readback to its originating write and server. |
| Events | `desktop/apps/desktop/src/app.rs`, `desktop/apps/desktop/src/session/events/mod.rs`, `desktop/apps/desktop/src/session/events/telemetry.rs`, `desktop/apps/desktop/src/workspace/servers/adapter/checkout.rs`, `desktop/apps/desktop/src/shell/view/session/host.rs` | Distinguish server, connection epoch, session and attempt. |
| Presentation | `desktop/crates/session-view/src/telemetry.rs`, `desktop/crates/session-view/src/composer/mod.rs`, `desktop/crates/session-view/src/composer/view.rs`, `desktop/crates/session-view/src/timeline/parts_ui.rs` | Follow the live slot and completed hover to the rendered values. |

### S3 Configuration and accepted prompts

**Clauses 9–14 · K-CFG.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Effective fallback | `core/src/config.ts`, `core/src/config/fallback-runtime-intent.ts`, `core/src/config/fallback.ts` | Compare staged intent, commit, publication and recovery eligibility. |
| Host identity | `sdk/src/internal/host.ts`, `sdk/src/internal/instances.ts`, `server/src/routes.ts`, `server/src/workerd.ts`, `core/src/location-services.ts` | Preserve shared resources and read-only profiles. |
| Resource ownership | `core/src/effect/resource-coordination.ts`, `core/src/session/generation-admission.ts` | Trace leases through cancellation and replacement. |
| Prompt lifetime | `server/src/handlers/session.ts`, `core/src/session/session.ts`, `core/src/session/inbox.ts` | Follow accepted input beyond request closure. |

### S5 Recovery, dispatch and attempt telemetry

**Clauses 15–20 and 35–41 · K-REC, K-TEL.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Recovery | `core/src/session/runner/index.ts`, `core/src/session/runner/llm.ts`, `core/src/session/runner/step.ts`, `core/src/session/runner/publish-stream-event.ts` | Distinguish settlement from durable results via `allCalledToolsHaveResults`. |
| Generation | `core/src/session/runner/telemetry.ts`, `core/src/session/runner/step.ts` | Follow the physical attempt from dispatch in S1 to the visible result in S6. |
| Senders | `core/src/session/model-transport.ts`, `core/src/aisdk.ts`, `core/src/effect/app-node-platform.ts`, `util/src/effect/app-node-platform.ts` | Inspect selected send, retry safety and custom SDK coverage. |

### S1 Transport and provider observations

**Clauses 17–18, 21–25 and 35–41 · K-REC, K-TRN, K-TEL.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Request policy | `ai/src/schema/options.ts`, `core/src/provider.ts`, `core/src/aisdk.ts`, `ai/src/route/client.ts`, `ai/src/route/executor.ts` | Check actual defaults, overrides, injected fetch and response consumption. |
| Transport | `ai/src/route/transport/http.ts`, `ai/src/route/transport/websocket.ts`, `ai/src/route/transport/websocket-pool.ts` | Distinguish not-sent from ambiguous delivery. |
| Measurements | `ai/src/telemetry/mlx.ts`, `ai/src/telemetry/splash.ts`, `core/src/session/runner/step.ts` | Keep attribution local to the attempt and avoid delaying generation. |
| Rust AI | `ai-rs/crates/opencode-ai/src/client.rs`, `ai-rs/crates/opencode-ai/src/transport/mod.rs`, `ai-rs/crates/opencode-ai/src/transport/websocket.rs`, `ai-rs/crates/opencode-ai/src/schema/options.rs`, `ai-rs/crates/opencode-ai/src/protocols/compaction.rs` | Compare `generate`, `compact_checkpoint` and `compact` for dispatch veto, final destination after middleware and applicable SSE summaries. |

### S4 Compaction and history

**Clauses 26–34 · K-CMP.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Publication | `core/src/bus.ts`, `schema/src/session-event.ts`, `core/src/session/compaction.ts`, `core/src/session/projector.ts`, `core/src/session/compaction-identity.ts`, `core/src/session/history.ts` | Check durable publication, replay, deletion and fork. |
| Consumers | `client/src/solid/data.ts`, `desktop/crates/opencode-kit/src/model/compaction.rs`, `desktop/crates/opencode-kit/src/model/transcript.rs`, `desktop/crates/session-view/src/usage.rs`, `desktop/crates/opencode-runtime/src/transcript_edits/classify.rs` | Compare each consumer between `Ended` and `Published`, including reload and old records. |

### Permissions

**Clause 53 · K-PERM.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Defaults | `schema/src/agent.ts`, `core/src/agent.ts`, `core/src/plugin/agent.ts`, `core/src/plugin/plan.ts` | Preserve explicit grants and agent-specific exceptions. |
| Enforcement | `core/src/permission.ts`, `core/src/permission/policy.ts`, `core/src/file-access.ts`, `core/src/file-write.ts`, `core/src/shell/permissions.ts` | Check actual operations during denial and after valid approval. |

## Review triggers

Use the accepted fork and the actual upstream target. Review changed authority, send boundaries, asynchronous lifetimes, durable formats, replay, runtime trust, measurement or assertion coverage. Reuse evidence for unchanged owners when its premises still hold. Preserve the behavior in current upstream owners and obtain independent acceptance for changed boundaries. Update paths and evidence as they move.

For generated contracts, check the authoritative schema, `packages/protocol` and `packages/client` generators, including Rust outputs. Retain `check:generated` and the two-generation content and file-set comparison where applicable. Regenerate from source. Generated review status alone cannot demonstrate equivalence.

The approved deletion of the root `AGENTS.md` stands. Do not restore, regenerate, relocate or duplicate it. Package-local instructions remain valid.

See [validation](validation.md) for verification limits. The [earlier map](history/seams-016.md) preserves historical pins, feature references, Electron and Solid paths, and their evidence. Consult it when a prior guarantee needs tracing.
