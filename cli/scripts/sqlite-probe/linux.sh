#!/bin/sh
# Traces the SQLite probe on Linux. Run it from the repository root as a non-root user:
#   sh cli/scripts/sqlite-probe/linux.sh commits
# The database goes to /probe-store. Raw output goes to .handoffs/ACT-299/task-1/<run-id>/.
set -eu

usage() {
  echo "usage: sh cli/scripts/sqlite-probe/linux.sh commits" >&2
  exit 2
}

stop() {
  echo "linux.sh: $1" >&2
  exit 2
}

[ "$#" -eq 1 ] || usage
[ "$1" = commits ] || usage

probe_dir=cli/scripts/sqlite-probe
store=/probe-store
body_bytes=200
batch_events=8
threshold_commits=1100
max_total_bytes=8388608

[ "$(uname -s)" = Linux ] || stop "run this script on Linux"
[ -f "$probe_dir/go.mod" ] || stop "run this script from the repository root"
[ "$(id -u)" -ne 0 ] || stop "run this script as a non-root user"
for tool in go strace sha256sum; do
  command -v "$tool" > /dev/null || stop "$tool is not on PATH"
done
[ -d "$store" ] || stop "$store is not a directory"
[ -w "$store" ] || stop "$store is not writable for this user"

links=$(find "$probe_dir" -type l)
[ -z "$links" ] || stop "symbolic link in $probe_dir"

run_id=$(date -u +%Y%m%dT%H%M%SZ)
parent=.handoffs/ACT-299/task-1
out=$parent/$run_id
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$parent"
mkdir "$out"
mkdir -m 0700 "$store/$run_id"

# Build before tracing. GOWORK=off keeps a workspace file out of the module selection.
(cd "$probe_dir" && CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$work/probe" .)

calls=$("$work/probe" trace-calls)

# A failed metadata command must stop the run before the first case.
kernel=$(uname -srm)
strace_output=$(strace -V)
IFS= read -r strace_version <<EOF
$strace_output
EOF
identity=$(id)
creation_mask=$(umask)
find "$probe_dir" -type f ! -path "$probe_dir/README.md" -exec sha256sum {} + > "$work/hashes"
LC_ALL=C sort "$work/hashes" > "$out/source.sha256"
digest_line=$(sha256sum < "$out/source.sha256")
source_sha256=${digest_line%% *}
{
  echo "run_id=$run_id"
  echo "kernel=$kernel"
  echo "strace=$strace_version"
  echo "id=$identity"
  echo "umask=$creation_mask"
  echo "strace_calls=$calls"
  echo "source_sha256=$source_sha256"
} > "$out/environment.txt"

# One filesystem line covers the run, because each case uses the same store.
df -P "$store" > "$work/df"
mount_point=$(awk 'NR == 2 { print $6 }' "$work/df")
awk -v m="$mount_point" '$2 == m' /proc/mounts > "$out/mount.txt"
[ -s "$out/mount.txt" ] || stop "no /proc/mounts line for $store"

failed=0

run_case() {
  name=$1
  journal_mode=$2
  synchronous=$3
  commits=$4
  events=$5
  dir=$store/$run_id/$name

  probe_exit=0
  strace -f -y -s 0 -a 0 --quiet=attach,personality,exit --signal=none -e trace="$calls" -o "$out/$name.strace" \
    "$work/probe" run -dir "$dir" \
    -pragma "journal_mode=$journal_mode" -pragma "synchronous=$synchronous" \
    -commits "$commits" -events "$events" \
    -body-bytes "$body_bytes" -max-total-bytes "$max_total_bytes" \
    > "$out/$name.report.txt" || probe_exit=$?

  summarize_exit=0
  "$work/probe" summarize < "$out/$name.strace" > "$out/$name.summary.txt" || summarize_exit=$?

  pairs=$(sed -n 's/^markers\.commit_pairs=//p' "$out/$name.summary.txt")
  transactions=$(sed -n 's/^transactions\.completed=//p' "$out/$name.report.txt")
  committed=$(sed -n 's/^events\.committed=//p' "$out/$name.report.txt")
  rows=$(sed -n 's/^rows\.stored=//p' "$out/$name.report.txt")

  # Check 1: each transaction of the case has its marker pair in the trace.
  markers=FAIL
  if [ "$pairs" = "$commits" ] && [ "$transactions" = "$commits" ]; then
    markers=PASS
  fi

  # Check 2: the stored rows equal the committed events.
  stored=FAIL
  if [ -n "$rows" ] && [ "$rows" = "$committed" ]; then
    stored=PASS
  fi

  if [ "$markers" = FAIL ] || [ "$stored" = FAIL ]; then
    failed=1
  fi

  # A tool that fails in a case fails the run, even when its output is complete.
  if [ "$probe_exit" -ne 0 ] || [ "$summarize_exit" -ne 0 ]; then
    failed=1
  fi

  echo "$name probe_exit=$probe_exit summarize_exit=$summarize_exit marker_pairs=$markers($pairs/$transactions/$commits) rows=$stored($rows/$committed)" | tee -a "$out/checks.txt"
}

run_case delete-extra-single DELETE EXTRA 1 1
run_case delete-extra-batch DELETE EXTRA 1 "$batch_events"
run_case delete-extra-threshold DELETE EXTRA "$threshold_commits" 1
run_case wal-full-single WAL FULL 1 1
run_case wal-full-batch WAL FULL 1 "$batch_events"
run_case wal-full-threshold WAL FULL "$threshold_commits" 1

(cd "$out" && sha256sum ./*.strace ./*.report.txt ./*.summary.txt > sha256.txt)
echo "output: $out"
exit "$failed"
