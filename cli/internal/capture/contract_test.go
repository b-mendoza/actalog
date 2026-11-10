package capture

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/iotest"
	"time"

	"github.com/stretchr/testify/require"
)

const testEventID = "c7e8413b-4b3b-4de5-8183-9c72a124992f"

func testTime() time.Time {
	return time.Date(2026, time.November, 9, 12, 0, 0, 0, time.UTC)
}

// This fixture contains all common record fields, not a second wire implementation.
func actionFixture() Event {
	return Event{
		ID: testEventID, Type: EventAction,
		CallID: new(CallID("call-1")), ParentEventID: new(EventID("e4385625-73ae-4db9-b5ac-b8193d61bc02")),
		ParentCallID: new(CallID("call-parent")), Surface: "claude-code", Tool: new("shell"),
		Timestamp: testTime(),
		Session: SessionRef{
			Key: new(SessionKey("native-session")), NativeID: new("native-session"), AgentID: "agent-1",
			NativeRunID: new("run-1"), NativeChatID: new("chat-1"), RecordID: new(RecordID("session-record-1")),
		},
		TaskID: new(TaskID("task-1")), BindingID: new(BindingID("binding-1")),
		Data: Data{
			Class: ClassMetadata, Redactions: []Redaction{},
			Consents: Consents{}, Content: Content{},
		},
		FeedbackID: new(FeedbackID("feedback-1")), Action: &Action{Phase: ActionBegin},
	}
}

type lifecycleCase struct {
	name  string
	event Event
}

// lifecycleCases holds one valid request event for every event type. The relay
// issues the task ID, binding ID, and session key, so these requests omit them.
func lifecycleCases() []lifecycleCase {
	cases := []lifecycleCase{
		{name: "bootstrap", event: Event{Type: EventBootstrap, Bootstrap: &Bootstrap{CooperativeName: "bot-one"}}},
		{name: "issue", event: Event{Type: EventTaskIssue, Task: &TaskControl{Trigger: TriggerRoutine}}},
		{name: "start-new", event: Event{Type: EventTaskStart, Task: &TaskControl{Trigger: TriggerChat}}},
		{name: "start-issued", event: Event{
			Type: EventTaskStart, TaskID: new(TaskID("task-1")), Task: &TaskControl{Trigger: TriggerRoutine},
		}},
		{name: "bind", event: Event{Type: EventBind, TaskID: new(TaskID("task-1"))}},
		{name: "close", event: Event{
			Type: EventTaskClose, TaskID: new(TaskID("task-1")), BindingID: new(BindingID("binding-1")),
		}},
		{name: "clear", event: Event{Type: EventSessionClear, Link: &SessionLink{ParentRecordID: "parent-record"}}},
		{name: "resume", event: Event{Type: EventSessionResume, Link: &SessionLink{ParentRecordID: "parent-record"}}},
		{name: "fork", event: Event{Type: EventSessionFork, Link: &SessionLink{ParentRecordID: "parent-record"}}},
		{name: "end", event: Event{Type: EventSessionEnd}},
		{name: "retire", event: Event{Type: EventKeyRetire}},
		{name: "on", event: Event{Type: EventCaptureOn}},
		{name: "off", event: Event{Type: EventCaptureOff}},
		{name: "metadata", event: Event{Type: EventMetadata}},
		{name: "failure", event: Event{Type: EventFailure}},
		{name: "action", event: Event{
			Type: EventAction, CallID: new(CallID("call-1")), TaskID: new(TaskID("task-1")),
			BindingID: new(BindingID("binding-1")), Action: &Action{Phase: ActionComplete},
		}},
	}
	for index := range cases {
		event := &cases[index].event
		event.ID = testEventID
		event.Surface = "grok"
		event.Timestamp = testTime()
		event.Session.AgentID = "bot-one"
		if event.Type != EventBootstrap {
			event.Session.Key = new(SessionKey("bot-one"))
			event.Session.NativeID = new("bot-one")
		}
		event.Data = Data{Class: ClassMetadata, Redactions: []Redaction{}}
	}

	return cases
}

func lifecycleEvent(eventType EventType) Event {
	cases := lifecycleCases()
	for index := range cases {
		if cases[index].event.Type == eventType {
			return cases[index].event
		}
	}

	return Event{}
}

// rawFrame deliberately accepts invalid JSON for wire-only tests.
func rawFrame(body []byte) []byte {
	size := len(body)
	if size > math.MaxUint32 {
		return nil
	}
	frame := make([]byte, FramePrefixBytes+size)
	binary.BigEndian.PutUint32(frame, uint32(size))
	copy(frame[FramePrefixBytes:], body)

	return frame
}

func closeRoot(t *testing.T, root *os.Root) {
	t.Helper()
	require.NoError(t, root.Close())
}

func readFixture(t *testing.T, name string) []byte {
	t.Helper()
	root, err := os.OpenRoot("testdata")
	require.NoError(t, err)
	defer closeRoot(t, root)
	body, err := root.ReadFile(name)
	require.NoError(t, err)

	return body
}

