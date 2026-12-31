# Fork regression cases

Start with the [topic index](contract.md#topic-index). Use the [code map](seams.md) to find the current implementation. Preserve the assertion when code moves. Historical paths describe earlier cases. Check [execution and evidence](validation.md#execution-and-evidence-policy) on the actual build.

## 1. Managed trust and admission

### K-TLS-01 — Requested mode or a successful probe as trust evidence

**An empty database is already an effect.** [ServerFetch](../../packages/server/src/fetch.ts)
establishes the standalone default. [ServerProcess](../../packages/server/src/process.ts)
checks before binding and again after a suspended registration. Check the effective
mode in [makeRoutes](../../packages/server/src/routes.ts) before building services.
Waiting for server info allowed a forged marker to leave SQLite on disk and a
changed policy to report stale success. [The isolated child cases](../../packages/server/test/route-admission.test.ts)
require no file, no attestation and a released registration on refusal. Both
bundled and explicit system controls must create the file and return authenticated
HTTP 200 with the right mode. Embedded hosts retain their own policy.

From `packages/server`, run the following. Also pass each filename separately.
A process test in the same Bun runtime once hid missing verification in other
hosts. Import [verified-tls](../../packages/server/test/fixture/verified-tls.ts)
at the host that needs it. Keep refusal tests in fresh processes.

```sh
python3 ../../script/n.py --quick bun run test test/route-admission.test.ts
python3 ../../script/n.py --extended bun run test test/process.test.ts test/pty-transport.test.ts test/persistent-pty.test.ts test/client-mcp.test.ts test/codemode-api.test.ts test/request-tracing.test.ts ../cli/test/web-ui.test.ts
python3 ../../script/n.py --extended bun run test
```

**Keep the private root constant.** A verified fetch can coexist with a socket library or package installer using different trust. Give the same loopback certificate to both modes. First prove reachability with explicit trust, then require zero protected traffic with bundled trust. Count the POST, upgrade and continuation frames, registry metadata and tarball separately. A failed connection without the positive leg could just be a dead listener. A successful alternate HTTP path can hide a broken WebSocket.

- **Reasonable alternative**: Treat the requested `--use-system-ca` mode, a public HTTPS success, local process health, version, or a UI badge as sufficient evidence that the managed incumbent is trusted.
- **Failure mechanism**: These are not effective CA-set or authenticated remote evidence. A process can answer while presenting an opposite or incomplete trust policy; a public probe does not establish the private CA actually used by provider/socket traffic.
- **Minimal scenario**: Start with a managed incumbent whose authenticated evidence is opposite/unknown/malformed; run ordinary discovery and provider dispatch.
- **Observable wrong result**: Protected initialization, bind, adoption or provider dispatch proceeds on unverified authority.
- **Decisive assertion**: Managed matching/opposite/unknown matrix with zero protected work on nonmatching evidence; effective-set verifier and bind recheck; connector-specific traffic counts.
- **Safe alternative**: Verify the effective CA set, invalidate prior attestation, bind only after a fresh check, and refuse before automatic lifecycle effects. Keep connector trust lanes distinct.

### K-TLS-02 — Adopt the early probe as ready authority

**Discovery after an empty lookup.** A registration can appear between an empty lookup and a later discovery. Trace the identity actually adopted. A managed registration still needs checked admission before the first project read. Keep a deliberate independent attachment as a success control. Silence before headers follows transport recovery. An observed refusal or unusable response cannot authorize automatic replacement.

**First headless frame.** After a denied lookup, a background poll could
lose the race with writing the tree. [App::load_live](../../packages/desktop/apps/desktop/src/app.rs)
passes the target to [First::fetch_sync](../../packages/desktop/apps/desktop/src/workspace/lifecycle/launch/boot.rs)
for checked acquisition before synchronous reads. The [native observer](../../packages/cli/test/fixture/tls-ca-mode/native-service.mjs)
holds the second response. It must answer before the tree exists.
`system` under bundled policy allows no protected reads. With `once`, the
first registration changed during lookup. Only its admitted successor
may read the project and sessions. From `packages/desktop`, run the
[native commands](validation.md#native-managed-service). Look for both
`desktop snapshot waited for` lines. Keep the single-probe controls separate.

**Managed startup example.** Hold the checked acquisition while a same-version service answers the fast probe. Expect zero project or session reads and no ready client. Under the default policy, refuse admission on system mode, missing proof or malformed evidence. A 401 or invalid body after headers is an observed response. Treating it as absence could start a second service.

**Split the timeout at headers.** Within one managed probe, withhold the first headers and answer the retry correctly. Then flush headers and part of a promised body and stall or close. Expect observed refusal at the read failure with no transport retry, even if the next reply would be valid. A separate checked acquisition can succeed later. Sustain refusal across acquisitions to check zero protected reads. Count per probe and per process separately.

Keep both partial-body cases in the [native observation](validation.md#native-managed-service). A close can still yield refusal when a stall would consume the next valid reply and report Healthy. The [stable single-probe controls](validation.md#stable-single-probe-controls) state each outcome as one exact line, and reversing only the managed incomplete-body classification tests the sensitivity of `stall`. It then retries, consumes the valid second reply and fails, while `cut` still passes. Rebuild and rerun them on the compiled target after an ownership move.

**Probe timing matters.** A synthetic owner that writes a barrier file before sending headers still looks silent on the wire. Starting another process at the barrier can consume the whole accelerated timeout. For a replacement test, have both owners ready and publish the successor registration only while the first authenticated reply is held. Check the two owner identities in request order and zero starts, signals and handoffs. Exercise genuine silence separately.

**Read the registration before and after a probe.** A zero or oversized
PID, empty or malformed credential, corrupt record or unreadable path must
not turn into authenticated ownership or permission to recruit. In
[the shared decoder](../../packages/client/src/service-probe.ts) verify
the process ID and the HTTP endpoint. A service that echoes the PID and
`bundled` cannot prove possession of an empty password. Keep actual
absence and policy-neutral discovery separate.

From `packages/client` run
`python3 ../../script/n.py --quick bun run test test/promise-service-coverage.test.ts test/service-policy.test.ts -t 'managed registration with'`.
[Both clients](../../packages/client/test/fixture/service-policy.ts) must
refuse discovery and ensure on malformed ownership, send no requests
from an invalid record and start no process. The valid case needs two
authenticated reads. Corrupting the record during the probe must also
fail closed. [Incumbent lookup and checked stop](../../packages/client/test/service-policy.test.ts)
must preserve the existing PTY record. Run both files unfiltered for
true absence, system mode and contender controls.

**Silent owner during pairing.** The [checked stop](../../packages/cli/src/services/service-config.ts)
must leave the live owner, registration, PTY and remote settings alone if
the probe never receives headers. The uncounted fixture recorded zero
policy requests even when the owner received one. Use
[`spawnCounted`](../../packages/client/test/fixture/service-fixture.ts) in
the fork policy cases. Leave ordinary upstream timing cases untouched.
From `packages/cli` run
`python3 ../../script/n.py --quick bun run test test/pair-remote-consent.test.ts`.
[Compare the request count and PID](../../packages/cli/test/pair-remote-consent.test.ts)
with the matching owner that stops and saves the config. Also run the two
Client files above for silent discovery and the legacy health response.

**Which process was replaced?** Keep the original [Promise](../../packages/client/test/promise-service.test.ts)
and [Effect](../../packages/client/test/service.test.ts) cases and their
[timing overrides](../../packages/client/test/fixture/service-timing.ts) intact.
The 50 ms spawn window and 500 ms deadline expose different failures from
the [shared 3 s controls](../../packages/client/test/fixture/service-policy.ts).
Add new admission cases there or in the
[Effect incumbent checks](../../packages/client/test/service-policy.test.ts).
Counting every request on disk adds I/O to unrelated timing tests. Only
the fixtures measuring policy probes need that counter.

In the [service fixture](../../packages/client/test/fixture/service.ts),
giving `slow-handoff` the current version bypasses replacement altogether.
[Require](../../packages/client/test/service-handoff.test.ts) the old
version, a new PID, the exact ticket passed to that process and removal
of the sidecar. At the [socket](../../packages/client/src/solid/pty.ts),
keep the [full URL](../../packages/client/test/solid-pty.test.ts) including
query order alongside individual parameter and credential checks.

From `packages/client` run

```sh
python3 ../../script/n.py --extended bun run test test/service.test.ts test/promise-service.test.ts
python3 ../../script/n.py --extended bun run test test/service-policy.test.ts test/promise-service-coverage.test.ts test/service-reconnect.test.ts
python3 ../../script/n.py --extended bun run test test/service-handoff.test.ts test/solid-pty.test.ts
```

**Can the real CLI take over?** [TLS recovery](../../packages/cli/src/bootstrap.ts)
discards `--define`. The [lifecycle test](../../packages/cli/test/service-lifecycle.test.ts)
sets the older build constant before importing the CLI. A fabricated
registration misses the configured port, self-registration and PID checks.
Require the one real listener to keep its PID for version-neutral clients,
then exit and give the port to the required version. Preserve the
[service exit](../../packages/cli/test/service.test.ts) and
[standalone owner](../../packages/cli/test/standalone.test.ts) checks.

A standalone command closes its private server on exit. A successful cold
catalog read can return before a location plugin executes. In the
[compiled matrix](../../packages/cli/script/native-matrix.ts) keep the first
info lease free of plugin effects, then run [debug agents](../../packages/cli/src/commands/handlers/debug/agents.ts)
in a new lease. Require the built-in agent, the plugin's file, distinct
child PIDs, the verified mode and both child exits. Keep the original
[400 registration probes](../../packages/cli/script/service-smoke.ts) and
the independent embedded Web, MCP and file watcher controls.

From `packages/cli`, run the first command alone for the source checks.
For both artifacts first build Web with `-Dev -NoServe` from
`packages/desktop`. The build commands below replace their local output
directories. Use a fresh private clone.

```sh
python3 ../../script/n.py --extended bun run test test/service-lifecycle.test.ts test/standalone.test.ts test/service.test.ts test/server-connection.test.ts
python3 ../../script/n.py --extended bun run build --single --skip-install
python3 ../../script/n.py --extended bun run script/service-smoke.ts
python3 ../../script/n.py --extended bun run build:node --single --skip-install
python3 ../../script/n.py --extended bun run script/service-smoke.ts --node
```

**Who owns the PTY ticket?** A password can rotate without changing the
PID or URL. A check before asynchronous work lets the old owner send a
handoff or shutdown request, publish a late ticket or delete the next
owner’s file. Both services call [the same handoff code](../../packages/client/src/pty-handoff.ts).
Compare the [full registration](../../packages/client/src/service-probe.ts)
before each effect. Never copy the password into the ticket.

In [service-reconnect](../../packages/client/test/service-reconnect.test.ts)
rotate credentials before dispatch, during a successful or failed POST,
and before cleanup. Require zero sends after rotation, no new ticket,
no lost successor file and no signal or start. With an unchanged owner
a real failed POST still leads to exactly one shutdown and replacement.
Run the second command above from `packages/client` for both runtimes.

- **Reasonable alternative**: The Desktop starts a sidecar probe before the main bundle and reuses its endpoint as ready/credential authority to improve startup.
- **Failure mechanism**: The probe is a lookup. It may race service exit, version replacement, credential rotation or a changed registration. Publishing credentials/readiness before checked acquisition lets stale or wrong-owner authority survive.
- **Minimal scenario**: Probe finds a candidate; the registration changes or the candidate reports wrong/opposite evidence before ensure.
- **Observable wrong result**: Credentials or a ready endpoint are published; automatic replacement stops or hands off PTY work for an unchecked owner.
- **Decisive assertion**: Early-probe run with zero credential/ready publication; changed-registration acquisition with zero stop/spawn/PTY effect; ordinary stop reselection not accepted as owner proof; both Promise and Effect clients.
- **Safe alternative**: Candidate-only probe, shared authenticated evidence/decision, checked acquisition, owner-qualified replacement; explicit administrative stop independent.
- **017 ownership update (Opp 3, implemented)**: `interpretCompletedProbe` in `client/src/service-probe.ts` is the single synchronous interpretation of completed-probe evidence against a fresh reread (`sameObservedRegistration` incl. password via `sameOwner`, then observed-only `policyRefusal`); both Promise and Effect `discover`/`ensure` consume it. `discover` absence shortcuts, four-attempt churn, runtime-specific ensure timeout reset/delay, later PTY/replacement/recovery/termination rereads, Effect `incumbent` expected-address logic and administrative `stopChecked` stay at their existing owners. Timeout accumulation stays runtime-local, counts only the same full authenticated owner, and refusal precedes counting; an observed-but-unusable or timed-out body is never reclassified as genuine absence. Sensitivity: accepting stale completed observations fails the both-client discover rotation/replacement witnesses; restoring the check passes them.

### K-TLS-03 — Bitmap or endpoint equality for generation authority

**Retire during a transfer.** Run `python3 ../../script/n.py --native-admission`
from `packages/desktop` after the [native build](validation.md#native-managed-service).
[Direct transfers](../../packages/cli/test/fixture/tls-ca-mode/native-transfers.rs)
hold a real response after three bytes reach staging. B saves `fresh!` before
A finishes. Require `AuthorityRetired` for A, one intact file, no partial or
temporary media and no successful upload after retirement in the progress
callback. [Admission](../../packages/desktop/crates/opencode-kit/src/client/admission.rs)
must be checked after reads and before publication. A generic socket error
previously hid the wrong classification. [Preview](../../packages/desktop/crates/opencode-kit/src/client/preview.rs)
also has its own resolver. Retiring in the headers callback must suppress even
buffered chunks. Require zero queued GET and HEAD requests, valid Range and
authorization on a fresh or independent preview, and no authorization on a
signed ticket HEAD.

**Handing media to a player.** In the same `--native-admission` run,
`anonymous_media` checks [direct URLs and queued files](../../packages/desktop/crates/opencode-kit/src/client/media.rs).
A player can issue another Range request after retirement. Pending, live
and retired managed clients must never export a URL, even with no password.
The live client can read the bytes once. The other two send nothing.
`queued_player` holds a finished download until retirement. Its playback
path must disappear and the last handle must remove the file.
`player_ticket` checks [machine playback](../../packages/desktop/crates/opencode-kit/src/client/machine_files.rs).
A protected independent server still gets one authenticated POST and
one credential-free HEAD. For managed playback, the
[file viewer](../../packages/desktop/features/files/src/video/auth.rs) and
[reply](../../packages/desktop/apps/desktop/src/surfaces/files/reply.rs)
use the guarded temporary download (up to 512 MiB on native). The player
gets no reusable ticket. Keep the separate kit ticket and preview checks.

[Other clients](../../packages/cli/test/fixture/tls-ca-mode/native-channels.rs)
exercise a shared abort handle, ticket-authenticated browser upgrade, MCP ping
and a wake probe. A stale pool used to send another POST and retired sockets
still sent frames. Check the [pool key](../../packages/desktop/crates/opencode-kit/src/client/browser_rpc/http/abort.rs)
and the [shared socket below TLS](../../packages/desktop/crates/opencode-kit/src/client/admission/socket.rs).
Require fresh traffic, zero upgrades and frames after retirement, no stale
`Unanswered` and a real replacement stream for the independent live probe.
The [process observer](validation.md#native-managed-service) separately checks
the installed policy of each loopback service before any project or session read.

**SDK transfers and queued work.** [Accept a checked generation](../../packages/client/src/service.ts)
before [capturing its PTY token](../../packages/tui/src/context/client.tsx).
Reading a token during refusal used to reopen the gate. It must retain that
refusal even after recovery. The [managed fetch](../../packages/client/src/managed-fetch.ts)
cancels inflight work and guards each response read, including buffered
responses and clones. [Hold a Range response](../../packages/client/test/managed-transfer.test.ts)
after its first three bytes. B and an independent caller can read from
the same URL. A must receive its original denial on the pending and later
reads. The [PTY check](../../packages/client/test/solid-pty.test.ts)
also requires zero upgrades when retirement wins the ticket race.

The Promise SDK wraps fetch failures in `ClientError("Transport")`.
[Recover the original decision](../../packages/client/src/promise/client.ts)
before [Mini startup](../../packages/cli/src/mini.ts) or the
[session waiter](../../packages/tui/src/mini/stream-v2.transport.ts)
retries. A queued reload used to reach a new client. Require
[zero automatic POSTs](../../packages/cli/test/mini-admission.test.ts)
and [one wait](../../packages/tui/test/mini/stream-v2.transport.test.ts)
after denial. A genuine timeout still gets a second wait.

From `packages/client` run

```sh
python3 ../../script/n.py --extended bun run test test/managed-transfer.test.ts test/solid-connection.test.ts test/solid-pty.test.ts
cd ../cli
python3 ../../script/n.py --extended bun run test test/mini-admission.test.ts test/mini.test.ts test/server-connection.test.ts
cd ../tui
python3 ../../script/n.py --extended bun run test test/mini/stream-v2.transport.test.ts
```

**Recovery at identical credentials.** Hold work from A, retire it and accept B at the same address with the same credentials. Release the old reply and work. A must send nothing new. B must settle health and release waiters without a manual retry, then perform the intended operation. Repeat with rotated credentials. An unchanged address can hide a changed grant.

**Hold the response past retirement.** Confirm A reached the server, queue a second request on A, then retire A and let B complete a read before releasing A. Require the retirement error on both old calls, no queued wire request and another successful B read. A socket error alone could mask a missing completion check. Distinguish a new grant from a new health attempt. Identical credentials can preserve the pending attempt and its waiters.

Check a new A request as well. A connector can block the bytes while the caller receives a generic permission failure. Conversely, completion classification can hide a missing early check. [Reverse the guards separately](history/observations-5b621b4.md#native-controls) when their ownership changes.

- **Reasonable alternative**: Compare the current endpoint URL or a boolean admission flag instead of a generation-qualified SDK/attachment identity.
- **Failure mechanism**: The same address can serve a new generation; a boolean can be re-enabled by a later accept. Queued work and retained PTY attachments can borrow current authority.
- **Minimal scenario**: Refuse an accepted managed generation, then recover at the same address; dispatch an old queued request or PTY frame.
- **Observable wrong result**: A retired generation dispatches, or a retained socket sends after denial.
- **Decisive assertion**: New ticket/upgrade/frame counts after denial; both Electron hooks; same-address recovery; originating SDK identity through queued request, ticket, upgrade and frame.
- **Safe alternative**: Permanent generation retirement, exact origin+marker checks at both hooks, authority captured at the originating SDK/attachment, send guard at every frame. OD-1 remains only for the documented pre-established interval.

### K-TLS-04 — Stored Home selection as resolved badge context

**Rune.** The [wide top row](../../packages/desktop/apps/desktop/src/shell/view/titlebar.rs)
adds the badge after plugin items. A side-tab plugin with `alwaysInTitlebar`
still needs the same outer inset. Moving the margin onto the badge group alone
left the English control 12 points from the edge instead of 24.
Run the [native commands](validation.md#native-managed-service) from
`packages/desktop`. In the [tree observer](../../packages/cli/test/fixture/tls-ca-mode/native-service.mjs),
check both rows at 1280×720. The measured insets match within each language,
24 on the right in English and 12 on the left in Arabic. Require `CA:BUNDLED`
after the admitted handshake, `CA:UNKNOWN` on refusal and no badge with side tabs.

**Historical Home case.**

- **Reasonable alternative**: Use the stored Home selection for general Settings capture, or implement context publication only in overview Home; trust a green test seeded with legacy `sidebarOrganize: "projects"`.
- **Failure mechanism**: Desktop custom project navigation mounts `EmptyProjects` instead of `HomeOverview`. Its `useProjectStart().target()` may resolve a visible connection (including a loading target) without repairing stored selection. The legacy `projects` value maps to consolidated overview in dev, not necessarily the custom branch. Overview is allowed to persist its fallback and the old test was timing-dependent.
- **Minimal scenario**: Explicit `customize`, vertical tabs, absent stored server, held project inventory, healthy bundled Server A actually shown. Open Settings from Home, then switch to Top tabs.
- **Observable wrong result**: `CA:UNKNOWN` despite shown healthy A (confirmed); a wrong listed identity can also produce cross-server assurance (source-derived risk, not separately reproduced).
- **Decisive assertion**: `packages/app/e2e/regression/tls-ca-badge.spec.ts`, `project-navigation Home binds its resolved loading target and keeps the badge hidden while vertical`: assert the actual EmptyProjects branch (disabled Loading, visible Server A and Browse projects, no overview panel), exact healthy A, absent selection remains stored, zero badge while vertical, then exactly one bundled badge in Settings. The test-only witness on the pre-fix snapshot fails at the badge assertion, not setup; the correction passes it. Do not weaken any remaining keeper assertion.
- **Safe alternative**: The mounted Home surface publishes the key of the connection it actually displays through the existing transient Layout focus; capture it before Settings navigation, clear on disposal, preserve the existing selection owner, health authority and visibility guard. Do not recompute project start in Settings (which `useProjectStart` itself consumes) or add probes. If mounting/cleanup semantics change, recheck stale-owner and unresolved-context behavior; the historical feature-013 accessor proposal is not the current value-signal implementation.

## 2. Prompt lifetime and configuration

### K-CFG-01 — Move accepted work under request scope

- **Reasonable alternative**: Keep the accepted prompt's lifecycle tied to the HTTP request, or run it under a long-lived supervisor that is not the operation's scope.
- **Failure mechanism**: HTTP closure cancels accepted work; a supervisor captures the wrong Scope; nested restore cannot undo an outer uninterruptible mask. Historical reproduction reported four prompt hangs, stalled disposal and retained leases.
- **Minimal scenario**: Accept `POST /api/session/:id/prompt`, close the request, then interrupt/dispose while work is parked before/admitted to the gate.
- **Observable wrong result**: Prompt hang, cancelled accepted work, leaked lease, stalled instance disposal.
- **Decisive assertion**: V2 prompt data response/lifetime; request-close does not cancel; `resume:false` parked; real interrupt of parked work; exactly-once release; outer interruptibility restore.
- **Safe alternative**: Durable admission, operation-local ownership, existing wake boundary, coordinator-owned admission through terminal settlement and move/reload.

### K-CFG-02 — Stage intent behind the writer gate

**Which read reached the writer?** Two [updates](../../packages/core/src/config.ts)
can both read the file during validation. Counting two reads lets a test
pass before the first writer has even entered its commit. In
[the entry-order case](../../packages/core/test/config/config.test.ts),
park B before validation, let C stage, then arm a new
[read barrier](../../packages/core/test/fixture/config-barrier.ts) before
releasing B. Require a fresh read, C still staged, zero writes, then
exactly two ordered writes and renames with C on disk.

Use the same signals for [coordination across locations](../../packages/core/test/effect/app-node-builder.test.ts).
Counting scheduler turns can fail before the filesystem responds.
Observe the actual read, rename or runner entry. Check staged intent
on the real owner, preserve the virtual clock and verify cancellation
followed by a successful commit. Run from `packages/core`.

```sh
python3 ../../script/n.py --extended bun run test test/config/config.test.ts test/effect/app-node-builder.test.ts
```

**Fail the right request.** The title can arrive second and quote the prompt.
In [SDK recovery](../../packages/sdk/test/embedded-recovery.test.ts), use
the last user message, available tools and model to identify the foreground.
[The host](../../packages/sdk/test/fixture/config-host.ts) deliberately lets it
arrive first. Rejecting call two failed the title and produced no retry.
Keep the title stream open and hold the accepted fallback while checking
[the selection](../../packages/core/src/config/fallback.ts) against the provider.
Expect exactly two foreground attempts, `fictional-chat` then `fallback-chat`
at temperature 0.317, before any temporary write or rename. Check the
post-commit variant too. For cancellation, verify both the reader and a
later physical request independently. Neither may use the abandoned intent.

From `packages/sdk` run the following. Keep upstream cold resolution in
[embedded](../../packages/sdk/test/embedded.test.ts) and the injected
inference route in [Workerd](../../packages/sdk/test/workerd-inference.test.ts)
independent. Registration can finish before the provider becomes visible.
Wait for published events, then require the injected POST and ended text.
In [writer ordering](../../packages/sdk/test/embedded-ordering.test.ts), a
filesystem read can precede validation. Park that read and observe the
older intent. Release it and wait for the newer intent on the same
[resource](../../packages/core/src/effect/resource-coordination.ts)
before releasing the reader. Check both temporary files and both renames.

```sh
python3 ../../script/n.py --quick bun run test test/embedded-recovery.test.ts
python3 ../../script/n.py --quick bun run test test/workerd-inference.test.ts
python3 ../../script/n.py --quick bun run test test/embedded-ordering.test.ts
python3 ../../script/n.py --extended bun run test
```

- **Reasonable alternative**: Validate and persist fallback intent only after acquiring exclusive configuration admission.
- **Failure mechanism**: Recovery needs the staged intent to avoid an unnecessary primary retry; making the writer wait on recovery creates a circular wait.
- **Minimal scenario**: Recovery holds shared admission while a PATCH stages fallback intent; PATCH waits for exclusive admission before staging.
- **Observable wrong result**: Recovery never observes the new intent; writer and generation deadlock or the older value is used.
- **Decisive assertion**: Intent visible before rename; no circular wait; out-of-order validation; newer intent survives older cleanup.
- **Safe alternative**: Reserve order, validate, stage intent before exclusive admission, acquire, sparse-patch latest document, commit and publish.
- **017 ownership update (Opp 1, implemented)**: The Config fallback owner (`core/src/config/fallback.ts` `observeRuntime`) now supplies the recovery consumer a `RecoveryObservation` — effective `selection`, a per-execution `isCurrent` recheck against the intent owner (committed tier also compares committed revision; no protected read on recheck), and a `preparationKey` distinct from served-model identity. The session runner consumes that fact and no longer reconstructs Config provenance, staged/committed revision rules or freshness; it retains the observation even when no fallback is eligible until the pending send is accepted or superseded. Forgettable rule for future runner work: how staging, clearing and commit revisions establish currency. Retained witnesses: SDK sibling-host staged-variant and queued-writer-cancellation cases plus the real handoff case.

### K-CFG-03 — Treat a queued reload as publication completion

**A matching PATCH after an external edit.** From `packages/core` run
`python3 ../../script/n.py --quick bun run test test/config/config.test.ts -t 'propagates an aborted announcement'`.
The [two orders](../../packages/core/test/config/config.test.ts) use TestClock.
Hold the debounce for PATCH-first. For watcher-first, wait until the first
listener runs. The watcher can install the new shell before its announcement
aborts. Comparing documents alone then loses the missed delivery. Ordinary
reads may still use that document after the logged advisory failure. Under
the reload lock, a matching PATCH makes delivery mandatory. While the first
listener aborts, both PATCH and the next protected read must fail without
claiming a commit. Remove that listener and read again. The second listener
receives one update, including across a later read and matching PATCH.
Check the JSONC bytes, mode and zero writes and renames.

**Which reader got there first?** A watch becoming ready schedules a rescan even without an external edit. Arm an A-only read fault before B commits the shared document. Otherwise A can catch up while the test waits for B and legitimately serve a cached result. Hold the debounce to distinguish a synchronous refresh from an unrelated rescan. Count the fault at the target, durable renames and listener deliveries separately.

Also consider the opposite schedule. After a durable replacement and failed reader refresh, let the advisory rescan install the document first and abort its notification. A later protected read can see unchanged bytes. The reload lock protects the pending-delivery state when a rescan installs an unpublished revision. Keep that state until the announcement succeeds. The advisory-first test expects one successful delivery on recovery and none on a later read, with only the original write and rename. The reader-first and writer-first checks exercise their own failure identities.

- **Reasonable alternative**: `Config.update` writes/renames and schedules the existing debounced reload; consider the operation complete.
- **Failure mechanism**: The reload stream is debounced and may fail or be superseded; the writer returns before readers are coherent or before a declared committed-unpublished outcome exists.
- **Minimal scenario**: Real PATCH abort/reader failure after rename or a delayed reload while sibling hosts read.
- **Observable wrong result**: Caller sees success while readers remain stale; cleanup erases a newer revision.
- **Decisive assertion**: Attributable publication boundary; one post-rename commit; reader reconciliation; 500/204 identities; identity-checked cleanup.
- **Safe alternative**: Use the existing reload owner or revision-aware sibling reconciliation as the completion boundary; do not invent a second writer.

## 3. Recovery, dispatch and settlement

### K-REC-01 — Fallback inside the retry loop

- **Reasonable alternative**: On any primary failure, retry the same model and then fall back inside the same loop.
- **Failure mechanism**: Retry budget and recovery permission are different decisions. In-loop fallback retargets an already-dispatched attempt, exceeds the retry budget, or replays unknown effects.
- **Minimal scenario**: Non-retryable primary failure with an eligible fallback; a fallback selected during backoff; an executing tool with unknown outcome.
- **Observable wrong result**: Extra primary request, in-flight retarget, unknown-effect replay, settled-result discard, cancelled work resumed.
- **Decisive assertion**: Exactly one primary + one fallback on non-retryable failure; backoff re-resolution; in-flight immutability; tool-state safety.
- **Safe alternative**: Separate recovery decision, re-resolve at backoff/preparation/actual sender, immutable dispatched attempt.

**Interrupt during backoff.** The [runner](../../packages/core/test/session-runner.test.ts)
subscribes before resume. Interrupt after `RetryScheduled`, advance the
clock one minute and expect one foreground request and one aborted step.
Separately, [SDK recovery](../../packages/sdk/test/embedded-recovery.test.ts)
checks a pending fallback and cancellation of a settings write. Cancelling
the writer does not test interruption of the turn.

For the combined case, queue the fallback write during the first request,
then fail that request. Without interruption, require one primary and one
fallback send. Interrupt during backoff and require only the primary past
the deadline. Exclude title requests. In both cases the write must commit once.

The extra SDK probe timed out **before interrupt** in its positive control.
[`parkedHost`](../../packages/sdk/test/fixture/config-host.ts) leaves event
storage off. [The log](../../packages/core/src/bus.ts) reads stored events
even with `follow: true`. Subscribe live before releasing the request, or
[enable event storage](../../packages/sdk/test/embedded-stores.test.ts) on
the host that runs the turn. A missing event proves neither success nor
failure of cancellation.

### K-REC-02 — Credit dispatch at Step entry, compile or `doStream`

**Replacement after a rejected frame.** Allow the selected WebSocket send, return definite non-delivery and revoke freshness before HTTP. Require a second check, supersession and zero HTTP sends. Keep the fresh case with two checks, one HTTP send and one generation.

**Independent nested transport.** Before forwarding HTTP generation A, have its middleware complete a real WebSocket request B without its own claim. Veto A. Observe B’s single frame and reply before A’s only claim, then HTTP supersession with zero A sends. A recursive HTTP guard alone can leave B free to consume A’s claim. Keep same-generation replacement above as a separate control.

**Reverse direction.** Run an independent HTTP generation inside A’s WebSocket send hook. Veto A. Require one successful HTTP request and its reply before A’s only claim, then WebSocket supersession with zero outbound frames on the open socket. Isolate the hook without clearing the claim for the subsequent send or same-generation HTTP replacement.

**Sender example.** In a transport that supports a dispatch veto, deny dispatch and count actual sends. Expect zero for generation and for both compaction entry points. A generation-only observation leaves the other callers untested.

- **Reasonable alternative**: Mark the physical attempt when the Step starts, the provider compiles, or `language.doStream` is invoked.
- **Failure mechanism**: The target assembles lazily; auth/hooks/body conversion and the actual sender are later. An early mark counts a failed preparation as a physical request and suppresses a legitimate retry; an opaque SDK can bypass the supplied fetch.
- **Minimal scenario**: Paused auth/hook, injected fetch, queue/handshake suspension, or a failed preparation followed by a newer variant/revision.
- **Observable wrong result**: Attempt/span/request credited with no wire send, or a legitimate newer preparation is not reconsidered.
- **Decisive assertion**: H4 two-preparation/one-primary-request counts; paused auth/hook; injected fetch; queue suspension; native WS sender; middleware recursion; no attribution for `doStream` alone.
- **Safe alternative**: One per-generation acceptance at the actual selected sender after the last awaited hook/body conversion; keep the preparation snapshot key separate from physical attempt identity; record any package whose first send is unproven.
- **017 evidence update**: Both H4 forms now have executed witnesses in `session-runner.test.ts` (newer variant and newer identical selection: exactly two preparations, exact second failure identity, one primary physical request, zero fallback executions, one physical attempt + telemetry; unchanged observation terminates). Evidence lesson: request recording can precede physical acceptance (TestLLM records at `script.take` before `dispatch.accept`), and `Step.Started` settlement publication is not accepted-attempt credit — accepted-attempt proof is the attempt-span/telemetry identity inventory plus the settlement model sequence, not request counts alone.

### K-REC-03 — Settlement as durable result

**Empty stop after recovery.** In the primary → fallback → primary case, the last empty stop can add another primary preparation, resolution and physical request. Compare the four accepted attempt identities against three published Step starts and exactly one tool execution. Also exercise the continuation cap and reset on new input. Forcing the two counts to match can hide a missing request or a duplicate settlement.

- **Reasonable alternative**: Treat a tool's fiber exit, `settled` flag, or early result write as affirmative durable success.
- **Failure mechanism**: An external tool can act, be marked settled, fail to publish its result, and then be retried or reported successful. U's Bus commit callback is inside the transaction before sequence/event insertion.
- **Minimal scenario**: Local tool executes once; its Tool.Success publication is defective; the provider also fails.
- **Observable wrong result**: Duplicate external execution, retry/fallback after an unpublishable effect, false durable success, lost terminal failure.

[Run the publisher first](validation.md#one-tool-result). In
[`session-runner-tool-events.test.ts`](../../packages/core/test/session-runner-tool-events.test.ts),
reject publication and confirm the execution failed. The
[owner](seams.md#s5-recovery-dispatch-and-attempt-telemetry) must still
return false after synthetic repair. Uncalled partial input is harmless.
Published local results and provider-returned errors count. A worker
failure can mask a defective predicate in the runner.

Then check both cases in [`session-runner.test.ts`](../../packages/core/test/session-runner.test.ts).

- `vetoes an otherwise eligible ordinary retry when a tool result cannot be durably published`
- `vetoes an otherwise eligible distinct fallback when a tool result cannot be durably published`

Each must fire the injected fault, preserve the provider failure, make one
request and one execution, record no durable success and repair the tool
before Step failure. No retry may be scheduled in the first case. No
replacement may be sent in the second. With successful publication the
same-model retry and distinct fallback each send a second request without
executing the tool again.

### K-REC-04 — Replay ambiguous WebSocket delivery

- **Reasonable alternative**: Treat any missing/ambiguous WS frame outcome as `not-sent` and resend over HTTP or WS.
- **Failure mechanism**: Ambiguous delivery may have reached the provider; replay duplicates the request. A definitive rejected frame is different.
- **Minimal scenario**: Send over established native WS; delivery is ambiguous; transport suggests HTTP fallback.
- **Observable wrong result**: Duplicate inference request, second generation identity, wire/sequence count corruption.
- **Decisive assertion**: `not-sent` vs ambiguous; definitive rejection fallback within one generation; revalidation before replacement HTTP; no replay of ambiguous; wire counts separate.
- **Safe alternative**: Preserve delivery facts, one generation ownership through transport fallback, revalidate before replacement send.

## 4. Transport liveness

### K-TRN-01 — One request-wide watchdog or stacked timers

**Alternate senders.** With dispatch vetoed, generation and both compaction APIs must reach their selected send checks and make zero sends. A successful checkpoint SSE must report one summary. Compare direct opt-in timing with a middleware port change, a transport redirect to a different port and a replaced body. Only the attributable original local stream gets adaptive timing. Check the selected deadline and preserve explicit overrides.

- **Reasonable alternative**: Wrap the whole generation in one elapsed timeout, or add an SSE-only watchdog above the executor's body timer.
- **Failure mechanism**: A healthy long stream is killed even though each read progresses; stacked timers race and corrupt terminal classification/diagnostics; a slow stream can inherit another stream's calibration.
- **Minimal scenario**: A stream exceeds the nominal idle threshold while reads continue; an explicit total deadline expires during body activity; a calibrated stream meets a second timer.
- **Observable wrong result**: Healthy stream terminated, wrong terminal summary/classification, calibration basis false.
- **Decisive assertion**: Healthy stream beyond idle; silent pending read retryable; explicit total independent; cancellation; disabled; exactly one summary; one idle policy per pending read; real timer callback.
- **Safe alternative**: Select adaptive policy inside the existing `withBodyTimeouts` body owner; independent explicit total; one bounded observer per stream; no stacked watchdog.
- **017 evidence update (FR-054, test-only)**: `packages/ai/test/http-timeout.test.ts` (`bounds a stalled unsuccessful response body by the finite chunk deadline`) is the decisive witness that unsuccessful-body consumption stays inside the timed executor: prompt 500 headers, executor consumption reaches a controlled pending read, still pending before the finite chunk deadline (`chunk: 1_000`, headers/total disabled), deadline-fired bounded completion while held, HTTP 500 semantics preserved through `statusError`, clean reader cleanup. Production transport unchanged; no equally decisive pre-existing witness met this bar (prompt rejections completed their bodies; held-body cases were successful streams). Sensitivity was shown by a temporary unprotected-body control caught only by an outer watchdog (never counted as the deadline), then restored.

## 5. Compaction

### K-CMP-01 — Derive authority from completion/text/tail

- **Reasonable alternative**: A completed summary row with readable text or a tail marker is authoritative.
- **Failure mechanism**: Crash-incomplete work, a failed/unpublished candidate, an ordinary later update, or a malformed stored row can look complete. History then advances a cutoff and hides prior tasks.
- **Minimal scenario**: Summary complete but `Published` absent; failed/cancelled/interrupted compaction; malformed IDs; repeated Ended.
- **Observable wrong result**: Incomplete or unpublished work becomes context; earlier valid checkpoint disappears.
- **Decisive assertion**: `Ended` alone never authority; `Published` exact-pair validation; invalid/unpublished candidate leaves prior checkpoint; crash matrix; strict finish/content.
- **Safe alternative**: Exact-ended-unpublished row plus `Published`-only authority; existing pair batch; durable payload for replay.

### K-CMP-02 — New terminal representation for convenience

- **Reasonable alternative**: Replace the pair with a new single terminal event/discriminator for new writes to reduce a writer call.
- **Failure mechanism**: A new format adds forward-vs-import branches, a discriminator/version lane, and a second authority while old rows still need the pair; L already stores summary/native/IDs/published in one row, so physical storage savings are overstated.
- **Minimal scenario**: New write, old replay, fork, client event stream.
- **Observable wrong result**: Two authority paths, compatibility drift, a new migration/repair subsystem.
- **Decisive assertion**: Option-B contract: exact pair, one `publishAll`, individual replay, client delayed `Ended` nonauthority.
- **Safe alternative**: Keep the exact pair; one batch; additive durable payload.

### K-CMP-03 — Rely on optional event logging for deletion

- **Reasonable alternative**: The previous `Started` identity in `EventTable` is the deletion guard; keep `persist:false` and rely on the located resurrection test.
- **Failure mechanism**: The default bus does not persist events; the located fixture enables persistence. After revert and reopen, the old identity is invisible; a fresh `Started` recreates the candidate.
- **Minimal scenario**: Start candidate, commit revert, restart with logging off, reuse old candidate identity at a fresh sequence.
- **Observable wrong result**: Deleted compaction resurrects; later End/Published can act on the recreated identity.
- **Decisive assertion**: Same scenario with log on/off and process reopen; removal evidence rolls back with its deletion transaction.
- **Safe alternative**: Narrow compaction-specific durable identity/removal record or a proven existing durable record; never enable global event logging just for this.

### K-CMP-04 — Store replay evidence only in event metadata

- **Reasonable alternative**: Keep `keepID`/checkpoint data in the event metadata envelope used by the live projector.
- **Failure mechanism**: Bus persists encoded `event.data`; raw replay has no metadata envelope. A checkpoint that advanced a cutoff live cannot reconstruct its retained range.
- **Minimal scenario**: Produce compaction with metadata keepID; replay only the durable event rows.
- **Observable wrong result**: Retained-range evidence lost; replay cannot reproduce the intended history or silently cuts off a different range.
- **Decisive assertion**: Durable payload replay reconstructs intended range; genuine full legacy vs unprovable old record; conflicting evidence rejects.
- **Safe alternative**: Additive durable payload evidence for new writes; decode metadata only where present; D-H for old records.

### K-CMP-05 — Trust any absent marker as legacy; show `Ended` as final

**Replacement reader.** Deliver an old completion while a different candidate is running. Only the named row may change. Observe usage after matching `Ended` and before `Published`, then after the exact publication. Compare the live projection with reload, preview and cold history. A successful reload alone misses a premature live reset.

- **Reasonable alternative**: A completed row with missing IDs is legacy; a client can show completion on `Ended`.
- **Failure mechanism**: Missing IDs can be malformed or `published:false`; `published:true` can lack a complete pair. `Ended` may be delivered before `Published` even when both committed together.
- **Minimal scenario**: Stored row with both IDs absent and `published:false`; `published:true` without pair; live `Ended` first.
- **Observable wrong result**: Malformed row becomes authority or a pending display is treated as published.
- **Decisive assertion**: One eligibility meaning; malformed controls; client exact-row pending vs `Published` authority; genuine legacy preserved.
- **Safe alternative**: All markers absent for legacy; complete published pair for fork format; exact-row pending display only.

### K-CMP-06 — Resolve fork `keepID` anywhere in the parent

- **Reasonable alternative**: Look up the retained message in the parent and remap by parent sequence.
- **Failure mechanism**: The row can exist in the parent but not in the child's eligible copied set (beyond the copy boundary, unsettled, or excluded). Remapping yields a reference with no child row; history drops retained text or suppresses usable child history.
- **Minimal scenario**: Fork ending before a precomputed checkpoint's kept message; unsettled target; parent-only target.
- **Observable wrong result**: Dangling child cutoff or hidden child history.
- **Decisive assertion**: Child-copy membership; missing/beyond-boundary/unsettled keepID; no dangling authority; parent-only job/subagent stripping.
- **Safe alternative**: Resolve against the actual copied eligible set, remap pair identities locally, suppress the checkpoint if the kept row is absent, preserve child history.

## 6. Telemetry and presentation

### K-TEL-01 — Message-scoped telemetry / last event wins

**Resume on the same stream.** Only the first window to poll applies a
server event. Keep the [store](../../packages/desktop/apps/desktop/src/session/events/telemetry.rs)
with the [shared session data](../../packages/desktop/apps/desktop/src/workspace/windows/peer/vault.rs).
If [the shared queue](../../packages/desktop/apps/desktop/src/workspace/windows/peer/heard.rs)
is dropped, the terminal event may be missing. Retire each live attempt,
keeping its identity to reject even a delayed start. Keep successful
replies. A window that falls behind drops only reactions already applied
by another window. Its catch-up must preserve fresh data from that peer.
Only a real reconnect permits restarted sequences. Check both the pending
prefix and the [receiver](../../packages/desktop/crates/opencode-kit/src/client/hub.rs)
when [discarding a batch](../../packages/desktop/apps/desktop/src/workspace/windows/peer/backlog.rs).
A skipped reconnect still ends the old epoch. Deliver the latest connection
state once per window so the outbox can send again. On deletion, remove
the [whole descendant list](../../packages/desktop/apps/desktop/src/session/events/incoming/deleted.rs),
including children known only to the window.

In [resume](../../packages/cli/test/fixture/resume.mjs) inspect the reader
of the original SSE response. A 15 s wall jump when 30% arrives used to
leave 10% visible, followed by 40% through 80%. Decode also kept updating.
Require exactly one open stream, fresh active-session and transcript reads,
an empty slot after the gap and after each of five later measurements.
A new prompt on that stream shows 10% then 30%. Keep the
[server restart](../../fixtures/fork/served-web/reconnect.mjs) separate.
[The Rust observer](../../packages/cli/test/fixture/telemetry-lifecycle.rs)
checks the resync decisions, real tracked cells, IDs reused by another
server, completed rates, discarded starts and session removal.

From `packages/desktop` build the [Web assets](validation.md#served-web)
for this revision first. Then run

```sh
python3 ../../script/n.py --telemetry-lifecycle
cd ../..
python3 script/n.py --extended node packages/cli/test/fixture/resume.mjs
python3 script/n.py --extended node fixtures/fork/served-web/reconnect.mjs
```

Append `prefill` or `decode` to isolate one gap. Use `restart` to close the
reader, jump 15 s on the next handshake and restart the counter at 1.
The next prompt used to stay at “Waiting for connection…”. Require a
second SSE, a real prompt POST, exactly 30% and an empty slot on finish.
The Rust observer also covers a second outage and both queue positions.

**Which transcript read finished?** Reconnection can replace a GET
after Chromium receives its 200 headers. Waiting for that response's
body can hang even after a second GET succeeds. In
[readAfterResume](../../packages/cli/test/fixture/resume.mjs), track new
GETs for the exact path. Require `requestfinished` and status 200 for
both the active list and the transcript. The observer sends no retries.

Run `python3 script/n.py --quick node packages/cli/test/fixture/resume.mjs restart`
from the root after the build above. On a separate loopback page,
`replacedRead` aborts the first response after one byte. Expect two GETs
and selection of the completed second request. Selecting on headers
chooses the canceled request. Waiting on that first response alone fails
the guard even after the replacement has arrived. Keep the real prompt,
reconnect and counter checks on the original page.

Use `deletion` to replay
a child at 96% and a parent deletion before the real session creation.
On reopening the same ID, the real 30% must win despite its lower sequence,
then disappear at completion. Previously 96% survived both steps.

**Count final usage once.** In [createFallback](../../packages/core/src/session/runner/telemetry.ts)
the final output token count covers the same text as the live estimate.
Adding both gives 110 or 160 tok/s for 400 or 800 characters. The
[controlled clock](../../packages/core/test/session-telemetry.test.ts)
requires 60 in both cases, with 120 tokens over two active seconds and
0, 5 or 60 seconds of tool wait. Finalizing again emits nothing. Missing
or unusable usage keeps the character estimate. [Step](../../packages/core/test/session-step.test.ts)
separately requires valid native 42 to win and permits estimates after
prefill alone. From `packages/core` run

```sh
python3 ../../script/n.py --quick bun run test test/session-telemetry.test.ts test/session-step.test.ts test/session-runner-recorded.test.ts
```

**Fail the observer during generation.** The same command exercises
[Step's observer lifetime](../../packages/core/src/session/runner/step.ts)
and [closeTelemetry](../../packages/core/src/session/runner/telemetry.ts).
Throw at open, raw observation or finalization. Each case must still send
one request and publish one completion, with no discard or native rate.
The healthy case requires 42 tok/s. A throw during finalization or discard
used to prevent abort. The cleanup test requires exactly one abort after
either failure, even when abort itself fails.

**Hold the first prefill delivery.** With the same Core command, the
[listener cases](../../packages/core/test/session-step.test.ts) deliver
101 native progress frames. An unbounded Promise chain replayed all 101.
[createTelemetryPublisher](../../packages/core/src/session/runner/telemetry.ts)
keeps the latest unsent snapshot per generation state. After a brief
pause the listener sees 1 then 101. With a stalled listener, advance the
test clock 15 seconds. Only [telemetry delivery](../../packages/core/src/session/runner/step.ts)
has a one-second timeout. The blocked send must release, stale updates must
disappear and completion must still carry 101 of 200 and 42 tok/s. Both
attempts settle before the listener resumes. This is independent of
[Web backlog discard](#k-tel-01--message-scoped-telemetry--last-event-wins).

**Interrupt after the timing frame.** A provider can report terminal timing while its stream still owns the attempt. Hold the stream there, interrupt it and complete a replacement on the same assistant with a different value. Require discard without completion for the first identity, a fresh sequence and only the second rate. A correct-looking last tooltip can hide a transient false completion. Conversely, correct producer events leave the mounted live slot and painted hover unverified.

**Parallel servers.** Where concurrent servers are supported, give A and B the same session and assistant message IDs. While A shows live decode, reconnect B and release a late B callback. A keeps its rate, B resets and accepts a fresh start even with a lower sequence. A retry on A must never inherit the previous rate. Check the active composer and the completed hover separately. In every Web configuration, reconnect A, release a callback from its previous connection and check for no change. The live slot clears at stream end. The completed hover identifies the latest successful attempt and marks an estimate where applicable. Compare a four-digit rate under English and German locales in both views. Check the local labels for off and inactive fallback.

- **Reasonable alternative**: Attach telemetry to the AssistantMessage or choose the newest/last event value.
- **Failure mechanism**: A message spans retries; a stale attempt can publish into a replacement. Last-value-wins can select an unrelated attempt or invalid measurement.
- **Minimal scenario**: Retry reuses one AssistantMessage; late prefill/decode arrives; multiple terminal timings.
- **Observable wrong result**: Wrong-attempt rate, stale live telemetry, averaged/invalid native value.
- **Decisive assertion**: Fresh attempt ID/sequence; late observer rejected; latest represented success before measure lookup; repeated terminal invalidates native.
- **Safe alternative**: One accepted attempt owner, monotonic lifecycle, stale suppression, provisional native timing, active-decode fallback.
- **017 ownership update (Opp 4, implemented)**: The attempt has one decode authority — the accepted `decode` measurement in `step.ts`. The duplicate `providerDecodeAccepted` boolean was removed; estimate suppression and the fallback `suppressed` callback derive from `decode?.source === "provider-native"` while `telemetryOpen`. Prefill-only and invalid/ambiguous native timing still permit estimates; an accepted native decode (incl. while publication is delayed) cannot be overridden; validity, synchronous acceptance before queued publication, MLX/Splash precedence and finalize/discard ordering unchanged. Evidence lessons: an output-started telemetry event is queued before the estimator entry and is not proof the estimator consumed output (barrier on the controlled stream tail); late producer callbacks must be exercised after discard and same-assistant replacement, not inferred from sequential successful attempts — `session-step.test.ts` delivers a captured Splash callback after replacement and proves zero publication into it.

**Competing measurements.** In [served Web](validation.md#served-web), fail the first generation, give the title request a different terminal rate and complete the retry with a known native rate. Check the active slot, its removal and the reply duration hover in two locales. The title value, a stale estimate and a permanent duplicate each fail for different reasons.

### K-TEL-02 — Await MLX readiness before inference

- **Reasonable alternative**: Attach the MLX observer and await feed auth/readiness so the first request has native metrics.
- **Failure mechanism**: Feed auth/readiness can be held indefinitely (500 ms readiness wait); Step awaits it before dispatch. Telemetry becomes a precondition for inference.
- **Minimal scenario**: MLX control enabled; auth/feed readiness never resolves; prompt is ready to dispatch.
- **Observable wrong result**: First send and prompt settlement are delayed; telemetry controls generation.
- **Decisive assertion**: Indefinite auth/readiness with no first-send/settlement delay; warm-feed attribution; bounded cleanup; missed-start omission.
- **Safe alternative**: Independently supervise setup, use armed/warm observations, otherwise estimate or omit; never gate inference.

### K-TEL-03 — Duplicate live rate / completed header as required surfaces

**Check the pixels above Copy.** [Select the last successful assistant
in this turn](../../packages/desktop/crates/session-view/src/timeline/parts_ui.rs)
before looking up its [own final rate](../../packages/desktop/crates/session-view/src/telemetry.rs).
If that measurement is missing, leave it out. Keep the rate above the
timestamp in [the duration tooltip](../../packages/desktop/crates/session-view/src/timeline/tail/settled.rs).
The old single line put the number beside a separator, over the reply.
Text showed through during the fade. OCR sometimes added a quote from a
partly covered letter or swapped the German decimal and grouping marks.

In the [live Web check](../../packages/cli/test/fixture/telemetry.mjs),
the provider rejects Beta while Alpha generates the title. Gamma completes
a file read at 456.7 tok/s. Beta finishes the same turn at 1234.5.
Compare the [actual SSE attempt IDs](../../packages/cli/test/fixture/web-events.mjs)
and rates to the painted result. Require exactly `1,234.5 tok/s` in English
and `1.234,5 tok/s` in German on a dedicated line, with the time underneath.
Changing the last digit, exchanging locales or using the tool or title
rate must fail. Preserve the [independent retry check](../../fixtures/fork/served-web/telemetry.mjs)
and its exact assertion.

From the root after [building Web](validation.md#served-web),
keep the screenshots outside the checkout. The first command prints a
private directory containing the unchanged OCR inputs. Append `en`, `de`
or `fallback` to isolate one case. Full runs include them under `ocr/`
in the evidence ZIP.

```sh
FORKSYNC_VALIDATION_RESULTS_DIR="$(mktemp -d)" python3 script/n.py --extended node packages/cli/test/fixture/telemetry.mjs
python3 script/n.py --extended node fixtures/fork/served-web/observe.mjs telemetry
```

- **Reasonable alternative**: Keep the optional rate beside Working and a completed-header rate for visibility.
- **Failure mechanism**: The same measurement is presented twice; the optional header adds presentation surface and test burden without a distinct contract. The primary composer slot and hover already carry the required semantics.
- **Minimal scenario**: Active generation with Working visible; completed response with hover.
- **Observable wrong result**: Duplicate live metric; redundant header; unnecessary layout/churn.
- **Decisive assertion**: One primary slot; Working retained; duplicate consumer/header absent; hover/Copy/duration/touch retained.
- **Safe alternative**: D-T: omit the duplicate consumer/header; keep Working itself and all primary/hover behavior.

## 7. Model pair

Use the [served Web observation](validation.md#served-web) to compare a superseded failure with a current one. Require the newer choice to be visible while the earlier write is still held. Disk alone cannot reveal an incorrect rollback or transient failure notice.

### K-MP-01 — One-slot rollback for both owners

**Reload both choices.** Follow [selection](../../packages/desktop/crates/opencode-pickers/src/host/selection.rs)
into the [draft record](../../packages/desktop/apps/desktop/src/session/composer/pickers/saved.rs)
and the [global fallback](../../packages/core/src/config/fallback.ts).
A button can show Beta even if its saved record still says Alpha.
[The served observer](../../packages/cli/test/fixture/served-web.mjs)
checks the same draft key, the PATCH body and 204, GET, config file and
both accessible names after reload. Expect Beta/Gamma with mouse and
keyboard and Gamma/Beta on touch, with no fallback rewrite on reload.
Upstream `7794afee73` moved title generation after model resolution.
The title quotes the prompt. Reject only the exact foreground content.
Require the open Alpha title, a real Beta refusal and the Gamma request,
then wait for the heading. Keep the separate exchange, variant and
supersession assertions in the [archive](../../fixtures/fork/served-web/models.mjs).

Follow the [Web build and browser steps](validation.md#served-web) once
per revision. To isolate selection, run only
`python3 script/n.py --quick node packages/cli/test/fixture/served-web.mjs`
from the root after the build.

**Web example.** In a non-touch browser start at primary A and fallback B. Pick C in the fallback picker. The pair must be A/C in the UI and after reloading committed settings. Check the actual menu action with pointer and keyboard. Exercise the touch route where it differs. A correct pair function alone cannot show which action the UI invoked. Distinguish explicit `None` from an inactive `Same model`.

- **Reasonable alternative**: Any failure rolls both owners back to the pre-action pair.
- **Failure mechanism**: The two owners are independent; a fallback failure does not prove primary failed; a primary failure does not prove fallback failed. Reverting both erases a valid write and unrelated intent.
- **Minimal scenario**: Fallback-only failure after an exchange; direct primary-record failure.
- **Observable wrong result**: Primary changes on fallback failure, or fallback changes on primary failure; unrelated state lost.
- **Decisive assertion**: Direct fallback-only leaves primary/variant; direct primary uses owner-local rollback and leaves fallback; unrelated preferences/agent/visibility survive.
- **Safe alternative**: Owner-local rollback; exchange compensation only in the approved current-exchange cases.

### K-MP-02 — Compensate from an ordering counter alone

**Overlapping saves example.** Request two fallback changes before the first completes. Let the first commit, then reject the second before commit. Check the displayed model against the persisted configuration. The first response cannot acknowledge the second change. Reverse the outcomes. Reject the first after the second intent is visible, then confirm the second. The stale rejection must produce no rollback or failure notice. Reject a current write separately and observe exactly one report.

- **Reasonable alternative**: Use the monotonic workspace save failure ID as proof that a particular user action failed, and truncate a failed fetch/client cancellation as precommit.
- **Failure mechanism**: Workspace saves coalesce; the ID orders observations, not causation. An uncoded network rejection or client cancellation can still have committed. A later success can supersede the observed failure.
- **Minimal scenario**: A/B → exchange B/A → primary C → older fallback precommit rejection; a coalesced primary save fails asynchronously.
- **Observable wrong result**: Older exchange overwrites C; ambiguous commit is rolled back; a different valid pair is misreported as restored.
- **Decisive assertion**: C/B unless later fallback success; exact failed payload/session model-variant/current exchange/no later success when compensation is claimed; ambiguous outcome reconciled; one report.
- **Safe alternative**: Five failure classes; compensation only on proven precommit fallback failure or authoritative reconciliation; newer intent wins; no global queue or second store.

### K-MP-03 — Restore both owners after a coalesced primary save failure

- **Reasonable alternative**: The primary workspace save observation is treated as evidence that the whole exchange failed, so restore both owners.
- **Failure mechanism**: The save is asynchronous and coalesced; it may not be the exchange's write and the fallback may already have committed. Cross-owner restore can overwrite a valid fallback and newer intent.
- **Minimal scenario**: Exchange writes both owners; primary workspace save later reports failure; fallback write succeeded.
- **Observable wrong result**: Fallback reverted without proof; pair different from both the intended and durable states; multiple reports/retries.
- **Decisive assertion**: D-M control: coalesced primary save failure does not trigger cross-owner restore; primary-owner reconciliation only; one report; resulting valid pair may need manual correction.
- **Safe alternative**: Retire only this trigger; retain direct rollback, proven fallback-precommit compensation, reconciliation, collisions, newer-intent protection, C/B.

### K-MP-04 — Offer and validate both sides of an exchange

With primary A and configured fallback B, disconnect B's provider. Picking A in Fallback must leave both owners untouched, with no global write. Reconnect B and hide it. The Primary picker must still offer B for exchange without unhiding it globally. Check each direction through the actual list, including a touch drawer where the opposite model is a favorite or recent item. Reload to verify the stored pair. With fallback already off, choosing `None` again sends no PATCH.

Also open the wide paid-provider preset menu with A#slow and B#fast. Give B no recent effort or a conflicting remembered effort. A plain account row must preview Fast and promote B#fast. Repeat with a model-only fallback whose provider offers a starting effort. The exchange must keep the model-only selection. Check an explicitly edited row separately.

A valid clicked row alone says nothing about the model moving the other way. A model can disappear between listing and commit. The old guards were in `packages/app/src/composer/selection.ts` and `packages/app/src/providers/models/selection.tsx` at `61ff932d`.

### K-MP-05 — Treat missing configuration as off or reselect a saved variant

Start with a loaded configuration that omits fallback. Compare the composer with the recovery owner. Check the inherited model with a different primary and again with a colliding primary. Switch to explicit `None` and reload. Only the last case disables fallback. A missing document while loading cannot establish a confirmed setting.

With a named fallback variant, open the picker and select that same model without naming a variant. The preview and saved variant must agree, with no redundant write. Then choose a different variant explicitly and verify that only fallback changes. On a narrow Web layout check reading order, independent keyboard access and control rows. See the old controls and delayed failures at `61ff932d` in `packages/app/component-tests/composer.spec.ts` and `packages/app/src/session/composer/selection.test.ts`.

### K-MP-06 — Return keyboard focus to the model that opened the picker

After the [Web build](validation.md#served-web), run
`python3 script/n.py --quick node packages/cli/test/fixture/served-web.mjs`
from the repository root for [FR-022](../../specs/010-dual-model-composer-ux/spec.md).
The full profile imports the fixture, so a standalone entry point alone
skips the check. The first English turn without a tool opts in and the
profile requires both focus observations. Run that lane with
`python3 script/n.py --extended node packages/cli/test/fixture/telemetry.mjs`.

For both live model controls, Tab from the prompt, press Enter, then Escape
and Enter again. The same trigger must expand twice. A dialog disappearing
does not establish where focus went. Open each picker with the mouse, close
with Escape and type into the prompt without refocusing it.

The picker used to forget its opening control and send every close back to
the composer. Capture the keyboard destination in the [picker state](../../packages/desktop/crates/opencode-pickers/src/menu.rs)
when opening the live pair. A shortcut from the prompt and a replacement
overlay have their own focus behavior.

## 8. Evidence and governance

### K-GOV-01 — Green aggregate or renamed suite as preservation proof

**Public API example.** Runtime tests can all pass while a recorder layer or generation claim leaks Effect into Promise options. Check parity, the exposed types and every declared entry file. A missing module can stop the scanner before a second leaking entry. Confirm each stage ran on the candidate and retain the earlier failure. Pass legacy recorder options through a variable with a counting fetch. Require an actionable error and zero sends, then confirm the supported testing entry point still delivers recorded responses.

- **Reasonable alternative**: A passing aggregate test run, renamed Lab suite or migrated fixture proves the contract survived.
- **Failure mechanism**: Tests can be skipped, weakened, renamed, or select zero cases; aggregate counts hide changed assertions; source evidence is not artifact evidence.
- **Minimal scenario**: Rehome a fixture without the old negative control; count a renamed suite; claim a runtime lane from source.
- **Observable wrong result**: Contract silently narrowed; mandatory lane unexecuted.
- **Decisive assertion**: Old/new assertion identity, strength, fixture semantics and evidence boundary; actual commands/results and unexecuted statuses.
- **Safe alternative**: Proportional evidence reuse, targeted keepers, explicit unverified status; no full historical audit for every ordinary update.

**One key per action.** In the [manager reader](../../packages/cli-rs/parity/machines/plugins.test.tsx)
keep the upstream `actManager` predicate and all walks intact. An extra Enter
can conceal a dropped key. The two independent cases count sends on the
real [plugin dialog](../../packages/tui/src/feature-plugins/system/plugins.tsx).
A delivered Enter must change the selected plugin to inactive and restore its
highlight. Dropping the first Enter must time out with one call and the plugin
still active. From `packages/cli-rs` run
`python3 ../../script/n.py --extended bun run parity:machines:deep -t 'one plugin-manager toggle|dropped ready input'`.
Omit the filter for all machine paths. Check registration lifetime separately
from `packages/tui` with
`python3 ../../script/n.py --quick bun run test test/plugin-lifecycle.test.tsx`.

### K-GOV-02 — Treat a generated reviewed status as semantic proof

[Client](../../packages/client/package.json) delegates to
[CLI-RS](../../packages/cli-rs/script/generate-api.ts). Without rustfmt a
local generation can exit zero after TypeScript alone. In the
[recipe](../../script/n.py), `generates_rust` selects rustfmt and requires
CI behavior for both direct generation and the diff check. The
[setup tests](../../script/n.py) check the child PATH without
host rustfmt, reject an incompatible override and keep Core independent.
For a cold [terminal download](validation.md#execution-environment),
`test_terminal_download_recovery_is_confined_to_preparation` requires
one attempt on success and two for a closed transfer. It keeps the
second error and stops on mixed diagnostics or an incomplete log.
An application-bundled Node may print the right version but reject the
locked `ffi-rs` module during `dlopen` on macOS. `find_tool` checks the
resolved executable, including PATH symlinks. From `packages/server` run
`python3 ../../script/n.py --quick bun run test test/process.test.ts` and
require both Node and Bun admission and refusal cases. Check the child's
stderr on failure.

Run these from the repository root on a clean checkout. Look for
`script/generate.ts`, `api:`, `flags:`, `plugin-types-ts:` and `js-host:`
on **each** run and compare tracked and new files after each generation.

```sh
python3 script/n.py --self-test
(cd packages/client && python3 ../../script/n.py --quick bun run generate)
(cd packages/client && python3 ../../script/n.py --quick bun run check:generated)
```

For the [native CLI](../../packages/cli-rs/AGENTS.md) use
`python3 ../../script/n.py --extended bun run cargo check --locked -p opencode-api-types`
in `packages/cli-rs`. The package script prepares OpenTUI and `uses_cargo`
selects the same compiler as a direct Cargo command. Use a separate fresh
clone per revision. Keep its own Cargo target with it, including the
`target/debug` files read by the archived native observer. Only share
[private downloads and compiler caches](validation.md#execution-environment).

- **Reasonable alternative**: `semanticStatus:reviewed` on a routed block means the historical requirement has been semantically verified.
- **Failure mechanism**: Routing is a candidate classification; reviewed status came from heuristics for some blocks and does not establish equivalence of a changed owner/test.
- **Minimal scenario**: A block routed to a contract whose implementation/test changed without a branch-specific keeper.
- **Observable wrong result**: False coverage; missed assertion migration.
- **Decisive assertion**: Branch-level evidence class, exact source identity, decisive keeper, and explicit unverified equivalence.
- **Safe alternative**: Keep structural coverage as navigation; require targeted closure for changed decisions and affected assertions.

### K-GOV-03 — Mistake a candidate explanation for an approved exception

A parallel implementation can introduce a limitation and document it in the same change. Compare the claim with the frozen contract, upstream and the actual earlier fork. Inspect the old behavior even if its file or validation command disappeared. A new explanation can identify a gap. Only authorized scope decisions change the obligation.

**Restart and cancellation on `9b31adad77`.** The same probes on clean
upstream and the fork reproduced three risks. A video notice can wake an
idle session, cancelled child work can resume after a restart, and a late
cancellation can stop a new shell. The four upstream fixes were removed.
Do not reapply them here. Check clause 15 separately. These probes do
not exercise a change of provider during backoff.

## 9. External-directory approval

### K-PERM-01 — Default allow mistaken for an approval request

**Which host authorized the directory?** Pulling `Global.node` into every
[agent](../../packages/core/src/agent.ts) opens host directories and adds
their permissions even when an isolated location supplies its own services.
Real filesystem work then outlives the scheduler's virtual clock step.
The [application builder](../../packages/core/src/effect/app-node-builder.ts)
binds the host's canonical roots. A [standalone instance](../../packages/core/src/instance.ts)
binds its own. Preserve caller overrides.

The [host checks](../../packages/core/test/agent-host.test.ts) count zero
global acquisitions in isolation and one in the bound graph. Require
`ask` outside the allowed subtrees, including a similarly named sibling.
Check both default and private locations after plugin activation.
Keep [upstream automation](../../packages/core/test/automation.test.ts)
intact. A real-time wait can hide the extra work before lease release,
the next timer, a second process's write or recovery from a storage fault.

From `packages/core` run

```sh
python3 ../../script/n.py --extended bun run test test/agent-host.test.ts test/automation.test.ts
python3 ../../script/n.py --extended bun run test test/instance-vanilla.test.ts test/location-services.test.ts
```

**Follow a paired write.** Start at the Windows and POSIX cases in
[machine-path](../../packages/core/test/machine-path.test.ts).
They use [file access](../../packages/core/src/file-access.ts), the
[permission service](../../packages/core/src/permission.ts) and its real
[case policy](../../packages/core/src/permission/policy.ts) with in-memory
workers. A stub that records a request cannot show whether it stops a write.
Expect unchanged bytes while pending and after rejection. Grant
`win:C:/Work/*`, write through `win:c:/WORK` without another prompt,
then reject both `win:C:/Work-other` and `other:C:/Work`. A case-sensitive
grant asks twice. A grant with a missing boundary writes without asking.
Retain [the evaluator tests](../../packages/core/test/permission.test.ts)
and native Windows CI separately.

From `packages/core` run

```sh
python3 ../../script/n.py --quick bun run test test/machine-path.test.ts test/permission.test.ts
python3 ../../script/n.py --quick bun run test test/config/agent.test.ts test/agent.test.ts test/plugin/plan.test.ts test/tool-edit.test.ts test/tool-write.test.ts
```

**Observe the file across the decision.** A prompt can coexist with a write that started too early. Keep a real outside file unchanged while approval is pending and after denial. Persist an allowance, exercise it, then try a sibling directory. A broader saved rule can pass a same-path replay while silently granting the sibling.

- **Reasonable alternative**: Keep upstream `36a38058fb6178aab2ed4d13216b3260de9cf6b2` (2026-10-06, #53585), relying on disabled AutoApprove or on the continued presence of an external-directory check.
- **Failure mechanism**: Removing `external_directory * ask` leaves the earlier wildcard allow decisive. No approval request is created; disabling automatic replies cannot restore a request. Explore also explicitly allowed external directories. The upstream default change can survive a clean merge.
- **Minimal scenario**: A Build session without an applicable explicit or saved grant targets an ordinary sibling-project file; compare with an in-project operation and managed-directory access.
- **Observable wrong result**: The native external edit proceeds without approval, as observed on stock Desktop 2.5.1.
- **Decisive assertion**: `packages/core/test/agent.test.ts` requires arbitrary external paths to evaluate to `ask` for Build, custom and Explore agents while retaining the managed allows and Explore edit denial. `test/plugin/plan.test.ts` (under Core) retains Plan-only edits and nested plan-directory allowance with unrelated external `ask`; `test/config/agent.test.ts` preserves explicit precedence. `test/tool-edit.test.ts` and `test/tool-write.test.ts`, `does not write when external_directory or edit approval is denied`, preserve external-before-edit checking and no mutation on denial. These are policy and tool controls, not a packaged Desktop proof.
- **Safe alternative**: Restore the default at the agent owner, keep scoped exceptions ordered after the default, and use the existing native permission evaluator and file-access boundary. Never replace this with UI auto-approval settings or a separate permission system. Preserve the meaning if upstream reorganizes the owners; historical `Permission.merge` is removed and need not be revived. See `seams.md` and `validation.md`.

## Active residual release keeper — F04

Feature 016 received development acceptance. Before Desktop release, verify packaged credential handling, both request checks and PTY behavior. If the shell has changed, identify the corresponding boundaries on the actual artifact. The original Electron controls remain recorded in F04.

Use the existing source/component keepers as causal controls,
not as substitutes for the unexecuted packaged lane.

See [the contract](contract.md#original-acceptance-and-open-release-gate) for F04 and the treatment of successor runtimes.

## Provenance

The original cases trace to features 001–016, the three [reference messages](contract.md#3-evidence-limits)
and the [assertion register](../../specs/016-upstream-contract-preservation/contracts/assertion-preservation.json).
The [review inputs](../../specs/016-upstream-contract-preservation/audit/review-inputs.md)
describe the original assessment. Recheck affected assertions on the selected build.
