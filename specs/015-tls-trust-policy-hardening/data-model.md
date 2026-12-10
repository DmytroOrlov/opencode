# Phase 1 Data Model — TLS Trust Policy Hardening

## Process policy and evidence

| Entity | Existing representation and owner | Minimal extension and invariants |
| --- | --- | --- |
| **Selected policy** | `parseTlsCaMode` returns supported mode and the remaining CLI arguments. | Add immutable `origin: "default" | "explicit"` from the parser's pre-separator match. Carry mode and origin through successful bootstrap into the command graph after removing the selectors. An implicit CLI selection is bundled. The pure parser's alternate fallback retains its existing semantics for non-CLI callers. |
| **Usable attestation** | One private `verifiedMode` slot in `packages/util/src/tls-ca.ts`, read by strict and optional accessors. | The same slot is sufficient. Clear before every attempt, publish after actual successful verification, leave absent on all failures. No stored failure token, certificate snapshot or second mode store. |
| **Effective trust state** | Actual runtime CA sources and default set, as observed through existing runtime APIs, plus certificate verification eligibility. | No persistent representation. Normalize and compare the actual sets using the existing verifier. If selected by Gate A1, use the same comparison without configuring trust at bind. |
| **Report projection** | Authenticated ServerInfo has optional `tlsCaMode`. Ready and pre-ready implementations capture the mode at initialization. | Remove snapshots and construct the response field from one current optional authority read. The public response shape, readiness information, authentication and existing server identity fields remain. |

Lifecycle of the evidence slot:

| Before | Event | After |
| --- | --- | --- |
| Absent or usable | Any verification attempt begins | Absent before checks or configuration |
| Absent | Bad input, disabled verification, unavailable capability, incorrect effective set, configuration/readback failure | Absent. Runtime trust may have been partly changed. No rollback or resumed use of old evidence. |
| Absent | Actual successful check of supported requested mode | Usable current verified mode |
| Usable | Adopted listener check detects invalid effective state | Absent, and bind rejects without changing trust |
| Absent or usable | Strict or optional read, report construction | Same state. Strict read requires evidence, optional read or reporting can return absence. |

A valid subsequent explicit call can produce fresh evidence, including another supported mode if the actual runtime state meets its contract. This is an existing caller capability with defined failure semantics. The CLI offers no runtime mode switch. Source runtimes verify the already configured default. Supported packaged startup may configure it and then verify the effective result.

## Managed service acquisition

| Entity | Existing representation and owner | Minimal extension and invariants |
| --- | --- | --- |
| **Optional required server policy** | Caller passes shared `DiscoverOptions` or `EnsureOptions`; local launches and reuse previously shared only version criteria. | Add optional `requiredTlsCaMode`. Derive it for CLI managed work from the verified selected mode, including implicit bundled; Desktop local sidecar supplies bundled. Reconnect captures this value. Selector origin is provenance, not admission authority. Administrative and independent remote callers remain neutral; missing selection context cannot silently waive local work policy. |
| **Observed incumbent** | Registration supplies ID, PID, URL, version and credentials. An existing probe checks PID and version from the authenticated response. | Carry an observed optional supported mode and enough response disposition to distinguish a reply without suitable evidence from transport no-response. Preserve registration as-is. Only the checked authenticated response can establish the mode. |
| **Decision/outcome** | Discovery returns endpoint or absence. Ensure shares reuse/wait/replace/fail decisions across adapters. Existing stop checks process ownership. | A known unusable or mismatched observation in a required-policy operation is a terminal classified failure with safe mode metadata. Version and readiness evaluation follows policy when an incumbent has responded. A replacement decision is tied to the checked registration. Genuine absence/unreachability follows existing recovery. |
| **Cached interactive client admission** | Existing full-TUI/Mini reconnect can reuse a saved SDK after resolver failure. Full TUI also uses the retained endpoint for experimental client MCP. | All controlled local managed work clients need transient admission. Desktop uses its existing main/renderer ownership and revokes denied cached credentials and dispatch; do not create another policy store. The currently denied generation stays unusable, including after replacement. Existing successful managed resolution provides the next SDK and accepted client connection. Propagate refusal to the existing connection state for the direct MCP resource. This is local dispatch admission based on the same service decision, not a second mode cache or verifier. |
| **Server observation identity** | Existing app health owner binds each observation to server key, endpoint credentials, incarnation and attempt. It publishes the latest accepted value for the visible context. | No entity extension. An accepted newer reply replaces the whole observation. Missing or unsupported modes display unknown. An unobserved process replacement does not create new evidence. |

There is no new database, config file, policy persistence, registration property or parallel health store.