// G2.1: only the two methods exist, and each round-trips through the frame codec.
func TestRequestRoundTrips(t *testing.T) {
	t.Parallel()
	event := actionFixture()
	request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
	frame, err := EncodeRequest(request)
	require.NoError(t, err)
	decoded, err := DecodeRequest(frame)
	require.NoError(t, err)
	require.Equal(t, request, decoded)
	streamed, err := ReadRequest(bytes.NewReader(frame))
	require.NoError(t, err)
	require.Equal(t, request, streamed)

	feedback := Request{Version: Version, Method: MethodGetFeedback, Feedback: &FeedbackQuery{
		SessionKey: "native-session", AgentID: "agent-1", TaskID: "task-1", BindingID: "binding-1",
	}}
	frame, err = EncodeRequest(feedback)
	require.NoError(t, err)
	decoded, err = DecodeRequest(frame)
	require.NoError(t, err)
	require.Equal(t, feedback, decoded)
}

// G2.1: every event type is a submit-event variant. The table must cover every rule.
func TestLifecycleVariantsRoundTrip(t *testing.T) {
	t.Parallel()
	covered := make(map[EventType]bool)
	cases := lifecycleCases()
	for index := range cases {
		tc := &cases[index]
		covered[tc.event.Type] = true
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			event := tc.event
			request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
			frame, err := EncodeRequest(request)
			require.NoError(t, err)
			got, err := DecodeRequest(frame)
			require.NoError(t, err)
			require.Equal(t, request, got)
		})
	}
	for eventType := range eventRules {
		require.True(t, covered[eventType], "no lifecycle case for %s", eventType)
	}
	require.Len(t, covered, len(eventRules))
}

// G3.3: trigger metadata needs no consent. Instructions and other content need their own consent.
func TestConsentedContentRoundTrips(t *testing.T) {
	t.Parallel()
	start := lifecycleEvent(EventTaskStart)
	start.Task.Instructions = new("Summarize the synthetic report")
	start.Data.Class = ClassContent
	start.Data.Consents.Prompt = true
	masked := actionFixture()
	masked.Data.Class = ClassContent
	masked.Data.Consents.Command = true
	masked.Data.Content.Command = new("echo [masked]")
	masked.Data.Redactions = []Redaction{{Field: FieldCommand, Action: RedactionMasked}}
	events := []Event{start, masked}
	for index := range events {
		request := Request{Version: Version, Method: MethodSubmitEvent, Event: &events[index]}
		frame, err := EncodeRequest(request)
		require.NoError(t, err)
		got, err := DecodeRequest(frame)
		require.NoError(t, err)
		require.Equal(t, request, got)
	}
}

// G3.3: task instructions are prompt content, so they need prompt consent.
func TestInstructionsNeedPromptConsent(t *testing.T) {
	t.Parallel()
	start := lifecycleEvent(EventTaskStart)
	start.Task.Instructions = new("Do the work")
	start.Data.Class = ClassContent
	_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &start})
	require.ErrorIs(t, err, ErrSchema)
	start.Data.Consents.Command = true
	_, err = EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &start})
	require.ErrorIs(t, err, ErrSchema)
}

// G2.3: a body must be one JSON object.
func TestWireRejectsNonObjectBodies(t *testing.T) {
	t.Parallel()
	for _, body := range []string{"[]", "null", `"capture-draft-1"`, "12", "true", "{}", ""} {
		_, err := DecodeRequest(rawFrame([]byte(body)))
		if body == "" {
			require.ErrorIs(t, err, ErrFrame)
			continue
		}
		require.ErrorIs(t, err, ErrSchema, body)
	}
}

// G2.4: each outcome keeps its documented members.
func TestSubmitOutcomesRoundTrip(t *testing.T) {
	t.Parallel()
	for _, outcome := range []Outcome{
		OutcomePending, OutcomeUnknown, OutcomeSpooled, OutcomeRecorded, OutcomeExisting, OutcomeRejected,
	} {
		t.Run(string(outcome), func(t *testing.T) {
			t.Parallel()
			event := actionFixture()
			result := SubmitResult{EventID: event.ID, Outcome: outcome}
			if outcome == OutcomeRecorded || outcome == OutcomeExisting {
				result.Durable = &DurableResult{Record: Record{Event: event, RecordedAt: event.Timestamp, Late: false}}
			}
			if outcome == OutcomeRejected {
				result.Gap = &Gap{Reason: GapCapacity, Remedy: RemedyRetry}
			}
			response := Response{Version: Version, Method: MethodSubmitEvent, Submit: &result}
			frame, err := EncodeResponse(response)
			require.NoError(t, err)
			got, err := DecodeResponse(frame)
			require.NoError(t, err)
			require.Equal(t, response, got)
			streamed, err := ReadResponse(bytes.NewReader(frame))
			require.NoError(t, err)
			require.Equal(t, response, streamed)
		})
	}
}

func TestFeedbackResponsesRoundTrip(t *testing.T) {
	t.Parallel()
	for _, status := range []FeedbackStatus{FeedbackAbsent, FeedbackAvailable, FeedbackGap} {
		t.Run(string(status), func(t *testing.T) {
			t.Parallel()
			result := FeedbackResult{Status: status}
			if status == FeedbackAvailable {
				result.Item = &Feedback{ID: "feedback-1", Binding: FeedbackQuery{
					SessionKey: "session-1", AgentID: "agent-1", TaskID: "task-1", BindingID: "binding-1",
				}, Text: "Synthetic feedback"}
			}
			if status == FeedbackGap {
				result.Gap = &Gap{Reason: GapUnavailable, Remedy: RemedySetup}
			}
			response := Response{Version: Version, Method: MethodGetFeedback, Feedback: &result}
			frame, err := EncodeResponse(response)
			require.NoError(t, err)
			got, err := DecodeResponse(frame)
			require.NoError(t, err)
			require.Equal(t, response, got)
		})
	}
}

