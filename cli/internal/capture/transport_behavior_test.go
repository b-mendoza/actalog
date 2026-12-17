package capture

import (
	"context"
	"encoding/binary"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"sync/atomic"
	"syscall"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// G9.4-G9.6/G10: the socket path preserves completion and revocation semantics.
func TestTransportCompletionAndRetirement(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	owner := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait})
	client := Client{Directory: dir, waits: patientWait}
	start := storeEvent(EventTaskStart, "native", "main")
	task := client.Submit(context.Background(), start)
	require.Equal(t, OutcomeRecorded, task.Outcome)
	action := boundAction(start, task.Durable.Issued)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), action).Outcome)
	closeEvent := storeEvent(EventTaskClose, "native", "main")
	closeEvent.TaskID = action.TaskID
	closeEvent.BindingID = action.BindingID
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), closeEvent).Outcome)
	completion := action
	completion.ID = storeEvent(EventMetadata, "native", "main").ID
	completion.Action = &Action{Phase: ActionComplete}
	recorded := client.Submit(context.Background(), completion)
	require.Equal(t, OutcomeRecorded, recorded.Outcome)
	require.True(t, recorded.Durable.Record.Late)
	require.Equal(t, OutcomeExisting, client.Submit(context.Background(), completion).Outcome)
	completion.ID = storeEvent(EventMetadata, "native", "main").ID
	require.Equal(t, GapConflict, client.Submit(context.Background(), completion).Gap.Reason)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventKeyRetire, "native", "main")).Outcome)
	require.Equal(t, GapBinding, client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main")).Gap.Reason)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *action.TaskID, BindingID: *action.BindingID}
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), query).Status)
	owner.stop(t)
	startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait})
	require.Equal(t, GapBinding, client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main")).Gap.Reason)
}

func TestIdleRestartPreservesLiveBinding(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	idle := make(chan time.Time, 1)
	finished := make(chan struct{}, MaxConnections)
	owner := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait, idle: idle, handled: func() { finished <- struct{}{} }})
	client := Client{Directory: dir, waits: patientWait}
	task := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, task.Outcome)
	waitForValue(t, finished)
	idle <- time.Now()
	waitForExit(t, owner.done)
	startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait, handled: func() { finished <- struct{}{} }})
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *task.Durable.Issued.TaskID, BindingID: *task.Durable.Issued.BindingID}
	require.Equal(t, FeedbackAvailable, client.GetFeedback(context.Background(), query).Status)
	waitForValue(t, finished)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventSessionEnd, "native", "main")).Outcome)
	waitForValue(t, finished)
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), query).Status)
	waitForValue(t, finished)
}

// G5.5: the seventeenth slow peer is closed without a handler or allocation.
func TestConnectionCapWithSlowPeers(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	admitted := make(chan struct{}, MaxConnections)
	owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait, peer: func(connection *net.UnixConn) (uint32, error) { admitted <- struct{}{}; return peerUID(connection) }})
	connections := make([]*net.UnixConn, 0, MaxConnections)
	for range MaxConnections {
		connection, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
		require.NoError(t, err)
		connections = append(connections, connection)
		waitForValue(t, admitted)
	}
	overflow, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
	require.NoError(t, err)
	require.NoError(t, overflow.SetReadDeadline(time.Now().Add(time.Second)))
	_, readErr := overflow.Read(make([]byte, 1))
	require.NoError(t, overflow.Close())
	for _, connection := range connections {
		require.NoError(t, connection.Close())
	}
	owner.stop(t)
	require.ErrorIs(t, readErr, io.EOF)
	require.Empty(t, admitted)
}

