# Where fork behavior runs

Use the [contract](contract.md#topic-index) for scope and [regression cases](keepers.md) for evidence. These paths describe the current fork. On a new upstream, verify the actual callers.

## Web or native Desktop?

[Web's Cargo manifest](../../packages/desktop/apps/web/Cargo.toml) depends on the shared `opencode-desktop` library for `wasm32`. [Web startup](../../packages/desktop/apps/web/src/web.rs) imports its app. Classify behavior by callers, build target and runtime conditions.

| Path under `packages/desktop/` | Reachability | What matters |
| --- | --- | --- |
| `apps/desktop/src/shell/view/composer.rs` and `composer/toolbar.rs` | Includes ordinary Web | Can a mouse or keyboard user open the right picker? |
| `apps/desktop/src/shell/view/composer/touch.rs` | Web touch dock when mounted | Does the touch action work independently of the toolbar? |
| `crates/opencode-pickers/` and `crates/session-view/` | Shared with Web | Which menu, callback or row actually runs on the browser target? |
| `apps/desktop/src/workspace/servers/sidecar/` | Native managed service | TLS admission remains mandatory on this native-only path. |

Follow the target configuration, runtime condition and actual caller. For CLI-served Web, check which assets `packages/cli/src/app-assets.ts` selects before attributing an observation to the local build.

## Current owners

If an owner moves, search from both ends. Start with a visible trigger or wire key, then find the last consumer that can still prevent the effect. Compare the selected build, adapters, runtime flags and alternate senders. An export, a generated client or an old test import can survive after the live route has changed. Useful anchors include `tlsCaMode`, `/api/experimental/config`, `session.telemetry`, `compaction.published` and `external_directory`.

Paths in the second column are relative to `packages/`.

### S2 TLS CA and managed service

**Clauses 1–8 · K-TLS · F04.** Trace the first protected action and the last check before a side effect.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Effective CA set | `util/src/tls-ca.ts`, `cli/src/bootstrap.ts`, `cli/src/main.ts`, `cli/script/build.ts`, `cli/src/node/target.ts`, `cli/src/util/process.ts` | Check initial trust, child launch and packaging separately. |
| Service attestation | `server/src/routes.ts`, `server/src/fetch.ts`, `server/src/process.ts`, `server/src/server-info.ts`, `server/src/handlers/server.ts`, `client/src/service.ts` | Follow [K-TLS-01](keepers.md#k-tls-01--requested-mode-or-a-successful-probe-as-trust-evidence) from registration and standalone fetch to the first database open. Check embedded hosts separately. Trace `reportTlsCaMode` to info responses, then require authenticated, non-redirected lifecycle evidence against the current registration. |
| CLI service lifecycle | `cli/src/bootstrap.ts`, `cli/src/services/standalone.ts`, `cli/src/services/plugin-startup.ts`, `cli/script/native-matrix.ts` | Require an actual [old listener](../../packages/cli/test/service-lifecycle.test.ts), separate command leases and a plugin file from each runtime in [K-TLS-02](keepers.md#k-tls-02--adopt-the-early-probe-as-ready-authority). |
| Managed clients | `cli/src/services/server-connection.ts`, `client/src/service-probe.ts`, `client/src/promise/service.ts`, `client/src/effect/service.ts`, [PTY handoff](../../packages/client/src/pty-handoff.ts) | Distinguish policy refusal from transport absence. Recheck the authenticated owner before each [PTY request or sidecar change](../../packages/client/test/service-reconnect.test.ts). |
| SDK lifetime | `client/src/service.ts`, `client/src/managed-fetch.ts`, `client/src/promise/client.ts`, `tui/src/context/client.tsx` | Follow a [retired response](keepers.md#k-tls-03--bitmap-or-endpoint-equality-for-generation-authority) across body reads, PTY ticket acquisition and Mini retries. |
| Native startup | `desktop/apps/desktop/src/lib.rs`, `desktop/apps/desktop/src/workspace/lifecycle/launch/boot.rs`, `desktop/apps/desktop/src/session/pages/early.rs`, `desktop/apps/desktop/src/session/pages/shown.rs`, `desktop/crates/opencode-kit/src/local_service.rs` | Trace `initial_server` through [App::load_live](../../packages/desktop/apps/desktop/src/app.rs). The [first headless frame](keepers.md#k-tls-02--adopt-the-early-probe-as-ready-authority) acquires in `First::fetch_sync` before any protected reads. An interactive window uses deferred `spawn_probe`. Standalone discovery excludes the state registration. Recheck ownership after discovery and before first reads. Check retained pages separately. |
| Service launch | `desktop/apps/desktop/src/workspace/servers/sidecar/host.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/cli.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/service.rs` | Distinguish read-only attachment from managed launch. Follow fast and resolved CLI selection through the last registration check before spawn or replacement. |
| Acquisition | `desktop/apps/desktop/src/workspace/servers/sidecar/mod.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/admission.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/probe.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/service.rs`, `desktop/apps/desktop/src/workspace/servers/sidecar/pty_handoff.rs` | Retry pre-header timeouts within the acquisition budget. A broken response body still refuses admission. Check registration including credentials after awaits, before PTY effects and termination. |
| Native health decision | `desktop/apps/desktop/src/workspace/servers/health/probe.rs`, `desktop/apps/desktop/src/workspace/servers/adapter/sidecar.rs` | Follow `probe_builtin` through the native adapter. A managed timeout before headers can retry. An observed unusable reply yields an unreachable result. Check the separate acquisition loop above too. |
| Publishing readiness | `desktop/apps/desktop/src/workspace/servers/health.rs`, `desktop/apps/desktop/src/workspace/servers/adapter.rs`, `desktop/apps/desktop/src/workspace/servers/adapter/sidecar.rs`, `desktop/crates/opencode-servers/src/health.rs`, `desktop/apps/desktop/src/workspace/servers/runtime/refit.rs`, `desktop/crates/opencode-servers/src/sidecar.rs`, `desktop/crates/opencode-kit/src/servers/probe.rs` | A new grant with unchanged credentials retains the health attempt. Settle that attempt after registry sync. Rotation creates a new attempt. |
| Buffered native HTTP | `desktop/crates/opencode-kit/src/client/http.rs`, `desktop/crates/opencode-kit/src/client/http/native.rs`, `desktop/crates/opencode-kit/src/client/admission.rs` | `exchange` → `exchange_with_limit` (before and after await) → `exchange_admitted` → `exchange_with_limit_sync`. Check that the native body reader maps managed info body IO to Dropped. A guard in the Wasm branch cannot protect this call. |
| Direct IO | `desktop/crates/opencode-kit/src/client.rs`, `desktop/crates/opencode-kit/src/client/http.rs`, `desktop/crates/net-trust/src/guarded.rs`, `desktop/crates/opencode-kit/src/client/preview.rs`, `desktop/crates/opencode-kit/src/client/media.rs`, `desktop/crates/opencode-kit/src/client/machine_files.rs`, `desktop/crates/opencode-kit/src/client/downloads.rs`, `desktop/crates/opencode-kit/src/client/upload.rs` | Follow the captured epoch through agent selection, pooled writes and reads. Check before POST, after the response and before publishing staged files. See [K-TLS-03](keepers.md#k-tls-03--bitmap-or-endpoint-equality-for-generation-authority). |
| Player handoff | `desktop/features/files/src/video/locate.rs`, `desktop/features/files/src/ops.rs`, `desktop/features/files/src/video/auth.rs`, `desktop/apps/desktop/src/surfaces/files/reply.rs`, `desktop/apps/desktop/src/plugin_host/services/video.rs` | Follow [playback](keepers.md#k-tls-03--bitmap-or-endpoint-equality-for-generation-authority) from `stream_url` or `machine_media_stream` to the last `TempMediaFile::path_str` check after the worker returns. |
| Alternate native channels | `desktop/crates/opencode-kit/src/client/admission/socket.rs`, `desktop/crates/opencode-kit/src/client/polled.rs`, `desktop/crates/opencode-kit/src/client/browser_rpc/http.rs`, `desktop/crates/opencode-kit/src/client/browser_rpc/http/abort.rs`, `desktop/crates/opencode-kit/src/client/browser_rpc/tunnel/client.rs`, `desktop/crates/opencode-kit/src/client/mcp/native/dial.rs`, `desktop/crates/opencode-kit/src/client/mcp/native/mod.rs` | Check the pool grant, upgrade credentials, retry and the final WebSocket frame. Run [the channel observer](../../packages/cli/test/fixture/tls-ca-mode/native-channels.rs) via the native admission command. |
| Streams | `desktop/crates/opencode-kit/src/client/streams.rs`, `desktop/crates/opencode-kit/src/client/sse/dial.rs`, `desktop/crates/opencode-kit/src/client/sse_reactor/schedule.rs`, `desktop/crates/opencode-kit/src/client/web.rs` | Verify the live stream epoch, connection, sends and redial decision. A retired stream cannot reconnect using B. |
| PTY | `client/src/solid/pty.ts`, `desktop/crates/terminal/src/persistent_pty.rs`, `desktop/crates/terminal/src/persistent_pty/step.rs`, `desktop/crates/terminal/src/persistent_pty_web.rs` | Check ticket, upgrade, frame and retirement boundaries. |
| Badge | `desktop/apps/desktop/src/workspace/servers/health.rs`, `desktop/apps/desktop/src/workspace/servers/runtime.rs`, `desktop/apps/desktop/src/shell/view/titlebar.rs`, `desktop/apps/desktop/src/shell/view/titlebar/band.rs` | Verify displayed server identity and visibility separately from admission. |

Distinguish browser trust, native client trust and the managed service's CA policy. Check each applicable HTTP, WSS, custom SDK/mTLS, MCP, npm, Bun and Node SEA boundary. For a replaced shell, map the old request and credential checks to the actual calls in the new shell. The [packaged release gate](contract.md#original-acceptance-and-open-release-gate) remains open.

Follow the native call through `client/http.rs` to `client/http/native.rs`. Check the buffered retirement classification on both sides of the send and the independent I/O veto in `net_trust::guarded`. Trace the managed body read on the compiled target. Use [single-probe and process observations](validation.md#native-managed-service) for different questions. When an ownership split or replacement moves this path, rebuild on the exact candidate and rerun the [stable single-probe controls](validation.md#stable-single-probe-controls); source inspection and compilation cannot establish the managed body classification or the buffered retirement funnel.

### S6 Web composer, model pair and timeline

**Clauses 42–52 · K-MP, K-TEL.** Start with the [mounted browser observations](validation.md#served-web). See S3 for configuration and S5 for production.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Web entry | `cli/src/app-assets.ts`, `desktop/apps/web/Cargo.toml`, `desktop/apps/web/src/web.rs` | Identify the actual served build and target. |
| Composer | `desktop/apps/desktop/src/shell/view/composer.rs`, `desktop/apps/desktop/src/shell/view/composer/toolbar.rs`, `desktop/apps/desktop/src/shell/view/composer/touch.rs` | Check non-touch and touch actions separately. |
| Selection | `desktop/crates/opencode-pickers/src/view/toolbar.rs`, `desktop/crates/opencode-pickers/src/presets/list.rs`, `desktop/crates/opencode-pickers/src/presets/actions/ops.rs`, `desktop/crates/opencode-pickers/src/view.rs`, `desktop/crates/opencode-pickers/src/menu.rs`, `desktop/crates/opencode-pickers/src/host.rs`, `desktop/crates/opencode-pickers/src/host/models.rs`, `desktop/crates/opencode-pickers/src/host/keys.rs`, `desktop/crates/opencode-pickers/src/drawer.rs`, `desktop/crates/opencode-pickers/src/host/selection.rs`, `desktop/crates/opencode-pickers/src/pair.rs`, `desktop/crates/opencode-pickers/src/lib.rs`, `desktop/crates/opencode-pickers/src/parse_stream.rs` | Follow `ProviderOps` into the drawer. Check both destinations against the live catalog before mutations. Verify hidden and grouped rows in the ordinary list, presets and drawer. Follow the intended slot through preview, destination checks and commit. |
| Persistence | `desktop/apps/desktop/src/session/composer/pickers/mod.rs`, `desktop/crates/opencode-kit/src/client/config.rs`, `desktop/features/connect/src/picker_reads/wire.rs`, `desktop/features/connect/src/picker_reads/wire/catalogs.rs`, `desktop/features/connect/src/list_intern.rs` | Match each response and readback to its originating write and server. A retired catalog read cannot retry. Compare kit `parse_selection` with the streamed decoder calling `pair::parse_short_selection`. |
| Events | `desktop/apps/desktop/src/app.rs`, `desktop/apps/desktop/src/session/events/mod.rs`, `desktop/apps/desktop/src/session/events/telemetry.rs`, `desktop/apps/desktop/src/workspace/windows/peer/vault.rs`, `desktop/apps/desktop/src/workspace/windows/peer/heard.rs`, `desktop/apps/desktop/src/shell/view/session/host.rs` | Distinguish server, connection epoch, session and attempt. Follow [the gap decision](../../packages/desktop/crates/opencode-runtime/src/machines/resync.rs) through [resync](../../packages/desktop/apps/desktop/src/session/events/incoming/resync.rs) to the [same-stream and reconnect checks](keepers.md#k-tel-01--message-scoped-telemetry--last-event-wins). |
| Presentation | `desktop/crates/session-view/src/telemetry.rs`, `desktop/crates/session-view/src/composer/mod.rs`, `desktop/crates/session-view/src/composer/view.rs`, `desktop/crates/session-view/src/composer/view/build.rs`, `desktop/crates/session-view/src/timeline/parts.rs`, `desktop/crates/session-view/src/timeline/parts_ui.rs` | Follow `ComposerOps::composer_telemetry` in view/build to the non-shell toolbar and `turn_footer_rate` through the reply memo and [duration tooltip](../../packages/desktop/crates/session-view/src/timeline/tail/settled.rs). [Compare the rate to the wire.](keepers.md#k-tel-03--duplicate-live-rate--completed-header-as-required-surfaces) |
| Localization | `desktop/crates/opencode-i18n/src/lib.rs`, `desktop/crates/opencode-i18n/locales/official/en.json` | Check all official catalogs for both fallback controls and inactive or disabled states. Live and completed rates use the same locale-aware fraction formatter. |

[K-MP-01](keepers.md#k-mp-01--one-slot-rollback-for-both-owners) follows both owners through reload and the provider. The ordinary toolbar and the docked touch composer share `pair_triggers`. `FallbackEffort` selects a variant on the fallback owner only. A plain click on the current model leaves its variant alone. Compare both config decoders with Core’s `LEGACY_MODEL_FALLBACK`. A decoded list with no fallback inherits the default, explicit null disables it and an unloaded catalog stays unresolved. Only a newer queued fallback intent suppresses an earlier write error. Session identity separately gates exchange compensation.

### S3 Configuration and accepted prompts

**Clauses 9–14 · K-CFG.** [K-CFG-02](keepers.md#k-cfg-02--stage-intent-behind-the-writer-gate)
links the recovery failure to its SDK commands. For other host rules open
[lease lifetime](../../packages/sdk/test/embedded-coordination.test.ts),
[entry and validation order](../../packages/sdk/test/embedded-ordering.test.ts)
or [aliases and read-only stores](../../packages/sdk/test/embedded-stores.test.ts).
Use the matching file as the argument to `bun run test` through the same recipe.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Durable global fallback | `protocol/src/groups/config.ts`, `server/src/handlers/config.ts`, `core/src/config.ts`, `core/src/session/runner/llm.ts` | Follow the picker PATCH through `config.update`, disk replacement, reader publication and announcement. Compare GET documents in precedence order. Follow `ConfigFallback.observeRuntime` into recovery and recheck freshness at the selected sender. A 204 alone leaves execution open. |
| Effective fallback | `core/src/config.ts`, `core/src/config/fallback-runtime-intent.ts`, `core/src/config/fallback.ts` | Compare staged intent, [commit-time reads](keepers.md#k-cfg-02--stage-intent-behind-the-writer-gate), publication and recovery eligibility. |
| Host identity | `sdk/src/internal/host.ts`, `sdk/src/internal/instances.ts`, `server/src/routes.ts`, `server/src/workerd.ts`, `core/src/location-services.ts` | Preserve shared resources and read-only profiles. |
| Resource ownership | `core/src/effect/resource-coordination.ts`, `core/src/session/generation-admission.ts`, `core/src/session/execution.ts`, `core/src/session/run-coordinator.ts` | Trace the shared lease through the whole busy period and settlement. Distinguish cancellation before acquisition from replacement after admission. |
| Prompt lifetime | `server/src/handlers/session.ts`, `core/src/session/session.ts`, `core/src/session/inbox.ts` | Follow accepted input beyond request closure. |

### S5 Recovery, dispatch and attempt telemetry

**Clauses 15–20 and 35–41 · K-REC, K-TEL.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Recovery | `core/src/session/runner/index.ts`, `core/src/session/runner/llm.ts`, `core/src/session/runner/retry.ts`, `core/src/session/runner/step.ts`, `core/src/session/runner/publish-stream-event.ts` | Step detects an empty stop. The LLM loop bounds synthetic continuation. Check physical attempts separately from Step starts. The publisher owns `allCalledToolsHaveResults`, while a failed tool fiber independently vetoes recovery. |
| Generation | `core/src/session/runner/telemetry.ts`, `core/src/session/runner/step.ts` | Step scopes `CurrentGenerationDispatch` to the provider stream. Trace acceptance, supersession and attempt identity from S1 to S6, excluding tool execution. |
| Senders | `core/src/session/model-transport.ts`, `core/src/aisdk.ts`, `core/src/effect/app-node-platform.ts`, `util/src/effect/app-node-platform.ts` | Inspect selected send, retry safety and custom SDK coverage. |

**Can the model try again after a tool acts?** In
[the publisher](../../packages/core/src/session/runner/publish-stream-event.ts),
`settled` prevents duplicate execution. Only `resulted` after publication
counts toward `allCalledToolsHaveResults()`. [Step](../../packages/core/src/session/runner/step.ts)
also requires `tools.failure === undefined` for `replaySafe`. That
independent veto can hide a broken predicate. Start with the
[publisher assertion, then the retry and fallback controls](keepers.md#k-rec-03--settlement-as-durable-result).

**Decode rate.** [createFallback](../../packages/core/src/session/runner/telemetry.ts)
owns the active clock and a single terminal sample. Count from the first
output, close at a tool call and resume on new output. Final usage
replaces the character estimate. [Step](../../packages/core/src/session/runner/step.ts)
owns native precedence and attempt completion. See the
[two-second case and command](keepers.md#k-tel-01--message-scoped-telemetry--last-event-wins).

The live telemetry route crosses `schema/src/session-event.ts` and the S6 event consumer. Follow `attemptID`, `attemptSequence` and `generationState` into `reduce`, `select_live` and `turn_footer_rate`. Check the latest successful row before looking up its measurement. A visible Copy control anchors the duration hover even when the accessibility tree omits the painted text.

### S1 Transport and provider observations

**Clauses 17–18, 21–25 and 35–41 · K-REC, K-TRN, K-TEL.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Provider and hooks | `core/src/session/model-request.ts`, `core/src/session/model-transport.ts` | `SessionModelRequest.provider()` selects the route and runs model and HTTP hooks. Primary and compaction opt in using the post-model-hook endpoint. The HTTP response bridge cancels its body on scope exit and preserves provenance only for the same response or retained body. In `SessionModelTransport`, `runInterceptor` clears the generation claim only while WebSocket hooks run. |
| Promise boundary | `ai/package.json`, `ai/src/index.ts`, `ai/src/promise-layer.ts`, `ai/src/promise-diagnostics.ts`, `ai/src/effect.ts`, `ai/src/testing.ts`, `ai/src/experimental.ts`, `ai/script/promise-surface.ts` | Keep the client in index. Only testing supplies the private layer key and diagnostic adapter. Reject legacy layer options before choosing fetch. Audit experimental integrations and plain Splash separately. |
| Request policy | `ai/src/schema/options.ts`, `core/src/provider.ts`, `core/src/aisdk.ts`, `ai/src/route/client.ts`, `ai/src/route/executor.ts` | Check actual defaults, overrides, injected fetch and response consumption. |
| Transport | `ai/src/api.ts`, `ai/src/protocols/open-responses-channel.ts`, `ai/src/route/generation.ts`, `ai/src/route/sse.ts`, `ai/src/route/transport/http.ts`, `ai/src/route/transport/websocket.ts`, `ai/src/route/transport/websocket-pool.ts` | The executor clears stream dispatch before middleware. It gates the selected platform fetch or supplies a private claim to the custom fetch. Check nested HTTP and WebSocket calls and custom API re-entry across promises. Both frame senders check after preparation. A definite non-send can reach HTTP, which checks freshness again. Ambiguous delivery cannot replay. |
| Measurements | `ai/src/telemetry/mlx.ts`, `ai/src/telemetry/splash.ts`, `core/src/session/runner/step.ts` | Keep attribution local to the attempt and avoid delaying generation. |
| Rust AI | `ai-rs/crates/opencode-ai/src/client.rs`, `ai-rs/crates/opencode-ai/src/transport/mod.rs`, `ai-rs/crates/opencode-ai/src/transport/reqwest_transport.rs`, `ai-rs/crates/opencode-ai/src/transport/websocket.rs`, `ai-rs/crates/opencode-ai/src/schema/options.rs`, `ai-rs/crates/opencode-ai/src/protocols/compaction.rs` | Compare `generate`, `compact_checkpoint` and `compact` for dispatch veto, applicable SSE summaries and actual final URL after middleware and transport redirects. A send-only wrapper supplies no final URL. Adaptive timing requires positive provenance via `send_with_url`. |

### S4 Compaction and history

**Clauses 26–34 · K-CMP.**

| Boundary | Owner files | Check |
| --- | --- | --- |
| Publication | `core/src/bus.ts`, `schema/src/session-event.ts`, `core/src/session/compaction.ts`, `core/src/session/message-updater.ts`, `core/src/session/projector.ts`, `core/src/session/compaction-identity.ts`, `core/src/session/history.ts` | Follow `publishAll` from Ended to Published for the same candidate and summary. The message updater marks the matching pair published. Check projector identity, replay, deletion and fork before trusting a checkpoint. |
| Consumers | `core/src/session/context.ts`, `client/src/solid/data.ts`, `desktop/crates/opencode-kit/src/model/compaction.rs`, `desktop/crates/opencode-kit/src/model/parse/wire/envelope.rs`, `desktop/crates/opencode-kit/src/model/cold_chunks/codec.rs`, `desktop/crates/opencode-kit/src/model/preview.rs`, `desktop/crates/opencode-kit/src/model/transcript.rs`, `desktop/crates/session-view/src/usage.rs`, `desktop/crates/opencode-runtime/src/transcript_edits/classify.rs` | Compare each consumer between `Ended` and `Published`, including reload and old records. |

### Permissions

**Clause 53 · K-PERM.** For paired workers, [K-PERM-01](keepers.md#k-perm-01--default-allow-mistaken-for-an-approval-request)
maps the saved Windows scope to the real write, denial and replay checks.

| Boundary | Owner files | Check |
| --- | --- | --- |
| Directory binding | `core/src/effect/app-node-builder.ts`, `core/src/instance.ts`, `core/src/agent.ts` | [Count host acquisitions](../../packages/core/test/agent-host.test.ts) separately from permission decisions. Isolated agents must keep the scheduler free of host filesystem setup. |
| Defaults | `schema/src/agent.ts`, `core/src/agent.ts`, `core/src/plugin/agent.ts`, `core/src/plugin/plan.ts` | Compare schema defaults with the effective agent after output, tmp, config and plugin exceptions. Keep explicit grants and agent-specific restrictions. |
| Enforcement | `core/src/permission.ts`, `core/src/permission/policy.ts`, `core/src/file-access.ts`, `core/src/file-write.ts`, `core/src/shell/permissions.ts` | Check actual operations during denial and after valid approval. |

## Review triggers

Use the accepted fork and the actual upstream target. Review changed authority, send boundaries, asynchronous lifetimes, durable formats, replay, runtime trust, measurement or assertion coverage. Reuse evidence for unchanged owners when its premises still hold. Preserve the behavior in current upstream owners and obtain independent acceptance for changed boundaries. Update paths and evidence as they move.

Test-diff review: classify every test path changed relative to the selected upstream endpoint as a legitimate upstream change (keep), a specific approved fork behavior or revert (requires positive- and negative-coverage review with unaffected assertions preserved), or a platform/toolchain adaptation (reject per Constitution Principle IX). Check inherited edits, not only new ones.

For generated contracts, check the authoritative schema, `packages/protocol` and `packages/client` generators, including Rust outputs. Retain `check:generated` and the two-generation content and file-set comparison where applicable. Resolve `generate` and `check:generated` in each manifest. `protocol/script/generate-openapi.ts` checks OpenAPI, while API skill generation is an additional step. `client/script/generate.ts` is followed by CLI-RS generation and a diff of the declared outputs. Check untracked files separately. Generated review status alone cannot demonstrate equivalence.

The approved deletion of the root `AGENTS.md` stands. Do not restore, regenerate, relocate or duplicate it. Package-local instructions remain valid.

For the earlier port see [migration provenance](#migration-from-dev-v250-to-dev-v264). See [validation](validation.md) for verification limits. The [earlier map](history/seams-016.md) preserves historical pins, feature references, Electron and Solid paths, and their evidence. Consult it when a prior guarantee needs tracing.

## Migration from dev-v2.5.0 to dev-v2.6.4

The old series starts at `2a8604cc`. The migration used `61ff932d` as F0. The later tip `2e84afa9` has the same `packages/` tree and two additional validation commits. The published series spans `ac31884e..a94a2934`. The accepted draft `f1c5c1e8` and documentation tip `7d7ed092` share its packages tree. The later repair `7d7ed092..f23f3182` has separate evidence. Compare each fork with its own base. Use `git show 2e84afa9:<path>` to read an old implementation or assertion when that history is available.