// G2.2: the relay returns the issued identifiers with the durable record, for each issuing event.
func TestIssuedResultMatchesEventType(t *testing.T) {
	t.Parallel()
	key := new(SessionKey("issued-key"))
	task := new(TaskID("issued-task"))
	binding := new(BindingID("issued-binding"))
	record := new(RecordID("issued-record"))
	tests := []struct {
		name   string
		event  Event
		issued *IssuedResult
		valid  bool
	}{
		{"bootstrap", lifecycleEvent(EventBootstrap), &IssuedResult{SessionKey: key, SessionRecordID: record}, true},
		{"bootstrap-without-key", lifecycleEvent(EventBootstrap), &IssuedResult{SessionRecordID: record}, false},
		{"bootstrap-without-issue", lifecycleEvent(EventBootstrap), nil, false},
		{"issue", lifecycleEvent(EventTaskIssue), &IssuedResult{TaskID: task}, true},
		{"issue-with-binding", lifecycleEvent(EventTaskIssue), &IssuedResult{TaskID: task, BindingID: binding}, false},
		{"start", lifecycleEvent(EventTaskStart), &IssuedResult{TaskID: task, BindingID: binding}, true},
		{"start-without-binding", lifecycleEvent(EventTaskStart), &IssuedResult{TaskID: task}, false},
		{"bind", lifecycleEvent(EventBind), &IssuedResult{BindingID: binding}, true},
		{"fork", lifecycleEvent(EventSessionFork), &IssuedResult{SessionRecordID: record}, true},
		{"fork-without-record", lifecycleEvent(EventSessionFork), &IssuedResult{}, false},
		{"end", lifecycleEvent(EventSessionEnd), nil, true},
		{"end-with-issue", lifecycleEvent(EventSessionEnd), &IssuedResult{TaskID: task}, false},
		{"action-with-issue", lifecycleEvent(EventAction), &IssuedResult{TaskID: task}, false},
	}
	for index := range tests {
		tc := &tests[index]
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			result := SubmitResult{EventID: tc.event.ID, Outcome: OutcomeRecorded, Durable: &DurableResult{
				Record: Record{Event: tc.event, RecordedAt: testTime()}, Issued: tc.issued,
			}}
			_, err := EncodeResponse(Response{Version: Version, Method: MethodSubmitEvent, Submit: &result})
			if tc.valid {
				require.NoError(t, err)
			} else {
				require.ErrorIs(t, err, ErrSchema)
			}
		})
	}
}

// G2.4: a result must describe the event it answers, and only a completion can be late.
func TestDurableResultRules(t *testing.T) {
	t.Parallel()
	completion := lifecycleEvent(EventAction)
	tests := []struct {
		name   string
		result SubmitResult
		valid  bool
	}{
		{"late-completion", SubmitResult{
			EventID: testEventID, Outcome: OutcomeExisting,
			Durable: &DurableResult{Record: Record{Event: completion, RecordedAt: testTime(), Late: true}},
		}, true},
		{"late-begin", SubmitResult{
			EventID: testEventID, Outcome: OutcomeExisting,
			Durable: &DurableResult{Record: Record{Event: actionFixture(), RecordedAt: testTime(), Late: true}},
		}, false},
		{"other-event", SubmitResult{
			EventID: "e4385625-73ae-4db9-b5ac-b8193d61bc02", Outcome: OutcomeRecorded,
			Durable: &DurableResult{Record: Record{Event: completion, RecordedAt: testTime()}},
		}, false},
		{"zero-recorded-at", SubmitResult{
			EventID: testEventID, Outcome: OutcomeRecorded,
			Durable: &DurableResult{Record: Record{Event: completion}},
		}, false},
		{"recorded-without-durable", SubmitResult{EventID: testEventID, Outcome: OutcomeRecorded}, false},
		{"rejected-without-gap", SubmitResult{EventID: testEventID, Outcome: OutcomeRejected}, false},
		{"pending-with-gap", SubmitResult{
			EventID: testEventID, Outcome: OutcomePending, Gap: &Gap{Reason: GapCapacity, Remedy: RemedyRetry},
		}, false},
		{"unknown-outcome", SubmitResult{EventID: testEventID, Outcome: "accepted"}, false},
		{"invalid-event-id", SubmitResult{EventID: "event-1", Outcome: OutcomePending}, false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			_, err := EncodeResponse(Response{Version: Version, Method: MethodSubmitEvent, Submit: &tc.result})
			if tc.valid {
				require.NoError(t, err)
			} else {
				require.ErrorIs(t, err, ErrSchema)
			}
		})
	}
}

// G2.4: a pre-durable outcome never carries a durable record or an issued result.
func TestNoPrematureIssuedResult(t *testing.T) {
	t.Parallel()
	for _, outcome := range []Outcome{OutcomePending, OutcomeUnknown, OutcomeSpooled, OutcomeRejected} {
		event := actionFixture()
		response := Response{Version: Version, Method: MethodSubmitEvent, Submit: &SubmitResult{
			EventID: event.ID, Outcome: outcome, Durable: &DurableResult{Record: Record{Event: event, RecordedAt: event.Timestamp}},
		}}
		_, err := EncodeResponse(response)
		require.ErrorIs(t, err, ErrSchema)
	}
}

