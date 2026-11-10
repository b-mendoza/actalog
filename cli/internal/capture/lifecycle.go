package capture

import (
	"errors"
	"net"
	"os"
)

// LifecycleResult is an internal owner notification for Task 6. A failed off
// never masquerades as the durable audit that preceded it. The wire remains
// capture-draft-1 and returns a persistence gap; the owner names the failed step.
type LifecycleResult struct {
	EventID    EventID
	FailedStep string
}

// recordOff is private to the lifecycle owner. Store.Submit cannot bypass the
// audit, service-stop, and persistent-off sequence.
func (s *Store) recordOff(event Event) SubmitResult {
	if event.Type != EventCaptureOff || !event.valid() {
		return storeFailure(event.ID, ErrSchema)
	}
	var result SubmitResult
	err := s.update(func(state *storeState) error {
		var recordErr error
		result, recordErr = s.auditOff(state, event)
		return recordErr
	})
	if err != nil {
		return storeFailure(event.ID, err)
	}
	return result
}

func (s *Store) auditOff(state *storeState, event Event) (SubmitResult, error) {
	sanitized := Sanitize(event, state.Consents)
	identity, err := immutableIdentity(sanitized)
	if err != nil {
		return SubmitResult{}, err
	}
	if _, exists := state.findRecord(event.ID); exists {
		return state.existing(sanitized, identity)
	}
	if state.counters.Records >= MaxStoreRecords {
		return SubmitResult{}, ErrCapacity
	}
	if err := s.checkAuditSession(state, sanitized); err != nil {
		return SubmitResult{}, err
	}
	durable := DurableResult{Record: Record{Event: sanitized, RecordedAt: s.now().UTC()}}
	state.putRecord(event.ID, storedRecord{Identity: identity, Result: durable})
	result := SubmitResult{EventID: event.ID, Outcome: OutcomeRecorded, Durable: &durable}
	return result, checkStoredResult(result)
}

func (s *Store) checkAuditSession(state *storeState, event Event) error {
	if event.Session.Key != nil {
		if err := state.sessionFor(event, s.random); err != nil {
			return err
		}
	}
	if !state.validParents(event) {
		return ErrBinding
	}
	return nil
}

func (r *relay) disable(event Event, connection *net.UnixConn) (SubmitResult, bool) {
	fence, err := openControlFile(r.directory, fenceName)
	if err != nil {
		return unavailable(event.ID, GapUnavailable, RemedyRetry), false
	}
	result, stopped := r.disableFenced(event, fence, connection)
	r.transportError(fence.Close())
	return result, stopped
}

func (r *relay) disableFenced(event Event, fence *os.File, connection *net.UnixConn) (SubmitResult, bool) {
	if err := tryLock(fence, true); err != nil {
		return unavailable(event.ID, GapUnavailable, RemedyRetry), false
	}
	// This sole persistence worker freezes replay before the first audit attempt.
	if err := atBoundary(r.options.before, "off-audit"); err != nil {
		return r.offFailed(event.ID, "audit"), false
	}
	result := r.store.recordOff(event)
	if result.Durable == nil {
		r.notifyLifecycle(event.ID, "audit")
		return result, false
	}
	if err := atBoundary(r.options.before, "off-stop"); err != nil {
		return r.offFailed(event.ID, "stop"), false
	}
	if err := r.stopServiceExcept(connection); err != nil {
		return r.offFailed(event.ID, "stop"), true
	}
	if err := persistControl(r.directory, false, r.options.before); err != nil {
		return r.offFailed(event.ID, "persistence"), true
	}
	r.notifyLifecycle(event.ID, "")
	return result, true
}

func (r *relay) notifyLifecycle(id EventID, step string) {
	if r.options.Lifecycle != nil {
		r.options.Lifecycle(LifecycleResult{EventID: id, FailedStep: step})
	}
}

func (r *relay) offFailed(id EventID, step string) SubmitResult {
	r.notifyLifecycle(id, step)
	return unavailable(id, GapPersistence, RemedyInspect)
}

func (r *relay) replayPending() error {
	events, err := r.pendingInventory()
	if err != nil {
		return err
	}
	for len(events) != 0 {
		remaining, progressed, replayErr := r.replayPass(events)
		if replayErr != nil {
			return replayErr
		}
		if !progressed {
			return nil
		}
		events = remaining
	}
	return nil
}

func (r *relay) replayPass(events []Event) ([]Event, bool, error) {
	remaining := make([]Event, 0, len(events))
	progressed := false
	for i := range events {
		event := events[i]
		if hasPendingParent(event, events) {
			remaining = append(remaining, event)
			continue
		}
		recorded, err := r.replayOne(event.ID)
		if err != nil {
			return nil, false, err
		}
		if recorded {
			progressed = true
		} else {
			remaining = append(remaining, event)
		}
	}
	return remaining, progressed, nil
}

func (r *relay) replayOne(id EventID) (bool, error) {
	claim, err := checkEnabled(r.directory.Name(), r.options.before)
	if err != nil {
		return false, err
	}
	result := r.store.Replay(id)
	return result.Durable != nil, claim.close()
}

func hasPendingParent(event Event, events []Event) bool {
	if event.ParentEventID == nil {
		return false
	}
	for i := range events {
		if events[i].ID == *event.ParentEventID {
			return true
		}
	}
	return false
}

var errLaunch = errors.New("capture: launch unavailable")
