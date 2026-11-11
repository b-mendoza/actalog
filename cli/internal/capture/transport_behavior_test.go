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
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// G9.4-G9.6/G10: the socket path preserves completion and revocation semantics.
func TestTransportCompletionAndRetirement(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	owner := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true})
	client := Client{Directory: dir}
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
	restarted := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true})
	require.Equal(t, GapBinding, client.Submit(context.Background(), storeEvent(EventMetadata, "native", "main")).Gap.Reason)
	restarted.stop(t)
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
	waitForSignal(t, finished)
	idle <- time.Now()
	select {
	case err := <-owner.done:
		require.NoError(t, err)
	case <-time.After(patientWait):
		t.Fatal("idle owner did not stop")
	}
	restarted := startInProcessOwner(t, dir, RuntimeOptions{FakeFeedback: true, waits: patientWait, handled: func() { finished <- struct{}{} }})
	query := FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *task.Durable.Issued.TaskID, BindingID: *task.Durable.Issued.BindingID}
	require.Equal(t, FeedbackAvailable, client.GetFeedback(context.Background(), query).Status)
	waitForSignal(t, finished)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventSessionEnd, "native", "main")).Outcome)
	waitForSignal(t, finished)
	require.Equal(t, FeedbackAbsent, client.GetFeedback(context.Background(), query).Status)
	waitForSignal(t, finished)
	restarted.stop(t)
}

// G5.5: the seventeenth slow peer is closed without a handler or allocation.
func TestConnectionCapWithSlowPeers(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	admitted := make(chan struct{}, MaxConnections)
	owner := startInProcessOwner(t, dir, RuntimeOptions{peer: func(connection *net.UnixConn) (uint32, error) { admitted <- struct{}{}; return peerUID(connection) }})
	connections := make([]*net.UnixConn, 0, MaxConnections)
	for range MaxConnections {
		connection, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
		require.NoError(t, err)
		connections = append(connections, connection)
		<-admitted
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
	owner := startInProcessOwner(t, dir, RuntimeOptions{})
	for _, body := range [][]byte{{0, 0, 0, 0}, binary.BigEndian.AppendUint32(nil, MaxBodyBytes+1), {0, 0, 0, 2, '{', '}'}, {0, 0, 0, 9, '{'}} {
		connection, err := net.DialUnix("unix", nil, &net.UnixAddr{Name: filepath.Join(dir, socketName), Net: "unix"})
		require.NoError(t, err)
		require.NoError(t, connection.SetDeadline(time.Now().Add(time.Second)))
		_, err = connection.Write(body)
		require.NoError(t, err)
		require.NoError(t, connection.CloseWrite())
		buffer := make([]byte, 1)
		_, err = connection.Read(buffer)
		require.Error(t, err)
		require.NoError(t, connection.Close())
	}
	result := (Client{Directory: dir}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRecorded, result.Outcome)
	owner.stop(t)
}

func TestConcurrentColdCallsShareOneOwner(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	var launches atomic.Int32
	exited := make(chan error, 1)
	client := Client{Directory: dir, command: func() *exec.Cmd {
		launches.Add(1)
		//nolint:gosec // The fixture invokes only its own binary and private test path.
		return exec.Command(os.Args[0], "-test.run=^TestCaptureOwnerProcess$", "--", "--capture-test-owner", dir)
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
	select {
	case err := <-exited:
		require.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("cold owner not reaped")
	}
}
