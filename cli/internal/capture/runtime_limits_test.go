package capture

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// G5.1/G5.5: timed-out requests remain charged until the real writer resumes.
func TestPersistenceReservationSurvivesCallerTimeout(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	entered, release := make(chan struct{}), make(chan struct{})
	var once sync.Once
	owner := startInProcessOwner(t, dir, RuntimeOptions{before: func(stage string) error {
		if stage == "record" {
			once.Do(func() { close(entered); <-release })
		}
		return nil
	}})
	released := false
	t.Cleanup(func() {
		if !released {
			close(release)
		}
	})
	client := Client{Directory: dir}
	for index := range MaxQueuedWork {
		ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
		result := client.Submit(ctx, storeEvent(EventTaskStart, "native", "main"))
		cancel()
		require.Contains(t, []Outcome{OutcomeUnknown, OutcomePending}, result.Outcome, "reservation %d", index)
	}
	<-entered
	result := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.Equal(t, GapCapacity, result.Gap.Reason)
	close(release)
	released = true
	owner.stop(t)
	store, err := OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	// These were uncertain outcomes, not cancellation of accepted work.
	require.NoError(t, store.Close())
}

// G5.5: encoded bytes can fill admission before its item-count limit.
func TestAdmissionEncodedByteLimit(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	store, err := OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	consents := Consents{Prompt: true, Command: true, File: true}
	require.NoError(t, store.SetConsents(consents))
	require.NoError(t, store.Close())
	release := make(chan struct{})
	var once sync.Once
	owner := startInProcessOwner(t, dir, RuntimeOptions{before: func(stage string) error {
		if stage == "record" {
			once.Do(func() { <-release })
		}
		return nil
	}})
	released := false
	t.Cleanup(func() {
		if !released {
			close(release)
		}
	})
	client := Client{Directory: dir, Consents: consents}
	event := storeEvent(EventTaskStart, "native", "main")
	event.Data.Class = ClassContent
	event.Data.Consents = consents
	event.Data.Content.Prompt = new("x")
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
	require.NoError(t, err)
	event.Data.Content.Prompt = new(strings.Repeat("x", MaxBodyBytes-len(frame)+FramePrefixBytes+1))
	for range MaxQueuedWork - 1 {
		event.ID = storeEvent(EventTaskStart, "native", "main").ID
		ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
		result := client.Submit(ctx, event)
		cancel()
		require.Equal(t, OutcomeUnknown, result.Outcome)
	}
	event.ID = storeEvent(EventTaskStart, "native", "main").ID
	result := client.Submit(context.Background(), event)
	close(release)
	released = true
	owner.stop(t)
	require.Equal(t, GapCapacity, result.Gap.Reason)
}

// G5.11/G15.5: one held spawn has one claim, even after all callers return.
func TestSpawnSlotSurvivesCallerExpiry(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	entered, release, exited := make(chan struct{}), make(chan struct{}), make(chan error, 1)
	client := Client{Directory: dir, before: func(stage string) error {
		if stage == "spawn" {
			close(entered)
			<-release
			return errors.New("launch canceled by fixture")
		}
		if stage == "readiness-wait" {
			t.Error("normal metadata waited for readiness")
		}
		return nil
	}, launchExit: func(err error) { exited <- err }}
	first := client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main"))
	require.Equal(t, OutcomeRejected, first.Outcome)
	<-entered
	for range 20 {
		result := client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main"))
		require.Equal(t, OutcomeRejected, result.Outcome)
	}
	claim, err := claimLaunch(dir)
	require.Error(t, err)
	require.Nil(t, claim)
	close(release)
	require.Error(t, <-exited)
	claim, err = claimLaunch(dir)
	require.NoError(t, err)
	require.NoError(t, claim.close())
}