func TestGapReasonsPairWithTheirRemedies(t *testing.T) {
	t.Parallel()
	tests := []struct {
		gap   Gap
		valid bool
	}{
		{Gap{Reason: GapInvalid, Remedy: RemedyCorrect}, true},
		{Gap{Reason: GapUnavailable, Remedy: RemedyRetry}, true},
		{Gap{Reason: GapConflict, Remedy: RemedyCorrect}, true},
		{Gap{Reason: GapBinding, Remedy: RemedyBind}, true},
		{Gap{Reason: GapDisabled, Remedy: RemedyEnable}, true},
		{Gap{Reason: GapPersistence, Remedy: RemedyInspect}, true},
		{Gap{Reason: GapCapacity, Remedy: RemedySetup}, false},
		{Gap{Reason: GapDisabled, Remedy: RemedyRetry}, false},
		{Gap{Reason: "busy", Remedy: RemedyRetry}, false},
	}
	for _, tc := range tests {
		t.Run(fmt.Sprintf("%s-%s", tc.gap.Reason, tc.gap.Remedy), func(t *testing.T) {
			t.Parallel()
			result := FeedbackResult{Status: FeedbackGap, Gap: &tc.gap}
			_, err := EncodeResponse(Response{Version: Version, Method: MethodGetFeedback, Feedback: &result})
			if tc.valid {
				require.NoError(t, err)
			} else {
				require.ErrorIs(t, err, ErrSchema)
			}
		})
	}
}

func TestFeedbackStatusMatchesMembers(t *testing.T) {
	t.Parallel()
	item := &Feedback{ID: "feedback-1", Binding: FeedbackQuery{
		SessionKey: "session-1", AgentID: "agent-1", TaskID: "task-1", BindingID: "binding-1",
	}, Text: "Synthetic feedback"}
	gap := &Gap{Reason: GapUnavailable, Remedy: RemedySetup}
	tests := []struct {
		name   string
		result FeedbackResult
	}{
		{"absent-with-item", FeedbackResult{Status: FeedbackAbsent, Item: item}},
		{"absent-with-gap", FeedbackResult{Status: FeedbackAbsent, Gap: gap}},
		{"available-without-item", FeedbackResult{Status: FeedbackAvailable}},
		{"available-with-gap", FeedbackResult{Status: FeedbackAvailable, Item: item, Gap: gap}},
		{"gap-without-gap", FeedbackResult{Status: FeedbackGap}},
		{"gap-with-item", FeedbackResult{Status: FeedbackGap, Item: item, Gap: gap}},
		{"empty-text", FeedbackResult{Status: FeedbackAvailable, Item: &Feedback{ID: "feedback-1", Binding: item.Binding}}},
		{"partial-binding", FeedbackResult{Status: FeedbackAvailable, Item: &Feedback{
			ID: "feedback-1", Text: "Synthetic feedback", Binding: FeedbackQuery{SessionKey: "session-1"},
		}}},
		{"unknown-status", FeedbackResult{Status: "pending"}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			_, err := EncodeResponse(Response{Version: Version, Method: MethodGetFeedback, Feedback: &tc.result})
			require.ErrorIs(t, err, ErrSchema)
		})
	}
}

// G2.1: a message carries exactly the member that its method names.
func TestUnionMembersMatchMethod(t *testing.T) {
	t.Parallel()
	event := actionFixture()
	query := FeedbackQuery{SessionKey: "native-session", AgentID: "agent-1", TaskID: "task-1", BindingID: "binding-1"}
	tests := []struct {
		name    string
		request Request
	}{
		{"submit-without-event", Request{Version: Version, Method: MethodSubmitEvent}},
		{"submit-with-query", Request{Version: Version, Method: MethodSubmitEvent, Event: &event, Feedback: &query}},
		{"submit-with-only-query", Request{Version: Version, Method: MethodSubmitEvent, Feedback: &query}},
		{"feedback-without-query", Request{Version: Version, Method: MethodGetFeedback}},
		{"feedback-with-event", Request{Version: Version, Method: MethodGetFeedback, Feedback: &query, Event: &event}},
		{"feedback-with-only-event", Request{Version: Version, Method: MethodGetFeedback, Event: &event}},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			_, err := EncodeRequest(tc.request)
			require.ErrorIs(t, err, ErrSchema)
		})
	}
	response := Response{Version: Version, Method: MethodSubmitEvent}
	_, err := EncodeResponse(response)
	require.ErrorIs(t, err, ErrSchema)
}

// G2.3: version and method are checked before the schema, in both directions.
func TestVersionAndMethodErrors(t *testing.T) {
	t.Parallel()
	event := actionFixture()
	_, err := EncodeRequest(Request{Version: "capture-draft-2", Method: MethodSubmitEvent, Event: &event})
	require.ErrorIs(t, err, ErrVersion)
	_, err = EncodeRequest(Request{Version: "", Method: MethodSubmitEvent, Event: &event})
	require.ErrorIs(t, err, ErrVersion)
	_, err = EncodeRequest(Request{Version: Version, Method: "bootstrap", Event: &event})
	require.ErrorIs(t, err, ErrMethod)
	_, err = EncodeResponse(Response{Version: "v1", Method: MethodGetFeedback})
	require.ErrorIs(t, err, ErrVersion)
	_, err = EncodeResponse(Response{Version: Version, Method: "classify"})
	require.ErrorIs(t, err, ErrMethod)

	future := rawFrame([]byte(`{"version":"capture-draft-2","method":"submit-event","unknown":"SECRET"}`))
	_, err = DecodeRequest(future)
	require.ErrorIs(t, err, ErrVersion)
	require.NotContains(t, err.Error(), "SECRET")
	_, err = DecodeResponse(rawFrame([]byte(`{"version":"capture-draft-1","method":"classify"}`)))
	require.ErrorIs(t, err, ErrMethod)
}

