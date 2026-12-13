#!/usr/bin/env bash
set -euo pipefail

# Set BASE to select a Git revision.
CDPATH='' cd -P -- "$(dirname -- "$0")/.."
repo_dir="$(git rev-parse --show-toplevel)"
base_ref="${BASE:-$(git merge-base HEAD origin/main)}"
if ! base="$(git rev-parse --verify --quiet --end-of-options "$base_ref^{commit}")"; then
  printf 'Invalid base revision: %s\n' "$base_ref" >&2
  exit 1
fi
temp_dir="$(mktemp -d)"
trap 'rm -rf -- "$temp_dir"' EXIT
export LC_ALL=C GOWORK=off

go_root="$(go env GOROOT)"
mod_cache="$(go env GOMODCACHE)"
flags="$(go env GOFLAGS) -mod=readonly -tags=isolatedroot,measurement"

mkdir "$temp_dir/base"
git -C "$repo_dir" archive "$base" cli/go.mod cli/go.sum cli/lint | tar -x -C "$temp_dir/base"
go -C "$temp_dir/base/cli" build -mod=readonly -o "$temp_dir/base-analyzers" ./lint/cmd/analyzers
go build -mod=readonly -o "$temp_dir/head-analyzers" ./lint/cmd/analyzers
export GOFLAGS="$flags"

run_analyzers() {
  local binary="$1"
  shift
  printf 'Run %s analyzers on %s.\n' "$binary" "$*" >&2
  # The driver can report an error object in place of a diagnostic list and still exit 0.
  "$temp_dir/$binary-analyzers" -json "$@" | jq -r \
    --arg repo "$repo_dir/" --arg goroot "$go_root/" --arg cache "$mod_cache/" '
      to_entries[] as $pkg | $pkg.value | to_entries[] | .key as $analyzer
      | (.value // []) as $findings
      | if ($findings | type) != "array" then
          error("\($pkg.key): \($analyzer): expected a diagnostic list, got \($findings | tojson)")
        else $findings[] end
      | (.posn
          | if startswith($goroot) then "$GOROOT/" + ltrimstr($goroot)
            elif startswith($cache) then "$GOMODCACHE/" + ltrimstr($cache)
            elif startswith($repo) then "$REPO/" + ltrimstr($repo)
            else . end) as $posn
      | [$analyzer, $posn, .message] | @tsv
    '
}

for binary in base head; do
  # The pinned Prometheus dependency has tests that do not compile on this Go version.
  # Keep test variants for the standard library and this module.
  {
    run_analyzers "$binary" std ./...
    run_analyzers "$binary" -test=false all
  } | sort -u > "$temp_dir/$binary.txt"
done

if diff -u -L base -L head "$temp_dir/base.txt" "$temp_dir/head.txt"; then
  printf 'Findings are identical.\n' >&2
else
  status=$?
  if [[ $status != 1 ]]; then
    exit "$status"
  fi
fi
