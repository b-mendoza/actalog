// Package capture implements the provisional capture contract, durable
// record store and private Unix-socket relay. It does not export telemetry.
package capture

import "time"

// Version identifies the wire and record schema together. This is not a released v1.
// Change it in the same commit as the fixtures in testdata.
const Version = "capture-draft-1"

type (
	EventID         string
	CallID          string
	SessionKey      string
	RecordID        string
	TaskID          string
	BindingID       string
	FeedbackID      string
	Method          string
	EventType       string
	ActionPhase     string
	Trigger         string
	DataClass       string
	ContentField    string
	RedactionAction string
	Outcome         string
	FeedbackStatus  string
	GapReason       string
	Remedy          string
)

// The relay has exactly these two methods. Every session and task control
// operation is an event variant inside MethodSubmitEvent.
const (
	MethodSubmitEvent Method = "submit-event"
	MethodGetFeedback Method = "get-feedback"
)

// Each event type selects one fixed variant. See the rules table in the capture contract.
const (
	EventBootstrap     EventType = "session-bootstrap"
	EventTaskIssue     EventType = "task-issue"
	EventTaskStart     EventType = "task-start"
	EventBind          EventType = "bind"
	EventTaskClose     EventType = "task-close"
	EventSessionClear  EventType = "session-clear"
	EventSessionResume EventType = "session-resume"
	EventSessionFork   EventType = "session-fork"
	EventSessionEnd    EventType = "session-end"
	EventKeyRetire     EventType = "key-retire"
	EventCaptureOn     EventType = "capture-on"
	EventCaptureOff    EventType = "capture-off"
	EventAction        EventType = "action"
	EventMetadata      EventType = "metadata"
	EventFailure       EventType = "failure"
)

const (
	ActionBegin       ActionPhase     = "begin"
	ActionComplete    ActionPhase     = "complete"
	TriggerChat       Trigger         = "chat"
	TriggerRoutine    Trigger         = "routine"
	TriggerWebhook    Trigger         = "webhook"
	TriggerXTag       Trigger         = "x-tag"
	TriggerEmail      Trigger         = "email"
	ClassMetadata     DataClass       = "metadata"
	ClassContent      DataClass       = "content"
	FieldPrompt       ContentField    = "prompt"
	FieldCommand      ContentField    = "command"
	FieldFile         ContentField    = "file"
	RedactionRemoved  RedactionAction = "removed"
	RedactionMasked   RedactionAction = "masked"
	FeedbackAbsent    FeedbackStatus  = "absent"
	FeedbackAvailable FeedbackStatus  = "available"
	FeedbackGap       FeedbackStatus  = "gap"
	GapInvalid        GapReason       = "invalid-input"
	GapUnavailable    GapReason       = "unavailable"
	GapCapacity       GapReason       = "capacity"
	GapConflict       GapReason       = "identity-conflict"
	GapBinding        GapReason       = "invalid-binding"
	GapDisabled       GapReason       = "disabled"
	GapPersistence    GapReason       = "persistence-failed"
	RemedyCorrect     Remedy          = "correct-input"
	RemedyRetry       Remedy          = "retry-same-event"
	RemedySetup       Remedy          = "run-setup-or-repair"
	RemedyBind        Remedy          = "obtain-live-binding"
	RemedyEnable      Remedy          = "explicitly-enable-capture"
	RemedyInspect     Remedy          = "inspect-local-storage"
	OutcomePending    Outcome         = "pending"
	OutcomeUnknown    Outcome         = "unknown"
	OutcomeSpooled    Outcome         = "durably-spooled"
	OutcomeRecorded   Outcome         = "durably-recorded"
	OutcomeExisting   Outcome         = "existing-result"
	OutcomeRejected   Outcome         = "rejected-gap"
)

// Request carries one method call. All wire fields are mandatory. A nil pointer
// encodes explicit absence as null. Exactly the member that matches Method is non-nil.
type Request struct {
	Version  string         `json:"version"`
	Method   Method         `json:"method"`
	Event    *Event         `json:"event"`
	Feedback *FeedbackQuery `json:"feedback"`
}

// Event is one record. The relay issues task IDs, binding IDs, bootstrap keys, and
// session-record IDs. A request cannot propose them, so the issued fields are absent
// until the owner returns them in an IssuedResult.
type Event struct {
	ID            EventID      `json:"id"`
	Type          EventType    `json:"type"`
	CallID        *CallID      `json:"call_id"`
	ParentEventID *EventID     `json:"parent_event_id"`
	ParentCallID  *CallID      `json:"parent_call_id"`
	Surface       string       `json:"surface"`
	Tool          *string      `json:"tool"`
	Timestamp     time.Time    `json:"timestamp"`
	Session       SessionRef   `json:"session"`
	TaskID        *TaskID      `json:"task_id"`
	BindingID     *BindingID   `json:"binding_id"`
	Data          Data         `json:"data"`
	FeedbackID    *FeedbackID  `json:"feedback_id"`
	Bootstrap     *Bootstrap   `json:"bootstrap"`
	Task          *TaskControl `json:"task"`
	Link          *SessionLink `json:"link"`
	Action        *Action      `json:"action"`
}

