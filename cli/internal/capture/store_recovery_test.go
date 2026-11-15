package capture

import (
	"crypto/rand"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	bolt "go.etcd.io/bbolt"
)

// G6.4: close the real database descriptor before a commit. The resulting
// kernel write failure cannot be reported as durable or release a partial task.
func TestStoreKernelWriteFailure(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	root, err := os.OpenRoot(filepath.Dir(path))
	require.NoError(t, err)
	defer closeRoot(t, root)
	var descriptor *os.File
	db, err := bolt.Open(filepath.Base(path), storeFileMode, &bolt.Options{OpenFile: func(name string, flags int, mode os.FileMode) (*os.File, error) {
		opened, openErr := root.OpenFile(name, flags, mode)
		descriptor = opened
		return opened, openErr
	}})
	require.NoError(t, err)
	require.NoError(t, initializeStore(db, RecoveryWait))
	store := &Store{db: db, path: path, random: rand.Reader, now: time.Now}
	require.NoError(t, descriptor.Close())
	event := storeEvent(EventTaskStart, "native", "main")
	result := store.Submit(event)
	require.Equal(t, OutcomeUnknown, result.Outcome)
	require.Nil(t, result.Durable)
	require.ErrorIs(t, store.Close(), ErrStore)
	reopened, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, reopened)
	_, found, err := reopened.Lookup(event.ID)
	require.NoError(t, err)
	require.False(t, found)
}

// G6.3/G4.4: a killed process that committed but sent no response still issued once.
func TestStoreCommittedProcessReplyLoss(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	event := storeEvent(EventTaskStart, "native", "main")
	killStoreAtBoundary(t, "commit-hold", path, event)
	store, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, store)
	got, found, err := store.Lookup(event.ID)
	require.NoError(t, err)
	require.True(t, found)
	retry := store.Submit(event)
	require.Equal(t, OutcomeExisting, retry.Outcome)
	require.Equal(t, got.Issued, retry.Durable.Issued)
}

// G3.5/G6.3: the committed privacy marker forces a private rewrite after a crash.
func TestStorePrivacyRewriteRecovery(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	event := storeEvent(EventTaskStart, "native", "main")
	event.Task.Instructions = new("REWRITE_CRASH_SENTINEL")
	event.Data.Class, event.Data.Consents.Prompt = ClassContent, true
	killStoreAtBoundary(t, "privacy-hold", path, event)
	store, err := OpenStore(path)
	require.NoError(t, err)
	replay := store.Replay(event.ID)
	require.Equal(t, OutcomeExisting, replay.Outcome)
	require.Nil(t, replay.Durable.Record.Event.Task.Instructions)
	pending, err := store.Pending()
	require.NoError(t, err)
	require.Empty(t, pending)
	require.NoError(t, store.Close())
	root, err := os.OpenRoot(filepath.Dir(path))
	require.NoError(t, err)
	defer closeRoot(t, root)
	raw, err := root.ReadFile(filepath.Base(path))
	require.NoError(t, err)
	require.NotContains(t, string(raw), "REWRITE_CRASH_SENTINEL")
	_, err = root.Stat(filepath.Base(path) + ".rewrite")
	require.ErrorIs(t, err, os.ErrNotExist)
}

// Privacy failure cannot publish a broader old view or claim completed deletion.
func TestStorePrivacyFailureRequiresRecovery(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	store, err := OpenStore(path)
	require.NoError(t, err)
	require.NoError(t, store.SetConsents(Consents{Prompt: true}))
	event := storeEvent(EventMetadata, "native", "main")
	event.Data.Class, event.Data.Consents.Prompt, event.Data.Content.Prompt = ClassContent, true, new("secret")
	require.Equal(t, OutcomeRecorded, store.Submit(event).Outcome)
	store.beforeRewrite = func() error { return errors.New("injected rewrite failure") }
	require.ErrorIs(t, store.SetConsents(Consents{}), ErrStore)
	_, _, err = store.Lookup(event.ID)
	require.ErrorIs(t, err, ErrStore)
	require.NoError(t, store.Close())
	store, err = OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, store)
	retry := store.Submit(event)
	require.Equal(t, OutcomeExisting, retry.Outcome)
	require.Nil(t, retry.Durable.Record.Event.Data.Content.Prompt)
}

func TestStorePendingCountLimit(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	var oldest EventID
	require.NoError(t, store.update(func(state *storeState) error {
		for i := range MaxPendingItems {
			event := storeEvent(EventTaskStart, "native", "main")
			if i == 0 {
				oldest = event.ID
			}
			if _, err := state.stagePending(event); err != nil {
				return err
			}
		}
		return nil
	}))
	result := store.SavePending(storeEvent(EventTaskStart, "native", "main"))
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.Equal(t, GapCapacity, result.Gap.Reason)
	pending, err := store.Pending()
	require.NoError(t, err)
	require.Len(t, pending, MaxPendingItems)
	require.Equal(t, OutcomeRecorded, store.Replay(oldest).Outcome)
}

