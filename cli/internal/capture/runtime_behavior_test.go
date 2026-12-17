package capture

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"
)

// G11.2/G11.7/G11.8: only a durable explicit on can permit capture after off.
func TestOffStopsThenPersistsAndEnableRestarts(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	client := Client{Directory: dir, waits: patientWait}
	start := storeEvent(EventTaskStart, "native", "main")
	started := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeRecorded, started.Outcome)
	action := boundAction(start, started.Durable.Issued)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), action).Outcome)
	info, err := os.Lstat(filepath.Join(dir, socketName))
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
	require.NotZero(t, info.Mode()&os.ModeSocket)
	off := storeEvent(EventCaptureOff, "native", "main")
	result := client.Submit(context.Background(), off)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	owner.stop(t)
	require.Equal(t, GapDisabled, client.Submit(context.Background(), start).Gap.Reason)
	assertFreshDisabledHook(t, dir)
	require.NoError(t, Setup(dir, true))
	require.Equal(t, GapDisabled, client.Submit(context.Background(), start).Gap.Reason)
	require.NoError(t, Enable(dir))
	startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	require.Equal(t, OutcomeExisting, client.Submit(context.Background(), start).Outcome)
}

// G10.1/G10.2/G10.3: production transport rechecks after the producer has waited.
func TestFeedbackRevocationDuringDelivery(t *testing.T) {
	for _, kind := range []EventType{EventTaskClose, EventKeyRetire, EventSessionEnd, EventBind} {
		t.Run(string(kind), func(t *testing.T) { feedbackRevocationDuringDelivery(t, kind) })
	}
}

func feedbackRevocationDuringDelivery(t *testing.T, kind EventType) {
	t.Helper()
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	entered, release := make(chan struct{}, 1), make(chan struct{}, 1)
	finished := make(chan struct{}, MaxConnections)
	var blocking atomic.Bool
	var transportErrors atomic.Int64
	owner := startInProcessOwner(t, dir, RuntimeOptions{
		FakeFeedback: true, waits: patientWait, handled: func() { finished <- struct{}{} },
		onTransportError: func() { transportErrors.Add(1) },
		before: func(stage string) error {
			if stage != "feedback" || !blocking.Load() {
				return nil
			}
			entered <- struct{}{}
			// Only the test or cleanup releases feedback, so finished cannot
			// signal this handler before the lifecycle submission finishes.
			<-release
			return nil
		},
	})
	t.Cleanup(func() { close(release) })
	client := Client{Directory: dir, waits: patientWait}
	task := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, task.Outcome)
	waitForValue(t, finished)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *task.Durable.Issued.TaskID, BindingID: *task.Durable.Issued.BindingID}
	first := client.GetFeedback(context.Background(), query)
	require.Equal(t, FeedbackAvailable, first.Status)
	waitForValue(t, finished)
	blocking.Store(true)
	done := make(chan FeedbackResult, 1)
	go func() { done <- client.GetFeedback(context.Background(), query) }()
	waitForValue(t, entered)
	change := storeEvent(kind, "native", "main")
	if kind == EventTaskClose {
		change.TaskID, change.BindingID = task.Durable.Issued.TaskID, task.Durable.Issued.BindingID
	}
	if kind == EventBind {
		change.TaskID = task.Durable.Issued.TaskID
	}
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), change).Outcome)
	waitForValue(t, finished)
	release <- struct{}{}
	require.Equal(t, FeedbackAbsent, waitForValue(t, done).Status)
	waitForValue(t, finished)
	owner.stop(t)
	// An absent result from a timed-out or failed exchange is not revocation.
	require.Zero(t, transportErrors.Load())
}

// G11.3-G11.5: real audit/stop/control boundaries abort without later effects.
func TestOffFailureStopsAtFirstFailedBoundary(t *testing.T) {
	for _, test := range []struct {
		failed  string
		stages  []string
		step    string
		audited bool
	}{
		{"off-audit", []string{"off-audit"}, "audit", false},
		{"off-stop", []string{"off-audit", "off-stop"}, "stop", true},
		{"control-write", []string{"off-audit", "off-stop", "control-write"}, "persistence", true},
	} {
		t.Run(test.failed, func(t *testing.T) {
			dir := runtimeDirectory(t)
			require.NoError(t, Setup(dir, true))
			trace := &offTrace{fail: test.failed}
			outcome := make(chan LifecycleResult, 1)
			owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait, before: trace.before, Lifecycle: func(result LifecycleResult) { outcome <- result }})
			client := Client{Directory: dir, waits: patientWait}
			require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Outcome)
			off := storeEvent(EventCaptureOff, "native", "main")
			result := client.Submit(context.Background(), off)
			require.NotEqual(t, OutcomeRecorded, result.Outcome)
			owner.stop(t)
			require.Equal(t, test.stages, trace.stages)
			require.Equal(t, LifecycleResult{EventID: off.ID, FailedStep: test.step}, waitForValue(t, outcome))
			dirFile, err := openPrivateDirectory(dir)
			require.NoError(t, err)
			enabled, err := readControl(dirFile, nil)
			require.NoError(t, err)
			require.True(t, enabled)
			require.NoError(t, dirFile.Close())
			store, err := openStore(filepath.Join(dir, databaseName), patientWait)
			require.NoError(t, err)
			_, found, err := store.Lookup(off.ID)
			require.NoError(t, err)
			require.Equal(t, test.audited, found)
			require.NoError(t, store.Close())
		})
	}
}

