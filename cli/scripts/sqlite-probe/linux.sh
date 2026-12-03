#!/bin/sh
set -eu

stop() {
  printf 'linux.sh: %s\n' "$1" >&2
  exit 2
}

[ "$#" -eq 2 ] || stop 'usage: linux.sh <store-parent> <out-dir>'
[ "$(uname -s)" = Linux ] || stop 'run this script on Linux'
[ "$(id -u)" -ne 0 ] || stop 'run this script as a non-root user'
for tool in go strace; do
  command -v "$tool" >/dev/null || stop "$tool is not on PATH"
done

script_dir=$(dirname -- "$0")
probe_dir=$(CDPATH='' cd -- "$script_dir" && pwd -P)
parent=$(CDPATH='' cd -- "$1" && pwd -P)
out=$(CDPATH='' cd -- "$2" && pwd -P)
contents=$(ls -A "$out")
[ -z "$contents" ] || stop 'use an empty output directory'
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
store=$(mktemp -d "$parent/sqlite-probe.XXXXXXXX")
probe=$work/probe
commits=20
(cd "$probe_dir" && CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$probe" .)
calls=$("$probe" trace-calls)

trace_case() {
  scenario=$1
  dir=$2
  prefix=$out/$journal-$scenario
  trace=$prefix.trace
  status=0
  strace -f -tt -T -yy -s 0 --quiet=attach,personality,exit --signal=none -e trace="$calls" -o "$trace" \
    "$probe" run -scenario "$scenario" -dir "$dir" -journal "$journal" -sync "$sync" -commits "$commits" \
    >"$prefix.run" || status=$?
  printf '%s %s exit=%s\n' "$journal" "$scenario" "$status"
  case "$scenario" in
    interrupt) [ "$status" -eq 137 ] || stop "$journal interrupt: expected exit 137" ;;
    *) [ "$status" -eq 0 ] || stop "$journal $scenario: expected exit 0" ;;
  esac
  "$probe" summarize -dir "$dir" <"$trace" >"$prefix.summary"
}

check_rows() {
  rows=$(sed -n 's/^rows=\([0-9][0-9]*\) point=verify$/\1/p' "$1")
  [ "$rows" = "$2" ] || stop "$1: expected $2 rows, got $rows"
}

for candidate in DELETE:EXTRA WAL:FULL; do
  journal=${candidate%:*}
  sync=${candidate#*:}
  killed=$store/$journal-interrupt
  trace_case commit "$store/$journal-commit"
  check_rows "$out/$journal-commit.run" "$((1 + 64 + commits))"
  trace_case interrupt "$killed"
  trace_case recover "$killed"
  check_rows "$out/$journal-recover.run" 2
  trace_case privacy "$store/$journal-privacy"
  awk '
    /^rows=/ {
      i++
      if ($1 != "rows=64" || $2 != "point=" points[i]) bad = 1
    }
    BEGIN { split("baseline after-restrict after-rewrite after-checkpoint", points, " ") }
    END { exit (bad || i != 4) }
  ' "$out/$journal-privacy.run" || stop "$journal privacy: expected 64 rows at each step"

  "$probe" run -scenario commit -dir "$store/$journal-untraced" -journal "$journal" -sync "$sync" \
    -commits "$commits" >"$out/$journal-untraced.run"
  check_rows "$out/$journal-untraced.run" "$((1 + 64 + commits))"
  printf '%s untraced exit=0\n' "$journal"
done
