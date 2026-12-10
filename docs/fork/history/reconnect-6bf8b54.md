# Reconnect verification over 6bf8b54212, 2026-12-22

Independent check of one question: does Web model selection or generation telemetry
leak stale state across a session reconnect? Verdict **PASS** for the scenario below.
Scope is the observed scenario only; it does not close the lanes listed under Limits.

## Environment

- Baseline `6bf8b54212e22a5f171e639f1db08a9dec768323`, disposable checkout (removed afterwards),
  `bun install --frozen-lockfile`, Bun 1.4.4, Node v26.4.0, Bash 5.3.20, macOS arm64.
- Isolated HOME/TMPDIR/XDG/config/project and password per run; loopback provider and synthetic
  Alpha/Beta/Gamma catalog; no paid provider, no live service.
- Headless Chromium 147.0.7727.15, service workers blocked, same-origin routing only.
- Served `app_bg.wasm` SHA-256 `f36b89453fa9eb4700cd1de033ddac08a488523f195e8c878028749599f2cf2f`
  verified uncached against `packages/desktop/target/web` (matches
  [maintenance-9b31ad](maintenance-9b31ad.md)). `pwsh` was unavailable, so the existing build
  was SHA-verified instead of rebuilt with `scripts/web.ps1`.

## Command

```sh
PLAYWRIGHT_CACHE_DIR=<matching browser cache> python3 script/n.py --extended node script/observations/served-web/reconnect.mjs
```

Exit 0, 26.778 s, clean teardown (`CLI exit 143`). Requires a built `packages/desktop/target/web`.
`reconnect.mjs` is a new disposable observer; the approved recipe inventory and
[validation](../validation.md) are unchanged.

## Scenario and observations

Fallback Gamma persisted, then a prompt whose provider stream was held mid-generation, then
`SIGTERM` to the CLI and restart on the **same port** with the same isolated profile. The same
browser page was observed throughout.

| Step | Observed |
| --- | --- |
| Fallback picker chose Gamma | PATCH 204, `/api/config` readback, UI `Alpha Slow / Gamma Default` |
| First generation held | live slot `~13.3 tok/s`; one alpha request |
| Server killed and restarted | CLI exit 143; same origin; `/api/event` requests 1 → 30; navigations 4 → 4 (no reload) |
| After reconnect handshake | stale live slot cleared (connection-epoch reset, contract 42) |
| Model pair after reconnect | still `Alpha Slow / Gamma Default`, disk unchanged, no reconnect-issued PATCH |
| Fresh prompt after reconnect | `context 30%`, new live estimate `~9.8 tok/s`, slot removed at stream end (server sequences restarted) |
| Post-reconnect fallback Beta | PATCH 204, readback and disk agree, stable after 3 s; PATCH order `[gamma, beta]`, no late Gamma overwrite |
| Wire and page | provider saw `[beta title, alpha, alpha]`; no private telemetry settings on the wire; no page errors |

## Corroboration on the same baseline

`identity` (all four asset digests), `models` (exit 0, 25.879 s) and `telemetry` (exit 0, 25.153 s;
German `1.234,5 tok/s`, English `1,234.5 tok/s`) ran through `script/n.py --extended` in the same
disposable checkout.

## Limits

Not covered: external configuration change while the server is down (lean catalog path), late
callback injection at the transport level, simultaneous servers, MLX, post-reconnect completed-hover
OCR, packaged Desktop. Those remain separate evidence per
[validation](../validation.md#served-web) and K-TEL-01. The run was not repeated after committing
this observer.
