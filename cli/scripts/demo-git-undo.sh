#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d /tmp/actalog-git-demo.XXXXXX)"
trap 'rm -rf -- "$demo_dir"' EXIT

echo '=== Build the local recovery CLI ==='
go -C "$service_dir" build -o "$demo_dir/actalog" .
export ACTALOG_DATA_DIR="$demo_dir/data"
unset GIT_DIR GIT_WORK_TREE GIT_COMMON_DIR GIT_INDEX_FILE \
  GIT_OBJECT_DIRECTORY GIT_ALTERNATE_OBJECT_DIRECTORIES GIT_NAMESPACE \
  GIT_CEILING_DIRECTORIES GIT_DISCOVERY_ACROSS_FILESYSTEM GIT_PREFIX \
  GIT_INTERNAL_SUPER_PREFIX LC_ALL
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 LC_ALL=C
mkdir "$demo_dir/repo"
cd "$demo_dir/repo"
git init -q -b main
git config user.name 'Demo'
git config user.email 'demo@example.invalid'
printf 'first version\n' > notes.txt
printf 'second file\n' > second.txt
git add notes.txt second.txt
git commit -qm 'Base commit'
printf 'staged version\n' > notes.txt
git add notes.txt
printf 'unstaged version\n' > notes.txt
printf 'untracked work\n' > draft.txt

git rev-parse HEAD > "$demo_dir/head.before"
git symbolic-ref HEAD > "$demo_dir/branch.before"
git diff --cached --binary > "$demo_dir/index.before"
cp notes.txt "$demo_dir/notes.before"
cp draft.txt "$demo_dir/draft.before"
cp second.txt "$demo_dir/second.before"
git status --porcelain=v1 > "$demo_dir/status.before"
git stash list > "$demo_dir/stash.before"

echo '=== Save staged, unstaged, and untracked work with a native stash ==='
snapshot_json="$("$demo_dir/actalog" snapshot)"
printf '%s\n' "$snapshot_json"
snapshot_id="$(printf '%s\n' "$snapshot_json" | sed -n 's/.*"snapshot_id":"\([a-f0-9-]*\)".*/\1/p')"
test -n "$snapshot_id"
test -f "$ACTALOG_DATA_DIR/git/snapshots/$snapshot_id.bundle"
test "$(find "$ACTALOG_DATA_DIR/git/snapshots" -type f | wc -l | tr -d ' ')" = 1
git stash list > "$demo_dir/stash.after"
diff -u "$demo_dir/stash.before" "$demo_dir/stash.after"
test ! -s "$demo_dir/stash.after"
git status --short

echo '=== Discard the saved changes in this temporary repository ==='
git reset --hard
git clean -fd
git status --short

echo '=== Apply the snapshot without moving HEAD ==='
"$demo_dir/actalog" rollback "$snapshot_id"
git status --short

echo '=== Verify the restored state ==='
git rev-parse HEAD > "$demo_dir/head.after"
git symbolic-ref HEAD > "$demo_dir/branch.after"
git diff --cached --binary > "$demo_dir/index.after"
git status --porcelain=v1 > "$demo_dir/status.after"
diff -u "$demo_dir/head.before" "$demo_dir/head.after"
diff -u "$demo_dir/branch.before" "$demo_dir/branch.after"
diff -u "$demo_dir/index.before" "$demo_dir/index.after"
diff -u "$demo_dir/status.before" "$demo_dir/status.after"
cmp "$demo_dir/notes.before" notes.txt
cmp "$demo_dir/draft.before" draft.txt
cmp "$demo_dir/second.before" second.txt
echo 'PASS: HEAD and branch did not move. Staged, unstaged, and untracked bytes match.'
echo 'PASS: The durable bundle exists. The user stash list did not change.'
