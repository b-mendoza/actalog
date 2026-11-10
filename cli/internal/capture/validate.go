package capture

import (
	"slices"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
)

// maxIdentifierBytes bounds every caller-chosen identifier so that a metadata
// field cannot carry free text.
const maxIdentifierBytes = 128

// presence states whether a field must, may, or must not carry a value.
// The zero value is strict, so a rule lists only the fields that an event can carry.
type presence uint8

const (
	absent presence = iota
	optional
	required
)

func (p presence) allows(present bool) bool {
	if p == required {
		return present
	}
	if p == absent {
		return !present
	}

	return true
}

type payloadKind uint8

const (
	payloadNone payloadKind = iota
	payloadBootstrap
	payloadTask
	payloadLink
	payloadAction
)

// eventRule is the fixed variant of one event type. A paired rule requires the
// task ID and the binding ID together or not at all.
type eventRule struct {
	session presence
	task    presence
	binding presence
	call    presence
	paired  bool
	payload payloadKind
}

// eventRules is read-only. The relay issues the task ID, binding ID, and session
// key, so a request never carries them for the event that creates them.
var eventRules = map[EventType]eventRule{
	EventBootstrap:     {payload: payloadBootstrap},
	EventTaskIssue:     {session: required, payload: payloadTask},
	EventTaskStart:     {session: required, task: optional, payload: payloadTask},
	EventBind:          {session: required, task: required},
	EventTaskClose:     {session: required, task: required, binding: required},
	EventSessionClear:  {session: required, payload: payloadLink},
	EventSessionResume: {session: required, payload: payloadLink},
	EventSessionFork:   {session: required, payload: payloadLink},
	EventSessionEnd:    {session: required},
	EventKeyRetire:     {session: required},
	EventCaptureOn:     {session: optional},
	EventCaptureOff:    {session: optional},
	EventAction: {
		session: required, task: required, binding: required, call: required,
		payload: payloadAction,
	},
	EventMetadata: {session: required, task: optional, binding: optional, call: optional, paired: true},
	EventFailure:  {session: required, task: optional, binding: optional, call: optional, paired: true},
}

// issuedRule states which identifiers the relay returns for one control event.
type issuedRule struct {
	sessionKey presence
	taskID     presence
	bindingID  presence
	recordID   presence
}

// issuedRules is read-only. An empty rule means that the event type issues nothing.
var issuedRules = map[EventType]issuedRule{
	EventBootstrap:     {sessionKey: required, recordID: required},
	EventTaskIssue:     {taskID: required, recordID: optional},
	EventTaskStart:     {taskID: required, bindingID: required, recordID: optional},
	EventBind:          {bindingID: required, recordID: optional},
	EventTaskClose:     {},
	EventSessionClear:  {recordID: required},
	EventSessionResume: {recordID: required},
	EventSessionFork:   {recordID: required},
	EventSessionEnd:    {},
	EventKeyRetire:     {},
	EventCaptureOn:     {},
	EventCaptureOff:    {},
	EventAction:        {},
	EventMetadata:      {},
	EventFailure:       {},
}

// gapRemedies is read-only. It pairs each gap reason with the remedies that fit it.
var gapRemedies = map[GapReason][]Remedy{
	GapInvalid:     {RemedyCorrect},
	GapUnavailable: {RemedySetup, RemedyRetry},
	GapCapacity:    {RemedyRetry},
	GapConflict:    {RemedyCorrect},
	GapBinding:     {RemedyBind},
	GapDisabled:    {RemedyEnable},
	GapPersistence: {RemedyInspect, RemedyRetry},
}

func knownMethod(method Method) bool {
	return method == MethodSubmitEvent || method == MethodGetFeedback
}

func (r Request) validate() error {
	if r.Version != Version {
		return ErrVersion
	}
	if !knownMethod(r.Method) {
		return ErrMethod
	}
	if !r.membersValid() {
		return ErrSchema
	}

	return nil
}

func (r Request) membersValid() bool {
	if r.Method == MethodSubmitEvent {
		return r.Event != nil && r.Feedback == nil && r.Event.valid()
	}

	return r.Feedback != nil && r.Event == nil && r.Feedback.valid()
}

func (r Response) validate() error {
	if r.Version != Version {
		return ErrVersion
	}
	if !knownMethod(r.Method) {
		return ErrMethod
	}
	if !r.membersValid() {
		return ErrSchema
	}

	return nil
}

func (r Response) membersValid() bool {
	if r.Method == MethodSubmitEvent {
		return r.Submit != nil && r.Feedback == nil && r.Submit.valid()
	}

	return r.Feedback != nil && r.Submit == nil && r.Feedback.valid()
}

