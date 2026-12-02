package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// No command input makes the marker call or the Lstat call of a sample fail with another error than the expected one.
// A sandbox profile makes the kernel deny one metadata read, so the real call returns that denial to the probe.
const (
	sandboxExec         = "/usr/bin/sandbox-exec"
	denyMetadataProfile = `(version 1) (allow default) (deny file-read-metadata (literal "%s"))`
	sandboxStoreEnv     = "SQLITE_PROBE_TEST_SANDBOX_STORE"
)

var afterSampleFailure = []string{"stat point=after-close ", "descriptors.baseline_end=", "transactions.completed=", "events.committed=", "rows.stored="}

// runSandboxed starts this test binary again under the profile. The child runs the same test with the store path.
func runSandboxed(t *testing.T, denied string, dir string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(t.Context(), childDeadline)
	defer cancel()
	//nolint:gosec // The arguments name this test binary and a path below the temporary directory of the test. No shell reads them.
	child := exec.CommandContext(ctx, sandboxExec, "-p", fmt.Sprintf(denyMetadataProfile, denied), os.Args[0], "-test.v", "-test.run=^"+t.Name()+"$")
	child.WaitDelay = childWaitDelay
	child.Env = append(os.Environ(), sandboxStoreEnv+"="+dir)
	output, err := child.CombinedOutput()
	if err != nil || !bytes.Contains(output, []byte("--- PASS: "+t.Name())) {
		t.Fatalf("child: %v, output:\n%s", err, output)
	}
}

func TestRunMarkerDenied(t *testing.T) {
	dir, sandboxed := os.LookupEnv(sandboxStoreEnv)
	if !sandboxed {
		runSandboxed(t, "/dev/null", filepath.Join(privateParent(t), "store"))
		return
	}
	var out, diag bytes.Buffer
	status := command(runArgs(dir), strings.NewReader(""), &out, &diag)
	want := "probe: marker /dev/null/sqlite-probe-marker/setup/begin: operation not permitted\n"
	if status != 1 || diag.String() != want {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
	if _, err := os.Lstat(dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("store directory after a failed setup marker: %v", err)
	}
}

func TestRunSampleDenied(t *testing.T) {
	dir, sandboxed := os.LookupEnv(sandboxStoreEnv)
	if !sandboxed {
		dir = filepath.Join(privateParent(t), "store")
		runSandboxed(t, filepath.Join(dir, databaseName+"-journal"), dir)
		return
	}
	args := runArgs(dir)
	args[len(args)-1] = "journal_mode=DELETE"
	var out, diag bytes.Buffer
	status := command(args, strings.NewReader(""), &out, &diag)
	want := "probe: lstat " + filepath.Join(dir, databaseName+"-journal") + ": operation not permitted\n"
	if status != 1 || diag.String() != want {
		t.Fatalf("status=%d diagnostic=%q report=%s", status, diag.String(), &out)
	}
	for _, field := range afterSampleFailure {
		if strings.Contains(out.String(), field) {
			t.Fatalf("failed run printed %s", field)
		}
	}
}
