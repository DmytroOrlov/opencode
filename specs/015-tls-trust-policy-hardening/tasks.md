---

description: "Task list for TLS Trust Policy Hardening"
---

# Tasks: TLS Trust Policy Hardening

**Input**: Design documents from `/specs/015-tls-trust-policy-hardening/`

**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/cli-managed-service.md`, `contracts/verification-and-reporting.md`, `quickstart.md`

**Tests**: Required. This feature explicitly requires focused regression coverage before the corresponding fixes. Runtime evidence gates may reject a hypothesized defect without requiring a permanent failing test.

**Organization**: Tasks are grouped by user story. US1 establishes the verifier evidence and selector provenance that US2 consumes; US2 is not independently implementable before US1. US3 evidence gates may start independently where they do not touch the US1 integration harness. One final artifact round follows all relevant changes.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1, US2, or US3
- Every task names its exact file paths and expected outcome

## Path Conventions

Repository root paths are used exactly as supplied by the design artifacts:

- Production: `packages/{util,cli,server,client,sdk,ai,core,app,tui}/src/`
- Tests and fixtures: `packages/*/test/`
- Validation scripts: `packages/cli/script/`
- Design authority: `specs/015-tls-trust-policy-hardening/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm the existing repository baseline. No scaffold, dependency, generated contract, persistent setting, endpoint, or health poller is added.

- [x] T001 Confirm the Feature 015 prerequisites in `specs/015-tls-trust-policy-hardening/plan.md` and `specs/015-tls-trust-policy-hardening/quickstart.md`: Bun 1.4.4, Node 26.4.0, installed workspace dependencies, existing test fixtures, and the unchanged optional `tlsCaMode` wire shape. Do not add dependencies, generated artifacts, persistent TLS configuration, or a new service/health owner.

**Checkpoint**: The approved baseline and validation commands are confirmed; no product file has changed.

---

## Phase 2: Foundational (Blocking Evidence Gate)

**Purpose**: Establish the behavioral evidence that decides whether US2 needs a pre-bind effective-state check. This gate blocks only the conditional bind task T011.

- [x] T002 Run Gate A1 against the unchanged bind owner using actual source Bun and pinned Node in isolated subprocesses with the managed-listener fixture in `packages/server/test/process.test.ts` and `packages/server/test/fixture/unverified-server.ts`. Positive control: unchanged verified trust binds and authenticated info reports bundled. Separate fresh trials: mutate observable default CA membership after successful verification, and separately disable certificate verification after successful verification; observe the actual change before invoking managed start. Record which runtime admits which invalidating mutation; a runtime where the mutation cannot be established is recorded as a limitation, not as a pass. Never mock the runtime TLS implementation. This result selects or rejects T011.

**Checkpoint**: Gate A1 has an explicit runtime-specific outcome; no production transport, verifier, or listener code has been changed by the gate.

---

## Phase 3: User Story 1 - Trust verification fails safely (Priority: P1) 🎯 MVP

**Goal**: The verifier accepts only supported modes, never publishes evidence from a failed attempt, and carries immutable selector origin through startup and recovery.

**Independent Test**: Exercise the verifier directly with controlled supported and unsupported inputs, then exercise clean, explicit, repeated, hostile, and recovered startup. Compare required and optional consumers, effective trust sets, application argv, approved runtime flags, and whether protected command initialization runs.

**Maps to**: FR-001–FR-005, US1.1–US1.7, SC-001–SC-002, and the applicable preservation requirements.

### Tests for User Story 1

- [x] T003 [US1] Add focused verifier-lifecycle regressions to `packages/cli/test/tls-ca-mode.test.ts` using `packages/cli/test/fixture/tls-ca-mode/verifier-probe.ts`. Cover unsupported untyped values (unsupported string, number, null, undefined) with zero setter calls; initial failure; success followed by failure before and after partial mutation; strict-consumer rejection and optional-consumer absence; and fresh evidence only after a supported later success. Assert the absent/present lifecycle of `data-model.md` `Usable attestation.verifiedMode` while retaining the existing effective-set, disabled-verification, hostile-input, and accessor assertions.

- [x] T004 [US1] Add parser-origin and recovery regressions to `packages/cli/test/tls-ca-mode.test.ts`, `packages/cli/test/self-command.test.ts`, `packages/cli/test/fixture/tls-ca-mode/bootstrap-observation.ts`, and `packages/cli/test/fixture/tls-ca-mode/bootstrap-probe.ts`. Cover default versus explicit `Selected policy.origin`, repeated identical selectors, the `--` separator, invalid/missing/conflicting/legacy rejection, implicit recovery without a synthetic application selector, explicit recovery with one normalized selector, exact application argv, approved CA runtime flags, and verification before dynamic import. Cite `data-model.md` `Selected policy.origin`; preserve all existing parser and self-command assertions.

### Implementation for User Story 1

- [x] T005 [US1] Harden `packages/util/src/tls-ca.ts::verifyTlsCaMode`: clear `verifiedMode` at entry, reject any mode other than `bundled` or `system` before trust reads or setter calls, and publish only after complete successful effective-state verification. Preserve exact normalized CA-set equality, bundled ambient exclusions, the system union of bundled/system/permitted-extra CAs, packaged-runtime configuration and readback, disabled-verification rejection, missing-capability rejection, and the strict/optional accessor distinction. Any failure, including after partial mutation, leaves `data-model.md` `Usable attestation.verifiedMode` absent with no automatic rollback.

- [x] T006 [US1] Extend `packages/util/src/tls-ca.ts::parseTlsCaMode` and `packages/cli/src/bootstrap.ts::runTlsCaBootstrap`/`relaunch` with immutable `origin: "default" | "explicit"` for `data-model.md` `Selected policy.origin`. Replay a normalized `--tls-ca-mode` application selector only for an original explicit selection; implicit bundled recovery remains implicit while retaining required CA runtime flags. Preserve the non-CLI parser fallback, exact application argv, repeated identical selectors, the separator, approved source/SEA flags, and the existing verification-before-dynamic-import ordering. Do not add a live CLI trust-switching feature.

- [x] T007 [US1] Carry the successful immutable startup selection (mode and `origin`) from both entrypoints `packages/cli/src/index.ts` and `packages/cli/src/node/index.ts` through `packages/cli/src/main.ts` to `runCli` and the existing CLI Effect context in `packages/cli/src/commands/commands.ts`. Expose it through a reference with an absent default and never derive it from ambient environment or recovery markers. Preserve the existing command graph and verification ordering.

- [x] T008 [US1] Extend `packages/cli/test/tls-ca-mode.integration.test.ts` with actual-runtime evidence for recovered implicit and explicit origin: a recovered implicit bundled startup and recovered explicit bundled acquisition both reject opposite/unknown incumbents and accept matching bundled evidence; also assert the actual trust set, hostile startup/preload behavior, separator preservation, approved runtime flags, and verification-before-dynamic-import. Record the original origin, removed selectors, exact arguments, and effective mode; retain the existing private-CA and zero-handler assertions.
  > Prior startup provenance and explicit-requirement tests are retained evidence. D4 changes the implicit acquisition expectation; this task is reopened only for the amended cases.

**Checkpoint**: US1 is independently testable. Direct invalid input performs no setter work, every failure leaves required consumers without evidence, and recovered implicit/explicit startup preserves origin with identical bundled admission for implicit and explicit selection, without falsifying origin.

---

## Phase 4: User Story 2 - Controlled listeners and services honor the policy they promise (Priority: P1)

**Goal**: Current evidence controls listener admission and reporting; the selected service policy requirement is checked against the authenticated incumbent before any replacement or spawn; reconnect and retained interactive clients cannot dispatch work after a classified denial. The requirement is point-in-time acquisition and reconnect evidence, not continuous remote attestation.

**Independent Test**: Exercise managed listener admission with and without usable evidence; exercise ready, pre-ready, and embedded reporting through the same existing owner before failure, after failure, and after successful re-verification; drive the approved service matrix for matching, mismatched, legacy, unknown, implicit, remote, administrative, restart, bind-race, and pairing cases; drive full-TUI and Mini denied/retried/accepted reconnect states.

**Maps to**: FR-006–FR-010 and FR-013–FR-014, US2.1–US2.7, SC-003–SC-004, SC-007–SC-008, and the applicable preservation requirements.

### Listener and reporting

- [x] T009 [P] [US2] Add report-owner regressions to `packages/server/test/process.test.ts`, `packages/server/test/fixture/unverified-server.ts`, the proposed `packages/server/test/fixture/tls-ca-reporting.ts`, `packages/sdk/test/tls-ca-attestation.test.ts`, and `packages/sdk/test/fixture/tls-ca-attestation.ts`. Use the same ready, deterministic pre-ready, and embedded reporting owner before failure, after failure, and after a supported successful re-verification. Assert that `data-model.md` `Report projection.tlsCaMode` is omitted after invalidation, reflected on the next report after success, and still carries the existing 200/500/503 mapping, authentication, retry-after, identity, URL, and other fields. Do not test only a newly constructed layer.

- [x] T010 [US2] Remove captured mode snapshots from `packages/server/src/server-info.ts`, `packages/server/src/process.ts`, and `packages/server/src/handlers/server.ts`. Retain strict managed admission and the applicable strict managed layer construction; keep the optional embedded owner. At actual ready and pre-ready response construction, read the current optional evidence once and include `data-model.md` `Report projection.tlsCaMode` only while usable. Embedded reporting never configures or implicitly verifies host trust. Preserve the optional wire shape, authentication, response codes, retry-after, identity, URL, and existing readiness semantics; do not enumerate CAs per report.

- [x] T011 [US2] Conditional Gate A1 correction: if T002 demonstrated a supported invalidating mutation or an independently confirmed disabled-verification gap, add the minimal non-mutating verifier-owned effective-state assertion at the actual bind boundary in `packages/server/src/process.ts`, covering automatic fallback bind attempts and reusing `packages/util/src/tls-ca.ts` common effective-state rules. The check must never call the setter, must reject and invalidate usable evidence, must leave mutated CA membership unchanged, and must preserve scope cleanup and existing error handling. If neither supported runtime demonstrated a default-set mutation, record the evidence and make no speculative full-CA comparison; if only disabled verification was confirmed, address only that gap. Cite `data-model.md` `Effective trust state`.

### Shared service policy

- [x] T012 [P] [US2] Add shared policy-decision tests to `packages/client/test/service-decision.test.ts`, `packages/client/test/service.test.ts`, `packages/client/test/promise-service.test.ts`, and `packages/client/test/fixture/service-fixture.ts`. Cover exact matches for bundled and system, both mismatch directions, legacy 404, 401/403, redirect, malformed JSON, wrong owner, unsupported/missing mode, and true transport absence; assert the classified safe required/observed values and that a required-policy refusal causes no extra info request, stop, signal, PTY handoff, spawn, or startup callback. Cite `data-model.md` `Optional required server policy.requiredTlsCaMode`; retain no-requirement behavior and the existing no-extra-probe assertion.

- [x] T013 [US2] Add reconnect and identity-bound replacement regressions to `packages/client/test/service-reconnect.test.ts` and `packages/client/test/fixture/service-fixture.ts`. Swap registration ownership between the checked authenticated reply and automatic replacement; assert announcement, PTY handoff/clear, termination, and cleanup act only on the checked registration, and that changed registration is re-observed rather than receiving an old decision. Preserve a real version-replacement positive control for matching and no-requirement cases, explicit public stop's read-current behavior, and the existing contender-pool finalization.

- [x] T014 [US2] Implement the optional requirement and classified error in `packages/client/src/service.ts` and `packages/client/src/service-probe.ts`: add `requiredTlsCaMode` from `data-model.md` `Optional required server policy.requiredTlsCaMode` and a typed `ManagedTlsPolicyError` with the stable code plus safe required and observed/unknown values. Extend the existing single `/api/info` probe to retain a recognized mode only from a direct authenticated response tied to the observed registration and an existing lifecycle status (200, 500, or 503); do not follow redirects; distinguish no response from an HTTP response with unusable evidence; classify redirect, absent credentials, 401/403, malformed JSON, legacy 404, unsupported mode, wrong owner, and missing mode as unusable. Compare the policy before version replacement. Do not add a second request or log credentials, URLs, registration contents, or untrusted raw modes. Cite `data-model.md` `Observed incumbent`.

- [x] T015 [US2] Implement requirement propagation and identity-bound replacement in `packages/client/src/effect/service.ts`, `packages/client/src/promise/service.ts`, and the shared helper in `packages/client/src/service.ts`. Preserve the requirement through `discover`, `ensure`, and Effect `incumbent`; keep Promise free of Effect runtime dependencies; route automatic replacement through existing stop internals bound to the checked registration; re-observe changed registration; reuse `terminate` identity checks and the existing contender-pool finalization. Keep Endpoint, persisted registration, public `StopOptions`, and generated contracts unchanged, and cite `data-model.md` `Decision/outcome`.

### CLI integration

- [x] T016 [P] [US2] Add the CLI policy-matrix regressions to `packages/cli/test/server-connection.test.ts`, `packages/cli/test/service.test.ts`, `packages/cli/test/service-lifecycle.test.ts`, `packages/cli/test/standalone.test.ts`, `packages/cli/test/pair-remote-consent.test.ts`, `packages/cli/test/debug-config.test.ts`, and `packages/cli/test/debug-heap-dump.test.ts`. Cover matching both modes, bidirectional mismatch, implicit and explicit bundled matching reuse and opposite/unknown refusal, independent remote attachment, administrative inspection/stop despite mismatch, explicit restart, registered-owner swap, direct fixed-port bind race including a registered owner at a different address, and first-time pairing's stop side-effect ordering. Assert no extra request, stop, signal, handoff, spawn, pairing action, or startup callback solely because of a TLS refusal; retain legitimate version-replacement and lifecycle positive controls.

- [x] T017 [P] [US2] Add retained-client regressions to `packages/client/test/solid-connection.test.ts`, `packages/cli/test/mini.test.ts`, `packages/tui/test/mini/stream-v2.transport.test.ts`, and `packages/tui/test/client-mcp.test.tsx` and `packages/tui/test/cli/tui/use-event.test.tsx`. Exercise implicit bundled and explicit selections through actual command wiring. Prove that a retained subscribe, hydration, representative SDK mutation, and direct client MCP activity cannot dispatch after known denial; prove a later matching resolution installs a fresh accepted SDK generation, the denied generation remains permanently retired, Mini startup propagates the classified failure instead of looping, and transient retry, cancellation, hydration generation, and deliberate restart still work. Cite `data-model.md` `Cached interactive client admission`.

- [x] T018 [US2] Implement CLI acquisition provenance in `packages/cli/src/services/server-connection.ts`, `packages/cli/src/services/service-config.ts`, and `packages/cli/src/util/process.ts`. Derive the requirement for managed work from the verified mode, including the implicit bundled default; no missing-origin opt-out and carry it through `resolveManaged`, reconnect, and post-restart acquisition; keep `ServiceConfig.options` neutral for launch configuration; keep an implicitly bundled managed child syntactically implicit but require bundled for its incumbent decision while preserving its verified startup mode and runtime CA flags; keep other owned child configuration, including standalone, on the existing explicit startup selector; preserve own-undefined environment overlays and the independent remote branch. A classified denial must not fall through to standalone, spawn, or automatic replacement. Cite `data-model.md` `Optional required server policy.requiredTlsCaMode`.

- [x] T019 [P] [US2] Implement the direct fixed-port and pairing boundaries in `packages/cli/src/server-process.ts` and `packages/cli/src/commands/handlers/pair.ts`. Check both the early incumbent and the bind-race incumbent through the existing managed probe, including an actually registered owner at a different requested address, and avoid duplicate identical-endpoint probes. For first-time remote pairing that may stop an incumbent to configure the tunnel, enforce selected-mode managed compatibility before the consented side effect, then run normal acquisition. Preserve administrative configuration neutrality and existing consent/registration behavior.

- [x] T020 [P] [US2] Wire opt-in and neutrality through `packages/cli/src/commands/handlers/service/start.ts`, `packages/cli/src/commands/handlers/service/restart.ts`, `packages/cli/src/commands/handlers/debug/config.ts`, `packages/cli/src/commands/handlers/debug/agents.ts`, `packages/cli/src/commands/handlers/api.ts`, `packages/cli/src/commands/handlers/default.ts`, and `packages/cli/src/commands/handlers/mini.ts`. All controlled local service start/acquisition and Mini acquisition use the requirement; pure status/diagnostics, canonical `server-info` inspection, and explicit stop stay policy-neutral; explicit restart keeps its deliberate stop/handoff then checked acquisition; a remote-provided operation map cannot grant a diagnostic exemption. Desktop local adoption is addressed by T029; add no new Desktop settings, and preserve all existing administrative commands.

- [x] T021 [P] [US2] Implement the transient command-local client-generation gate in `packages/client/src/service.ts` and use it from `packages/client/src/solid/connection.ts`, `packages/cli/src/mini.ts`, `packages/tui/src/app.tsx`, `packages/tui/src/context/client.tsx`, `packages/tui/src/context/client-mcp.tsx`, and `packages/tui/src/mini/stream-v2.transport.ts`. All controlled local managed invocations use the gate; independent clients stay neutral. A classified refusal permanently retires the current SDK generation, so no new request through that SDK can dispatch; subsequent matching resolution installs a fresh accepted generation; direct client MCP follows the accepted/denied connection state and closes or pauses its old resource; Mini startup propagates the classified failure; already-dispatched requests keep existing lifecycle semantics. Use the existing SDK fetch injection, preserve retry cadence, cancellation, cleanup, and deliberate restart, and add no policy probes. Cite `data-model.md` `Cached interactive client admission`.

**CLI checkpoint**: US2 CLI is testable through the approved operation matrix. The full US2 checkpoint additionally requires T029. Invalid evidence cannot bind as verified, reports describe current evidence, implicit and explicit required-policy mismatches are terminal and credential-safe, replacement is identity-bound, and denied interactive generations cannot dispatch work.

---

### D4 — Desktop local-sidecar admission (US2 checkpoint extension)

- [x] T029 [US2] Extend the existing Desktop local-sidecar ownership path in `packages/desktop/src/main/service/sidecar-probe.ts`, `background-service.ts`, and `background-service-machine.ts`: require bundled at early discovery, adoption, ensure and reconnect; preserve classified denial rather than absence, version retry, cached fallback or late verification success. Trace `sidecar-credentials.ts`, `SidecarChanged` IPC, renderer startup `packages/desktop/src/renderer/startup/initialization.ts` and the actual existing `packages/app/src/runtime/server/` connection/dispatch owner before editing its minimum necessary seam; prevent new SDK/stream/direct work dispatch through denied generations and publication to joiners/new windows. Preserve independent remote, genuine transient recovery, cancellation and matching fresh recovery. Add deterministic owner tests in `background-service-machine.test.ts`, `sidecar-credentials.test.ts`, `cli-version.test.ts` and actual existing renderer/connection tests; prove composed main-to-renderer dispatch and ordinary local-sidecar launch with controlled counted peers, not just machine state. Record exact renderer owner and test command from targeted source evidence; no new global gate, polling, CA mutation or preference. FR-008–010, FR-020, US2.5/2.7, SC-004/012. Packaged Desktop release evidence is part of T028.

## Phase 5: User Story 3 - First-party networking and reporting have trustworthy boundaries (Priority: P2)

**Goal**: Evidence determines whether each material first-party connector honors the selected trust policy, and health reporting exposes only current eligible server observations.

**Independent Test**: Run controlled HTTPS/SSE, WSS, npm registry, and explicit-extra-CA lanes with valid positive controls and excluded-CA negatives; inspect handler/upgrade/request counts; verify health and badge behavior across accepted same-identity replacement, missing/unsupported mode, stale suppression, and ordinary refresh.

**Maps to**: FR-011–FR-019, US3.1–US3.7, SC-005–SC-011. No unconditional transport or badge production change is approved; each gate either closes with evidence and no production modification or justifies the smallest correction.

- [x] T022 [P] [US3] Add Gate C1 evidence for actual default inference and a representative built-in AI SDK in `packages/cli/test/tls-ca-mode.integration.test.ts`, `packages/ai/test/request-transport.test.ts`, `packages/core/test/aisdk.test.ts`, and `packages/core/test/effect-app-node-platform.test.ts`. Use a counted controlled HTTPS/SSE peer, fresh connections, and a valid positive control. System with the permitted private CA must return actual fixture text with the expected handler count; bundled must reach the attempted request and fail TLS with zero HTTP handlers; in one actual inference path also reject a trusted-issuer certificate with the wrong hostname and a genuinely expired leaf before any HTTP handler. Only if the gate demonstrates an unintended bypass in the effective sender, correct the smallest owner among `packages/ai/src/route/transport/http.ts`, `packages/ai/src/route/executor.ts`, `packages/core/src/effect/app-node-platform.ts`, and `packages/core/src/aisdk.ts`; otherwise record the evidence and make no production change. Preserve prepared requests, retry, cancellation, deadlines, redirect, telemetry, custom fetch, and mTLS ownership.

- [x] T023 [P] [US3] Add Gate C2 evidence for the native WSS and any actually distinct MCP connector in `packages/core/test/session-model-transport-live.test.ts`, `packages/core/test/lib/websocket-server.ts`, and `packages/core/test/mcp.test.ts`. Use the actual Bun and pinned Node connector with the existing isolated CLI private-CA child driver and a controlled HTTPS upgrade peer. System with the permitted private CA must yield one upgrade and the expected frames; bundled must yield no upgrade or frames, with no HTTP fallback masking the result. Sample MCP only where an actually distinct relevant connector boundary requires evidence; keep external MCP subprocesses and deliberate independent trust configurations outside CLI enforcement. Only a demonstrated default divergence selects a correction in `packages/core/src/effect/websocket-constructor.ts` or `packages/core/src/session/model-transport.ts`.

- [x] T024 [P] [US3] Add Gate C3 evidence for the default npm registry connector in `packages/util/src/npm.ts` and `packages/core/test/npm.test.ts`. Reuse `createRegistryFixture` with isolated registry/cache settings, counted controlled HTTPS metadata and tarball traffic, and disabled fixture fetch retries; do not override CA or verification defaults in the default-inheritance lane. System must accept the fixture package and bundled must reject before application requests. Preserve legitimate npmrc-specific trust and independent Git subprocesses. Only repair a demonstrated in-scope default divergence; otherwise record evidence and make no production change.

- [x] T025 [US3] Extend Gate C4 explicit-extra-CA evidence in `packages/cli/test/tls-ca-mode.integration.test.ts` using the existing isolated runtime and private-CA harness. Distinguish absent extra configuration, a valid unique extra, a missing file, a genuinely unreadable file, and a malformed-only file, including supported `SSL_CERT_FILE`/`SSL_CERT_DIR` influences where the runtime exposes them. A valid-file control must load and trust the expected unique root; an empty effective extra set alone is not proof that explicit input was discarded. Establish a reliable runtime/configuration-specific signal and positive control. Do not build a second PEM parser or reconstruct the OS trust store. If the runtime silently discards an explicitly required supported input and the gate establishes the violation, make the smallest verifier-owned correction in `packages/util/src/tls-ca.ts`; otherwise retain behavior with recorded evidence.

- [x] T026 [P] [US3] Verify and, only where coverage is missing, extend focused health/reporting tests in `packages/app/src/runtime/server/health.test.ts`, `packages/app/src/runtime/server/health-machine.test.ts`, and `packages/app/src/shell/titlebar/titlebar-ca-badge.test.ts` against the existing owners `packages/app/src/runtime/server/health.ts`, `packages/app/src/runtime/server/health-machine.ts`, and `packages/app/src/shell/titlebar/titlebar-ca-badge.ts`. Cover accepted same-identity replacement, missing/unsupported mode, stale/old-incarnation suppression, and retained ordinary refresh; the badge must keep exact literal handling and the unknown presentation. No badge production change is selected; add only missing focused coverage, and do not add PID tracking, another poller, endpoint, cache, or badge redesign without an independently demonstrated obsolete-evidence defect. Cite `data-model.md` `Server observation identity`.

**Checkpoint**: Each US3 gate has a recorded positive and negative outcome and an explicit decision. Any demonstrated in-scope correction is complete before the final artifact round; rejected candidates leave no production edit.

---

## Phase 6: Polish & Cross-Cutting Validation

**Purpose**: One focused source-validation lane and one coordinated native artifact lane. Do not rebuild artifacts after every task and do not substitute source evidence for compiled artifact evidence.

- [x] T027 Run the focused cross-cutting validation from `specs/015-tls-trust-policy-hardening/quickstart.md` sections 1–2: typechecks for `packages/util`, `packages/cli`, `packages/server`, `packages/client`, `packages/sdk`, `packages/tui`, and affected Desktop/app owners; the repository formatter/linter checks; focused deterministic suites for every touched owner in US1–US3 including Desktop (T029) and the D4 lanes in quickstart section 4; and the applicable integration gates. Confirm the optional source/generated `tlsCaMode` contract agreement and that no generated contract change was introduced (FR-016). Run additional resilience or telemetry suites only if an actually touched transport boundary requires them. Record each executed check, its evidence type, platform/runtime, and every unexecuted applicable check with its reason; do not expand to broad monorepo validation merely because FR-017 preserves those features.

- [x] T028 Using the exact section 3 CLI commands and the verified existing Desktop packaging/launch commands from section 4 in `specs/015-tls-trust-policy-hardening/quickstart.md`, run one coordinated native macOS arm64 artifact round after the final relevant source change. Build with `packages/cli/script/build.ts` before `packages/cli/script/build-node.ts` because the Bun build replaces `packages/cli/dist`. Exercise `packages/cli/script/service-smoke.ts` for both artifacts and use `packages/cli/script/native-matrix.ts` for the pinned artifacts `packages/cli/dist/cli-darwin-arm64/bin/opencode` and `packages/cli/dist/node/cli-node-darwin-arm64/bin/opencode2-node`. Verify actual native startup, private-CA controls, approved runtime flags, managed and standalone ownership, recovered implicit/explicit provenance, selector-free ordinary and dirty startup without external cleanup, default matching/opposite/unknown incumbent behavior, service lifecycle, embedded Web UI smoke, and actual Desktop local-sidecar evidence in quickstart section 4 (including mandatory packaged Desktop local-sidecar launch). Record artifact identity, observed modes, exit codes, argument/flag proof, and positive/negative handler counts. Repeat relevant Node A1 and recovery evidence using pinned Node 26.4.0; installed 26.12.0 remains historical source evidence. Source results do not count as native artifact evidence, and results apply only to the platform/artifacts actually exercised.

---

## Dependencies & Execution Order

### D4 acceptance reset

T001–T007 and T009–T015 retain their earlier evidence, including S1 ACCEPT; T002's pinned Node gap is carried to T028. T008 and T016–T021 are reopened only for the newly changed policy and affected regressions; do not repeat accepted unaffected assertions. T029 is a newly authorized local-sidecar boundary. No claim that old S2 implementation or its reviews satisfy D4. T027/T028 remain open. No final independent CONVERGED until FR-020/021, SC-004/012/013 and quickstart section 5 have actual evidence; the installed convergence workflow appends any unmet work, not a substitute for validation.

### Phase dependencies

- **Setup (Phase 1)**: T001 starts immediately.
- **Foundational (Phase 2)**: T002 follows T001 and runs against the unchanged baseline. It blocks only T011.
- **US1 (Phase 3)**: T003 → T004 → T005 → T006 → T007; T008 final D4 evidence follows T018–T021 and is not a prerequisite for those tasks. T003 and T004 share `packages/cli/test/tls-ca-mode.test.ts`; T005 and T006 share `packages/util/src/tls-ca.ts`. Do not parallelize those pairs.
- **US2 (Phase 4)**: T009 → T010; T010 → T011. T012 → T013 → T014 → T015. T016 and T017 follow T015 and may run in parallel. T018 follows T016. T019 and T020 follow T018 and may run in parallel. T021 follows T017 and T018 for D4 integration; T029 follows T015 and may proceed alongside disjoint CLI work after its targeted renderer-owner map is established. US2 requires US1 evidence and provenance from T005, T006, and T007; US2 is not an independent parallel story.
- **US3 (Phase 5)**: T022 follows T008 because both edit `packages/cli/test/tls-ca-mode.integration.test.ts`; T025 follows T022 for the same file. T023, T024, and T026 have no dependency on S1/S2 changes and may start after T001. Any justified correction from T022–T025 finishes before T027–T028.
- **Final (Phase 6)**: T027 follows all implementation and evidence decisions including T029 and the reopened D4 tasks. T028 follows T027 and all required transport corrections.

### User story dependencies

- **US1 (P1)**: Verifier/provenance independent after T001; T008 managed-acquisition evidence follows S2. It is the MVP and supplies the verified evidence and selector provenance consumed by US2.
- **US2 (P1)**: Depends on US1's verifier lifecycle (T005) and immutable selection (T006–T007). It is independently testable at its own checkpoint but cannot be implemented before US1's evidence/provenance contract exists.
- **US3 (P2)**: Evidence gates are largely independent. C1/C4 reuse the US1 integration harness; C2/C3/health may run early. No US3 production change is selected in advance.

### Within each story

- Focused failing regression evidence precedes the corresponding fix.
- Tests for a shared component complete before that component is implemented.
- Reporting tests precede reporting implementation; shared decision tests precede shared decision implementation; adapter replacement tests precede adapter implementation.
- CLI and interactive tests may be developed in parallel when they own different files, but both follow the shared service API.
- Runtime gates close with evidence; a rejected defect does not require a permanent failing test.

### Parallel opportunities

- **US1**: No safe parallel pair; verifier and parser share `packages/util/src/tls-ca.ts`, and both lifecycle/provenance tests share `packages/cli/test/tls-ca-mode.test.ts`.
- **US2**: T009 and T012 may run in parallel after T007 because they own different packages. T016 and T017 may run in parallel after T015. T019, T020, and T021 may run in parallel after their respective prerequisites when file ownership does not overlap. T008 follows these changes; T029 is separate and blocks final validation.
- **US3**: T022, T023, T024, and T026 may run in parallel after their prerequisites. T025 remains sequential with T022 because both edit the CLI integration test.
- **Final**: T027 and T028 are sequential; artifact work starts only after all relevant source and evidence decisions are final.

---

## Parallel Example: User Story 2

```text
After T007:
  T009  listener/reporting tests (server + sdk files)
  T012  shared decision tests (client files)

After T015:
  T016  CLI policy-matrix tests
  T017  retained-client tests

After T018:
  T019  direct serve/pair boundaries
  T020  command-handler opt-in/neutrality
  T021  interactive client-generation gate (after T017)

After T018–T021:
  T008  recovered default/explicit managed acquisition evidence

After T015 (independent files only):
  T029  Desktop local-sidecar admission
```

## Parallel Example: User Story 3

```text
After their prerequisites:
  T022  Gate C1 inference HTTP/AI SDK
  T023  Gate C2 native WSS/MCP
  T024  Gate C3 npm registry
  T026  health/reporting coverage

T025 follows T022 (shared CLI integration test file).
```

---

## Implementation Strategy

### MVP first (US1 only)

1. Complete T001 and T002.
2. Complete US1 verifier/provenance (T003–T007); T008 managed-acquisition evidence closes after the amended S2.
3. Stop and validate the MVP: direct invalid input, failure lifecycle, strict/optional consumers, actual effective sets, startup origin, and recovery arguments.
4. Deliver US1 as the verifier/provenance increment.

### Incremental delivery

1. **US1** establishes the authoritative evidence and provenance contract.
2. **US2** consumes that contract: reporting, shared service policy, identity-bound replacement, CLI acquisition, and interactive generation admission.
3. **US3** evaluates the remaining transport and health boundaries with controlled runtime evidence; only demonstrated defects are corrected.
4. **T027** records focused source validation, then **T028** records the single coordinated native artifact round and Desktop release evidence. Final independent convergence follows completed validation.

### Scope guardrails

- No new dependency, persistent policy setting, endpoint, health poller, database, generated contract, badge presentation change, or unconditional transport production change. D4 authorizes only the necessary existing Desktop/local-client admission boundary changes.
- Preserve existing credentials, registration, leases, process ownership, cleanup, retry cadence, cancellation, argument/flag behavior, and test assertions.
- TLS compatibility precedes automatic version replacement. A TLS mismatch never causes an automatic stop, handoff, replacement, or spawn.
- Administrative recovery remains available. Status, pure diagnostics, and deliberate stop remain policy-neutral; deliberate restart retains its existing lifecycle and checks the subsequent acquisition.
- Historical TLS OpenAPI relocation remains operator-owned and outside this feature.

---

## Notes

- `[P]` tasks have different file ownership and no dependency on an incomplete task.
- `[US1]`, `[US2]`, and `[US3]` map tasks to the acceptance scenarios and success criteria named in each phase.
- `data-model.md` citations use the canonical entity and field names: `Selected policy.origin`, `Usable attestation.verifiedMode`, `Report projection.tlsCaMode`, and `Optional required server policy.requiredTlsCaMode`; entity-level citations cover `Observed incumbent`, `Decision/outcome`, `Cached interactive client admission`, `Effective trust state`, and `Server observation identity`.
- Tests are required by this feature; runtime gates may close with recorded negative evidence instead of adding a speculative production mechanism.
- Stop at each checkpoint to validate the story independently before starting the next priority.
