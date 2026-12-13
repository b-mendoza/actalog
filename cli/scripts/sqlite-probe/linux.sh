#!/bin/sh
set -eu

stop() {
  printf 'linux.sh: %s\n' "$1" >&2
  exit 2
}

[ "$#" -eq 2 ] || stop 'usage: linux.sh <store-parent> <out-dir>'
[ "$(uname -s)" = Linux ] || stop 'run this script on Linux'
[ "$(id -u)" -ne 0 ] || stop 'run this script as a non-root user'
for tool in go strace; do command -v "$tool" >/dev/null || stop "$tool is not on PATH"; done

script_dir=$(dirname -- "$0")
probe_dir=$(CDPATH='' cd -- "$script_dir" && pwd -P)
parent=$(CDPATH='' cd -- "$1" && pwd -P)
out=$(CDPATH='' cd -- "$2" && pwd -P)
contents=$(ls -A "$out")
[ -z "$contents" ] || stop 'use an empty output directory'
tmp=$out/.summary.tmp
work=$(mktemp -d)
trap 'rm -rf -- "$work"; rm -f -- "$tmp"' EXIT
store=$(mktemp -d "$parent/sqlite-probe.XXXXXXXX")
probe=$work/probe
commits=20
(cd "$probe_dir" && CGO_ENABLED=0 GOWORK=off go build -buildvcs=false -o "$probe" .)

trace_case() {
  scenario=$1
  dir=$2
  shift 2
  prefix=$out/$journal-$scenario
  status=0
  strace -f -yy -s 0 --quiet=attach,personality,exit --signal=none \
    -e 'trace=faccessat,fsync,fdatasync,msync,sync_file_range,syncfs,sync,openat,close,mkdirat,unlinkat,pwrite64,ftruncate,write,writev,pwritev,pwritev2,fallocate,renameat,renameat2,linkat,fchmod,fchmodat,fchown,fchownat,dup,dup3,close_range,openat2,?dup2,?access,?open,?creat,?truncate,?unlink,?mkdir,?rename,?link,?chmod,?chown' \
    -o "$prefix.trace" \
    "$probe" "$scenario" "$journal" "$@" "$dir" >"$prefix.run" || status=$?
  printf '%s %s exit=%s\n' "$journal" "$scenario" "$status"
  want_status=0
  final='op=close event_transactions=0 file_syncs=[0-9]+ dir_syncs=[0-9]+'
  case "$scenario" in
    commit) want_tx=$((commits + 2)) ;;
    recover) want_tx=0 ;;
    privacy) want_tx=2 ;;
    interrupt)
      want_status=137
      want_tx=2
      final='op=pending-batch event_transactions=0 file_syncs=[0-9]+ dir_syncs=[0-9]+ interrupted'
      ;;
  esac
  [ "$status" -eq "$want_status" ] || stop "$journal $scenario: expected exit $want_status"
  [ "$scenario" != interrupt ] || grep -qx 'pending=64' "$prefix.run" || stop "$journal interrupt: missing pending=64"
  "$probe" summarize "$dir" <"$prefix.trace" >"$tmp" || stop "$journal $scenario: summarize failed"
  head -n 1 "$tmp" | grep -Exq "event_transactions=$want_tx peak_bytes=([0-9]+|unknown) peak_descriptors=[0-9]+" || stop "$journal $scenario: invalid summary header"
  tail -n 1 "$tmp" | grep -Exq "$final" || stop "$journal $scenario: invalid final operation"
  mv "$tmp" "$prefix.summary"
}

for journal in DELETE WAL; do
  killed=$store/$journal-interrupt
  trace_case commit "$store/$journal-commit" "$commits"
  trace_case interrupt "$killed"
  trace_case recover "$killed"
  trace_case privacy "$store/$journal-privacy"
  status=0
  "$probe" commit "$journal" "$commits" "$store/$journal-untraced" >"$out/$journal-untraced.run" || status=$?
  printf '%s untraced exit=%s\n' "$journal" "$status"
  [ "$status" -eq 0 ] || stop "$journal untraced: expected exit 0"
done
