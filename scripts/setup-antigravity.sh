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
    agy plugin validate "$config/plugins/$name"
  fi
}

configure_plugin chrome-devtools-plugin chrome-devtools-plugin@antigravity-plugins-official
configure_plugin context7 context7@antigravity-plugins-partners
configure_plugin linear linear@antigravity-plugins-partners
configure_plugin posthog https://github.com/PostHog/ai-plugin

# Drop Git metadata only from a fresh PostHog clone so Bedrock can track its files.
rm -rf -- "$config/plugins/posthog/.git"

# The Chrome marketplace plugin ships skills. Register its MCP server separately.
if [[ -f "$workspace/mcp_config.json" ]]; then
  cp -p -- "$workspace/mcp_config.json" "$config/mcp_config.json"
fi
agy --gemini_dir "$agy_tmp" mcp add chrome-devtools-mcp -- npx -y chrome-devtools-mcp@1.15.0

shopt -s nullglob
for plugin in "$config/plugins/"*; do
  mv -- "$plugin" "$plugins/"
done
mv -- "$config/mcp_config.json" "$workspace/mcp_config.json"

printf 'Antigravity setup complete. Start agy from %s and use /plugin and /mcp to check connections.\n' "$PWD"