// G4.3/G5.2: cancellation during real store open cannot publish readiness later.
func TestCanceledRecoveryNeverPublishesReadiness(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	require.NoError(t, claim.directory.Close())
	entered, release, ready := make(chan struct{}), make(chan struct{}), make(chan struct{}, 1)
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- RunOwner(ctx, InheritedOwner{Directory: dir, Owner: claim.owner, Fence: claim.fence}, RuntimeOptions{
			before: func(stage string) error {
				if stage == "store-open" {
					close(entered)
					<-release
				}
				return nil
			},
			ready: func() { ready <- struct{}{} },
		})
	}()
	<-entered
	cancel()
	close(release)
	require.Error(t, <-done)
	select {
	case <-ready:
		t.Fatal("canceled recovery published readiness")
	default:
	}
}

// G4.3/G5.2: a held real store-open path outlives callers without a second owner.
func TestHeldRecoveryBoundsControlAndSkipsActionReadiness(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	require.NoError(t, claim.directory.Close())
	entered, release := make(chan struct{}), make(chan struct{})
	ownerCtx, stop := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- RunOwner(ownerCtx, InheritedOwner{Directory: dir, Owner: claim.owner, Fence: claim.fence}, RuntimeOptions{before: func(stage string) error {
			if stage == "store-open" {
				close(entered)
				<-release
			}
			return nil
		}})
	}()
	<-entered
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Millisecond)
	result := (Client{Directory: dir}).Submit(ctx, storeEvent(EventTaskStart, "native", "main"))
	cancel()
	competitor, claimErr := claimLaunch(dir)
	waited := false
	client := Client{Directory: dir, before: func(stage string) error {
		if stage == "readiness-wait" {
			waited = true
		}
		return nil
	}}
	action := boundAction(storeEvent(EventTaskStart, "native", "main"), &IssuedResult{TaskID: new(TaskID("task")), BindingID: new(BindingID("binding"))})
	gap := client.Submit(context.Background(), action)
	stop()
	close(release)
	require.Error(t, <-done)
	require.Nil(t, result.Durable)
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.Error(t, claimErr)
	require.Nil(t, competitor)
	require.Equal(t, OutcomeRejected, gap.Outcome)
	require.False(t, waited)
}

// G12.3/G15.4: unsafe existing objects fail closed without touching a target.
func TestControlObjectsRejectSymlinksAndSpecialFiles(t *testing.T) {
	for _, name := range []string{controlName, fenceName, ownerName} {
		t.Run(name, func(t *testing.T) {
			dir := runtimeDirectory(t)
			require.NoError(t, Setup(dir, true))
			target := filepath.Join(filepath.Dir(dir), "sentinel")
			require.NoError(t, os.WriteFile(target, []byte("unchanged"), 0o600))
			require.NoError(t, os.Remove(filepath.Join(dir, name)))
			require.NoError(t, os.Symlink(target, filepath.Join(dir, name)))
			result := (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
			require.Equal(t, OutcomeRejected, result.Outcome)
			//nolint:gosec // This target is a fixture-owned sentinel under the private temporary parent.
			actual, err := os.ReadFile(target)
			require.NoError(t, err)
			require.Equal(t, []byte("unchanged"), actual)
		})
	}
}

func TestCaptureStoreRejectsHardLinkedFile(t *testing.T) {
	original := privateStorePath(t)
	store, err := OpenStore(original)
	require.NoError(t, err)
	require.NoError(t, store.Close())
	linked := privateStorePath(t)
	require.NoError(t, os.Link(original, linked))
	opened, openErr := OpenStore(linked)
	if opened != nil {
		require.NoError(t, opened.Close())
	}
	require.ErrorIs(t, openErr, ErrStore)
}

// G12.4: a singleton claim cannot justify deleting an unrelated live socket.
func TestLiveSocketIsNotRemoved(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	path := filepath.Join(dir, socketName)
	listener, err := net.ListenUnix("unix", &net.UnixAddr{Name: path, Net: "unix"})
	require.NoError(t, err)
	require.NoError(t, os.Chmod(path, 0o600))
	t.Cleanup(func() { require.NoError(t, listener.Close()) })
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	require.NoError(t, claim.directory.Close())
	ctx, cancel := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer cancel()
	err = RunOwner(ctx, InheritedOwner{Directory: dir, Owner: claim.owner, Fence: claim.fence}, RuntimeOptions{})
	require.Error(t, err)
	require.FileExists(t, path)
}
