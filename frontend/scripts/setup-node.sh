#!/usr/bin/env bash
# Install the pnpm and Node.js versions that package.json declares, then install dependencies.
set -euo pipefail

cd "$(dirname "$0")/.."

# Find the standalone launcher in this shell. Setting PNPM_HOME here would
# also change the store used by pnpm install.
if [[ "$OSTYPE" == darwin* ]]; then
  pnpm_data_home="${XDG_DATA_HOME:-$HOME/Library}"
else
  pnpm_data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
fi
export PATH="${PNPM_HOME:-$pnpm_data_home/pnpm}/bin:$PATH"

# pnpm 12 supports the devEngines pin and the lockfile boot document.
if [[ ! "$(pnpm --version 2>/dev/null)" =~ ^([0-9]+)\. ]] || ((BASH_REMATCH[1] < 12)); then
  curl -fsSL https://get.pnpm.io/install.sh | sh -
fi

pnpm install --frozen-lockfile
