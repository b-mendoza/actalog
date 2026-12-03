package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A sandbox profile makes the kernel deny one metadata read that the command cannot make fail through its input.
func runSandboxed(t *testing.T, denied string, args []string) (status int, stdout string, stderr string) {
	t.Helper()
	profile := fmt.Sprintf(`(version 1) (allow default) (deny file-read-metadata (literal %q))`, denied)
	return runChild(t, "/usr/bin/sandbox-exec", append([]string{"-p", profile, buildProbe(t)}, args...)...)
}

func TestRunMarkerDenied(t *testing.T) {
	dir := filepath.Join(privateParent(t), "store")
	status, out, diag := runSandboxed(t, "/dev/null", runArgs(dir))
	want := "probe: marker /dev/null/sqlite-probe-marker/setup/begin: operation not permitted\n"
	if status != 1 || diag != want {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag, out)
	}
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("store directory after a failed setup marker: %v", err)
	}
}

func TestRunSampleDenied(t *testing.T) {
	dir := filepath.Join(privateParent(t), "store")
	journal := filepath.Join(dir, databaseName+"-journal")
	status, out, diag := runSandboxed(t, journal, runArgs(dir, "journal_mode=DELETE"))
	want := "probe: lstat " + journal + ": operation not permitted\n"
	if status != 1 || diag != want {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag, out)
	}
	for _, field := range []string{"stat point=after-close ", "descriptors.baseline_end=", "transactions.completed=", "events.committed=", "rows.stored="} {
		if strings.Contains(out, field) {
			t.Fatalf("failed run printed %s", field)
		}
	}
}
