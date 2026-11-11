//go:build isolatedroot

package capture

import (
	"context"
	"os"
	"os/exec"
	"syscall"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDifferentUIDProcess(t *testing.T) {
	if len(os.Args) < 3 || os.Args[len(os.Args)-2] != "--different-uid" {
		return
	}
	require.Equal(t, 65532, os.Getuid())
	result := (Client{Directory: os.Args[len(os.Args)-1]}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.Equal(t, GapUnavailable, result.Gap.Reason)
	require.Equal(t, RemedySetup, result.Gap.Remedy)
}

// The isolatedroot build tag selects this file. The test must run as root in an
// isolated Linux container, where root creates a real second UID. The observed
// denial is private-path access, not a peer-UID claim.
func TestLiveDifferentUIDPrivatePathDenial(t *testing.T) {
	require.Equal(t, 0, os.Getuid(), "run this test as root in an isolated Linux container; it switches credentials to UID 65532")
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	owner := startInProcessOwner(t, dir, RuntimeOptions{})
	//nolint:gosec // Only the test binary executes; credentials switch to the explicit test UID.
	command := exec.Command(os.Args[0], "-test.run=^TestDifferentUIDProcess$", "--", "--different-uid", dir)
	command.SysProcAttr = &syscall.SysProcAttr{Credential: &syscall.Credential{Uid: 65532, Gid: 65532}}
	output, err := command.CombinedOutput()
	require.NoError(t, err, "%s", output)
	owner.stop(t)
}
