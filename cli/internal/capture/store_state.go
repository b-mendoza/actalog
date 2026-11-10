package capture

import (
	"encoding/json"
	"strings"

	bolt "go.etcd.io/bbolt"
)

const storeSchema = "capture-store-2"

// storeState is scoped to one transaction. Entity reads and writes go directly
// to their keys; it never materializes the complete record history.
type storeState struct {
	tx           *bolt.Tx
	Consents     Consents
	NeedsRewrite bool
	counters     storeCounters
	err          error
}

type storeMetadata struct {
	Schema       string   `json:"schema"`
	Consents     Consents `json:"consents"`
	NeedsRewrite bool     `json:"needs_rewrite"`
}

type storeCounters struct {
	Records      int `json:"records"`
	Pending      int `json:"pending"`
	PendingBytes int `json:"pending_bytes"`
}

type storedRecord struct {
	Identity string
	Result   DurableResult
}

type storedSession struct {
	NativeID *string  `json:"native_id"`
	RecordID RecordID `json:"record_id"`
	Live     bool     `json:"live"`
	Retired  bool     `json:"retired"`
}

type storedTask struct {
	SessionKey SessionKey `json:"session_key"`
	RecordID   RecordID   `json:"record_id"`
	Trigger    Trigger    `json:"trigger"`
	Open       bool       `json:"open"`
	Started    bool       `json:"started"`
}

type storedBinding struct {
	Active     bool       `json:"active"`
	SessionKey SessionKey `json:"session_key"`
	RecordID   RecordID   `json:"record_id"`
	AgentID    string     `json:"agent_id"`
	TaskID     TaskID     `json:"task_id"`
}

type storedCall struct {
	BindingID  BindingID `json:"binding_id"`
	Begin      EventID   `json:"begin"`
	Completion *EventID  `json:"completion"`
}

// Identity excludes every content byte, consent and redaction, not a content hash.
func immutableIdentity(event Event) (string, error) {
	event.Data = Data{Class: ClassMetadata, Redactions: []Redaction{}}
	if event.Task != nil {
		event.Task = &TaskControl{Trigger: event.Task.Trigger}
	}
	raw, err := json.Marshal(event)
	return string(raw), err
}

func callKey(event Event) string {
	return strings.Join([]string{string(*event.Session.Key), event.Session.AgentID, string(*event.TaskID), string(*event.CallID)}, "\x00")
}

func bindingKey(binding storedBinding) string {
	return strings.Join([]string{string(binding.SessionKey), binding.AgentID, string(binding.TaskID)}, "\x00")
}

func (s *storeState) liveBinding(query FeedbackQuery) bool {
	session, found := s.findSession(query.SessionKey)
	if !found || !session.live() {
		return false
	}
	task, found := s.findTask(query.TaskID)
	if !found || !task.Open || !task.Started {
		return false
	}
	binding, found := s.findBinding(query.BindingID)
	return found && binding.Active && binding.matches(query, session.RecordID)
}

func (s storedSession) live() bool { return s.Live && !s.Retired }

func (b storedBinding) matches(query FeedbackQuery, record RecordID) bool {
	return b.SessionKey == query.SessionKey && b.AgentID == query.AgentID && b.TaskID == query.TaskID && b.RecordID == record
}
