package capture

import (
	"cmp"
	"slices"

	bolt "go.etcd.io/bbolt"
)

// replayInventory validates each bounded pending row independently. A malformed
// row stays on disk and produces an owner notification. It cannot poison the
// transaction state used to ingest unrelated valid rows. Global DB structure
// and counters still have to pass OpenStore's integrity checks first.
func (s *Store) replayInventory() ([]Event, []EventID, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var events []Event
	var invalid []EventID
	err := s.db.View(func(tx *bolt.Tx) error {
		state, readErr := readState(tx)
		if readErr != nil {
			return readErr
		}
		return tx.Bucket([]byte("pending")).ForEach(func(key []byte, raw []byte) error {
			id := EventID(key)
			request, decodeErr := decodeMessage[Request](raw)
			if valid := decodeErr == nil && pendingIdentityMatches(request, id); !valid {
				invalid = append(invalid, id)
				return nil
			}
			events = append(events, Sanitize(*request.Event, state.Consents))
			return nil
		})
	})
	slices.SortFunc(events, func(a Event, b Event) int { return cmp.Compare(a.ID, b.ID) })
	return events, invalid, err
}

func pendingIdentityMatches(request Request, id EventID) bool {
	return request.Method == MethodSubmitEvent && request.Event != nil && request.Event.ID == id
}

func (r *relay) pendingInventory() ([]Event, error) {
	events, invalid, err := r.store.replayInventory()
	if err != nil {
		return nil, err
	}
	if r.options.PendingResult != nil {
		for _, id := range invalid {
			r.options.PendingResult(unavailable(id, GapPersistence, RemedyInspect))
		}
	}
	return events, nil
}
