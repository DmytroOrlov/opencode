# Implementation Plan: TLS Trust Policy Hardening

**Branch**: `rebase` | **Date**: 2026-11-29 | **Spec**: [Feature 015](spec.md)

**Input**: `specs/015-tls-trust-policy-hardening/spec.md`, with operator decisions D1–D3 as amended by D4 (2026-11-30). Baseline `9c3a2c326f60e4ab9bd51f1d3aeefbcd61802996`.

## Summary

Correct the verifier's invalid-input and stale-evidence behavior, keep publication tied to current usable evidence, and preserve selector origin through recovery. Enforce default and explicitly selected managed-service compatibility through the existing authenticated service acquisition path, including reconnect and automatic replacement. Keep intentional lifecycle operations available. The exported managed listener has a specific trusted-host mutation scenario with a pre-implementation gate for the existing bind boundary. First-party TLS inheritance needs connector-level evidence. The design selects no unconditional transport or badge change. [Phase 0 findings and policy matrix](research.md)

## Technical Context

| Area | Context |
| --- | --- |
| Language and runtime | TypeScript/ESM, source Bun and Node, compiled Bun 1.4.4 and Node SEA 26.4.0. Electron 44.9.1 and browser renderer retain their separate boundaries. |
| Primary dependencies | Existing `node:tls`, Bun/Node runtime flags, Effect and `@effect/platform-node` 4.1.0, existing service clients and protocol, runtime fetch, installed undici, ws, MCP, npm and provider adapters. No dependency addition. |
| Storage and configuration | Existing registration, service configuration and PtyHandoff remain authoritative. No persisted TLS policy or new configuration. Selection and evidence remain process-local. |
| Testing | Bun package suites with subprocess probes, controlled local HTTP/HTTPS and WS/WSS peers, and the existing `native-matrix.ts` and `service-smoke.ts`. Gate actual binaries separately from source and test stubs. |
| Target platform | Existing packaging targets and embedder behavior. Operator native evidence to date is macOS arm64. The next artifact round establishes results only for artifact/runtime/platform combinations it executes. |
| Project and scope | V2 CLI, managed service/client lifecycle, managed server and embedded report boundaries, and CLI full TUI/Mini and Desktop local-sidecar reconnect. Desktop local sidecar adoption and renderer dispatch are in scope; independent transport/health owners retain their boundaries. |
| Performance | No per-request CA comparisons, no new health request or poller, and no retry or request duplication. The optional admission comparison is at actual bind attempts. Reporting is a single evidence read. The managed-client guard is a constant-time generation check before existing SDK dispatch. |
| Constraints | One verifier, one service probe/decision, one health owner. Preserve existing selectors, exact args, approved runtime flags, trust overrides, cancellation, pairing/registration, credentials, leases and cleanup. |

## Constitution Check

| Applicable gate | Before research | After Phase 1 design |
| --- | --- | --- |
| I–III, V, VII, XII. Existing behavior, contracts, authority, architecture and scope | D4 supersedes the prior implicit/Desktop adoption exception; the remaining D1–D3 protections stand. Existing verifier, service probe, managed lifecycle, health and protocol are the owners. | Pass. The verifier owns usable evidence, the CLI owns user origin, and the shared probe owns incumbent policy. Automatic replacement acts on the checked registration. Existing service and protocol APIs are extended only for an opt-in requirement and a classified error. No new store, endpoint, dependency, generator invocation or constitutional exception. |
| IV, VI. Stale results and provenance | Do not treat old reports, desired mode or a prior observation as current proof. | Pass. Read evidence on publication, use authenticated matching owner at decision, preserve generation cancellation/stale suppression, and reject cached managed clients after observed refusal. Badge retains the existing health owner. |
| VIII–X. Deterministic tests, intact assertions, change justified by evidence | Require actual paths and representative runtime evidence with controlled positive and negative outcomes. | Pass as a design gate. [Quickstart](quickstart.md) names the relevant existing suites and isolated runtime/artifact gates. Existing assertions remain in scope. A missing runtime result is not a pass or authorization for a speculative mechanism. |
| XI, XIII–XX. Presentation and telemetry | Preserve default UI/UX, event ownership and inference isolation. | Pass. Existing terminal reconnect/diagnostic UI carries the actionable error on required-policy failure. No badge presentation, provider dispatch, model retry, SSE timing, configuration publication, compaction or telemetry changes in base slices. Conditional transport work triggers only affected integration suites. |

