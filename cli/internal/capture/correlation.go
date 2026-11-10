package capture

import (
	"io"

	"github.com/google/uuid"
)

func issueID(random io.Reader) (string, error) {
	id, err := uuid.NewRandomFromReader(random)
	if err != nil {
		return "", ErrStore
	}
	return id.String(), nil
}

type effects struct {
	issued *IssuedResult
	late   bool
}

func (s *storeState) accept(event Event, random io.Reader) (effects, error) {
	if event.Type == EventBootstrap {
		issued, err := s.bootstrap(event, random)
		return effects{issued: issued}, err
	}
	if event.Type == EventCaptureOn || event.Type == EventCaptureOff {
		return effects{}, ErrDeferred
	}
	if err := s.sessionFor(event, random); err != nil {
		return effects{}, err
	}
	if !s.validParents(event) {
		return effects{}, ErrBinding
	}
	return s.apply(event, random)
}

func (s *storeState) apply(event Event, random io.Reader) (effects, error) {
	switch event.Type {
	case EventTaskIssue, EventTaskStart:
		issued, err := s.issueTask(event, random)
		return effects{issued: issued}, err
	case EventBind:
		issued, err := s.bind(event, random)
		return effects{issued: issued}, err
	case EventSessionClear, EventSessionResume, EventSessionFork:
		issued, err := s.link(event, random)
		return effects{issued: issued}, err
	case EventKeyRetire, EventSessionEnd, EventMetadata, EventFailure:
		return effects{}, s.applySessionEvent(event)
	case EventAction:
		late, err := s.action(event)
		return effects{late: late}, err
	case EventTaskClose:
		return effects{}, s.closeTask(event)
	case EventBootstrap, EventCaptureOn, EventCaptureOff:
		return effects{}, ErrSchema
	}
	return effects{}, ErrSchema
}

func (s *storeState) closeTask(event Event) error {
	if !s.validBinding(event) {
		return ErrBinding
	}
	task, _ := s.findTask(*event.TaskID)
	task.Open = false
	s.putTask(*event.TaskID, task)
	return nil
}

func (s *storeState) applySessionEvent(event Event) error {
	if event.Type == EventMetadata || event.Type == EventFailure {
		if event.TaskID != nil && !s.validBinding(event) {
			return ErrBinding
		}
		return nil
	}
	session, _ := s.findSession(*event.Session.Key)
	session.Live = false
	session.Retired = event.Type == EventKeyRetire
	s.putSession(*event.Session.Key, session)
	return nil
}

func (s *storeState) bootstrap(event Event, random io.Reader) (*IssuedResult, error) {
	name := event.Surface + "\x00" + event.Bootstrap.CooperativeName
	if key, found := s.findName(name); found {
		session, _ := s.findSession(key)
		if session.Retired || !session.Live {
			return nil, ErrBinding
		}
		return &IssuedResult{SessionKey: new(key), SessionRecordID: new(session.RecordID)}, nil
	}
	key, err := issueID(random)
	if err != nil {
		return nil, err
	}
	record, err := issueID(random)
	if err != nil {
		return nil, err
	}
	s.putName(name, SessionKey(key))
	s.putSession(SessionKey(key), storedSession{RecordID: RecordID(record), Live: true})
	return &IssuedResult{SessionKey: new(SessionKey(key)), SessionRecordID: new(RecordID(record))}, nil
}

func sameNative(a *string, b *string) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func (s *storeState) sessionFor(event Event, random io.Reader) error {
	key := *event.Session.Key
	if _, found := s.findSession(key); !found {
		if err := s.registerNative(event, random); err != nil {
			return err
		}
	}
	session, _ := s.findSession(key)
	if !session.accepts(event) {
		return ErrBinding
	}
	return nil
}

func (s storedSession) accepts(event Event) bool {
	if !sameNative(s.NativeID, event.Session.NativeID) || s.Retired {
		return false
	}
	return (s.Live || event.Type == EventSessionResume) && s.recordMatches(event)
}

func (s storedSession) recordMatches(event Event) bool {
	return event.Session.RecordID == nil || *event.Session.RecordID == s.RecordID || event.completes()
}

func (s *storeState) registerNative(event Event, random io.Reader) error {
	allowed := event.Type == EventTaskStart || event.Type == EventTaskIssue || event.Type == EventMetadata || event.Type == EventFailure
	if event.Session.NativeID == nil || !allowed {
		return ErrBinding
	}
	record, err := issueID(random)
	if err != nil {
		return err
	}
	s.putSession(*event.Session.Key, storedSession{NativeID: event.Session.NativeID, RecordID: RecordID(record), Live: true})
	return nil
}

func (s *storeState) taskForStart(event Event, random io.Reader) (TaskID, error) {
	key := *event.Session.Key
	session, _ := s.findSession(key)
	if event.TaskID != nil {
		task, found := s.findTask(*event.TaskID)
		if !found || !task.canStart(key, session.RecordID, event.Task.Trigger) {
			return "", ErrBinding
		}
		return *event.TaskID, nil
	}
	value, err := issueID(random)
	if err != nil {
		return "", err
	}
	id := TaskID(value)
	s.putTask(id, storedTask{SessionKey: key, RecordID: session.RecordID, Trigger: event.Task.Trigger, Open: true})
	return id, nil
}

func (t storedTask) canStart(key SessionKey, record RecordID, trigger Trigger) bool {
	return t.SessionKey == key && t.RecordID == record && !t.Started && t.Open && t.Trigger == trigger
}