func (e Event) valid() bool {
	rule, known := eventRules[e.Type]

	return known && rule.allows(e) && e.identifiersValid() && e.Session.valid() &&
		e.payloadValid(rule) && e.dataValid() && validTime(e.Timestamp)
}

func (r eventRule) allows(e Event) bool {
	return r.session.allows(e.Session.Key != nil) &&
		r.task.allows(e.TaskID != nil) &&
		r.binding.allows(e.BindingID != nil) &&
		r.call.allows(e.CallID != nil) &&
		r.callLinksAllowed(e) &&
		r.bindingAllowed(e)
}

func (r eventRule) callLinksAllowed(e Event) bool {
	if r.call == absent && (e.ParentEventID != nil || e.ParentCallID != nil) {
		return false
	}

	return e.ParentCallID == nil || e.CallID != nil
}

func (r eventRule) bindingAllowed(e Event) bool {
	if e.BindingID != nil && e.TaskID == nil {
		return false
	}

	return !r.paired || (e.TaskID != nil) == (e.BindingID != nil)
}

func (e Event) identifiersValid() bool {
	return validEventID(e.ID) && validOptionalEventID(e.ParentEventID) &&
		validOptionalID(e.CallID) && validOptionalID(e.ParentCallID) &&
		validID(e.Surface) && validOptionalID(e.Tool) && e.bindingIdentifiersValid()
}

func (e Event) bindingIdentifiersValid() bool {
	return validOptionalID(e.TaskID) && validOptionalID(e.BindingID) && validOptionalID(e.FeedbackID)
}

func (s SessionRef) valid() bool {
	return validID(s.AgentID) && validOptionalID(s.Key) && validOptionalID(s.NativeID) &&
		validOptionalID(s.NativeRunID) && validOptionalID(s.NativeChatID) &&
		validOptionalID(s.RecordID) && s.nativeMatchesKey()
}

// nativeMatchesKey keeps the native session ID as the session key when one exists.
func (s SessionRef) nativeMatchesKey() bool {
	if s.NativeID == nil {
		return true
	}

	return s.Key != nil && string(*s.Key) == *s.NativeID
}

func (e Event) payloadValid(rule eventRule) bool {
	return e.payloadsMatch(rule.payload) && e.payloadFieldsValid()
}

// payloadsMatch requires the one payload that the rule names and no other.
func (e Event) payloadsMatch(want payloadKind) bool {
	set := [...]bool{
		payloadBootstrap: e.Bootstrap != nil,
		payloadTask:      e.Task != nil,
		payloadLink:      e.Link != nil,
		payloadAction:    e.Action != nil,
	}
	for kind := payloadBootstrap; kind <= payloadAction; kind++ {
		if set[kind] != (kind == want) {
			return false
		}
	}

	return true
}

func (e Event) payloadFieldsValid() bool {
	phases := []ActionPhase{ActionBegin, ActionComplete}
	triggers := []Trigger{TriggerChat, TriggerRoutine, TriggerWebhook, TriggerXTag, TriggerEmail}

	return (e.Bootstrap == nil || validID(e.Bootstrap.CooperativeName)) &&
		(e.Task == nil || slices.Contains(triggers, e.Task.Trigger)) &&
		(e.Link == nil || validID(e.Link.ParentRecordID)) &&
		(e.Action == nil || slices.Contains(phases, e.Action.Phase))
}

func (e Event) dataValid() bool {
	classes := []DataClass{ClassMetadata, ClassContent}

	return slices.Contains(classes, e.Data.Class) && e.Data.Redactions != nil &&
		e.contentValid() && e.redactionsValid()
}

// holds reports whether the event carries verbatim content of one kind. Task
// instructions are prompt content.
func (e Event) holds(field ContentField) bool {
	switch field {
	case FieldPrompt:
		return e.Data.Content.Prompt != nil || (e.Task != nil && e.Task.Instructions != nil)
	case FieldCommand:
		return e.Data.Content.Command != nil
	case FieldFile:
		return e.Data.Content.File != nil
	}

	return false
}

func (c Consents) allows(field ContentField) bool {
	switch field {
	case FieldPrompt:
		return c.Prompt
	case FieldCommand:
		return c.Command
	case FieldFile:
		return c.File
	}

	return false
}

// contentValid requires a consent for each content value and a content class
// exactly when the event carries content.
func (e Event) contentValid() bool {
	holdsContent := false
	for _, field := range []ContentField{FieldPrompt, FieldCommand, FieldFile} {
		if !e.holds(field) {
			continue
		}
		if !e.Data.Consents.allows(field) {
			return false
		}
		holdsContent = true
	}

	return holdsContent == (e.Data.Class == ClassContent)
}