## Project Structure

### Documentation (this feature)

```text
specs/015-tls-trust-policy-hardening/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── cli-managed-service.md
    └── verification-and-reporting.md
```

### Source Code (repository root)

The following are proposed implementation boundaries. Phase 1 writes documentation only.

| Slice | Production files and exact ownership |
| --- | --- |
| **S1 — verification, origin, reporting and listener admission** | `packages/util/src/tls-ca.ts` — `parseTlsCaMode`, `verifyTlsCaMode`, required/optional accessors and common effective-state comparison for admission if Gate A1 confirms it. `packages/cli/src/bootstrap.ts` — `runTlsCaBootstrap` callback and `relaunch` argv. `packages/cli/src/{index.ts,node/index.ts,main.ts,commands/commands.ts}` — pass immutable selection to `runCli` and provide a CLI Effect reference in the protected graph alongside existing command settings. `packages/server/src/server-info.ts` — managed and embedded layers plus shared optional response projection. `packages/server/src/{process.ts,handlers/server.ts}` — `start`, scoped `bind`, `dispatch`, pre-ready `infoResponse`, and ready `info`. `server/routes.ts`, lower-level `ServerFetch`, and SDK construction use the existing layer selection without a new trust mutation. |
| **S2 — managed services and client reconnect** | `packages/client/src/{service.ts,service-probe.ts,effect/service.ts,promise/service.ts}` — shared options/classified error, exact mode evidence, `probeResult/decide`, `discover/ensure` and Effect `incumbent`, with an identity-scoped automatic replacement helper. `packages/cli/src/{services/server-connection.ts,services/service-config.ts,util/process.ts,server-process.ts}` — `resolve/resolveManaged/managedService`, neutral launch `options`, `selfCommand` and direct serve incumbent/race. `packages/cli/src/commands/handlers/{service/start.ts,service/restart.ts,pair.ts,debug/config.ts,debug/agents.ts,api.ts,default.ts,mini.ts}` — enforce selected-mode acquisition, explicitly exempt diagnosis, and pass the selected requirement with reconnect callbacks. `packages/client/src/solid/connection.ts`, `packages/cli/src/mini.ts`, `packages/tui/src/{app.tsx,context/client.tsx,context/client-mcp.tsx,mini/stream-v2.transport.ts}` — managed denial, cached client invalidation, safe reconnection and direct client MCP. Use a tiny shared transient request gate in the existing client service module for both SDK construction sites. Explicit stop/status/heap-dump, standalone and transport primitives retain their current ownership. Desktop Promise callers use the same required bundled policy under T029. |
| **S3 — evidence-dependent only** | No production work is currently selected. A Gate C result may justify an isolated correction at the demonstrated existing verifier or effective transport sender. A health change requires a separately established obsolete-evidence admission, which current observation ordering does not indicate. |

**Structure Decision** — S1 establishes one usable verification state and a provenance input to S2. S2 reuses both service adapters and the already injected managed-client fetch seam. Begin by fixing owners and response semantics, then wire CLI acquisition and its reconnect consumers. Keep service flags and browser-specific/runtime overrides at their current owners. Gate C may be evaluated independently with the existing harnesses, but any resulting source changes occur before one final artifact round.

### Implementation and validation slices

**S1. Establish trustworthy process evidence.** Clear before every attempt, check the mode before configuration, and publish only on complete success. Common effective-state rules preserve existing CA semantics and handle disabled checking, unavailability and partial failures. On real pre-bind drift confirmed by Gate A1 use a non-mutating check immediately before `NodeHttpServer.make` and invalidate if no longer usable. Retain strict managed and optional embedded boundaries. Ready and pre-ready reporting both read current evidence, including on an existing handler. Preserve full application argv and approved startup/recovery flags as the selection is conveyed to the command graph.

