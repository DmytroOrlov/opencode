# S2 Contract — TLS, Managed Admission, Desktop and PTY

**Slice**: S2
**Primary owners**: `packages/cli/src/services/{server-connection.ts,standalone.ts}`, `packages/cli/script/build.ts`, `packages/cli/src/node/target.ts`, `packages/server/src/server-info.ts`, `packages/desktop/src/main/index.ts`, `packages/desktop/src/main/service/{background-service.ts,background-service-machine.ts,sidecar-probe.ts,sidecar-credentials.ts}`, `packages/client/src/{service-probe.ts,promise/service.ts,effect/service.ts}`, `packages/desktop/src/main/windows/security.ts`, `packages/client/src/solid/pty.ts`, App SDK/client admission and health owners.

## Required invariants

1. Ordinary selector-free invocation establishes verified bundled trust before protected work, or fails closed. Explicit system retains its semantics.
2. Effective CA-set verification, evidence invalidation, independent child verification, authenticated incumbent admission, bind recheck, and administrative recovery remain.
3. Requested config/env/probe/process/version/badge are not effective or remote evidence.
4. Policy refusal is distinct from transport absence and authorizes zero automatic stop/replacement/spawn/handoff/fallback/protected work.
5. The early Desktop probe (`main/index.ts` → `sidecar-probe.ts` → client `Service.discover` → `service-probe.ts::probeResult`) is a lookup. It may identify a candidate but MUST NOT publish credentials or ready authority before checked acquisition.
6. Shared authenticated service evidence/decision is used by both Promise and Effect clients. Version/health/policy comparison happens before replacement; redirects are not followed; absence and refusal stay distinct.
7. Automatic replacement proves the checked registration still identifies the owner before PTY effects and process termination. The ordinary stop path may reselect registration and is not proof. Explicit administrative stop remains independent.
8. Denied managed SDK generations are permanently retired; new hydration/mutation/stream/queued/direct/Electron/ticket/handshake work is blocked; already-dispatched lifecycle is retained.
9. The originating SDK generation is preserved through queued requests, PTY ticket preparation, post-ticket validation, upgrade and frame dispatch.
10. Managed credentials are revoked synchronously at main-process denial and published in order to the renderer.
11. Both Electron hooks are required; the second rechecks after admission changes. Generation-qualified markers, independent unmarked requests, and ticket-authenticated WebSocket semantics remain.
12. Persistent PTY authority is captured before async preparation and bound to the originating SDK/attachment; ticket, post-ticket, handshake, and frame checks remain.
13. OD-1 option A applies only to already-established sockets. After socket-owner observation, zero new input/control frames; no replay or renewed authority; no upper bound/synchronous cutoff claimed.
14. Independent remote, embedded, Electron/Chromium, and expressly independent transports retain separate authority.
15. The inherited unconditional `--use-system-ca` is removed from the relevant U executable build/target flags while unrelated required flags remain. Bundled remains the selector-free default.
16. Native HTTP, native WSS, custom SDK/mTLS, MCP, npm Arborist/Pacote, Bun/SEA and Electron have distinct trust boundaries; ordinary HTTPS evidence does not discharge them.

## Upstream behavior to retain

`BackgroundService` `ApplicationLifecycle`/`Shutdown`, service-stop registration, `getKeepServiceRunning`, relaunch, update handoff, development reuse; `onBeforeSendHeaders`; controlled/embedded ServerInfo distinction; contender-pool discovery, reconnect, resume and Desktop probe/ensure/machine path.

## Positive assertions

- Selector-free bundled; explicit system; dirty recovery/fail-closed; managed matching reuse; child propagation; bind recheck; no unconditional system-CA flag.
- Desktop early probe candidate with zero credential/ready publication; adoption/reconnect; synchronous credential revocation; ordered renderer denial; fresh matching recovery.
- Checked acquisition/owner-qualified replacement for both Promise and Effect clients; registration change during acquisition; ordinary stop reselection not owner proof.
- Both hook callbacks; independent unmarked requests; PTY ticket/handshake/frame guards; originating SDK generation across queue/ticket/upgrade/frame; post-observation denial; zero new tickets/upgrades from a retired attachment.

## Negative assertions

- No protected work on requested/ambient/probe/badge evidence.
- No early-probe credential/ready publication.
- No refusal-as-absence or automatic lifecycle effect.
- No replacement/stop/PTY effect on a changed registration without a fresh checked owner.
- No retired generation dispatch, stale endpoint, joining window, or delayed callback restoration.
- No ticket-only authorization, removed hook, endpoint-equality substitution, HTTP-filter-for-WS assumption, handshake/frame conflation, or managed classification by loopback alone.
- No expanded OD-1 interval.

## Validation

CLI TLS/server-connection/standalone/lifecycle; server process; Desktop admission/background/machine/security/plugin/renderer; client solid-pty/reconnect; App admission/health/CA badge; SDK TLS attestation. Exact commands in `quickstart.md`. Packaged native HTTP/WSS/MCP/npm/Bun/SEA/Electron lanes remain post-edit acceptance.

## Unresolved

- Actual Electron WS/WSS hook coverage.
- Packaged Desktop/PTY evidence and residual pre-observation interval.
- Packaged Bun/SEA CA propagation for each distinct connector.
- No runtime/artifact claim.