// redactionsValid allows each field once. A removed field leaves no content behind.
func (e Event) redactionsValid() bool {
	fields := []ContentField{FieldPrompt, FieldCommand, FieldFile}
	actions := []RedactionAction{RedactionRemoved, RedactionMasked}
	var seen []ContentField
	for _, redaction := range e.Data.Redactions {
		if slices.Contains(seen, redaction.Field) || !slices.Contains(fields, redaction.Field) ||
			!slices.Contains(actions, redaction.Action) {
			return false
		}
		seen = append(seen, redaction.Field)
		if redaction.Action == RedactionRemoved && e.holds(redaction.Field) {
			return false
		}
	}

	return true
}

func (q FeedbackQuery) valid() bool {
	return validID(q.SessionKey) && validID(q.AgentID) && validID(q.TaskID) && validID(q.BindingID)
}

func (s SubmitResult) valid() bool {
	outcomes := []Outcome{
		OutcomePending, OutcomeUnknown, OutcomeSpooled,
		OutcomeRecorded, OutcomeExisting, OutcomeRejected,
	}
	durable := s.Outcome == OutcomeRecorded || s.Outcome == OutcomeExisting

	return slices.Contains(outcomes, s.Outcome) && validEventID(s.EventID) &&
		(s.Durable != nil) == durable && (s.Gap != nil) == (s.Outcome == OutcomeRejected) &&
		s.partsValid()
}

func (s SubmitResult) partsValid() bool {
	return (s.Durable == nil || s.Durable.valid(s.EventID)) && (s.Gap == nil || s.Gap.valid())
}

func (d DurableResult) valid(id EventID) bool {
	return d.Record.Event.ID == id && d.Record.valid() && d.issuedValid()
}

func (r Record) valid() bool {
	return r.Event.valid() && validTime(r.RecordedAt) && (!r.Late || r.Event.completes())
}

// completes reports whether the event is a completion, the only event that can be late.
func (e Event) completes() bool {
	return e.Type == EventAction && e.Action != nil && e.Action.Phase == ActionComplete
}

// issuedValid requires an issued result exactly for the event types that issue one.
func (d DurableResult) issuedValid() bool {
	rule := issuedRules[d.Record.Event.Type]
	issues := rule != issuedRule{}
	if d.Issued == nil {
		return !issues
	}

	return issues && rule.allows(*d.Issued) && d.Issued.valid()
}

func (r issuedRule) allows(issued IssuedResult) bool {
	return r.sessionKey.allows(issued.SessionKey != nil) &&
		r.taskID.allows(issued.TaskID != nil) &&
		r.bindingID.allows(issued.BindingID != nil) &&
		r.recordID.allows(issued.SessionRecordID != nil)
}

func (i IssuedResult) valid() bool {
	return validOptionalID(i.SessionKey) && validOptionalID(i.TaskID) &&
		validOptionalID(i.BindingID) && validOptionalID(i.SessionRecordID)
}

func (g Gap) valid() bool {
	return slices.Contains(gapRemedies[g.Reason], g.Remedy)
}

func (f FeedbackResult) valid() bool {
	statuses := []FeedbackStatus{FeedbackAbsent, FeedbackAvailable, FeedbackGap}

	return slices.Contains(statuses, f.Status) &&
		(f.Item != nil) == (f.Status == FeedbackAvailable) &&
		(f.Gap != nil) == (f.Status == FeedbackGap) &&
		(f.Item == nil || f.Item.valid()) && (f.Gap == nil || f.Gap.valid())
}

func (f Feedback) valid() bool {
	return validID(f.ID) && f.Binding.valid() && f.Text != ""
}

// validTime accepts only a set time in UTC, so the wire form always ends in Z.
func validTime(value time.Time) bool {
	return !value.IsZero() && value.Location() == time.UTC
}

// validID accepts a short ASCII name that starts with a letter or digit. It
// rejects spaces and other free text.
func validID[T ~string](value T) bool {
	text := string(value)
	if text == "" || len(text) > maxIdentifierBytes {
		return false
	}
	for index, character := range text {
		if !identifierRune(character, index == 0) {
			return false
		}
	}

	return true
}

func identifierRune(character rune, first bool) bool {
	alphanumeric := unicode.IsDigit(character) && character < unicode.MaxASCII ||
		unicode.IsLetter(character) && character < unicode.MaxASCII
	if first {
		return alphanumeric
	}

	return alphanumeric || strings.ContainsRune("._:-", character)
}

func validOptionalID[T ~string](value *T) bool {
	return value == nil || validID(*value)
}

// validEventID accepts only the canonical lowercase UUID text form.
func validEventID[T ~string](value T) bool {
	parsed, err := uuid.Parse(string(value))

	return err == nil && parsed.String() == string(value)
}

func validOptionalEventID(value *EventID) bool {
	return value == nil || validEventID(*value)
}
