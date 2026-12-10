# Verification, Listener Admission and Reporting

## Verifier

Bundled and system both require certificate and peer identity verification. Bundled compares the actual default CA set to the bundled set exactly and excludes forbidden ambient additions. System compares to the union of bundled, system and permitted extra CAs. Unsupported direct runtime values reject before TLS configuration. Absence of an effective verification capability, invalid effective trust, or a partial/failed configuration cannot publish a mode.

Each verification attempt invalidates previous process-local evidence at entry. Only complete success publishes refreshed evidence. A supported subsequent explicit success can establish the mode actually verified by that invocation. The required consumer throws when evidence is absent. The optional consumer presents absence and does not configure the host. There is no automatic trust rollback or CLI live-switch function.

## Listener boundary

Managed listeners strictly require usable process-local evidence before binding. The design uses the existing verifier for any evidence-backed pre-bind effective comparison. Such a comparison is non-mutating and close to actual admission. It cannot establish atomic or continuous trust under arbitrary concurrent changes, certify other threads, or prove trust for previously cached connections. CLI verification gates the protected production graph. Preload can run before application bootstrap and earlier external side effects can survive clean recovery.

## Authenticated wire evidence

The existing authenticated `GET /api/info` and optional `tlsCaMode` remain. A ready response and an authenticated response during other managed service states use the same semantics, with their existing status codes and other fields. The mode, when present, is a supported current usable process-local verification, read at serialization. It is not an admission snapshot. A report after invalidation omits the attribute, even from an already created reporting owner. A subsequent valid verification may be reflected in the next report.

Embedded Promise and Effect SDK hosts retain their host process trust. They can operate with no attestation and no mode property. Their reported mode cannot be set by options and publication does not verify or configure trust. Older or unverified remote server responses remain usable to callers that permit unknown.

No HTTP endpoint, wire schema or generated change is needed. Authenticated metadata is a server report rather than cryptographic remote attestation or continuous TLS monitoring. The application uses the current accepted result for the visible server and existing observation identity rules, including stable ordinary refresh. A replacement that has not been observed cannot be promised immediate detection.

## Secure startup without operator preparation

FR-020 applies to ordinary source and native launch: internally verify or safely recover, or reject before protected work or bind. A clean shell is a positive control only. A special wrapper, explicit bundled selector or authenticated metadata alone cannot establish this guarantee. Keep pre-bootstrap arbitrary code and independent host/remote trust outside the claim.
