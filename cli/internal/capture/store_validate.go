package capture

import (
	"bytes"

	bolt "go.etcd.io/bbolt"
)

func (c storeCounters) valid() bool {
	return c.Records >= 0 && c.Records <= MaxStoreRecords && c.Pending >= 0 && c.Pending <= MaxPendingItems &&
		c.PendingBytes >= 0 && c.PendingBytes <= MaxPendingBytes
}

// Recovery checks required buckets, counters and key structure without decoding
// every historical record payload. Individual rows are validated when loaded.
func verifyStore(tx *bolt.Tx) error {
	for _, name := range storeBuckets() {
		if tx.Bucket([]byte(name)) == nil {
			return ErrStore
		}
	}
	state, err := readState(tx)
	if err != nil {
		return err
	}
	if countErr := state.verifyCounts(); countErr != nil {
		return countErr
	}
	if recordErr := state.verifyRecordKeys(); recordErr != nil {
		return recordErr
	}
	if pendingErr := state.verifyPendingSizes(); pendingErr != nil {
		return pendingErr
	}
	return state.verifyIndexKeys()
}

func (s *storeState) verifyCounts() error {
	records := s.tx.Bucket([]byte("records")).Stats().KeyN
	retries := s.tx.Bucket([]byte("retry")).Stats().KeyN
	pending := s.tx.Bucket([]byte("pending")).Stats().KeyN
	if records != s.counters.Records || retries != records || pending != s.counters.Pending {
		return ErrStore
	}
	for _, name := range []string{"sessions", "session-records", "names", "tasks", "bindings", "active-bindings", "calls"} {
		if s.tx.Bucket([]byte(name)).Stats().KeyN > records {
			return ErrStore
		}
	}
	return nil
}

func (s *storeState) verifyRecordKeys() error {
	retries := s.tx.Bucket([]byte("retry"))
	return s.tx.Bucket([]byte("records")).ForEach(func(key []byte, value []byte) error {
		identity := retries.Get(key)
		if !validEventID(string(key)) || len(value) == 0 || len(value) > MaxBodyBytes {
			return ErrStore
		}
		if len(identity) == 0 || len(identity) > MaxBodyBytes {
			return ErrStore
		}
		return nil
	})
}

func (s *storeState) verifyPendingSizes() error {
	size := 0
	err := s.tx.Bucket([]byte("pending")).ForEach(func(key []byte, value []byte) error {
		if !validEventID(string(key)) || len(value) == 0 || len(value) > MaxBodyBytes {
			return ErrStore
		}
		size += len(value)
		return nil
	})
	if err != nil {
		return err
	}
	if size != s.counters.PendingBytes {
		return ErrStore
	}
	return nil
}

func (s *storeState) verifyIndexKeys() error {
	for _, name := range []string{"sessions", "session-records", "names", "tasks", "bindings", "active-bindings", "calls"} {
		if err := s.tx.Bucket([]byte(name)).ForEach(func(key []byte, value []byte) error {
			if len(key) == 0 || len(value) == 0 || len(value) > MaxBodyBytes {
				return ErrStore
			}
			return nil
		}); err != nil {
			return err
		}
	}
	return nil
}

func (s storedSession) valid(key SessionKey) bool {
	return validID(key) && validID(s.RecordID) && validOptionalID(s.NativeID) && (s.NativeID == nil || *s.NativeID == string(key))
}

func contentPermitted(event Event, policy Consents) bool {
	for _, field := range []ContentField{FieldPrompt, FieldCommand, FieldFile} {
		if event.holds(field) && !policy.allows(field) {
			return false
		}
	}
	return true
}

// Explicit privacy changes may scan history. Regular submissions never call it.
func (s *storeState) restrictContent() error {
	if err := s.restrictRecords(); err != nil {
		return err
	}
	return s.restrictPending()
}

func (s *storeState) restrictRecords() error {
	for _, id := range s.eventIDs("records") {
		record, found := s.findRecord(id)
		if !found {
			return ErrStore
		}
		before := record.Result.Record.Event
		restricted := Sanitize(before, s.Consents)
		if dropsContent(before, restricted) {
			s.NeedsRewrite = true
		}
		record.Result.Record.Event = restricted
		s.putRecord(id, record)
	}
	return s.err
}

func (s *storeState) restrictPending() error {
	for _, id := range s.eventIDs("pending") {
		event, found := s.findPending(id)
		if !found {
			return ErrStore
		}
		restricted := Sanitize(event, s.Consents)
		if dropsContent(event, restricted) {
			s.NeedsRewrite = true
		}
		s.putPending(restricted)
	}
	return s.err
}

func (s *storeState) eventIDs(bucket string) []EventID {
	if s.err != nil {
		return nil
	}
	var ids []EventID
	s.err = s.tx.Bucket([]byte(bucket)).ForEach(func(key []byte, _ []byte) error {
		ids = append(ids, EventID(bytes.Clone(key)))
		return nil
	})
	return ids
}
