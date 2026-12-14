#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d /tmp/actalog-git-demo.XXXXXX)"
trap 'rm -rf -- "$demo_dir"' EXIT

go -C "$service_dir" build -o "$demo_dir/actalog" .
export ACTALOG_DATA_DIR="$demo_dir/data"
unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE \
  GIT_CEILING_DIRECTORIES GIT_DISCOVERY_ACROSS_FILESYSTEM GIT_PREFIX \
  GIT_INTERNAL_SUPER_PREFIX
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 LC_ALL=C
mkdir "$demo_dir/repo"
cd "$demo_dir/repo"
git init -q -b main
printf 'first version\n' > notes.txt
git add notes.txt
git -c user.name=Demo -c user.email=demo@example.invalid commit -qm 'Base commit'
printf 'staged version\n' > notes.txt
git add notes.txt
printf 'unstaged version\n' > notes.txt
printf 'untracked work\n' > draft.txt

record_state() {
  git status --short --branch | tee "$1"
  {
    git diff --cached --binary
    printf '%s\n' 'notes.txt:'
    cat notes.txt
    printf '\ndraft.txt:\n'
    cat draft.txt
  } >> "$1"
}

echo '=== Save staged, unstaged, and untracked work ==='
record_state "$demo_dir/before"
"$demo_dir/actalog" snapshot | tee "$demo_dir/snapshot.json"
snapshot_id="$(sed -n 's/.*"snapshot_id":"\([a-f0-9-]*\)".*/\1/p' "$demo_dir/snapshot.json")"
test -n "$snapshot_id"

echo '=== Discard the saved changes in this temporary repository ==='
git reset --hard
git clean -fd

echo '=== Restore the saved work ==='
"$demo_dir/actalog" rollback "$snapshot_id"
record_state "$demo_dir/after"
diff -u "$demo_dir/before" "$demo_dir/after"
echo 'PASS: Rollback restored the branch and the staged, unstaged and untracked work.'
