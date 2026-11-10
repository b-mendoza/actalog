package capture

import (
	"cmp"
	"slices"

	bolt "go.etcd.io/bbolt"
)

// SavePending durably saves an eligible sanitized event without applying its
// issuance or binding effects. It is owner-only; it is not a hook-side spool.
// Action events must use Submit and cannot be queued before valid attribution.
func (s *Store) SavePending(event Event) SubmitResult {
	if !event.valid() {
		return storeFailure(event.ID, ErrSchema)
	}
	var result SubmitResult
	err := s.update(func(state *storeState) error {
		var stageErr error
		result, stageErr = state.stagePending(event)
		return stageErr
	})
	if err != nil {
		return storeFailure(event.ID, err)
	}
	return result
}

func (s *storeState) stagePending(event Event) (SubmitResult, error) {
	event = Sanitize(event, s.Consents)
	if err := checkStoredEvent(event); err != nil {
		return SubmitResult{}, err
	}
	if event.Type == EventAction {
		return SubmitResult{}, ErrSchema
	}
	if event.Type == EventCaptureOn || event.Type == EventCaptureOff {
		return SubmitResult{}, ErrDeferred
	}
	identity, err := immutableIdentity(event)
	if err != nil {
		return SubmitResult{}, ErrSchema
	}
	if _, found := s.findRecord(event.ID); found {
		return s.existing(event, identity)
	}
	if s.retiredFor(event) {
		return SubmitResult{}, ErrBinding
	}
	return s.keepPending(event, identity)
}

func (s *storeState) retiredFor(event Event) bool {
	if event.Session.Key != nil {
		session, _ := s.findSession(*event.Session.Key)
		return session.Retired
	}
	if event.Bootstrap != nil {
		key, _ := s.findName(event.Surface + "\x00" + event.Bootstrap.CooperativeName)
		session, _ := s.findSession(key)
		return session.Retired
	}
	return false
}

func (s *storeState) keepPending(event Event, identity string) (SubmitResult, error) {
	_, found := s.findPending(event.ID)
	if !found && s.counters.Pending >= MaxPendingItems {
		return SubmitResult{}, ErrCapacity
	}
	first, err := s.firstPending(event, identity)
	if err != nil {
		return SubmitResult{}, err
	}
	s.putPending(first)
	return SubmitResult{EventID: event.ID, Outcome: OutcomeSpooled}, nil
}

// Replay ingests one pending event and removes it in the same transaction.
// A direct Submit may already have committed it before a process lost its reply.
// In that case Replay returns the original, currently permitted durable result.
// Failure leaves the pending item intact; nothing ages out or gets evicted.
func (s *Store) Replay(id EventID) SubmitResult {
	var result SubmitResult
	err := s.update(func(state *storeState) error {
		event, found := state.findPending(id)
		if !found {
			return ErrSchema
		}
		var submitErr error
		result, submitErr = state.submit(event, s.random, s.now().UTC())
		if submitErr != nil {
			return submitErr
		}
		if resultErr := checkStoredResult(result); resultErr != nil {
			return resultErr
		}
		state.deletePending(id)
		return nil
	})
	if err != nil {
		return storeFailure(id, err)
	}
	return result
}

// Pending returns detached, sanitized records in a stable order. The future
// owner chooses causal replay order; this list does not infer it from timestamps.
func (s *Store) Pending() ([]Event, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil || s.failed {
		return nil, ErrStore
	}
	var events []Event
	err := s.db.View(func(tx *bolt.Tx) error {
		state, readErr := readState(tx)
		if readErr != nil {
			return readErr
		}
		events = make([]Event, 0, state.counters.Pending)
		err := tx.Bucket([]byte("pending")).ForEach(func(key []byte, _ []byte) error {
			event, found := state.findPending(EventID(key))
			if !found {
				return ErrStore
			}
			events = append(events, Sanitize(event, state.Consents))
			return state.err
		})
		return err
	})
	slices.SortFunc(events, func(a Event, b Event) int { return cmp.Compare(a.ID, b.ID) })
	return events, err
}
