package capture

import (
	"bytes"
	"encoding/json"
)

// diskRow is limited to this store's concrete non-content rows and record type.
type diskRow interface {
	storeMetadata | storeCounters | storedSession | storedTask | storedBinding | storedCall | DurableResult
}

func readRow[T diskRow](s *storeState, bucket string, key string) (T, bool) {
	var row T
	raw := s.tx.Bucket([]byte(bucket)).Get([]byte(key))
	if raw == nil {
		return row, false
	}
	if len(raw) > MaxBodyBytes || json.Unmarshal(raw, &row) != nil {
		s.err = ErrStore
		return row, false
	}
	return row, true
}

func putRow[T diskRow](s *storeState, bucket string, key string, row T) {
	if s.err != nil {
		return
	}
	raw, err := json.Marshal(row)
	if err != nil {
		s.err = ErrStore
		return
	}
	s.putBytes(bucket, key, raw)
}

func (s *storeState) putBytes(bucket string, key string, raw []byte) {
	if s.err != nil {
		return
	}
	target := s.tx.Bucket([]byte(bucket))
	if bytes.Equal(target.Get([]byte(key)), raw) {
		return
	}
	s.err = target.Put([]byte(key), raw)
}

func (s *storeState) findRecord(id EventID) (storedRecord, bool) {
	result, found := readRow[DurableResult](s, "records", string(id))
	if !found {
		return storedRecord{}, false
	}
	identity := s.tx.Bucket([]byte("retry")).Get([]byte(id))
	if identity == nil || !result.valid(id) {
		s.err = ErrStore
		return storedRecord{}, false
	}
	actual, err := immutableIdentity(result.Record.Event)
	if err != nil || actual != string(identity) {
		s.err = ErrStore
		return storedRecord{}, false
	}
	return storedRecord{Identity: actual, Result: result}, true
}

func (s *storeState) putRecord(id EventID, record storedRecord) {
	if s.tx.Bucket([]byte("records")).Get([]byte(id)) == nil {
		if s.counters.Records >= MaxStoreRecords {
			s.err = ErrCapacity
			return
		}
		s.counters.Records++
	}
	putRow(s, "records", string(id), record.Result)
	s.putBytes("retry", string(id), []byte(record.Identity))
}

// A replacement that drops content marks the store for a physical rewrite.
func (s *storeState) replaceRecordContent(id EventID, record storedRecord, restricted Event) storedRecord {
	s.NeedsRewrite = s.NeedsRewrite || dropsContent(record.Result.Record.Event, restricted)
	record.Result.Record.Event = restricted
	s.putRecord(id, record)
	return record
}

func (s *storeState) replacePendingContent(old Event, restricted Event) {
	s.NeedsRewrite = s.NeedsRewrite || dropsContent(old, restricted)
	s.putPending(restricted)
}

func (s *storeState) findPending(id EventID) (Event, bool) {
	raw := s.tx.Bucket([]byte("pending")).Get([]byte(id))
	if raw == nil {
		return Event{}, false
	}
	request, err := decodeMessage[Request](raw)
	if err != nil || request.Method != MethodSubmitEvent {
		s.err = ErrStore
		return Event{}, false
	}
	if request.Event.ID != id {
		s.err = ErrStore
		return Event{}, false
	}
	return *request.Event, true
}

func (s *storeState) putPending(event Event) {
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
	if err != nil {
		s.err = ErrCapacity
		return
	}
	raw := frame[FramePrefixBytes:]
	old := s.tx.Bucket([]byte("pending")).Get([]byte(event.ID))
	count := s.counters.Pending
	if old == nil {
		count++
	}
	size := s.counters.PendingBytes - len(old) + len(raw)
	if count > MaxPendingItems || size > MaxPendingBytes {
		s.err = ErrCapacity
		return
	}
	s.counters.Pending, s.counters.PendingBytes = count, size
	s.putBytes("pending", string(event.ID), raw)
}

func (s *storeState) deletePending(id EventID) {
	if s.err != nil {
		return
	}
	bucket := s.tx.Bucket([]byte("pending"))
	raw := bucket.Get([]byte(id))
	if raw == nil {
		return
	}
	s.counters.Pending--
	s.counters.PendingBytes -= len(raw)
	s.err = bucket.Delete([]byte(id))
}

func (s *storeState) findSession(key SessionKey) (storedSession, bool) {
	session, found := readRow[storedSession](s, "sessions", string(key))
	if found && !session.valid(key) {
		s.err = ErrStore
		return storedSession{}, false
	}
	return session, found
}

func (s *storeState) putSession(key SessionKey, session storedSession) {
	putRow(s, "sessions", string(key), session)
	s.putBytes("session-records", string(session.RecordID), []byte(key))
}

func (s *storeState) findName(name string) (SessionKey, bool) {
	raw := s.tx.Bucket([]byte("names")).Get([]byte(name))
	return SessionKey(raw), raw != nil
}

func (s *storeState) putName(name string, key SessionKey) { s.putBytes("names", name, []byte(key)) }

func (s *storeState) findTask(id TaskID) (storedTask, bool) {
	return readRow[storedTask](s, "tasks", string(id))
}

func (s *storeState) putTask(id TaskID, task storedTask) { putRow(s, "tasks", string(id), task) }

func (s *storeState) findBinding(id BindingID) (storedBinding, bool) {
	return readRow[storedBinding](s, "bindings", string(id))
}

func (s *storeState) putBinding(id BindingID, binding storedBinding) {
	putRow(s, "bindings", string(id), binding)
}

func (s *storeState) findCall(key string) (storedCall, bool) {
	return readRow[storedCall](s, "calls", key)
}

func (s *storeState) putCall(key string, call storedCall) { putRow(s, "calls", key, call) }

func (s *storeState) findActiveBinding(binding storedBinding) (BindingID, bool) {
	raw := s.tx.Bucket([]byte("active-bindings")).Get([]byte(bindingKey(binding)))
	return BindingID(raw), raw != nil
}

func (s *storeState) putActiveBinding(id BindingID, binding storedBinding) {
	s.putBytes("active-bindings", bindingKey(binding), []byte(id))
}
