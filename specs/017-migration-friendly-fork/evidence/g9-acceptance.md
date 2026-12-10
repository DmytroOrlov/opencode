# G9 — Final acceptance

Independent Astra review accepted all four architectural
changes, behavioral evidence, Keepers and reusable skill.
Its sole HOLD concerned the HTTP ownership wording in Seams.

The operator applied and verified the exact requested
correction: `withBodyTimeouts` wraps the response before
`statusError` consumes the unsuccessful body.

The misleading Step.Started test comment was also corrected.
No executable behavior, assertion or reviewed skill changed.

Final operator disposition: ACCEPT following closure of the
sole independently identified blocker. No repeat Astra
invocation was necessary.

F04 remains OPEN.

Behavior preservation is established within the reviewed scope.
Improved future migration reliability, reduced recurring cost
and any weak-model capability threshold remain hypotheses.

## Accepted identities

Original product baseline:
`33681ab40c65a3d62a33ad35f25e6a5f0fff772c`

Reviewed skill SHA-256:
`518be34b906089def3d7fd6ea31220fe41953e755d91457fc4f1b1bf9ec65bff`

The identical skill bytes are activated at
`.opencode/skills/migration-friendly-fork/SKILL.md`.

## Historical experimental attribution

The six cumulative implementation patches were preserved
after acceptance in the external archive
`~/git/opencode-017-evidence/017-cumulative-patches.zip`.

Earlier references to evidence/patches refer to these
historical artifacts. They were not regenerated after the
final comment-only correction and are not required context
for ordinary development or migration.

Historical patch SHA-256 identities:

- `01-config.patch`: `ddd6771d7631f0a12e95b061d4d2ddc7dbcd0663192d4a45da54f4da51e3c425`
- `02-publisher.patch`: `93abdf7c9ece514ecd26cb76bc4264429123fa15f1d648d4c7d20479655e7b55`
- `03-decode.patch`: `8f4741da8c0b2efc6519fa3f65b12e1f301538e8800e1f971d5e1980dab055b8`
- `04-http-witness.patch`: `458d154e6e02a93627e25770e704486df44a47277cf822f1821a9b086a69ee23`
- `05-managed-service.patch`: `e4990e7a91355bb80814f88b10a4f6dff16bc52443b765f32e8432ceead92e64`
- `06-portable-tests.patch`: `9dddd45abab8ee74ca5bf11117435451625beff4113f0d0f4e75f3323dd22876`
