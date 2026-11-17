package capture

import (
	"context"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
	"testing"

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