// G2.2: explicit absence survives decode and encode without a change.
func TestExplicitAbsenceFixture(t *testing.T) {
	t.Parallel()
	body := readFixture(t, "capture-draft-1-bootstrap.json")
	request, err := DecodeRequest(rawFrame(body))
	require.NoError(t, err)
	require.Equal(t, Version, request.Version)
	require.Equal(t, EventBootstrap, request.Event.Type)
	require.Nil(t, request.Event.Session.Key)
	require.Nil(t, request.Event.TaskID)
	require.Nil(t, request.Event.CallID)
	require.Nil(t, request.Event.Tool)
	require.Nil(t, request.Event.FeedbackID)
	require.Nil(t, request.Feedback)
	encoded, err := EncodeRequest(request)
	require.NoError(t, err)
	require.JSONEq(t, string(body), string(encoded[FramePrefixBytes:]))
}

// G14.3: each fixture decodes, re-encodes to the same JSON, and carries the current version.
func TestFixturesMatchTheCodec(t *testing.T) {
	t.Parallel()
	for _, name := range []string{
		"capture-draft-1-bootstrap.json", "capture-draft-1-action.json", "capture-draft-1-get-feedback.json",
	} {
		body := readFixture(t, name)
		request, err := DecodeRequest(rawFrame(body))
		require.NoError(t, err, name)
		encoded, err := EncodeRequest(request)
		require.NoError(t, err, name)
		require.JSONEq(t, string(body), string(encoded[FramePrefixBytes:]), name)
	}
	for _, name := range []string{"capture-draft-1-submit-recorded.json", "capture-draft-1-feedback-available.json"} {
		body := readFixture(t, name)
		response, err := DecodeResponse(rawFrame(body))
		require.NoError(t, err, name)
		encoded, err := EncodeResponse(response)
		require.NoError(t, err, name)
		require.JSONEq(t, string(body), string(encoded[FramePrefixBytes:]), name)
	}
}

// G14.3: changing Version without the fixtures fails here, so both change together.
func TestFixturesTrackVersion(t *testing.T) {
	t.Parallel()
	entries, err := os.ReadDir("testdata")
	require.NoError(t, err)
	require.NotEmpty(t, entries)
	for _, entry := range entries {
		name := entry.Name()
		require.True(t, strings.HasPrefix(name, Version+"-"), name)
		var envelope struct {
			Version string `json:"version"`
		}
		require.NoError(t, json.Unmarshal(readFixture(t, name), &envelope))
		require.Equal(t, Version, envelope.Version, name)
	}
}

// G2.3: each case changes one condition of a valid wire document.
func TestWireRejectsInvalidRequests(t *testing.T) {
	t.Parallel()
	body := readFixture(t, "capture-draft-1-bootstrap.json")
	tests := []struct {
		name        string
		old         string
		replacement string
		want        error
	}{
		{"version", "capture-draft-1", "v1", ErrVersion},
		{"method", "submit-event", "bootstrap", ErrMethod},
		{"missing", `"call_id": null,`, "", ErrSchema},
		{"wrong-type", `"call_id": null`, `"call_id": 12`, ErrSchema},
		{"unknown", `"call_id": null`, `"extra": "SECRET", "call_id": null`, ErrSchema},
		{"case", `"call_id"`, `"Call_ID"`, ErrSchema},
		{"duplicate", `"call_id": null`, `"call_id": null, "call_id": null`, ErrSchema},
		{"null-required", `"agent_id": "bot-one"`, `"agent_id": null`, ErrSchema},
		{"empty-id", `"agent_id": "bot-one"`, `"agent_id": ""`, ErrSchema},
		{"invalid-id", `"agent_id": "bot-one"`, `"agent_id": "private content"`, ErrSchema},
		{"unknown-event", `"type": "session-bootstrap"`, `"type": "classify"`, ErrSchema},
		{"timestamp", `"2026-11-09T12:00:00Z"`, `"yesterday"`, ErrSchema},
		{"offset-timestamp", `"2026-11-09T12:00:00Z"`, `"2026-11-09T14:00:00+02:00"`, ErrSchema},
		{"null-redactions", `"redactions": []`, `"redactions": null`, ErrSchema},
		{"null-consent", `"prompt": false`, `"prompt": null`, ErrSchema},
		{"invalid-json", `"agent_id": "bot-one"`, `"agent_id":`, ErrSchema},
		{"second-value", "\n}", "\n}{}", ErrSchema},
		{"trailing-text", "\n}", "\n} SECRET", ErrSchema},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			require.Contains(t, string(body), tc.old)
			frame := rawFrame([]byte(strings.Replace(string(body), tc.old, tc.replacement, 1)))
			_, err := DecodeRequest(frame)
			require.ErrorIs(t, err, tc.want)
			require.NotContains(t, err.Error(), "SECRET")
			_, err = DecodeRequest(rawFrame(body))
			require.NoError(t, err)
		})
	}
}

