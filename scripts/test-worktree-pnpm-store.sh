#!/usr/bin/env bash
# Compare a worktree install with an ordinary pnpm install in the same environment.
set -euo pipefail

setup="$(cd "$(dirname "$0")/.." && pwd)/frontend/scripts/setup-node.sh"
fixture="$(mktemp -d)"
trap 'rm -rf "$fixture"' EXIT

mkdir -p "$fixture/home" "$fixture/frontend/scripts" "$fixture/frontend/sample"
cp "$setup" "$fixture/frontend/scripts/"
cd "$fixture/frontend"
printf '%s\n' '{"name":"fixture","dependencies":{"sample":"file:./sample"}}' > package.json
printf '%s\n' '{"name":"sample","version":"1.0.0"}' > sample/package.json

for scenario in default xdg custom-home; do
  settings=(env -i "HOME=$fixture/home" "PATH=$PATH")
  if [[ "$scenario" != default ]]; then
    settings+=("XDG_DATA_HOME=$fixture/data")
  fi
  if [[ "$scenario" == custom-home ]]; then
    settings+=("PNPM_HOME=$fixture/custom")
  fi

  rm -rf node_modules
  "${settings[@]}" pnpm install --lockfile-only --offline
  expected_store="$("${settings[@]}" pnpm store path)"
  "${settings[@]}" bash scripts/setup-node.sh
  if ! grep -Fq -- "$expected_store" node_modules/.modules.yaml; then
    printf '%s: worktree install did not use %s\n' "$scenario" "$expected_store" >&2
    exit 1
  fi
  printf '%s: worktree and shell share %s\n' "$scenario" "$expected_store"
done
