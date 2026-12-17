package capture

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// TestCaptureOwnerProcess is only an entry wrapper. It executes the production
// inherited-descriptor validation, recovery, transport, owner, and shutdown.
func TestCaptureOwnerProcess(t *testing.T) {
	if len(os.Args) < 3 {
		return
	}
	options := RuntimeOptions{FakeFeedback: true}
	switch os.Args[len(os.Args)-2] {
	case "--capture-test-owner":
	case "--capture-test-patient-owner":
		options.waits = patientWait
	default:
		return
	}
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer cancel()
	owner := os.NewFile(3, "owner")
	fence := os.NewFile(4, "transition")
	require.NoError(t, RunOwner(ctx, InheritedOwner{Directory: os.Args[len(os.Args)-1], Owner: owner, Fence: fence}, options))
}

func TestDisabledHookProcess(t *testing.T) {
	if len(os.Args) < 3 || os.Args[len(os.Args)-2] != "--disabled-hook" {
		return
	}
	client := Client{Directory: os.Args[len(os.Args)-1], command: func() *exec.Cmd {
		t.Error("disabled hook attempted spawn")
		return exec.Command("/unavailable-capture-owner")
	}}
	start := storeEvent(EventTaskStart, "native", "main")
	bootstrap := storeEvent(EventBootstrap, "", "main")
	bootstrap.Session.Key = nil
	bootstrap.Session.NativeID = nil
	bootstrap.Bootstrap = &Bootstrap{CooperativeName: "disabled"}
	action := boundAction(start, &IssuedResult{TaskID: new(TaskID("task")), BindingID: new(BindingID("binding"))})
	events := []Event{bootstrap, start, action}
	for i := range events {
		require.Equal(t, GapDisabled, client.Submit(context.Background(), events[i]).Gap.Reason)
	}
}

func assertFreshDisabledHook(t *testing.T, dir string) {
	t.Helper()
	//nolint:gosec // The helper is this test binary and the directory is a private fixture.
	command := exec.Command(os.Args[0], "-test.run=^TestDisabledHookProcess$", "--", "--disabled-hook", dir)
	output, err := command.CombinedOutput()
	require.NoError(t, err, "%s", output)
}

// G4.1/G4.2/G4.4/G5.3/G5.8: the actual child inherits one continuous claim.
func TestLazyProcessBootstrapTaskAndAction(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	exited := make(chan error, 1)
	client := Client{Directory: dir, waits: patientWait, command: func() *exec.Cmd {
		//nolint:gosec // The test invokes only its own executable with fixture-owned arguments.
		return exec.Command(os.Args[0], "-test.run=^TestCaptureOwnerProcess$", "--", "--capture-test-patient-owner", dir)
	}, launchExit: func(err error) { exited <- err }}
	bootstrap := storeEvent(EventBootstrap, "", "main")
	bootstrap.Session.Key = nil
	bootstrap.Session.NativeID = nil
	bootstrap.Bootstrap = &Bootstrap{CooperativeName: "process-agent"}
	result := client.Submit(context.Background(), bootstrap)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	key := result.Durable.Issued.SessionKey
	start := storeEvent(EventTaskStart, "", "main")
	start.Session.Key = key
	start.Session.NativeID = nil
	task := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeRecorded, task.Outcome)
	action := boundAction(start, task.Durable.Issued)
	action.Session.NativeID = nil
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), action).Outcome)
	retry := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeExisting, retry.Outcome)
	require.Equal(t, task.Durable.Issued, retry.Durable.Issued)
	off := storeEvent(EventCaptureOff, "", "main")
	off.Session.Key = key
	off.Session.NativeID = nil
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), off).Outcome)
	waitForExit(t, exited)
}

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
		t.Run(stage, func(t *testing.T) {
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
		})
	}
}

func waitOrphanExit(t *testing.T, pid int) {
	t.Helper()
	deadline := time.NewTimer(patientWait)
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
