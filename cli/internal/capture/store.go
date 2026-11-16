package capture

import (
	"crypto/rand"
	"errors"
	"io"
	"sync"
	"time"

	bolt "go.etcd.io/bbolt"
	berrors "go.etcd.io/bbolt/errors"
)

// Storage limits include retained retry and revocation state. Nothing expires.
const (
	MaxStoreRecords   = 8192
	MaxPendingItems   = 4096
	MaxPendingBytes   = 16 << 20
	MaxStoreDiskBytes = 80 << 20
	MaxRecoveryBytes  = 128 << 20
	storeFileMode     = 0o600
	RecoveryWait      = 250 * time.Millisecond
	storePageBytes    = 4096
)

// StoreError never carries file paths, content, or a storage-library message.
type StoreError string

func (e StoreError) Error() string { return string(e) }

const (
	ErrStore    StoreError = "capture: storage unavailable"
	ErrCapacity StoreError = "capture: storage capacity"
	ErrBinding  StoreError = "capture: invalid binding"
	ErrConflict StoreError = "capture: identity conflict"
	ErrDeferred StoreError = "capture: lifecycle owner required"
)

// Store is an owner-only synchronous persistence API, not a hook API. The caller
// must retain singleton ownership until Close returns. Methods serialize bbolt
// transactions, but do not implement the later relay's bounded admission queue.
// A caller deadline does not cancel these ordinary file operations.
type Store struct {
	mu            sync.Mutex
	db            *bolt.DB
	path          string
	random        io.Reader
	now           func() time.Time
	beforeCommit  func() error
	beforeRewrite func() error
	failed        bool
}

// OpenStore opens capture storage in an existing private directory. It does not
// provision control files, launch a relay, or read recovery-result files.
func OpenStore(path string) (*Store, error) {
	return openStore(path, RecoveryWait)
}

func openStore(path string, recoveryLimit time.Duration) (*Store, error) {
	db, err := openCaptureDB(path)
	if err != nil {
		return nil, ErrStore
	}
	if err = initializeStore(db, recoveryLimit); err != nil {
		return nil, errors.Join(ErrStore, safeCloseDB(db))
	}
	store := &Store{db: db, path: path, random: rand.Reader, now: time.Now}
	if err = store.recoverPrivacy(); err != nil {
		return nil, errors.Join(err, store.Close())
	}
	return store, nil
}

func (s *Store) currentConsents() (Consents, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var policy Consents
	err := s.view(func(state *storeState) error {
		policy = state.Consents
		return nil
	})
	return policy, err
}

func (s *Store) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil
	}
	err := safeCloseDB(s.db)
	s.db = nil
	return err
}

func (s *Store) update(change func(*storeState) error) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil || s.failed {
		return ErrStore
	}
	err := s.db.Update(func(tx *bolt.Tx) error { return s.changeState(tx, change) })
	if err == nil && s.recoverPrivacy() != nil {
		s.failed = true
		return ErrStore
	}
	if errors.Is(err, berrors.ErrMaxSizeReached) {
		return ErrCapacity
	}
	if knownStoreError(err) {
		return err
	}
	s.failed = true
	return ErrStore
}

// view takes no lock. The caller holds the store mutex, or the store is not shared yet.
func (s *Store) view(read func(*storeState) error) error {
	if s.db == nil || s.failed {
		return ErrStore
	}
	return s.db.View(func(tx *bolt.Tx) error {
		state, err := readState(tx)
		if err != nil {
			return err
		}
		if readErr := read(&state); readErr != nil {
			return readErr
		}
		return state.err
	})
}

func (s *Store) changeState(tx *bolt.Tx, change func(*storeState) error) error {
	state, err := readState(tx)
	if err != nil {
		return err
	}
	changeErr := change(&state)
	if state.err != nil {
		return state.err
	}
	if changeErr != nil {
		return changeErr
	}
	if err := writeState(tx, state); err != nil {
		return err
	}
	if s.beforeCommit != nil {
		return s.beforeCommit()
	}
	return nil
}

func knownStoreError(err error) bool {
	if err == nil {
		return true
	}
	for _, known := range []error{ErrCapacity, ErrBinding, ErrConflict, ErrDeferred, ErrSchema} {
		if errors.Is(err, known) {
			return true
		}
	}
	return false
}

// Submit records an event and every deterministic effect in one durable transaction.
// It returns unknown after an I/O failure and refuses more work until reopen.
func (s *Store) Submit(event Event) SubmitResult {
	if !event.valid() {
		return storeFailure(event.ID, ErrSchema)
	}
	var result SubmitResult
	err := s.update(func(state *storeState) error {
		var acceptErr error
		result, acceptErr = state.submit(event, s.random, s.now().UTC())
		if acceptErr != nil {
			return acceptErr
		}
		return checkStoredResult(result)
	})
	if err != nil {
		return storeFailure(event.ID, err)
	}
	return result
}

