package capture

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func runtimeDirectory(t *testing.T) string {
	t.Helper()
	// Darwin's /var is a system symlink. Use its canonical target, not a
	// symlink exemption in the production path validator.
	//nolint:usetesting // Darwin's sockaddr_un cannot fit testing.T.TempDir's long test-name path.
	parent, err := os.MkdirTemp("", "a6-")
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, os.RemoveAll(parent)) })
	canonical, err := filepath.EvalSymlinks(parent)
	require.NoError(t, err)
	return filepath.Join(canonical, "capture")
}

// G15.1/G15.3/G15.4: missing and unsafe state never grants launch permission.
func TestHookRequiresExplicitSetup(t *testing.T) {
	dir := runtimeDirectory(t)
	client := Client{Directory: dir}
	e := storeEvent(EventTaskStart, "native", "main")
	got := client.Submit(context.Background(), e)
	require.Equal(t, GapUnavailable, got.Gap.Reason)
	_, err := os.Stat(dir)
	require.True(t, os.IsNotExist(err))
	require.NoError(t, Setup(dir, false))
	got = client.Submit(context.Background(), e)
	require.Equal(t, GapDisabled, got.Gap.Reason)
	//nolint:gosec // Deliberately unsafe control mode exercises fail-closed validation.
	require.NoError(t, os.Chmod(filepath.Join(dir, controlName), 0o644))
	got = client.Submit(context.Background(), e)
	require.Equal(t, GapUnavailable, got.Gap.Reason)
}

func TestExplicitRepairPreservesOffAndStableLocks(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, false))
	before, err := os.Stat(filepath.Join(dir, fenceName))
	require.NoError(t, err)
	require.NoError(t, Repair(dir))
	require.Equal(t, GapDisabled, (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Gap.Reason)
	require.NoError(t, os.Remove(filepath.Join(dir, controlName)))
	require.NoError(t, os.WriteFile(filepath.Join(dir, "control.next"), []byte("partial"), 0o600))
	require.NoError(t, Repair(dir))
	after, err := os.Stat(filepath.Join(dir, fenceName))
	require.NoError(t, err)
	require.True(t, os.SameFile(before, after))
	require.Equal(t, GapDisabled, (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Gap.Reason)
}

func TestRepairRemovesInterruptedPublicationWithoutEnabling(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, false))
	require.NoError(t, os.WriteFile(filepath.Join(dir, "control.next"), []byte("partial"), 0o600))
	require.NoError(t, Repair(dir))
	require.Equal(t, GapDisabled, (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Gap.Reason)
	require.NoError(t, Enable(dir))
}

// G4.1/G4.2/G12.1: real sockets expose recovered storage, never mere launch.
func TestRelayColdTaskAndImmediateAction(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	runtime := startInProcessOwner(t, dir, RuntimeOptions{})
	client := Client{Directory: dir}
	start := storeEvent(EventTaskStart, "native", "main")
	result := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	action := boundAction(start, result.Durable.Issued)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), action).Outcome)
	info, err := os.Lstat(filepath.Join(dir, socketName))
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	require.NotZero(t, info.Mode()&os.ModeSocket)
	runtime.stop(t)
}

// Patient waits only bound stuck behavior tests. Deadline tests keep zero options.
const patientWait = 30 * time.Second

func waitForSignal(t *testing.T, signal <-chan struct{}) {
	t.Helper()
	require.NoError(t, receiveSignal(signal))
}

func waitForValue[T EventID | SubmitResult | FeedbackResult | LifecycleResult](t *testing.T, values <-chan T) T {
	t.Helper()
	select {
	case value := <-values:
		return value
	case <-time.After(patientWait):
		t.Fatal("test value did not arrive")
		var zero T
		return zero
	}
}

// Hooks run outside the test goroutine and must return a timeout, not call FailNow.
func receiveSignal(signal <-chan struct{}) error {
	select {
	case <-signal:
		return nil
	case <-time.After(patientWait):
		return errors.New("test signal did not arrive")
	}
}

func TestZeroWaitOverrideUsesProfile(t *testing.T) {
	for _, profile := range []time.Duration{CallerWait, ControlReadinessWait, FeedbackWait, RecoveryWait, ShutdownWait} {
		require.Equal(t, profile, profileWait((RuntimeOptions{}).waits, profile))
		require.Equal(t, profile, profileWait((Client{}).waits, profile))
	}
	start := testTime()
	budget := newCallBudget(start, time.Time{}, (Client{}).waits)
	require.Equal(t, start.Add(CallerWait), budget.Deadline())
	require.Equal(t, start.Add(ControlReadinessWait), budget.ReadinessDeadline(start, storeEvent(EventTaskStart, "native", "main")))
	require.Equal(t, start.Add(FeedbackWait), budget.FeedbackDeadline(start))
	short := newCallBudget(start, start.Add(time.Millisecond), 0)
	require.Equal(t, start.Add(time.Millisecond), short.Deadline())
	require.Equal(t, short.Deadline(), short.FeedbackDeadline(start))
}

type runningOwner struct {
	cancel context.CancelFunc
	done   <-chan error
}

func startInProcessOwner(t *testing.T, dir string, options RuntimeOptions) runningOwner {
	t.Helper()
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	ctx, cancel := context.WithCancel(context.Background())
	t.Cleanup(cancel)
	done := make(chan error, 1)
	ready := make(chan struct{})
	options.ready = func() { close(ready) }
	require.NoError(t, claim.directory.Close())
	go func() {
		done <- RunOwner(ctx, InheritedOwner{Directory: dir, Owner: claim.owner, Fence: claim.fence}, options)
		close(done)
	}()
	select {
	case <-ready:
	case err := <-done:
		t.Fatalf("owner exited: %v", err)
	case <-time.After(patientWait):
		t.Fatal("owner did not become ready")
	}
	result := runningOwner{cancel: cancel, done: done}
	t.Cleanup(func() { result.stop(t) })
	return result
}

func (r runningOwner) stop(t *testing.T) {
	t.Helper()
	r.cancel()
	select {
	case err := <-r.done:
		require.NoError(t, err)
	case <-time.After(patientWait):
		t.Fatal("owner did not stop")
	}
}
