package capture

import (
	"context"
	"errors"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
	bolt "go.etcd.io/bbolt"
)

// G3: the default client and a stricter owner remove content before send and queue.
func TestTransportRedactsBeforeSendAndQueue(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	queued := make(chan Event, 2)
	startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait, queued: func(event Event) { queued <- event }})
	sent := make(chan Event, 1)
	client := Client{Directory: dir, waits: patientWait, observe: func(event Event) { sent <- event }}
	event := storeEvent(EventTaskStart, "native", "main")
	event.Data.Class = ClassContent
	event.Data.Consents = Consents{Prompt: true, Command: true, File: true}
	event.Data.Content = Content{Prompt: new("PROMPT"), Command: new("COMMAND"), File: new("FILE")}
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), event).Outcome)
	require.Equal(t, Content{}, (<-sent).Data.Content)
	require.Equal(t, Content{}, (<-queued).Data.Content)
	client.Consents = Consents{Prompt: true, Command: true, File: true}
	event.ID = storeEvent(EventTaskStart, "native", "main").ID
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), event).Outcome)
	require.NotNil(t, (<-sent).Data.Content.Prompt)
	require.Equal(t, Content{}, (<-queued).Data.Content)
}

// G7.6: malformed pending data stays inspectable without blocking valid replay.
func TestMalformedPendingDoesNotBlockOtherWork(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	store, err := OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	bad := storeEvent(EventMetadata, "native", "main")
	good := storeEvent(EventMetadata, "native", "main")
	require.Equal(t, OutcomeSpooled, store.SavePending(bad).Outcome)
	require.Equal(t, OutcomeSpooled, store.SavePending(good).Outcome)
	require.NoError(t, store.db.Update(func(tx *bolt.Tx) error {
		bucket := tx.Bucket([]byte("pending"))
		raw := append([]byte(nil), bucket.Get([]byte(bad.ID))...)
		raw[len(raw)-1] = '!'
		return bucket.Put([]byte(bad.ID), raw)
	}))
	require.NoError(t, store.Close())
	failures := make(chan SubmitResult, 1)
	owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait, PendingResult: func(result SubmitResult) { failures <- result }})
	result := (Client{Directory: dir, waits: patientWait}).Submit(context.Background(), storeEvent(EventTaskStart, "native", "main"))
	owner.stop(t)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	require.Equal(t, bad.ID, (<-failures).EventID)
	store, err = OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	_, found, err := store.Lookup(good.ID)
	require.NoError(t, err)
	require.True(t, found)
	pending, err := store.Pending()
	require.Error(t, err)
	require.Empty(t, pending)
	require.NoError(t, store.Close())
}

// G7.5/G9.5/G11.2: owner replay preserves causal parents, existing identity,
// current privacy, and failed items. Off cannot consume the remaining item.
func TestOwnerReplayCausalPrivacyAndFrozenOff(t *testing.T) {
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	claim, err := claimLaunch(dir)
	require.NoError(t, err)
	store, err := OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	require.NoError(t, store.SetConsents(Consents{Prompt: true}))
	parent := storeEvent(EventMetadata, "native", "main")
	parent.ID = "ffffffff-1234-4234-8234-123456789abc"
	child := storeEvent(EventMetadata, "native", "main")
	child.ID = "00000000-1234-4234-8234-123456789abc"
	child.ParentEventID = &parent.ID
	child.Data.Class = ClassContent
	child.Data.Consents.Prompt = true
	child.Data.Content.Prompt = new("SPOOL_SECRET")
	require.Equal(t, OutcomeSpooled, store.SavePending(child).Outcome)
	require.Equal(t, OutcomeSpooled, store.SavePending(parent).Outcome)
	require.Equal(t, OutcomeRecorded, store.Submit(parent).Outcome)
	invalid := storeEvent(EventMetadata, "unknown", "main")
	invalid.Session.NativeID = nil
	require.Equal(t, OutcomeSpooled, store.SavePending(invalid).Outcome)
	require.NoError(t, store.SetConsents(Consents{}))
	require.NoError(t, errors.Join(store.Close(), claim.close()))
	owner := startInProcessOwner(t, dir, RuntimeOptions{waits: patientWait})
	client := Client{Directory: dir, waits: patientWait}
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventTaskStart, "native", "main")).Outcome)
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), storeEvent(EventCaptureOff, "native", "main")).Outcome)
	owner.stop(t)
	store, err = OpenStore(filepath.Join(dir, databaseName))
	require.NoError(t, err)
	pending, err := store.Pending()
	require.NoError(t, err)
	require.Equal(t, []Event{invalid}, pending)
	recorded, found, err := store.Lookup(child.ID)
	require.NoError(t, err)
	require.True(t, found)
	require.Nil(t, recorded.Record.Event.Data.Content.Prompt)
	require.Equal(t, parent.ID, *recorded.Record.Event.ParentEventID)
	require.Equal(t, OutcomeExisting, store.Submit(parent).Outcome)
	require.NoError(t, store.Close())
}