// G2.3: a rejected response document is a schema error too.
func TestWireRejectsInvalidResponses(t *testing.T) {
	t.Parallel()
	body := readFixture(t, "capture-draft-1-submit-recorded.json")
	tests := []struct {
		name        string
		old         string
		replacement string
	}{
		{"missing-gap", ",\n    \"gap\": null", ""},
		{"unknown-member", `"late": false`, `"late": false, "extra": "SECRET"`},
		{"unknown-outcome", `"durably-recorded"`, `"accepted"`},
		{"premature-durable", `"durably-recorded"`, `"durably-spooled"`},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			require.Contains(t, string(body), tc.old)
			frame := rawFrame([]byte(strings.Replace(string(body), tc.old, tc.replacement, 1)))
			_, err := DecodeResponse(frame)
			require.ErrorIs(t, err, ErrSchema)
			require.NotContains(t, err.Error(), "SECRET")
		})
	}
}

// G2.3: framing errors are separate from schema errors and never read past the limit.
func TestFrameBounds(t *testing.T) {
	t.Parallel()
	for _, size := range []uint32{0, MaxBodyBytes + 1, ^uint32(0)} {
		var header [FramePrefixBytes]byte
		binary.BigEndian.PutUint32(header[:], size)
		_, err := ReadRequest(bytes.NewReader(header[:]))
		require.ErrorIs(t, err, ErrFrame)
	}
	for _, frame := range [][]byte{{}, {0, 0}, {0, 0, 0, 1}, {0, 0, 0, 1, '{', '}'}, {0, 0, 0, 2, '{'}} {
		_, err := DecodeRequest(frame)
		require.ErrorIs(t, err, ErrFrame)
		_, err = DecodeResponse(frame)
		require.ErrorIs(t, err, ErrFrame)
	}
	truncated := rawFrame([]byte(`{}`))
	_, err := ReadRequest(bytes.NewReader(truncated[:len(truncated)-1]))
	require.ErrorIs(t, err, ErrFrame)
}

// G2.3: a failed read keeps its cause for errors.Is but not in the message.
func TestReadFailureIsTransportError(t *testing.T) {
	t.Parallel()
	_, err := ReadRequest(iotest.ErrReader(os.ErrDeadlineExceeded))
	require.ErrorIs(t, err, ErrTransport)
	require.ErrorIs(t, err, os.ErrDeadlineExceeded)
	require.Equal(t, string(ErrTransport), err.Error())
	_, err = ReadResponse(iotest.ErrReader(os.ErrPermission))
	require.ErrorIs(t, err, ErrTransport)
}

// G2.3: a stream read takes one frame and leaves the next frame unread.
func TestReadLeavesNextFrame(t *testing.T) {
	t.Parallel()
	first := lifecycleEvent(EventSessionEnd)
	second := lifecycleEvent(EventSessionEnd)
	second.ID = "e4385625-73ae-4db9-b5ac-b8193d61bc02"
	var stream bytes.Buffer
	events := []Event{first, second}
	for index := range events {
		frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &events[index]})
		require.NoError(t, err)
		_, err = stream.Write(frame)
		require.NoError(t, err)
	}
	request, err := ReadRequest(&stream)
	require.NoError(t, err)
	require.Equal(t, first.ID, request.Event.ID)
	request, err = ReadRequest(&stream)
	require.NoError(t, err)
	require.Equal(t, second.ID, request.Event.ID)
	_, err = ReadRequest(&stream)
	require.ErrorIs(t, err, ErrFrame)
}

// G2.3: the body limit holds at the exact boundary on both sides.
func TestBodyLimitAtBoundary(t *testing.T) {
	t.Parallel()
	event := actionFixture()
	event.Data.Class = ClassContent
	event.Data.Consents.Prompt = true
	event.Data.Content.Prompt = new("")
	request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
	body, err := json.Marshal(request)
	require.NoError(t, err)
	event.Data.Content.Prompt = new(strings.Repeat("x", MaxBodyBytes-len(body)))
	frame, err := EncodeRequest(request)
	require.NoError(t, err)
	require.Len(t, frame, MaxBodyBytes+FramePrefixBytes)
	_, err = DecodeRequest(frame)
	require.NoError(t, err)
	event.Data.Content.Prompt = new(*event.Data.Content.Prompt + "x")
	_, err = EncodeRequest(request)
	require.ErrorIs(t, err, ErrFrame)
	oversized := rawFrame(bytes.Repeat([]byte(" "), MaxBodyBytes+1))
	_, err = DecodeRequest(oversized)
	require.ErrorIs(t, err, ErrFrame)
}

// G8.3 and G3.2: the codec rejects a request that breaks a variant, binding, or consent rule.
func TestStructuralBindingAndPrivacyRules(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name   string
		change func(*Event)
	}{
		{"task-required", func(e *Event) { e.TaskID = nil }},
		{"binding-required", func(e *Event) { e.BindingID = nil }},
		{"call-required", func(e *Event) { e.CallID = nil }},
		{"session-required", func(e *Event) { e.Session.Key = nil }},
		{"unconsented", func(e *Event) { e.Data.Content.Command = new("private") }},
		{"unknown-phase", func(e *Event) { e.Action.Phase = "guess" }},
		{"extra-variant", func(e *Event) { e.Bootstrap = &Bootstrap{CooperativeName: "bot-one"} }},
		{"missing-variant", func(e *Event) { e.Action = nil }},
		{"native-key-mismatch", func(e *Event) { e.Session.Key = new(SessionKey("other-session")) }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			event := actionFixture()
			tc.change(&event)
			_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
			require.ErrorIs(t, err, ErrSchema)
		})
	}
}