// SessionRef names the session and agent. Key is the correlation key. It equals
// NativeID when the integration has a native session ID. Key is correlation, not authentication.
type SessionRef struct {
	Key          *SessionKey `json:"key"`
	NativeID     *string     `json:"native_id"`
	AgentID      string      `json:"agent_id"`
	NativeRunID  *string     `json:"native_run_id"`
	NativeChatID *string     `json:"native_chat_id"`
	RecordID     *RecordID   `json:"record_id"`
}

// Bootstrap asks the relay to issue a session key. The cooperative name is identity metadata.
type Bootstrap struct {
	CooperativeName string `json:"cooperative_name"`
}

// TaskControl carries the trigger of a task-issue or task-start event.
// Instructions are prompt content and need prompt consent.
type TaskControl struct {
	Trigger      Trigger `json:"trigger"`
	Instructions *string `json:"instructions"`
}

// SessionLink points a clear, resume, or fork event at its parent session record.
type SessionLink struct {
	ParentRecordID RecordID `json:"parent_record_id"`
}

// Action marks the phase of one tool call.
type Action struct {
	Phase ActionPhase `json:"phase"`
}

// Data holds the data class, the independent content consents, the content that
// those consents allow, and the redaction record. Class is content exactly when
// the event carries at least one content value.
type Data struct {
	Class      DataClass   `json:"class"`
	Consents   Consents    `json:"consents"`
	Content    Content     `json:"content"`
	Redactions []Redaction `json:"redactions"`
}

// Consents are independent. One consent never enables another content field.
type Consents struct {
	Prompt  bool `json:"prompt"`
	Command bool `json:"command"`
	File    bool `json:"file"`
}

// Content holds verbatim content. A nil value is explicit absence.
type Content struct {
	Prompt  *string `json:"prompt"`
	Command *string `json:"command"`
	File    *string `json:"file"`
}

// Redaction records that a field was removed or masked before the boundary.
type Redaction struct {
	Field  ContentField    `json:"field"`
	Action RedactionAction `json:"action"`
}

// FeedbackQuery carries a complete binding, not a "latest task" lookup.
type FeedbackQuery struct {
	SessionKey SessionKey `json:"session_key"`
	AgentID    string     `json:"agent_id"`
	TaskID     TaskID     `json:"task_id"`
	BindingID  BindingID  `json:"binding_id"`
}

// Response answers one Request. Exactly the member that matches Method is non-nil.
type Response struct {
	Version  string          `json:"version"`
	Method   Method          `json:"method"`
	Submit   *SubmitResult   `json:"submit"`
	Feedback *FeedbackResult `json:"feedback"`
}

// SubmitResult reports the outcome of one event. Durable is non-nil exactly for
// OutcomeRecorded and OutcomeExisting. Gap is non-nil exactly for OutcomeRejected.
type SubmitResult struct {
	EventID EventID        `json:"event_id"`
	Outcome Outcome        `json:"outcome"`
	Durable *DurableResult `json:"durable"`
	Gap     *Gap           `json:"gap"`
}

// DurableResult is a claim by the owner after its durable boundary, not a receipt
// produced by this codec. Existing results carry the currently permitted view.
type DurableResult struct {
	Record Record        `json:"record"`
	Issued *IssuedResult `json:"issued"`
}

// Record is the stored view of an event.
type Record struct {
	Event      Event     `json:"event"`
	RecordedAt time.Time `json:"recorded_at"`
	Late       bool      `json:"late"`
}

// IssuedResult holds the identifiers that the relay issued for a control event.
type IssuedResult struct {
	SessionKey      *SessionKey `json:"session_key"`
	TaskID          *TaskID     `json:"task_id"`
	BindingID       *BindingID  `json:"binding_id"`
	SessionRecordID *RecordID   `json:"session_record_id"`
}

// FeedbackResult reports one feedback read. Item is non-nil exactly when Status is
// FeedbackAvailable. Gap is non-nil exactly when Status is FeedbackGap.
type FeedbackResult struct {
	Status FeedbackStatus `json:"status"`
	Item   *Feedback      `json:"item"`
	Gap    *Gap           `json:"gap"`
}

// Feedback is one item for one complete binding.
type Feedback struct {
	ID      FeedbackID    `json:"id"`
	Binding FeedbackQuery `json:"binding"`
	Text    string        `json:"text"`
}

// Gap states why capture did not complete and what the caller can do next.
type Gap struct {
	Reason GapReason `json:"reason"`
	Remedy Remedy    `json:"remedy"`
}

// WireError never includes rejected input, transport paths, or library errors.
type WireError string

func (e WireError) Error() string { return string(e) }

const (
	ErrFrame     WireError = "capture: invalid frame"
	ErrSchema    WireError = "capture: invalid schema"
	ErrVersion   WireError = "capture: unsupported version"
	ErrMethod    WireError = "capture: unsupported method"
	ErrTransport WireError = "capture: transport failed"
)
