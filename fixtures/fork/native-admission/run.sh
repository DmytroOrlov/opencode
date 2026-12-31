#!/usr/bin/env bash
# From packages/desktop after cargo build --locked -p opencode-kit -p opencode-servers -p rune-core
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
target="$PWD/target/debug"
search=()
shopt -s nullglob
for dir in "$target"/build/*/out "$target"/build/*/*/out "$target"/deps; do
  search+=(-L "dependency=$dir")
done

# Link only the selected top-level products. The Rust metadata resolves their
# exact transitive dependencies even when another feature set is cached.
mkdir -p "$work/workspace/servers/health"
ln -s "$PWD/apps/desktop/src/workspace/servers/health/probe.rs" "$work/workspace/servers/health/probe.rs"
cp "$here/main.rs" "$work/main.rs"
rustc --edition 2024 "${search[@]}" \
  --extern "opencode_kit=$target/libopencode_kit.rlib" \
  --extern "opencode_servers=$target/libopencode_servers.rlib" \
  --extern "rune=$target/librune_core.rlib" \
  -o "$work/observe" "$work/main.rs"
python3 "$here/observe.py" "$work/observe" "$@"
