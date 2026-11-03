#!/usr/bin/env bash
set -euo pipefail

service_dir="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
demo_dir="$(mktemp -d)"
trap 'rm -rf -- "$demo_dir"' EXIT

echo '=== Build the local recovery CLI ==='
go -C "$service_dir" build -o "$demo_dir/bedrock" .
mkdir "$demo_dir/repo"
cd "$demo_dir/repo"
git init -q -b main
git config user.name 'Demo'
git config user.email 'demo@example.invalid'
printf 'first version\n' > notes.txt
git add notes.txt
git commit -qm 'First commit'
printf 'second file\n' > second.txt
git add second.txt
git commit -qm 'Second commit'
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

echo '=== Save HEAD, staged work, unstaged work, and untracked work ==='
snapshot_json="$("$demo_dir/bedrock" snapshot)"
printf '%s\n' "$snapshot_json"
snapshot_id="$(printf '%s\n' "$snapshot_json" | sed -n 's/.*"snapshot_id":"\([a-f0-9]*\)".*/\1/p')"
test -n "$snapshot_id"
git status --short

echo '=== Break the repository ==='
rm notes.txt second.txt draft.txt
git reset --hard HEAD~1
printf 'unwanted file\n' > junk.txt
git status --short
printf 'HEAD: '
git log -1 --format='%h %s'

echo '=== Roll back the snapshot ==='
"$demo_dir/bedrock" rollback "$snapshot_id"
git status --short
printf 'HEAD: '
git log -1 --format='%h %s'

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
test ! -e junk.txt
echo 'PASS: HEAD, branch, index, work-tree files, and untracked files match.'