func (s *storeState) issueTask(event Event, random io.Reader) (*IssuedResult, error) {
	id, err := s.taskForStart(event, random)
	if err != nil {
		return nil, err
	}
	session, _ := s.findSession(*event.Session.Key)
	result := &IssuedResult{TaskID: new(id), SessionRecordID: new(session.RecordID)}
	if event.Type == EventTaskIssue {
		return result, nil
	}
	task, _ := s.findTask(id)
	task.Started = true
	s.putTask(id, task)
	event.TaskID = new(id)
	binding, err := s.bind(event, random)
	if err != nil {
		return nil, err
	}
	result.BindingID = binding.BindingID
	return result, nil
}

func (s *storeState) bind(event Event, random io.Reader) (*IssuedResult, error) {
	task, found := s.findTask(*event.TaskID)
	session, _ := s.findSession(*event.Session.Key)
	if !found || !task.Open || !task.Started || task.SessionKey != *event.Session.Key || task.RecordID != session.RecordID {
		return nil, ErrBinding
	}
	value, err := issueID(random)
	if err != nil {
		return nil, err
	}
	id := BindingID(value)
	binding := storedBinding{SessionKey: *event.Session.Key, RecordID: session.RecordID, TaskID: *event.TaskID, AgentID: event.Session.AgentID, Active: true}
	s.replaceBinding(id, binding)
	return &IssuedResult{BindingID: new(id), SessionRecordID: new(session.RecordID)}, nil
}

func (s *storeState) replaceBinding(id BindingID, binding storedBinding) {
	if oldID, found := s.findActiveBinding(binding); found {
		old, _ := s.findBinding(oldID)
		old.Active = false
		s.putBinding(oldID, old)
	}
	s.putBinding(id, binding)
	s.putActiveBinding(id, binding)
}

func (s *storeState) link(event Event, random io.Reader) (*IssuedResult, error) {
	session, _ := s.findSession(*event.Session.Key)
	if !s.ownsSessionRecord(*event.Session.Key, event.Link.ParentRecordID) {
		return nil, ErrBinding
	}
	value, err := issueID(random)
	if err != nil {
		return nil, err
	}
	session.RecordID, session.Live = RecordID(value), true
	s.putSession(*event.Session.Key, session)
	return &IssuedResult{SessionRecordID: new(session.RecordID)}, nil
}

func (s *storeState) ownsSessionRecord(key SessionKey, id RecordID) bool {
	owner := s.tx.Bucket([]byte("session-records")).Get([]byte(id))
	return owner != nil && SessionKey(owner) == key
}

func (s *storeState) validBinding(event Event) bool {
	if event.TaskID == nil || event.BindingID == nil {
		return false
	}
	return s.liveBinding(FeedbackQuery{SessionKey: *event.Session.Key, AgentID: event.Session.AgentID, TaskID: *event.TaskID, BindingID: *event.BindingID})
}

func (s *storeState) action(event Event) (bool, error) {
	if event.Action.Phase == ActionBegin {
		return false, s.beginCall(event)
	}
	call, found := s.findCall(callKey(event))
	if !found || call.BindingID != *event.BindingID {
		return false, ErrBinding
	}
	if call.Completion != nil {
		return false, ErrConflict
	}
	record, _ := s.findRecord(call.Begin)
	original := record.Result.Record.Event
	if !sameCallFacts(original, event) {
		return false, ErrBinding
	}
	task, _ := s.findTask(*event.TaskID)
	if task.Open && !s.validBinding(event) {
		return false, ErrBinding
	}
	call.Completion = new(event.ID)
	s.putCall(callKey(event), call)
	return !task.Open, nil
}

func (s *storeState) beginCall(event Event) error {
	if !s.validBinding(event) {
		return ErrBinding
	}
	key := callKey(event)
	if _, exists := s.findCall(key); exists {
		return ErrConflict
	}
	s.putCall(key, storedCall{BindingID: *event.BindingID, Begin: event.ID})
	return nil
}

func sameCallFacts(begin Event, completion Event) bool {
	return begin.Surface == completion.Surface && sameNative(begin.Tool, completion.Tool) &&
		sameNative(begin.Session.NativeID, completion.Session.NativeID) && sameNative(begin.Session.NativeRunID, completion.Session.NativeRunID) &&
		sameNative(begin.Session.NativeChatID, completion.Session.NativeChatID) && equalRecordID(begin.Session.RecordID, completion.Session.RecordID)
}

func equalRecordID(a *RecordID, b *RecordID) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return *a == *b
}

func (s *storeState) validParents(event Event) bool {
	if event.ParentEventID != nil {
		parent, found := s.findRecord(*event.ParentEventID)
		if !found || !sameAttribution(parent.Result.Record.Event, event) {
			return false
		}
	}
	return s.validParentCall(event)
}

func (s *storeState) validParentCall(event Event) bool {
	if event.ParentCallID == nil {
		return true
	}
	if event.TaskID == nil {
		return false
	}
	event.CallID = event.ParentCallID
	_, found := s.findCall(callKey(event))
	return found
}

func sameAttribution(a Event, b Event) bool {
	if a.Session.Key == nil || b.Session.Key == nil || *a.Session.Key != *b.Session.Key || a.Session.AgentID != b.Session.AgentID {
		return false
	}
	if a.TaskID == nil || b.TaskID == nil {
		return a.TaskID == nil && b.TaskID == nil
	}
	return *a.TaskID == *b.TaskID
}