func (s *storeState) submit(event Event, random io.Reader, now time.Time) (SubmitResult, error) {
	event = Sanitize(event, s.Consents)
	if err := checkStoredEvent(event); err != nil {
		return SubmitResult{}, err
	}
	identity, err := immutableIdentity(event)
	if err != nil {
		return SubmitResult{}, ErrSchema
	}
	if _, found := s.findRecord(event.ID); found {
		return s.existing(event, identity)
	}
	return s.record(event, identity, random, now)
}

func (s *storeState) existing(event Event, identity string) (SubmitResult, error) {
	old, _ := s.findRecord(event.ID)
	if identity != old.Identity {
		return SubmitResult{}, ErrConflict
	}
	restricted := restrictRetry(old.Result.Record.Event, event)
	s.NeedsRewrite = s.NeedsRewrite || dropsContent(old.Result.Record.Event, restricted)
	old.Result.Record.Event = restricted
	s.putRecord(event.ID, old)
	return SubmitResult{EventID: event.ID, Outcome: OutcomeExisting, Durable: &old.Result}, nil
}

func (s *storeState) record(event Event, identity string, random io.Reader, now time.Time) (SubmitResult, error) {
	if s.counters.Records >= MaxStoreRecords {
		return SubmitResult{}, ErrCapacity
	}
	first, err := s.firstPending(event, identity)
	if err != nil {
		return SubmitResult{}, err
	}
	effect, err := s.accept(first, random)
	if err != nil {
		return SubmitResult{}, err
	}
	result := DurableResult{Record: Record{Event: first, RecordedAt: now, Late: effect.late}, Issued: effect.issued}
	s.putRecord(event.ID, storedRecord{Identity: identity, Result: result})
	return SubmitResult{EventID: event.ID, Outcome: OutcomeRecorded, Durable: &result}, nil
}

// A pending copy is already first-write-wins, even before record ingest.
func (s *storeState) firstPending(event Event, identity string) (Event, error) {
	pending, found := s.findPending(event.ID)
	if !found {
		return event, nil
	}
	pendingIdentity, err := immutableIdentity(pending)
	if err != nil || pendingIdentity != identity {
		return Event{}, ErrConflict
	}
	restricted := restrictRetry(pending, event)
	s.NeedsRewrite = s.NeedsRewrite || dropsContent(pending, restricted)
	s.putPending(restricted)
	return restricted, nil
}

func storeFailure(id EventID, err error) SubmitResult {
	if errors.Is(err, ErrStore) {
		return SubmitResult{EventID: id, Outcome: OutcomeUnknown}
	}
	gap := Gap{Reason: GapInvalid, Remedy: RemedyCorrect}
	switch {
	case errors.Is(err, ErrCapacity):
		gap = Gap{Reason: GapCapacity, Remedy: RemedyRetry}
	case errors.Is(err, ErrBinding):
		gap = Gap{Reason: GapBinding, Remedy: RemedyBind}
	case errors.Is(err, ErrConflict):
		gap = Gap{Reason: GapConflict, Remedy: RemedyCorrect}
	case errors.Is(err, ErrDeferred):
		gap = Gap{Reason: GapUnavailable, Remedy: RemedyRetry}
	}
	return SubmitResult{EventID: id, Outcome: OutcomeRejected, Gap: &gap}
}

// SetConsents persists current policy and removes disallowed content from all
// records and pending copies in the same transaction. This is logical removal,
// not physical erasure of bbolt free pages or filesystem snapshots.
func (s *Store) SetConsents(consents Consents) error {
	return s.update(func(state *storeState) error { state.Consents = consents; return state.restrictContent() })
}

// DeleteContent is explicit payload retention. It retains non-content event,
// retry, issuance, accepted-call and revocation state. It is not full erasure.
func (s *Store) DeleteContent(id EventID) error {
	return s.update(func(state *storeState) error {
		if record, found := state.findRecord(id); found {
			restricted := Sanitize(record.Result.Record.Event, Consents{})
			state.NeedsRewrite = state.NeedsRewrite || dropsContent(record.Result.Record.Event, restricted)
			record.Result.Record.Event = restricted
			state.putRecord(id, record)
		}
		if event, found := state.findPending(id); found {
			restricted := Sanitize(event, Consents{})
			state.NeedsRewrite = state.NeedsRewrite || dropsContent(event, restricted)
			state.putPending(restricted)
		}
		return nil
	})
}

func (s *Store) Lookup(id EventID) (DurableResult, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var result DurableResult
	var found bool
	err := s.view(func(state *storeState) error {
		record, exists := state.findRecord(id)
		if exists && !contentPermitted(record.Result.Record.Event, state.Consents) {
			return ErrStore
		}
		result, found = record.Result, exists
		return nil
	})
	return result, found, err
}

// LiveBinding checks explicit lifecycle state only. It does not expire by age.
func (s *Store) LiveBinding(query FeedbackQuery) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil || s.failed {
		return false, ErrStore
	}
	return s.liveBindingUnlocked(query)
}

func (s *Store) liveBindingUnlocked(query FeedbackQuery) (bool, error) {
	var live bool
	err := s.view(func(state *storeState) error {
		live = query.valid() && state.liveBinding(query)
		return nil
	})
	return live, err
}
