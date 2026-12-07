#!/usr/bin/env bash
# Install the native Antigravity plugins and Chrome MCP server for this checkout.
set -euo pipefail

cd -- "$(dirname -- "$0")/.."
workspace="$PWD/.agents"
plugins="$workspace/plugins"
mkdir -p -- "$plugins"

# Keep the installer's settings private and stage its output on the workspace filesystem.
agy_tmp=$(mktemp -d "$workspace/.antigravity-setup.XXXXXXXX")
trap 'rm -rf -- "$agy_tmp"' EXIT
config="$agy_tmp/config"
mkdir -p -- "$config"

configure_plugin() {
  local name=$1 source=$2
  if [[ -d "$plugins/$name" ]]; then
    agy plugin validate "$plugins/$name"
  else
    agy --gemini_dir "$agy_tmp" plugin install "$source"
    # Drop Git metadata from a fresh clone so the repo can track its files.
    rm -rf -- "$config/plugins/$name/.git"
    agy plugin validate "$config/plugins/$name"
    mv -- "$config/plugins/$name" "$plugins/"
  fi
}

configure_plugin chrome-devtools-plugin chrome-devtools-plugin@antigravity-plugins-official
configure_plugin context7 context7@antigravity-plugins-partners
configure_plugin linear linear@antigravity-plugins-partners
configure_plugin posthog https://github.com/PostHog/ai-plugin

# The Chrome marketplace plugin ships skills. Register its MCP server separately.
cp -p -- "$workspace/mcp_config.json" "$config/mcp_config.json"
agy --gemini_dir "$agy_tmp" mcp add chrome-devtools-mcp -- npx -y chrome-devtools-mcp@latest
mv -- "$config/mcp_config.json" "$workspace/mcp_config.json"

printf 'Antigravity setup complete. Start agy from %s and use /plugin and /mcp to check connections.\n' "$PWD"