// G12.2: neither endpoint accepts an injected wrong UID as proof of identity.
func TestPeerMismatchAtBothEnds(t *testing.T) {
	for _, test := range []struct {
		name                   string
		clientPeer, serverPeer func(*net.UnixConn) (uint32, error)
	}{{"client", mismatchedPeer, nil}, {"server", nil, mismatchedPeer}} {
		t.Run(test.name, func(t *testing.T) {
			dir := runtimeDirectory(t)
			require.NoError(t, Setup(dir, true))
			startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait, peer: test.serverPeer})
			client := Client{Directory: dir, waits: patientWait, peer: test.clientPeer}
			// Metadata gets one connection attempt and no readiness poll, so only the peer check ends the call.
			result := client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main"))
			require.Nil(t, result.Durable)
		})
	}
}

type offTrace struct {
	fail   string
	stages []string
}

func (o *offTrace) before(stage string) error {
	if stage == "off-audit" || stage == "off-stop" || stage == "control-write" {
		o.stages = append(o.stages, stage)
	}
	if stage == o.fail {
		return errors.New("injected boundary failure")
	}
	return nil
}

func mismatchedPeer(connection *net.UnixConn) (uint32, error) {
	uid, err := peerUID(connection)
	return uid ^ 1, err
}

// G5.5/G10.1: feedback reads are non-consuming, scoped by agent, and share one control-read reservation.
func TestFeedbackReadsAndControlReservation(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	held, release := make(chan struct{}), make(chan struct{}, 1)
	finished := make(chan struct{}, MaxConnections)
	var enabled atomic.Bool
	var reads atomic.Int32
	owner := startInProcessOwner(t, dir, RuntimeOptions{
		FakeFeedback: true, waits: patientWait, handled: func() { finished <- struct{}{} },
		before: func(stage string) error {
			if stage == "control-read" && enabled.Load() && reads.Add(1) == 1 {
				close(held)
				return receiveSignal(release)
			}
			return nil
		},
	})
	t.Cleanup(func() { close(release) })
	client := Client{Directory: dir, waits: patientWait}
	start := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, start.Outcome)
	waitForValue(t, finished)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *start.Durable.Issued.TaskID, BindingID: *start.Durable.Issued.BindingID}
	first := client.GetFeedback(context.Background(), query)
	require.Equal(t, FeedbackAvailable, first.Status)
	waitForValue(t, finished)
	require.Equal(t, first, client.GetFeedback(context.Background(), query))
	waitForValue(t, finished)
	wrong := query
	wrong.AgentID = "other"
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), wrong).Status)
	waitForValue(t, finished)
	enabled.Store(true)
	heldResult := make(chan FeedbackResult, 1)
	go func() { heldResult <- client.GetFeedback(context.Background(), query) }()
	waitForValue(t, held)
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), query).Status)
	waitForValue(t, finished)
	count := reads.Load()
	release <- struct{}{}
	require.Equal(t, first, waitForValue(t, heldResult))
	waitForValue(t, finished)
	owner.stop(t)
	require.Equal(t, int32(1), count)
}

// G15.6/G15.7: only control I/O can hold the hook after cancellation.
func TestControlAccessAcceptedStallException(t *testing.T) {
	for _, stage := range []string{"control-read", "lock-open"} {
		t.Run(stage, func(t *testing.T) {
			dir := runtimeDirectory(t)
			require.NoError(t, Setup(dir, false))
			entered, release := make(chan struct{}), make(chan struct{})
			client := Client{Directory: dir, before: func(at string) error {
				if at == stage {
					close(entered)
					<-release
				}
				return nil
			}}
			ctx, cancel := context.WithCancel(context.Background())
			done := make(chan SubmitResult, 1)
			go func() { done <- client.Submit(ctx, storeEvent(EventTaskStart, "native", "main")) }()
			<-entered
			cancel()
			select {
			case <-done:
				t.Fatal("control I/O was not held")
			default:
			}
			close(release)
			require.Equal(t, GapDisabled, (<-done).Gap.Reason)
		})
	}
}