**S2. Establish the managed promise without overloading launch configuration.** Validate actual observed mode before any automatic replacement or spawn based on that response. Keep reachable unusable evidence distinct from no response. Thread the required mode through the recorded paths and capture it in reconnect closures. Keep implicit/default managed child startup structural and independently verified. Direct service start applies the shared check before reuse and at the bind race, including observable conflicts at a different registered address. Guard replacement with the same registration checked by the policy. Preserve administrative inspection and restart. Once a managed reconnection is denied, no subsequent work may use its previously cached client. Retire the denied command-local request generation, keep resolution on the existing cadence, and allow matching acquisition to install a fresh client. This applies to implicit and explicit local managed work, not independent remote or administrative operations. Requests already dispatched before observing denial remain governed by existing lifecycle and cancellation.

**S2-D4. Close the default-policy and Desktop perimeter.** Reuse S2's existing shared probe, classified error, checked stop and bounded admission epoch. In `packages/cli/src/services/server-connection.ts::managedTlsCaRequirement`, require the verified selected mode for managed work regardless of origin (use existing strict verification authority; missing selection provenance must not opt out, and a conflicting selection must not override actual evidence); keep diagnostics/remote/standalone exemptions at their existing operation boundaries, not in a generic launch option. Direct service/pairing/restart handlers already consume this helper; confirm all actual callers. No additional routine probe. Preserve origin, startup flags, and unrelated S1/S2 evidence.

For Desktop, `packages/desktop/src/main/service/sidecar-probe.ts` currently catches discovery failure as absence; `background-service.ts::probe/ensure/adopt` can publish an early endpoint and retry version; `background-service-machine.ts` currently keeps last data on failed reconnect and ignores verification failure. Make the existing paths carry bundled, preserve classified denial through the early Promise and version fallback, revoke denied data on observed refusal, reject joiners and prevent stale acceptance. Trace actual sidecar publication/IPC and renderer SDK/stream/direct dispatch consumers from `sidecar-credentials.ts`, `SidecarChanged`, `packages/desktop/src/renderer/startup/initialization.ts`, and `packages/app/src/runtime/server/` to the existing owners before editing; the captured archive does not establish the exact renderer admission seam. Reuse current connection state and fetch injection if applicable. No speculative global fetch interception, new poller, sidecar manager or persistent preference. A matching observed endpoint is required before publication. Preserve genuinely independent remote connections and ordinary transient reconnect behavior. See T029 and the Desktop tests in quickstart.

**Validation owners and expected coverage**

