package capture

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// This helper is a real caller process. Killing it tests OS descriptor release,
// rather than invoking a mock unlock. Its child executes RunOwner unchanged.
func TestCaptureParentProcess(t *testing.T) {
	if len(os.Args) < 4 || os.Args[len(os.Args)-3] != "--capture-test-parent" {
		return
	}
	dir, stage := os.Args[len(os.Args)-2], os.Args[len(os.Args)-1]
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	if stage == "before" {
		_, err = fmt.Fprintln(os.Stdout, "claimed")
		require.NoError(t, err)
		_, err = io.Copy(io.Discard, os.Stdin)
		require.NoError(t, err)
		require.NoError(t, claim.close())
		return
	}
	//nolint:gosec // This fixture executes only its own test binary and private directory.
	child := exec.Command(os.Args[0], "-test.run=^TestCaptureOwnerProcess$", "--", "--capture-test-patient-owner", dir)
	child.ExtraFiles = []*os.File{claim.owner, claim.fence}
	child.Env = append(os.Environ(), "GORACE=atexit_sleep_ms=0")
	require.NoError(t, child.Start())
	if stage == "closed" {
		require.NoError(t, claim.close())
	}
	_, err = fmt.Fprintf(os.Stdout, "spawned %d\n", child.Process.Pid)
	require.NoError(t, err)
	_, err = io.Copy(io.Discard, os.Stdin)
	require.NoError(t, err)
	if stage != "closed" {
		require.NoError(t, claim.close())
	}
	require.NoError(t, child.Wait())
}

func TestOwnerSurvivesParentDeathAcrossHandoff(t *testing.T) {
	for _, stage := range []string{"before", "inherited", "closed"} {
		t.Run(stage, func(t *testing.T) { testParentDeath(t, stage) })
	}
}

func testParentDeath(t *testing.T, stage string) {
	t.Helper()
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	//nolint:gosec // Only this test executable receives private fixture arguments.
	parent := exec.Command(os.Args[0], "-test.run=^TestCaptureParentProcess$", "--", "--capture-test-parent", dir, stage)
	input, err := parent.StdinPipe()
	require.NoError(t, err)
	output, err := parent.StdoutPipe()
	require.NoError(t, err)
	require.NoError(t, parent.Start())
	line, err := bufio.NewReader(output).ReadString('\n')
	require.NoError(t, err)
	claim, err := claimLaunch(dir)
	require.Error(t, err)
	require.Nil(t, claim)
	require.NoError(t, parent.Process.Kill())
	require.Error(t, parent.Wait())
	runtime.KeepAlive(input) // Cmd.Wait closes its pipe; keep it open until the kill.
	if stage == "before" {
		claim, err = claimLaunch(dir)
		require.NoError(t, err)
		require.NoError(t, claim.close())
		return
	}
	fields := strings.Fields(line)
	require.Len(t, fields, 2)
	pid, err := strconv.Atoi(fields[1])
	require.NoError(t, err)
	client := Client{Directory: dir, waits: patientWait}
	start := storeEvent(EventTaskStart, "native", "main")
	result := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	claim, err = claimLaunch(dir)
	require.Error(t, err)
	require.Nil(t, claim)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventCaptureOff, "native", "main")).Outcome)
	waitOrphanExit(t, pid)
}

func waitOrphanExit(t *testing.T, pid int) {
	t.Helper()
	deadline := time.NewTimer(5 * time.Second)
	defer deadline.Stop()
	poll := time.NewTicker(time.Millisecond)
	defer poll.Stop()
	for {
		if errors.Is(syscall.Kill(pid, 0), syscall.ESRCH) {
			return
		}
		select {
		case <-poll.C:
		case <-deadline.C:
			t.Fatal("orphan owner did not exit and get reaped")
		}
	}
}
