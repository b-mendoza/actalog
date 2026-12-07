#!/usr/bin/env bash
set -euo pipefail

root=$(cd -- "$(dirname -- "$0")/.." && pwd)
completion='Antigravity setup complete.'

fail() {
  printf '  FAIL: %s\n' "$*" >&2
  exit 1
}

prepare_checkout() {
  local plugin
  scratch=$(mktemp -d)
  trap 'rm -rf -- "$scratch"' EXIT
  checkout="$scratch/checkout"
  log="$scratch/setup.log"

  # Validation without --gemini_dir creates ~/.gemini/config.
  export HOME="$scratch/home" TMPDIR="$scratch/tmp"
  export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
  export XDG_DATA_HOME="$HOME/.local/share" XDG_STATE_HOME="$HOME/.local/state"
  unset GIT_DIR GIT_COMMON_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_OBJECT_DIRECTORY
  unset GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_CONFIG_COUNT GIT_CONFIG_PARAMETERS
  export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null GIT_ALLOW_PROTOCOL=file

  mkdir -p -- "$HOME" "$TMPDIR" "$checkout/scripts" "$checkout/.agents"
  cp -- "$root/scripts/setup-antigravity.sh" "$checkout/scripts/"
  cp -R -- "$root/.agents/plugins" "$checkout/.agents/"
  cp -- "$root/.agents/mcp_config.json" "$checkout/.agents/"

  for plugin in chrome-devtools-plugin context7 linear posthog; do
    [[ -d "$checkout/.agents/plugins/$plugin" ]] || fail "Missing plugin fixture: $plugin"
  done
}

new_plugin_failed_validation() {
  local source="$scratch/source" posthog="$checkout/.agents/plugins/posthog"
  local config="$checkout/.agents/mcp_config.json"
  local -a stages
  rm -rf -- "$posthog"
  # The tracked config already lists Chrome MCP. Start without that entry.
  printf '%s\n' '{"mcpServers":{}}' > "$config"

  # agy appends .git to the URL before Git rewrites it.
  mkdir -- "$source.git"
  git -C "$source.git" init -q --template=
  printf '%s\n' '{"name":"posthog","version":"1.0.0"}' > "$source.git/plugin.json"
  printf '%s\n' '{' > "$source.git/hooks.json"
  git -C "$source.git" add plugin.json hooks.json
  git -C "$source.git" -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm 'Add invalid plugin'
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="url.$source.insteadOf"
  export GIT_CONFIG_VALUE_0=https://github.com/PostHog/ai-plugin

  if bash "$checkout/scripts/setup-antigravity.sh" > "$log" 2>&1 || ! grep -Fq 'hooks.json' "$log"; then
    cat -- "$log" >&2
    fail 'Expected setup to fail and report hooks.json.'
  fi
  [[ ! -e "$posthog" && ! -L "$posthog" ]] || fail 'The invalid copy stayed in .agents/plugins/posthog.'
  shopt -s nullglob
  stages=("$checkout"/.agents/.antigravity-setup.*)
  ((${#stages[@]} == 0)) || fail 'Setup left its staging directory.'

  git -C "$source.git" rm -q hooks.json
  git -C "$source.git" -c user.name=Fixture -c user.email=fixture@example.invalid commit -qm 'Fix plugin'
  if ! bash "$checkout/scripts/setup-antigravity.sh" > "$log" 2>&1; then
    cat -- "$log" >&2
    fail 'Expected setup to succeed after the source was corrected.'
  fi
  [[ -d "$posthog" && ! -e "$posthog/.git" && ! -L "$posthog/.git" ]] || fail 'Expected an installed plugin without .git.'
  if ! grep -Fq 'Antigravity setup complete.' "$log"; then
    cat -- "$log" >&2
    fail 'Missing completion line.'
  fi
  jq -e '.mcpServers["chrome-devtools-mcp"]' "$config" >/dev/null || fail 'Missing Chrome MCP server.'
}

existing_plugin_failed_validation() {
  local linear="$checkout/.agents/plugins/linear" status=0
  printf '%s\n' '{' > "$linear/plugin.json"
  cp -R -- "$linear" "$scratch/linear-before"

  bash "$checkout/scripts/setup-antigravity.sh" > "$log" 2>&1 || status=$?
  printf '  Invalid existing plugin: status %s\n' "$status"
  ((status != 0)) || fail 'Expected setup to reject the existing plugin.'
  diff -r -- "$scratch/linear-before" "$linear" || fail 'Setup changed the existing plugin.'
}

missing_mcp_config() {
  local config="$checkout/.agents/mcp_config.json" status=0
  rm -- "$config"

  bash "$checkout/scripts/setup-antigravity.sh" > "$log" 2>&1 || status=$?
  printf '  Missing MCP config: status %s\n' "$status"
  if [[ "$status" != 1 ]] || ! grep -Fq 'cp:' "$log"; then
    cat -- "$log" >&2
    fail 'Expected cp to fail with status 1.'
  fi
  [[ ! -e "$config" && ! -L "$config" ]] || fail 'Setup created the missing MCP config.'
  if grep -Fq "$completion" "$log"; then
    fail 'Setup printed the completion line.'
  fi
}

command -v agy >/dev/null || fail 'agy is required. Add it to PATH.'
printf '%s\n' 'new_plugin_failed_validation'
( prepare_checkout; new_plugin_failed_validation )
printf '%s\n' 'existing_plugin_failed_validation'
( prepare_checkout; existing_plugin_failed_validation )
printf '%s\n' 'missing_mcp_config'
( prepare_checkout; missing_mcp_config )