func TestStoreHistoryExceedsFormerImageLimit(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	require.NoError(t, store.SetConsents(Consents{Prompt: true}))
	var oldest EventID
	err := store.update(func(state *storeState) error {
		for i := range 600 {
			event := storeEvent(EventMetadata, "native", "main")
			event.Data.Class, event.Data.Consents.Prompt, event.Data.Content.Prompt = ClassContent, true, new(strings.Repeat("x", 32<<10))
			if i == 0 {
				oldest = event.ID
			}
			if _, submitErr := state.submit(event, store.random, testTime()); submitErr != nil {
				return submitErr
			}
		}
		return nil
	})
	require.NoError(t, err)
	_, found, err := store.Lookup(oldest)
	require.NoError(t, err)
	require.True(t, found)
	info, err := os.Stat(store.path)
	require.NoError(t, err)
	require.Greater(t, info.Size(), int64(16<<20))
}

func TestStoreRecoveryRejectsCounterMismatch(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	store, err := OpenStore(path)
	require.NoError(t, err)
	require.Equal(t, MaxStoreDiskBytes, store.db.MaxSize)
	require.Equal(t, OutcomeRecorded, store.Submit(storeEvent(EventMetadata, "native", "main")).Outcome)
	require.NoError(t, store.db.Update(func(tx *bolt.Tx) error {
		state, readErr := readState(tx)
		if readErr != nil {
			return readErr
		}
		state.counters.Records = 0
		return writeState(tx, state)
	}))
	require.NoError(t, store.Close())
	reopened, err := OpenStore(path)
	require.ErrorIs(t, err, ErrStore)
	require.Nil(t, reopened)
}

func TestStoreRejectsOversizedRecoveryFile(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	root, err := os.OpenRoot(filepath.Dir(path))
	require.NoError(t, err)
	defer closeRoot(t, root)
	file, err := root.OpenFile(filepath.Base(path), os.O_CREATE|os.O_EXCL|os.O_RDWR, 0o600)
	require.NoError(t, err)
	require.NoError(t, file.Truncate(MaxRecoveryBytes+1))
	require.NoError(t, file.Close())
	store, err := OpenStore(path)
	require.ErrorIs(t, err, ErrStore)
	require.Nil(t, store)
}

func TestStoreClosureThenClearKeepsOriginalLateBinding(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	start := storeEvent(EventTaskStart, "native", "main")
	issued := store.Submit(start).Durable.Issued
	begin := boundAction(start, issued)
	require.Equal(t, OutcomeRecorded, store.Submit(begin).Outcome)
	closeEvent := storeEvent(EventTaskClose, "native", "main")
	closeEvent.TaskID, closeEvent.BindingID = issued.TaskID, issued.BindingID
	require.Equal(t, OutcomeRecorded, store.Submit(closeEvent).Outcome)
	clearEvent := storeEvent(EventSessionClear, "native", "main")
	clearEvent.Link = &SessionLink{ParentRecordID: *issued.SessionRecordID}
	require.Equal(t, OutcomeRecorded, store.Submit(clearEvent).Outcome)
	done := begin
	done.ID = EventID("35c53958-76b9-43eb-849b-c06b090bcdd8")
	done.Action = &Action{Phase: ActionComplete}
	late := store.Submit(done)
	require.Equal(t, OutcomeRecorded, late.Outcome)
	require.True(t, late.Durable.Record.Late)
}

func TestStoreRejectsInvalidBShape(t *testing.T) {
	t.Parallel()
	for _, change := range []string{"class", "redactions", "consent"} {
		t.Run(change, func(t *testing.T) {
			store := newTestStore(t)
			event := storeEvent(EventMetadata, "native", "main")
			switch change {
			case "class":
				event.Data.Class = "unknown"
			case "redactions":
				event.Data.Redactions = nil
			case "consent":
				event.Data.Content.Command = new("forbidden")
			}
			result := store.Submit(event)
			require.Equal(t, OutcomeRejected, result.Outcome)
			require.Equal(t, GapInvalid, result.Gap.Reason)
			pending := store.SavePending(event)
			require.Equal(t, OutcomeRejected, pending.Outcome)
			require.Equal(t, GapInvalid, pending.Gap.Reason)
		})
	}
}

func TestStoreRetiredKeyRejectsNewLateCompletion(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	start := storeEvent(EventTaskStart, "native", "main")
	issued := store.Submit(start).Durable.Issued
	begin := boundAction(start, issued)
	require.Equal(t, OutcomeRecorded, store.Submit(begin).Outcome)
	closeEvent := storeEvent(EventTaskClose, "native", "main")
	closeEvent.TaskID, closeEvent.BindingID = issued.TaskID, issued.BindingID
	require.Equal(t, OutcomeRecorded, store.Submit(closeEvent).Outcome)
	require.Equal(t, OutcomeRecorded, store.Submit(storeEvent(EventKeyRetire, "native", "main")).Outcome)
	done := begin
	done.ID = EventID("35c53958-76b9-43eb-849b-c06b090bcdd8")
	done.Action = &Action{Phase: ActionComplete}
	rejected := store.Submit(done)
	require.Equal(t, OutcomeRejected, rejected.Outcome)
	require.Equal(t, GapBinding, rejected.Gap.Reason)
}
