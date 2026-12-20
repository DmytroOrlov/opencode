# Where fork behavior runs

Use the [contract](contract.md#product-priorities) for scope and [keepers](keepers.md) for failure cases. In ForkSync search `fork-contract.md` and `fork-keepers.md` by clause or ID. These are starting points at fork `a94a293422cd7d71cb9a6a1b6ccb8ba8b122afb7` over upstream `ac31884e0c86bb879844f2832257c6fa8d503314`. Recheck callers on the target revision. The map describes source paths and makes no claim that a path passes.

## Web or native Desktop?

[Web's Cargo manifest](../../packages/desktop/apps/web/Cargo.toml) depends on the shared `opencode-desktop` library for `wasm32`. [Web startup](../../packages/desktop/apps/web/src/web.rs) imports its app. A directory named `desktop` therefore tells you very little about scope.

| Path under `packages/desktop/` | Reachability | What matters |
| --- | --- | --- |
| `apps/desktop/src/shell/view/composer.rs` and `composer/toolbar.rs` | Includes ordinary Web | Can a mouse or keyboard user open the right picker? |
| `apps/desktop/src/shell/view/composer/touch.rs` | Web touch dock when mounted | Does the touch action work independently of the toolbar? |
| `crates/opencode-pickers/` and `crates/session-view/` | Shared with Web | Which menu, callback or row actually runs on the browser target? |
| `apps/desktop/src/workspace/servers/sidecar/` | Native managed service | TLS admission remains mandatory on this native-only path. |

Follow the target configuration, runtime condition and actual caller. For CLI-served Web, check which assets `packages/cli/src/app-assets.ts` selects before attributing an observation to the local build.

## S2 TLS CA and managed service

**Clauses 1–8 · K-TLS · F04.** Start with the first protected action. Identify the evidence that makes it safe and what happens if that evidence changes.

- **CLI and clients** (under `packages/`). `util/src/tls-ca.ts` and `cli/src/bootstrap.ts` establish effective trust. Follow `cli/src/services/server-connection.ts` into `client/src/service-probe.ts`, `client/src/promise/service.ts` and `client/src/effect/service.ts`. Check packaging and child launches separately.
- **Native startup** (under `packages/desktop/apps/desktop/src/`). Trace `lib.rs` and `workspace/lifecycle/launch/boot.rs` (`head_start` and normal startup) to the first read. Compare with `workspace/servers/sidecar/` (`mod.rs`, `probe.rs`, `admission.rs`, `service.rs`, `pty_handoff.rs`) and `workspace/servers/adapter/sidecar.rs`. Check that registration still identifies the same owner after the last await before a side effect. The TypeScript clients and Rust service can make different decisions.
- **Readiness and use** (under `packages/desktop/crates/`). Follow `opencode-servers/src/sidecar.rs`, `opencode-kit/src/local_service.rs`, `opencode-kit/src/client.rs` and `terminal/src/persistent_pty.rs` or `terminal/src/persistent_pty_web.rs`. Check queued work, ticket, upgrade and frames after denial and recovery.
- **Badge** (under `packages/desktop/apps/desktop/src/`). Compare the displayed connection with `workspace/servers/health.rs`, `workspace/servers/runtime.rs` and `shell/view/titlebar.rs`. Keep visibility and identity separate from admission.

Distinguish browser trust, native client trust and the managed service's CA policy. Check each applicable HTTP, WSS, custom SDK/mTLS, MCP, npm, Bun and Node SEA boundary. For a replaced shell, map the old request and credential checks to the actual calls in the new shell. The [packaged release gate](contract.md#original-acceptance-and-open-release-gate) remains open.

## S6 Web composer, model pair and timeline

**Clauses 42–52 · K-MP, K-TEL.** Paths relative to `packages/desktop/`.

- **Selection.** From the mounted composer branch above, follow `crates/opencode-pickers/src/` through `view.rs`, `menu.rs`, `host.rs`, `host/selection.rs` and `pair.rs`. Check which slot is targeted before and after converting menu state. Follow `apps/desktop/src/session/composer/pickers/mod.rs` and `crates/opencode-kit/src/client/config.rs` through acknowledgment and reload. See S3 for the effective fallback.
- **Telemetry.** Trace `apps/desktop/src/session/events/mod.rs` and `session/events/telemetry.rs` through `workspace/servers/adapter/checkout.rs` and `shell/view/session/host.rs` under the same source root. Follow the rendered output in `crates/session-view/src/telemetry.rs` and `crates/session-view/src/usage.rs`. Distinguish connection, session and physical attempt. See S5 for production.

## S3 Configuration and accepted prompts

**Clauses 9–14 · K-CFG.** Under `packages/core/src/`, follow `config.ts`, `config/fallback-runtime-intent.ts`, `config/fallback.ts` (`observeRuntime`), `effect/resource-coordination.ts` and `session/generation-admission.ts`. Distinguish staged intent, commit, publication and recovery eligibility. Trace `packages/server/src/handlers/session.ts` to `session/session.ts` and `session/inbox.ts` in Core for work surviving request closure. Check host identity and read-only profiles when the service wiring changes.

## S5 Recovery, dispatch and attempt telemetry

**Clauses 15–20 and 35–41 · K-REC, K-TEL.** In `packages/core/src/session/runner/` start at `index.ts`, `llm.ts`, `step.ts`, `publish-stream-event.ts` and `telemetry.ts`. Compare `allCalledToolsHaveResults` with settlement. Follow actual send and provider observations into S1, then the attempt into S6. A replacement attempt must not inherit stale measurements.

## S1 Transport and provider observations

**Clauses 17–18, 21–25 and 35–41 · K-REC, K-TRN, K-TEL.** Paths relative to `packages/`.

- TypeScript uses `ai/src/route/executor.ts`, `ai/src/route/transport/http.ts`, `ai/src/route/transport/websocket.ts`, `ai/src/route/transport/websocket-pool.ts`, `core/src/aisdk.ts` and `ai/src/telemetry/{mlx,splash}.ts`. Check the selected sender, including injected fetch, and the response consumer.
- For Rust AI follow `ai-rs/crates/opencode-ai/src/client.rs` into `ai-rs/crates/opencode-ai/src/transport/mod.rs`. Compare `generate`, `compact_checkpoint` and `compact`. Check the destination after middleware, dispatch veto and terminal SSE reporting on the paths that use them.

## S4 Compaction and history

**Clauses 26–34 · K-CMP.** Under `packages/core/src/` follow `bus.ts` and `session/{compaction,projector,compaction-identity,history}.ts`. Compare durable publication, replay, deletion and fork with `packages/schema/src/session-event.ts`. Check `packages/desktop/crates/opencode-kit/src/model/{compaction,transcript}.rs` for what a client actually receives and displays between `Ended` and `Published`.

## Permissions

**Clause 53 · K-PERM.** Start with `packages/schema/src/agent.ts`. In `packages/core/src/` compare `agent.ts`, `plugin/agent.ts`, `plugin/plan.ts`, `permission.ts` and `permission/policy.ts` with the actual operation in `file-access.ts`, `file-write.ts` or `shell/permissions.ts`. Check denial and legitimate grants.

## Review triggers

Use the accepted fork and the actual upstream target. Review changed authority, send boundaries, asynchronous lifetimes, durable formats, replay, runtime trust, measurement or assertion coverage. Reuse evidence for unchanged owners when its premises still hold. Preserve the behavior in current upstream owners and obtain independent acceptance for changed boundaries. Update paths and evidence as they move.

For generated contracts, check the authoritative schema, `packages/protocol` and `packages/client` generators, including Rust outputs. Retain `check:generated` and the two-generation content and file-set comparison where applicable. Regenerate from source. Generated review status alone cannot demonstrate equivalence.

The approved deletion of the root `AGENTS.md` stands. Do not restore, regenerate, relocate or duplicate it. Package-local instructions remain valid.

See [validation](validation.md) for verification limits. The [earlier map](history/seams-016.md) preserves historical pins, feature references, Electron and Solid paths, and their evidence. Consult it when a prior guarantee needs tracing.