| Slice | Proposed test and fixture locations |
| --- | --- |
| S1, deterministic verifier and startup | `packages/cli/test/{tls-ca-mode.test.ts,tls-ca-mode.integration.test.ts,self-command.test.ts}`; `packages/cli/test/fixture/tls-ca-mode/{verifier-probe.ts,bootstrap-observation.ts,bootstrap-probe.ts}`. Existing isolated harnesses prove zero setter calls for invalid direct inputs, fresh failure, success, failure before/after mutation with both accessors, and supported re-verification. Inspect provenance before command dispatch and exercise incumbent decision with both implicit and explicit recovery. Retain preload, flags, separator and HTTPS assertions. |
| S1, actual report owners | `packages/server/test/process.test.ts` and proposed `packages/server/test/fixture/tls-ca-reporting.ts`, reusing the shell-free isolated process pattern in `fixture/unverified-server.ts`; `packages/sdk/test/tls-ca-attestation.test.ts` and `fixture/tls-ca-attestation.ts`. Hold existing pre-ready owner with a deterministic lifecycle latch and use a same-instance ready report and both Promise/Effect embedded owners. Observe report before failure, after failure and after allowed successful re-verification. Gate A1 adds controlled bind coverage where adopted. |
| S2, shared and CLI lifecycle | `packages/client/test/{service-decision.test.ts,service.test.ts,promise-service.test.ts,service-reconnect.test.ts}` and `fixture/service-fixture.ts`; `packages/cli/test/{server-connection.test.ts,service.test.ts,service-lifecycle.test.ts,standalone.test.ts,pair-remote-consent.test.ts,debug-config.test.ts,debug-heap-dump.test.ts}`. Add mode matches/bidirectional mismatch/unknown/invalid replies, genuine absence, implicit bundled matching and opposite/unknown refusal, remote independence, explicit stop/restart, checked registration swap, direct bind race and no redundant request, stop, handoff or spawn. For first-time remote pairing, cover the existing consent/configuration flow and required-policy refusal before its stop side effect. Include a non-policy version replacement positive control and admin cases with an actively incompatible service. |
| S2, retained client | `packages/client/test/solid-connection.test.ts`, `packages/cli/test/mini.test.ts`, `packages/tui/test/mini/stream-v2.transport.test.ts`, `packages/tui/test/client-mcp.test.tsx`. Prove typed refusal stops cached subscribe, hydrate, representative SDK mutation and active raw client MCP reconnect. Assert a later compatible answer yields a fresh usable client, the old generation remains rejected, deliberate restart is still callable and existing transient retry/cancellation is unchanged. |
| Runtime and artifact proof | Gate A1 and Gates C1–C4 use [research controls](research.md#runtime-and-integration-gates) and existing local harnesses. `packages/cli/script/{native-matrix.ts,service-smoke.ts}` own one coordinated native round after the last relevant source change. Extend the `native-matrix.ts` actual artifact lanes for ordinary selector-free launch, hostile inputs and required incumbent mode. Add actual Desktop local-sidecar evidence through the existing Desktop launch/connection owner; do not substitute CLI-only tests. Source and actual artifact evidence are separately recorded. |

### Estimate, dependencies and excluded scope

Original pre-D4 estimate (not a cap): **300–500 changed lines across roughly 30 existing files** if the planned admission comparison and both interactive consumers are needed. Most files carry existing arguments or adjust a single owner boundary. Tests, fixtures, documentation and evidence-dependent C corrections are separate. Most variation comes from the two client adapters, guarding automatic replacement against registration changes and protecting retained interactive clients. Upstream integration uses the current TLS and listener APIs and existing fetch interfaces. New package, driver, endpoint, persistent state and generated surface are zero. The small additive library surface is an optional service requirement and a typed error. The existing wire shape remains optional `tlsCaMode`.

Explicitly excluded are forced remote or host trust, universal interception, arbitrary-code security or startup before runtime preload, blanket worker propagation, automatic mismatch restart, trust switching UI, duplicate stores or health polling, provider/telemetry/resilience rework, and historical OpenAPI relocation. The process cannot certify connections in another thread, previously cached sessions, external executables or a replacement not yet observed.

## Binding final acceptance (FR-020–FR-021)

Complete the amended S2 and T029, transport gates T022–T026, and T027/T028 before final convergence. `quickstart.md` is the executable evidence contract. The installed `/speckit.converge` assesses the current spec/plan/tasks and appends unmet work; it is not an execution substitute. Independent final review MUST verify primary records, actual source/artifact identities, ordinary selector-free and dirty launch lanes, default mismatch/refusal and Desktop admission, connector controls, preserved independent boundaries and zero prohibited work. A clean shell or explicit bundled-only run cannot cover ordinary startup. Missing mandatory evidence means HOLD even if all checkboxes are checked; do not waive by labeling it historical or deferred. No final CONVERGED/ACCEPT until actual evidence closes every required lane. Record platform/runtime limitations separately, including arbitrary pre-bootstrap code and independent authorities.

## Complexity Tracking

No constitutional exception. The changed identity transition and managed cached-client refusal have demonstrated owners and failure paths. No third service stack or parallel verification/reporting mechanism is needed. The Desktop renderer seam remains to be verified; this is an implementation evidence gap, not a completed design or runtime gate.
