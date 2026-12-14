# CLI Selection and Managed-Service Compatibility

## Selection and startup

Fresh CLI invocations accept `--tls-ca-mode=bundled` or `--tls-ca-mode=system` (including the existing separate-value syntax). Repeated identical selectors are accepted. Invalid, missing, legacy and conflicting selectors fail before protected commands initialize. After `--`, application arguments are preserved. Mode environment variables and recovery markers provide no selection or evidence authority.

| Invocation | Local verification | Managed server requirement |
| --- | --- | --- |
| No selector | Bundled by default, including clean recovery | Required bundled for all controlled local managed work. |
| Original explicit bundled or system | Exact selected mode, including recovery | Same mode for operations acquiring or using a locally managed server for work. |
| New managed or standalone child | Independent verification of inherited selected mode | A default managed child remains syntactically implicit and requires bundled for managed work. Standalone has no incumbent. |
| Explicit independent `--server` attachment | Selected CLI mode governs applicable CLI networking | The remote sets and attests its own policy. Existing attachment checks continue. |
| Desktop controlled local sidecar | CLI sidecar independently verifies bundled | Require bundled before early probe adoption, ensure, publication and reconnect. Independent remote attachment is separate. |

Replay of approved source/packaged runtime flags and the exact application argv is independent of policy origin. Recovery preserves explicit origin through a normalized selector only if the user provided one, otherwise the recovered CLI's bundled default applies.

## Managed service library

Proposed addition to the existing local service interfaces:

```ts
type ServiceTlsCaMode = NonNullable<ServerInfo["tlsCaMode"]>

interface DiscoverOptions {
  // Existing file and version options remain.
  readonly requiredTlsCaMode?: ServiceTlsCaMode
}

class ManagedTlsPolicyError extends Error {
  readonly code: "MANAGED_TLS_CA_MODE_MISMATCH"
  readonly required: ServiceTlsCaMode
  readonly observed: ServiceTlsCaMode | "unknown"
}
```

`EnsureOptions` and Effect `incumbent` already consume discovery options. The library option stays additive and policy-neutral when omitted for genuinely independent or administrative callers. All controlled local work callers MUST supply it, including the implicit default; missing provenance cannot silently opt out. The public stop options and Endpoint stay the same. Promise APIs reject and Effect APIs fail with the classified error. Compare exact supported values only from a direct recognized authenticated info response tied to the observed registration. A required-policy probe does not follow redirects. Unknown covers missing, unsupported, unauthenticated, malformed, redirected or wrong-owner evidence, including a legacy response without usable mode. No network response supplies no TLS evidence and is handled through the existing absence or unresponsiveness paths.

On mismatch or observed unusable evidence do not return the incumbent, spawn another process, prompt PTY handoff, or replace for a version difference. A matching report permits the current version, readiness, registration and identity rules to run. Existing version-driven automatic stop is bound to the checked owner, with re-observation if registration changes. The status/proof is point-in-time, and a later observed owner makes a new decision necessary.

A local failure names only required mode, observed mode or unknown and an existing action, such as `opencode service status` or a deliberately chosen `opencode --tls-ca-mode=system service restart`. Omit endpoint/URL, registration contents, headers and credentials. No automatic restart.

## Administrative and reconnect behavior

Keep status, pure diagnostic information, stop and explicit administrative configuration actions accessible independently of incumbent TLS policy. Explicit restart may stop or hand off the current registered owner under existing rules and start the replacement under the selected policy. The later acquisition checks any intervening incumbent. A consented first-time pairing flow that can start remote configuration checks the applicable managed requirement before its stop side effect. It also checks eligible acquisition before pairing work. Explicit administrative service configuration keeps its independent lifecycle.

When the existing managed reconnect path observes a classified failure, dispatch no more work through that cached interactive client. Retain existing reconnect timing and allow subsequent matching resolution or deliberate restart. No new health or policy request. Implicit and explicit local managed clients share this rule. Independent clients retain their existing behavior. Desktop known denial must also revoke old endpoint/credential publication and new dispatch at the existing renderer connection owner; ordinary transient failures remain distinct. [Exact operation matrix and implementation rationale](../research.md#b-managed-service-policy-and-lifecycle)

## Ordinary invocation and evidence

No external cleanup or selector is required for bundled. Validate actual plain and hostile startup separately, and selector-free managed refusal on source and native runtimes. The application owns policy admission; a wrapper or badge is not authority.
