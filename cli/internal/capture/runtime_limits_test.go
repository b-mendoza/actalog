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
	fixture := startAdmissionFixture(t, Consents{}, nil)
	var accepted []EventID
	for index := range MaxQueuedWork {
		event := storeEvent(EventTaskStart, "native", "main")
		ctx, cancel := context.WithCancel(t.Context())
		t.Cleanup(cancel)
		done := make(chan SubmitResult, 1)
		go func() { done <- fixture.client.Submit(ctx, event) }()
		require.Equal(t, event.ID, waitForValue(t, fixture.queued))
		waitForValue(t, fixture.entered)
		cancel()
		result := waitForValue(t, done)
		require.Equal(t, event.ID, result.EventID)
		require.Contains(t, []Outcome{OutcomeUnknown, OutcomePending}, result.Outcome, "reservation %d", index)
		fixture.expired <- struct{}{}
		waitForValue(t, fixture.finished)
		accepted = append(accepted, event.ID)
	}
	result := fixture.client.Submit(t.Context(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.NotNil(t, result.Gap)
	require.Equal(t, GapCapacity, result.Gap.Reason)
	waitForValue(t, fixture.finished)
	fixture.release <- struct{}{}
	// Bound each record step, not the time to drain the entire queue.
	for range accepted {
		waitForValue(t, fixture.recording)
	}
	fixture.owner.stop(t)
	store, err := openStore(filepath.Join(fixture.client.Directory, databaseName), patientWait)
	require.NoError(t, err)
	// These were uncertain outcomes, not cancellation of accepted work.
	for _, id := range accepted {
		result, found, lookupErr := store.Lookup(id)
		require.NoError(t, lookupErr)
		require.True(t, found)
		require.Equal(t, id, result.Record.Event.ID)
	}
	require.NoError(t, store.Close())
}

// G5.5: encoded bytes can fill admission before its item-count limit.
func TestAdmissionEncodedByteLimit(t *testing.T) {
	consents := Consents{Prompt: true, Command: true, File: true}
	// Admission is already checked when the worker resumes. Fail the record
	// boundary then, so cleanup does not need dozens of large disk writes.
	fixture := startAdmissionFixture(t, consents, errors.New("record disabled after admission assertions"))
	event := storeEvent(EventTaskStart, "native", "main")
	event.Data.Class = ClassContent
	event.Data.Consents = consents
	event.Data.Content.Prompt = new("x")
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
	require.NoError(t, err)
	event.Data.Content.Prompt = new(strings.Repeat("x", MaxBodyBytes-len(frame)+FramePrefixBytes+1))
	frame, err = EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
	require.NoError(t, err)
	require.Len(t, frame, MaxBodyBytes+FramePrefixBytes)
	reservations := MaxQueuedBytes / len(frame)
	require.Less(t, reservations, MaxQueuedWork)
	for range reservations {
		event.ID = storeEvent(EventTaskStart, "native", "main").ID
		ctx, cancel := context.WithCancel(t.Context())
		t.Cleanup(cancel)
		done := make(chan SubmitResult, 1)
		go func(event Event) { done <- fixture.client.Submit(ctx, event) }(event)
		require.Equal(t, event.ID, waitForValue(t, fixture.queued))
		waitForValue(t, fixture.entered)
		// Cancellation closes the caller socket only after reservation.
		cancel()
		result := waitForValue(t, done)
		require.Equal(t, event.ID, result.EventID)
		require.Equal(t, OutcomeUnknown, result.Outcome)
		fixture.expired <- struct{}{}
		waitForValue(t, fixture.finished)
	}
	event.ID = storeEvent(EventTaskStart, "native", "main").ID
	result := fixture.client.Submit(t.Context(), event)
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.NotNil(t, result.Gap)
	require.Equal(t, GapCapacity, result.Gap.Reason)
	waitForValue(t, fixture.finished)
	fixture.release <- struct{}{}
	fixture.owner.stop(t)
}

type admissionFixture struct {
	owner     runningOwner
	client    Client
	entered   chan struct{}
	release   chan struct{}
	expired   chan struct{}
	queued    chan EventID
	finished  chan struct{}
	recording chan struct{}
}

func startAdmissionFixture(t *testing.T, consents Consents, recordErr error) admissionFixture {
	t.Helper()
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	store, err := openStore(filepath.Join(dir, databaseName), patientWait)
	require.NoError(t, err)
	require.NoError(t, store.SetConsents(consents))
	require.NoError(t, store.Close())
	fixture := admissionFixture{
		entered: make(chan struct{}), release: make(chan struct{}, 1), expired: make(chan struct{}, 1),
		queued: make(chan EventID, MaxQueuedWork), finished: make(chan struct{}, MaxQueuedWork),
		recording: make(chan struct{}, MaxQueuedWork),
	}
	var once sync.Once
	fixture.owner = startInProcessOwner(t, dir, RuntimeOptions{
		waits:   patientWait,
		queued:  func(event Event) { fixture.queued <- event.ID },
		handled: func() { fixture.finished <- struct{}{} },
		before: func(stage string) error {
			switch stage {
			case "record":
				// The test or its cleanup releases the worker. A timer here would
				// limit the time for the whole fill loop.
				once.Do(func() {
					close(fixture.entered)
					<-fixture.release
				})
				fixture.recording <- struct{}{}
				return recordErr
			case "await-result":
				// Finish the handler only after its caller expires. The worker
				// keeps the reservation until the record boundary is released.
				return errors.Join(errors.New("caller expired before reply"), receiveSignal(fixture.expired))
			default:
				return nil
			}
		},
	})
	t.Cleanup(func() {
		close(fixture.expired)
		close(fixture.release)
	})
	fixture.client = Client{Directory: dir, Consents: consents, waits: patientWait}
	return fixture
}

func waitForError(t *testing.T, exited <-chan error) {
	t.Helper()
	select {
	case err := <-exited:
		require.Error(t, err)
	case <-time.After(patientWait):
		t.Fatal("background call did not exit")
	}
}

// G5.11/G15.5: one held spawn has one claim, even after all callers return.
func TestSpawnSlotSurvivesCallerExpiry(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	entered, release, exited := make(chan struct{}), make(chan struct{}, 1), make(chan error, 1)
	t.Cleanup(func() { close(release) })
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
	waitForValue(t, entered)
	for range 20 {
		result := client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main"))
		require.Equal(t, OutcomeRejected, result.Outcome)
	}
	claim, err := claimLaunch(dir)
	require.Error(t, err)
	require.Nil(t, claim)
	release <- struct{}{}
	waitForError(t, exited)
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
