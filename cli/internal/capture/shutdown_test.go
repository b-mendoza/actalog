package capture

import (
	"context"
	"io"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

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
