#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || ( $1 != grouped && $1 != file-isolated ) ]]; then
  printf 'Usage: %s {grouped|file-isolated} (run from frontend/)\n' "$0" >&2
  exit 2
fi

BUN=${BUN:-bun}
script_dir=$(dirname -- "${BASH_SOURCE[0]}")
# Resolve the preload's imports from frontend/node_modules without exposing it to lint.
mkdir -p node_modules/.cache
scratch=$(mktemp -d "$PWD/node_modules/.cache/bun-test-trial.XXXXXX")
trap 'rm -r -- "$scratch"' EXIT
cp -- "$script_dir/preload.ts" "$scratch/preload.ts"

# Match the project includes and default excludes in vitest.config.ts.
shopt -s globstar dotglob nullglob
tooling=() server=() client=()
for file in ./eslint-config/**/*.test.ts ./eslint-plugin-actalog/*.test.ts ./src/**/*.test.{ts,tsx}; do
  case "$file" in
    */node_modules/*|*/.git/*) continue ;;
    ./src/*.server.test.ts) server+=("$file") ;;
    ./src/*) client+=("$file") ;;
    *) tooling+=("$file") ;;
  esac
done

common=(--globals=vitest --tsconfig-override=tsconfig.app.json "--preload=$scratch/preload.ts")
client_setup=(--environment=happy-dom --preload=./src/tests/setup-test-environment.ts)
export CI=1 NO_COLOR=1 FORCE_COLOR=0

run_tests() {
  local expected_files=$1 passed files tests log=$scratch/bun.log
  shift
  "$BUN" test "${common[@]}" "$@" 2>&1 | tee "$log"

  passed=$(sed -nE 's/^[[:blank:]]*([0-9]+) pass$/\1/p' "$log")
  tests=$(sed -nE 's/^Ran ([0-9]+) tests? across [0-9]+ files?\..*/\1/p' "$log")
  files=$(sed -nE 's/^Ran [0-9]+ tests? across ([0-9]+) files?\..*/\1/p' "$log")
  if [[ ! $passed =~ ^[0-9]+$ || $passed != "$tests" || $files != "$expected_files" ]]; then
    printf 'Expected all tests to pass in %s file(s). Bun reported %s passed, %s tests, %s files.\n' \
      "$expected_files" "${passed:-missing}" "${tests:-missing}" "${files:-missing}" >&2
    exit 1
  fi
  project_files=$((project_files + files))
  project_tests=$((project_tests + passed))
}

assert_totals() {
  local project=$1 expected_files=$2 expected_tests=$3
  printf '%s: %s files, %s tests\n' "$project" "$project_files" "$project_tests"
  if [[ $project_files != "$expected_files" || $project_tests != "$expected_tests" ]]; then
    printf 'Expected %s: %s files, %s tests\n' "$project" "$expected_files" "$expected_tests" >&2
    exit 1
  fi
  total_files=$((total_files + project_files))
  total_tests=$((total_tests + project_tests))
  project_files=0 project_tests=0
}

# An empty file list would make Bun discover tests outside the project.
if [[ ${#tooling[@]} == 0 || ${#server[@]} == 0 || ${#client[@]} == 0 ]]; then
  printf 'Each project must select at least one test file.\n' >&2
  exit 1
fi

project_files=0 project_tests=0 total_files=0 total_tests=0
run_tests "${#tooling[@]}" --isolate "${tooling[@]}"
assert_totals tooling 4 136
run_tests "${#server[@]}" --isolate "${server[@]}"
assert_totals server 8 52

# Full isolation breaks a client test. Use module isolation or a new process.
if [[ $1 == grouped ]]; then
  run_tests "${#client[@]}" --isolate=modules "${client_setup[@]}" "${client[@]}"
else
  for file in "${client[@]}"; do
    run_tests 1 "${client_setup[@]}" "$file"
  done
fi
assert_totals client 11 30
printf 'Total: %s files, %s tests\n' "$total_files" "$total_tests"