// G2.3/G5.4/G12: malformed peers cannot prevent a later valid transaction.
func TestMalformedSocketPeersReleaseConnections(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	for _, body := range [][]byte{{0, 0, 0, 0}, binary.BigEndian.AppendUint32(nil, MaxBodyBytes+1), {0, 0, 0, 2, '{', '}'}, {0, 0, 0, 9, '{'}} {
		connection, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
		require.NoError(t, err)
		require.NoError(t, connection.SetDeadline(time.Now().Add(patientWait)))
		_, err = connection.Write(body)
		require.NoError(t, err)
		// The owner can reject a prefix and close first. Then Darwin refuses the shutdown.
		if err = connection.CloseWrite(); err != nil {
			require.ErrorIs(t, err, syscall.ENOTCONN)
		}
		buffer := make([]byte, 1)
		_, err = connection.Read(buffer)
		// The owner closes the connection. A timeout here means that it kept the connection.
		require.ErrorIs(t, err, io.EOF)
		require.NoError(t, connection.Close())
	}
	result := (Client{Directory: dir, waits: patientWait}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, result.Outcome)
}

func TestConcurrentColdCallsShareOneOwner(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	var launches atomic.Int32
	exited := make(chan error, 1)
	client := Client{Directory: dir, waits: patientWait, command: func() *exec.Cmd {
		launches.Add(1)
		//nolint:gosec // The fixture invokes only its own binary and private test path.
		return exec.Command(os.Args[0], "-test.run=^TestCaptureOwnerProcess$", "--", "--capture-test-patient-owner", dir)
	}, launchExit: func(err error) { exited <- err }}
	events := make([]Event, 8)
	results := make([]SubmitResult, 8)
	var callers sync.WaitGroup
	for i := range events {
		events[i] = storeEvent(EventTaskStart, "native", "main")
		callers.Go(func() { results[i] = client.Submit(context.Background(), events[i]) })
	}
	callers.Wait()
	require.EqualValues(t, 1, launches.Load())
	for i := range events {
		if results[i].Durable == nil {
			results[i] = client.Submit(context.Background(), events[i])
		}
		require.NotNil(t, results[i].Durable)
		action := boundAction(events[i], results[i].Durable.Issued)
		require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), action).Outcome)
	}
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventCaptureOff, "native", "main")).Outcome)
	waitForExit(t, exited)
}

// G11.2/G11.10: stop closes other clients before the final durable off write.
func TestOffStopsServingBeforeControlPersistence(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	feedbackEntered, feedbackRelease := make(chan struct{}), make(chan struct{})
	persistEntered, persistRelease := make(chan struct{}), make(chan struct{})
	owner := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait, before: func(stage string) error {
		if stage == "feedback" {
			close(feedbackEntered)
			return receiveSignal(feedbackRelease)
		}
		if stage == "control-write" {
			close(persistEntered)
			return receiveSignal(persistRelease)
		}
		return nil
	}})
	client := Client{Directory: dir, waits: patientWait}
	start := client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, start.Outcome)
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *start.Durable.Issued.TaskID, BindingID: *start.Durable.Issued.BindingID}
	connection, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
	require.NoError(t, err)
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodGetFeedback, Feedback: &query})
	require.NoError(t, err)
	require.NoError(t, writeBytes(connection, frame))
	waitForValue(t, feedbackEntered)
	offDone := make(chan SubmitResult, 1)
	offCtx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() { offDone <- client.Submit(offCtx, storeEvent(EventCaptureOff, "native", "main")) }()
	waitForValue(t, persistEntered)
	// The off caller gives up only after the owner holds the final off write.
	cancel()
	result := waitForValue(t, offDone)
	// The approved readiness wait bounds this poll while off holds the fence.
	during := (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	enableErr := Enable(dir)
	require.NoError(t, connection.SetReadDeadline(time.Now().Add(2*time.Second)))
	_, readErr := connection.Read(make([]byte, 1))
	close(persistRelease)
	close(feedbackRelease)
	require.NoError(t, closeSocket(connection))
	owner.stop(t)
	require.ErrorIs(t, readErr, io.EOF)
	require.Equal(t, OutcomeRejected, during.Outcome)
	require.Error(t, enableErr)
	require.Equal(t, OutcomeUnknown, result.Outcome)
	require.Equal(t, GapDisabled, client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Gap.Reason)
}
