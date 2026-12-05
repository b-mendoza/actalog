#!/usr/bin/env bash
set -euo pipefail

# Set BASE to select a Git revision. Set LINT_CORPUS_OUTPUT_DIR to keep the reports.
service_dir="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd -P)"
repo_dir="$(git -C "$service_dir" rev-parse --show-toplevel)"
base="${BASE:-$(git -C "$repo_dir" merge-base HEAD origin/main)}"
base="$(git -C "$repo_dir" rev-parse --verify --end-of-options "$base^{commit}")"
temp_dir="$(mktemp -d)"
trap 'rm -rf -- "$temp_dir"' EXIT
export LC_ALL=C GOWORK=off

go_root="$(go -C "$service_dir" env GOROOT)"
mod_cache="$(go -C "$service_dir" env GOMODCACHE)"
flags="$(go -C "$service_dir" env GOFLAGS) -mod=readonly -tags=isolatedroot,measurement"

mkdir "$temp_dir/base"
git -C "$repo_dir" archive "$base" cli/go.mod cli/go.sum cli/lint | tar -x -C "$temp_dir/base"
go -C "$temp_dir/base/cli" build -mod=readonly -o "$temp_dir/base-analyzers" ./lint/cmd/analyzers
go -C "$service_dir" build -mod=readonly -o "$temp_dir/head-analyzers" ./lint/cmd/analyzers
go -C "$service_dir" build -mod=readonly -o "$temp_dir/normalize" ./scripts/lint_corpus_normalize.go

run_analyzers() {
  local binary="$1" pattern="$2" status
  shift 2
  printf 'Run %s analyzers on %s.\n' "$binary" "$pattern" >&2
  if (cd "$service_dir" && GOFLAGS="$flags" "$temp_dir/$binary-analyzers" -json "$@") > "$temp_dir/findings.json"; then
    status=0
  else
    status=$?
  fi
  if [[ $status != 0 && $status != 3 ]]; then
    printf 'The %s analyzers failed on %s (exit %s).\n' "$binary" "$pattern" "$status" >&2
    return "$status"
  fi
  if ! "$temp_dir/normalize" "$repo_dir" "$go_root" "$mod_cache" < "$temp_dir/findings.json"; then
    printf 'Could not read %s analyzer findings for %s.\n' "$binary" "$pattern" >&2
    return 1
  fi
}

for binary in base head; do
  # The pinned Prometheus dependency has tests that do not compile on this Go version.
  # Keep test variants for the standard library and this module.
  run_analyzers "$binary" 'std ./...' std ./... > "$temp_dir/$binary.raw"
  run_analyzers "$binary" all -test=false all >> "$temp_dir/$binary.raw"
  sort -u "$temp_dir/$binary.raw" > "$temp_dir/$binary.txt"
done

result='Findings are identical.'
if diff -u -L base -L head "$temp_dir/base.txt" "$temp_dir/head.txt" > "$temp_dir/findings.diff"; then
  :
else
  status=$?
  if [[ $status != 1 ]]; then
    exit "$status"
  fi
  result='Findings differ.'
fi
{
  printf 'Findings: base %d, head %d\n' "$(wc -l < "$temp_dir/base.txt")" "$(wc -l < "$temp_dir/head.txt")"
  printf 'Analyzer\tAdded\tRemoved\n'
  awk -F '\t' '
    NR <= 2 { next }
    /^\+/ { added[substr($1, 2)]++; names[substr($1, 2)] = 1 }
    /^-/ { removed[substr($1, 2)]++; names[substr($1, 2)] = 1 }
    END { for (name in names) printf "%s\t%d\t%d\n", name, added[name], removed[name] }
  ' "$temp_dir/findings.diff" | sort
  printf '%s\n' "$result"
} > "$temp_dir/summary.txt"

if [[ -n ${LINT_CORPUS_OUTPUT_DIR:-} ]]; then
  mkdir -p -- "$LINT_CORPUS_OUTPUT_DIR"
  cp -- "$temp_dir/findings.diff" "$temp_dir/summary.txt" "$LINT_CORPUS_OUTPUT_DIR/"
fi
cat "$temp_dir/findings.diff" "$temp_dir/summary.txt"