// G2.1: the relay issues IDs, so a request cannot carry them for the event that creates them.
func TestEventVariantRules(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name   string
		base   EventType
		change func(*Event)
	}{
		{"bootstrap-with-key", EventBootstrap, func(e *Event) { e.Session.Key = new(SessionKey("proposed")) }},
		{"bootstrap-with-native-id", EventBootstrap, func(e *Event) { e.Session.NativeID = new("native") }},
		{"bootstrap-without-name", EventBootstrap, func(e *Event) { e.Bootstrap.CooperativeName = "" }},
		{"bootstrap-with-task", EventBootstrap, func(e *Event) { e.TaskID = new(TaskID("task-1")) }},
		{"issue-with-task", EventTaskIssue, func(e *Event) { e.TaskID = new(TaskID("proposed")) }},
		{"issue-without-session", EventTaskIssue, func(e *Event) { e.Session.Key = nil; e.Session.NativeID = nil }},
		{"start-with-binding", EventTaskStart, func(e *Event) { e.BindingID = new(BindingID("proposed")) }},
		{"start-without-control", EventTaskStart, func(e *Event) { e.Task = nil }},
		{"start-unknown-trigger", EventTaskStart, func(e *Event) { e.Task.Trigger = "sms" }},
		{"bind-without-task", EventBind, func(e *Event) { e.TaskID = nil }},
		{"bind-with-binding", EventBind, func(e *Event) { e.BindingID = new(BindingID("proposed")) }},
		{"close-without-binding", EventTaskClose, func(e *Event) { e.BindingID = nil }},
		{"clear-without-link", EventSessionClear, func(e *Event) { e.Link = nil }},
		{"resume-with-task", EventSessionResume, func(e *Event) { e.TaskID = new(TaskID("task-1")) }},
		{"fork-with-invalid-parent", EventSessionFork, func(e *Event) { e.Link.ParentRecordID = "two words" }},
		{"end-with-call", EventSessionEnd, func(e *Event) { e.CallID = new(CallID("call-1")) }},
		{"end-with-parent-event", EventSessionEnd, func(e *Event) { e.ParentEventID = new(EventID(testEventID)) }},
		{"retire-without-session", EventKeyRetire, func(e *Event) { e.Session.Key = nil; e.Session.NativeID = nil }},
		{"metadata-with-unpaired-task", EventMetadata, func(e *Event) { e.TaskID = new(TaskID("task-1")) }},
		{"metadata-with-unpaired-binding", EventMetadata, func(e *Event) { e.BindingID = new(BindingID("binding-1")) }},
		{"failure-with-parent-call-only", EventFailure, func(e *Event) { e.ParentCallID = new(CallID("call-parent")) }},
		{"failure-with-payload", EventFailure, func(e *Event) { e.Action = &Action{Phase: ActionBegin} }},
		{"unknown-event-type", EventMetadata, func(e *Event) { e.Type = "classify" }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			event := lifecycleEvent(tc.base)
			tc.change(&event)
			_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
			require.ErrorIs(t, err, ErrSchema)
		})
	}
}

// G3.1, G3.2, and G3.3: content needs its own consent, a class, and a record of removal.
func TestDataRules(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name   string
		change func(*Event)
	}{
		{"content-class-without-content", func(e *Event) { e.Data.Class = ClassContent }},
		{"unknown-class", func(e *Event) { e.Data.Class = "secret" }},
		{"command-with-prompt-consent", func(e *Event) {
			e.Data.Class = ClassContent
			e.Data.Consents.Prompt = true
			e.Data.Content.Command = new("rm -rf ./scratch")
		}},
		{"file-with-command-consent", func(e *Event) {
			e.Data.Class = ClassContent
			e.Data.Consents.Command = true
			e.Data.Content.File = new("scratch.txt")
		}},
		{"removed-redaction-keeps-content", func(e *Event) {
			e.Data.Class = ClassContent
			e.Data.Consents.Command = true
			e.Data.Content.Command = new("rm -rf ./scratch")
			e.Data.Redactions = []Redaction{{Field: FieldCommand, Action: RedactionRemoved}}
		}},
		{"duplicate-redaction", func(e *Event) {
			e.Data.Redactions = []Redaction{
				{Field: FieldFile, Action: RedactionRemoved},
				{Field: FieldFile, Action: RedactionMasked},
			}
		}},
		{"unknown-redaction-field", func(e *Event) {
			e.Data.Redactions = []Redaction{{Field: "token", Action: RedactionRemoved}}
		}},
		{"unknown-redaction-action", func(e *Event) {
			e.Data.Redactions = []Redaction{{Field: FieldFile, Action: "hashed"}}
		}},
		{"nil-redactions", func(e *Event) { e.Data.Redactions = nil }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			event := actionFixture()
			tc.change(&event)
			_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
			require.ErrorIs(t, err, ErrSchema)
		})
	}
}

