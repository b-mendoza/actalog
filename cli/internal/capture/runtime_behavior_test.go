package capture

import (
	"context"
	"errors"
	"net"
	"path/filepath"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// G11.2/G11.7/G11.8: only a durable explicit on can permit capture after off.
func TestOffStopsThenPersistsAndEnableRestarts(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	client := Client{Directory: dir, waits: patientWait}
	start := storeEvent(EventTaskStart, "native", "main")
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), start).Outcome)
	off := storeEvent(EventCaptureOff, "native", "main")
	result := client.Submit(context.Background(), off)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	owner.stop(t)
	require.Equal(t, GapDisabled, client.Submit(context.Background(), start).Gap.Reason)
	assertFreshDisabledHook(t, dir)
	require.NoError(t, Setup(dir, true))
	require.Equal(t, GapDisabled, client.Submit(context.Background(), start).Gap.Reason)
	require.NoError(t, Enable(dir))
	restarted := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	require.Equal(t, OutcomeExisting, client.Submit(context.Background(), start).Outcome)
	restarted.stop(t)
}

// G10.1/G10.2/G10.3: production transport rechecks after the producer has waited.
func TestFeedbackNonConsumingAndClosureDuringDelivery(t *testing.T) {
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
		onTransportError: func(error) { transportErrors.Add(1) },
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
	waitForSignal(t, finished)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *task.Durable.Issued.TaskID, BindingID: *task.Durable.Issued.BindingID}
	first := client.GetFeedback(context.Background(), query)
	require.Equal(t, FeedbackAvailable, first.Status)
	waitForSignal(t, finished)
	require.Equal(t, first, client.GetFeedback(context.Background(), query))
	waitForSignal(t, finished)
	wrong := query
	wrong.AgentID = "other"
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), wrong).Status)
	waitForSignal(t, finished)
	blocking.Store(true)
	done := make(chan FeedbackResult, 1)
	go func() { done <- client.GetFeedback(context.Background(), query) }()
	waitForSignal(t, entered)
	change := storeEvent(kind, "native", "main")
	if kind == EventTaskClose {
		change.TaskID, change.BindingID = task.Durable.Issued.TaskID, task.Durable.Issued.BindingID
	}
	if kind == EventBind {
		change.TaskID = task.Durable.Issued.TaskID
	}
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), change).Outcome)
	waitForSignal(t, finished)
	release <- struct{}{}
	require.NotEqual(t, FeedbackAvailable, waitForValue(t, done).Status)
	waitForSignal(t, finished)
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
			require.Equal(t, test.stages, trace.snapshot())
			select {
			case result := <-outcome:
				require.Equal(t, LifecycleResult{EventID: off.ID, FailedStep: test.step}, result)
			case <-time.After(patientWait):
				t.Fatal("lifecycle result did not arrive")
			}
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
	for _, server := range []bool{false, true} {
		t.Run(map[bool]string{false: "client", true: "server"}[server], func(t *testing.T) {
			dir := runtimeDirectory(t)
			require.NoError(t, Setup(dir, true))
			options := RuntimeOptions{}
			if server {
				options.peer = mismatchedPeer
			}
			owner := startInProcessOwner(t, dir, options)
			client := Client{Directory: dir}
			if !server {
				client.peer = mismatchedPeer
			}
			result := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
			require.Nil(t, result.Durable)
			owner.stop(t)
		})
	}
}

type offTrace struct {
	mu     sync.Mutex
	fail   string
	stages []string
}

func (o *offTrace) before(stage string) error {
	if stage == "off-audit" || stage == "off-stop" || stage == "control-write" {
		o.mu.Lock()
		o.stages = append(o.stages, stage)
		o.mu.Unlock()
	}
	if stage == o.fail {
		return errors.New("injected boundary failure")
	}
	return nil
}

func (o *offTrace) snapshot() []string {
	o.mu.Lock()
	defer o.mu.Unlock()
	return append([]string(nil), o.stages...)
}

func mismatchedPeer(connection *net.UnixConn) (uint32, error) {
	uid, err := peerUID(connection)
	return uid ^ 1, err
}

// G5.5: feedback control reads share one descriptor reservation with admission.
func TestFeedbackControlDescriptorReservation(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	entered, release := make(chan struct{}, MaxConnections), make(chan struct{})
	var enabled atomic.Bool
	owner := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, before: func(stage string) error {
		if stage == "control-read" && enabled.Load() {
			entered <- struct{}{}
			<-release
		}
		return nil
	}})
	client := Client{Directory: dir}
	start := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, start.Outcome)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *start.Durable.Issued.TaskID, BindingID: *start.Durable.Issued.BindingID}
	enabled.Store(true)
	var callers sync.WaitGroup
	for range 8 {
		callers.Go(func() { client.GetFeedback(context.Background(), query) })
	}
	callers.Wait()
	count := len(entered)
	close(release)
	owner.stop(t)
	require.Equal(t, 1, count)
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