// G2.3: identifiers, event IDs, and times use one fixed syntax.
func TestIdentifierAndTimeSyntax(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name   string
		change func(*Event)
	}{
		{"empty-surface", func(e *Event) { e.Surface = "" }},
		{"surface-with-space", func(e *Event) { e.Surface = "claude code" }},
		{"long-tool", func(e *Event) { e.Tool = new(strings.Repeat("a", maxIdentifierBytes+1)) }},
		{"leading-dash", func(e *Event) { e.Session.AgentID = "-agent" }},
		{"non-ascii", func(e *Event) { e.Session.AgentID = "agént" }},
		{"slash", func(e *Event) { e.TaskID = new(TaskID("../task")) }},
		{"event-id-not-uuid", func(e *Event) { e.ID = "event-1" }},
		{"event-id-uppercase", func(e *Event) { e.ID = EventID(strings.ToUpper(testEventID)) }},
		{"event-id-braced", func(e *Event) { e.ID = "{" + testEventID + "}" }},
		{"parent-event-id-not-uuid", func(e *Event) { e.ParentEventID = new(EventID("parent")) }},
		{"zero-timestamp", func(e *Event) { e.Timestamp = time.Time{} }},
		{"offset-timestamp", func(e *Event) { e.Timestamp = e.Timestamp.In(time.FixedZone("UTC+2", 2*60*60)) }},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			event := actionFixture()
			tc.change(&event)
			_, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &event})
			require.ErrorIs(t, err, ErrSchema)
		})
	}
	query := FeedbackQuery{SessionKey: "native-session", AgentID: "agent-1", TaskID: "task-1"}
	_, err := EncodeRequest(Request{Version: Version, Method: MethodGetFeedback, Feedback: &query})
	require.ErrorIs(t, err, ErrSchema)
}

// G5.6: the waits of one call share an absolute deadline and never add up.
func TestApprovedDeadlinesShareCallerLimit(t *testing.T) {
	t.Parallel()
	start := testTime()
	budget := NewCallBudget(start, start.Add(time.Second))
	require.Equal(t, start.Add(500*time.Millisecond), budget.Deadline())
	require.Equal(t, start.Add(350*time.Millisecond), budget.ReadinessDeadline(start, Event{Type: EventTaskStart}))
	require.Equal(t, start.Add(500*time.Millisecond), budget.ReadinessDeadline(start.Add(300*time.Millisecond), Event{Type: EventBootstrap}))
	require.Equal(t, start.Add(450*time.Millisecond), budget.FeedbackDeadline(start.Add(400*time.Millisecond)))
	require.Equal(t, start.Add(500*time.Millisecond), budget.FeedbackDeadline(start.Add(490*time.Millisecond)))
	require.Equal(t, start, budget.ReadinessDeadline(start, Event{Type: EventAction}))
	short := NewCallBudget(start, start.Add(10*time.Millisecond))
	require.Equal(t, start.Add(10*time.Millisecond), short.Deadline())
	require.Equal(t, start.Add(10*time.Millisecond), short.ReadinessDeadline(start, Event{Type: EventTaskStart}))
	require.Equal(t, start.Add(10*time.Millisecond), short.FeedbackDeadline(start))
	unset := NewCallBudget(start, time.Time{})
	require.Equal(t, start.Add(CallerWait), unset.Deadline())
}

// G4.1 and G4.5: only bootstrap and task start wait for a cold relay. Every other event gets no wait.
func TestOnlyControlStartEventsWaitForReadiness(t *testing.T) {
	t.Parallel()
	start := testTime()
	budget := NewCallBudget(start, time.Time{})
	var waiting []EventType
	for eventType := range eventRules {
		if budget.ReadinessDeadline(start, Event{Type: eventType}).After(start) {
			waiting = append(waiting, eventType)
		}
	}
	require.ElementsMatch(t, []EventType{EventBootstrap, EventTaskStart}, waiting)
}

// G14.3: the contract document names every wire value, limit, and source that the code defines.
func TestContractDocumentNamesEveryWireValue(t *testing.T) {
	t.Parallel()
	body, err := os.ReadFile(filepath.Join("..", "..", "docs", "capture-contract.md"))
	require.NoError(t, err)
	document := string(body)
	var values []string
	for eventType := range eventRules {
		values = append(values, string(eventType))
	}
	for reason, remedies := range gapRemedies {
		values = append(values, string(reason))
		for _, remedy := range remedies {
			values = append(values, string(remedy))
		}
	}
	values = append(values,
		Version, string(MethodSubmitEvent), string(MethodGetFeedback),
		string(OutcomePending), string(OutcomeUnknown), string(OutcomeSpooled),
		string(OutcomeRecorded), string(OutcomeExisting), string(OutcomeRejected),
		string(FeedbackAbsent), string(FeedbackAvailable), string(FeedbackGap),
		string(ErrFrame), string(ErrSchema), string(ErrVersion), string(ErrMethod), string(ErrTransport),
	)
	for _, value := range values {
		require.Contains(t, document, "`"+value+"`")
	}
	for _, limit := range []string{
		fmt.Sprintf("%d bytes", MaxBodyBytes), fmt.Sprintf("%d bytes", FramePrefixBytes),
		fmt.Sprintf("%d ms", CallerWait.Milliseconds()),
		fmt.Sprintf("%d ms", ControlReadinessWait.Milliseconds()),
		fmt.Sprintf("%d ms", FeedbackWait.Milliseconds()),
		"2026-11-09",
	} {
		require.Contains(t, document, limit)
	}
}
