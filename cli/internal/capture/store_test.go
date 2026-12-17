package capture

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
)

func storeEvent(kind EventType, session string, agent string) Event {
	e := Event{
		ID: EventID(uuid.NewString()), Type: kind, Surface: "test", Timestamp: testTime(),
		Session: SessionRef{Key: new(SessionKey(session)), NativeID: new(session), AgentID: agent},
		Data:    Data{Class: ClassMetadata, Redactions: []Redaction{}},
	}
	if kind == EventTaskStart || kind == EventTaskIssue {
		e.Task = &TaskControl{Trigger: TriggerChat}
	}
	return e
}

func privateStorePath(t *testing.T) string {
	t.Helper()
	directory := filepath.Join(t.TempDir(), "private")
	require.NoError(t, os.Mkdir(directory, 0o700))
	return filepath.Join(directory, "capture.db")
}

func newTestStore(t *testing.T) *Store {
	t.Helper()
	s, err := OpenStore(privateStorePath(t))
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, s.Close()) })
	return s
}

func boundAction(start Event, issued *IssuedResult) Event {
	e := storeEvent(EventAction, string(*start.Session.Key), start.Session.AgentID)
	e.TaskID, e.BindingID = issued.TaskID, issued.BindingID
	e.CallID, e.Tool, e.Action = new(CallID(uuid.NewString())), new("shell"), &Action{Phase: ActionBegin}
	e.Session.RecordID = issued.SessionRecordID
	return e
}

func TestStoreCloseTwice(t *testing.T) {
	t.Parallel()
	store, err := OpenStore(privateStorePath(t))
	require.NoError(t, err)
	require.NoError(t, store.Close())
	require.NoError(t, store.Close())
}

// G6.1/G6.2/G4.4: lost replies return the same complete durable transition after restart.
func TestStoreRestartAndReplyLoss(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	start := storeEvent(EventTaskStart, "native", "main")
	first := s.Submit(start)
	require.Equal(t, OutcomeRecorded, first.Outcome)
	require.NotNil(t, first.Durable.Issued.BindingID)
	action := boundAction(start, first.Durable.Issued)
	require.Equal(t, OutcomeRecorded, s.Submit(action).Outcome)
	require.NoError(t, s.Close())
	s, err = OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	retry := s.Submit(start)
	require.Equal(t, OutcomeExisting, retry.Outcome)
	require.Equal(t, first.Durable, retry.Durable)
	got, found, err := s.Lookup(action.ID)
	require.NoError(t, err)
	require.True(t, found)
	require.Equal(t, action, got.Record.Event)
	require.True(t, got.Record.RecordedAt.After(time.Time{}))
	live, err := s.LiveBinding(FeedbackQuery{SessionKey: "native", AgentID: "main", TaskID: *action.TaskID, BindingID: *action.BindingID})
	require.NoError(t, err)
	require.True(t, live)
}

// G6.1/G6.4: failure before commit rolls back issuance and records together.
func TestStoreInterruptedTransaction(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	s.beforeCommit = func() error { return errors.New("synthetic persistence failure") }
	start := storeEvent(EventTaskStart, "native", "main")
	result := s.Submit(start)
	require.Equal(t, OutcomeUnknown, result.Outcome)
	require.Nil(t, result.Durable)
	require.NoError(t, s.Close())
	s, err = OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	_, found, err := s.Lookup(start.ID)
	require.NoError(t, err)
	require.False(t, found)
	require.Equal(t, OutcomeRecorded, s.Submit(start).Outcome)
}

// G3.5/G3.6/G7.5: privacy restriction cannot conflict with or restore an accepted retry.
func TestStorePrivacyReplay(t *testing.T) {
	t.Parallel()
	for _, loseCleanup := range []bool{false, true} {
		t.Run(fmt.Sprintf("cleanup-%t", loseCleanup), func(t *testing.T) {
			path := privateStorePath(t)
			s, err := OpenStore(path)
			require.NoError(t, err)
			require.NoError(t, s.SetConsents(Consents{Prompt: true, Command: true, File: true}))
			e := storeEvent(EventTaskStart, "native", "main")
			e.Task.Instructions = new("PROMPT_SENTINEL")
			e.Data = Data{
				Class: ClassContent, Consents: Consents{Prompt: true, Command: true, File: true},
				Content: Content{Command: new("COMMAND_SENTINEL"), File: new("FILE_SENTINEL")}, Redactions: []Redaction{},
			}
			if loseCleanup {
				require.Equal(t, OutcomeSpooled, s.SavePending(e).Outcome)
			}
			first := s.Submit(e)
			require.Equal(t, OutcomeRecorded, first.Outcome)
			require.NoError(t, s.SetConsents(Consents{}))
			require.NoError(t, s.Close())
			s, err = OpenStore(path)
			require.NoError(t, err)
			defer closeTestStore(t, s)
			var replay SubmitResult
			if loseCleanup {
				replay = s.Replay(e.ID)
			} else {
				replay = s.Submit(e)
			}
			require.Equal(t, OutcomeExisting, replay.Outcome)
			require.Equal(t, first.Durable.Issued, replay.Durable.Issued)
			require.Nil(t, replay.Durable.Record.Event.Task.Instructions)
			require.Equal(t, Content{}, replay.Durable.Record.Event.Data.Content)
			pending, err := s.Pending()
			require.NoError(t, err)
			require.Empty(t, pending)
			require.NoError(t, s.SetConsents(Consents{Prompt: true, Command: true, File: true}))
			e.Task.Instructions = new("REPLACEMENT_SENTINEL")
			retry := s.Submit(e)
			require.Equal(t, OutcomeExisting, retry.Outcome)
			require.Nil(t, retry.Durable.Record.Event.Task.Instructions)
			e.Timestamp = e.Timestamp.Add(time.Second)
			require.Equal(t, GapConflict, s.Submit(e).Gap.Reason)
		})
	}
}

// G8.1/G8.2/G6.2: concurrent issuance is serialized; cooperative names have a separate unique mapping.
func TestStoreConcurrentIssuanceAndBootstrap(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	const count = 24
	results := make(chan SubmitResult, count)
	start := storeEvent(EventTaskStart, "native", "main")
	var wg sync.WaitGroup
	for range count {
		wg.Go(func() { results <- s.Submit(start) })
	}
	wg.Wait()
	close(results)
	var task TaskID
	for result := range results {
		require.Contains(t, []Outcome{OutcomeRecorded, OutcomeExisting}, result.Outcome)
		if task == "" {
			task = *result.Durable.Issued.TaskID
		}
		require.Equal(t, task, *result.Durable.Issued.TaskID)
	}
	bootstrap := storeEvent(EventBootstrap, "", "bot")
	bootstrap.Session.Key, bootstrap.Session.NativeID = nil, nil
	bootstrap.Bootstrap = &Bootstrap{CooperativeName: "cooperative-bot"}
	first := s.Submit(bootstrap)
	require.Equal(t, OutcomeRecorded, first.Outcome)
	bootstrap.ID = EventID(uuid.NewString())
	second := s.Submit(bootstrap)
	require.Equal(t, first.Durable.Issued, second.Durable.Issued)
	bootstrap.Bootstrap.CooperativeName = "other-bot"
	bootstrap.ID = EventID(uuid.NewString())
	third := s.Submit(bootstrap)
	require.NotEqual(t, first.Durable.Issued.SessionKey, third.Durable.Issued.SessionKey)
}

func TestStoreConcurrentDistinctTasks(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	const count = 24
	results := make(chan SubmitResult, count)
	var writers sync.WaitGroup
	for range count {
		event := storeEvent(EventTaskIssue, "native", "main")
		writers.Go(func() { results <- store.Submit(event) })
	}
	writers.Wait()
	close(results)
	tasks := map[TaskID]bool{}
	for result := range results {
		require.Equal(t, OutcomeRecorded, result.Outcome)
		task := *result.Durable.Issued.TaskID
		require.False(t, tasks[task])
		tasks[task] = true
	}
	require.Len(t, tasks, count)
}

func TestStoreNativeSubagentsAndMultipleTasks(t *testing.T) {
	t.Parallel()
	store := newTestStore(t)
	startA := storeEvent(EventTaskStart, "claude-session", "main")
	resultA := store.Submit(startA)
	startB := storeEvent(EventTaskStart, "claude-session", "main")
	resultB := store.Submit(startB)
	sub := storeEvent(EventBind, "claude-session", "subagent")
	sub.TaskID = resultA.Durable.Issued.TaskID
	subResult := store.Submit(sub)
	require.Equal(t, OutcomeRecorded, subResult.Outcome)
	mainA := boundAction(startA, resultA.Durable.Issued)
	mainB := boundAction(startB, resultB.Durable.Issued)
	child := boundAction(startA, resultA.Durable.Issued)
	child.Session.AgentID, child.BindingID = "subagent", subResult.Durable.Issued.BindingID
	events := []Event{mainA, mainB, child}
	for i := range events {
		result := store.Submit(events[i])
		require.Equal(t, OutcomeRecorded, result.Outcome)
		require.Equal(t, events[i].Session, result.Durable.Record.Event.Session)
		require.Equal(t, events[i].TaskID, result.Durable.Record.Event.TaskID)
	}
}

// G8.3-G8.5/G9.2-G9.6: only original accepted calls can complete late; retirement permits no new event.
func TestStoreBindingLifecycle(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	start := storeEvent(EventTaskStart, "native", "main")
	issued := s.Submit(start).Durable.Issued
	action := boundAction(start, issued)
	require.Equal(t, OutcomeRecorded, s.Submit(action).Outcome)
	other := start
	other.ID = EventID(uuid.NewString())
	second := s.Submit(other).Durable.Issued
	require.NotEqual(t, issued.TaskID, second.TaskID)
	sub := storeEvent(EventBind, "native", "subagent")
	sub.TaskID = issued.TaskID
	subResult := s.Submit(sub)
	require.Equal(t, OutcomeRecorded, subResult.Outcome)
	crossed := action
	crossed.ID = EventID(uuid.NewString())
	crossed.Session.AgentID = "subagent"
	require.Equal(t, GapBinding, s.Submit(crossed).Gap.Reason)
	crossed.Session.AgentID = "main"
	crossed.Session.Key, crossed.Session.NativeID = new(SessionKey("other")), new("other")
	require.Equal(t, GapBinding, s.Submit(crossed).Gap.Reason)
	closeEvent := storeEvent(EventTaskClose, "native", "main")
	closeEvent.TaskID, closeEvent.BindingID = issued.TaskID, issued.BindingID
	require.Equal(t, OutcomeRecorded, s.Submit(closeEvent).Outcome)
	completion := action
	completion.ID, completion.Action = EventID(uuid.NewString()), &Action{Phase: ActionComplete}
	late := s.Submit(completion)
	require.Equal(t, OutcomeRecorded, late.Outcome)
	require.True(t, late.Durable.Record.Late)
	require.Equal(t, OutcomeExisting, s.Submit(completion).Outcome)
	completion.ID = EventID(uuid.NewString())
	require.Equal(t, GapConflict, s.Submit(completion).Gap.Reason)
	action.ID, action.CallID = EventID(uuid.NewString()), new(CallID("new-call"))
	require.Equal(t, GapBinding, s.Submit(action).Gap.Reason)
}

func TestStoreRetiredKeyRejectsNewWork(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	start := storeEvent(EventTaskStart, "native", "main")
	issued := s.Submit(start).Durable.Issued
	retire := storeEvent(EventKeyRetire, "native", "main")
	require.Equal(t, OutcomeRecorded, s.Submit(retire).Outcome)
	require.Equal(t, OutcomeExisting, s.Submit(start).Outcome)
	for _, kind := range []EventType{EventTaskStart, EventMetadata, EventSessionResume} {
		e := storeEvent(kind, "native", "main")
		if kind == EventSessionResume {
			e.Link = &SessionLink{ParentRecordID: *issued.SessionRecordID}
		}
		require.Equal(t, GapBinding, s.Submit(e).Gap.Reason)
	}
}

// G9.1/G9.7/G8.4: explicit links, routine pre-issuance, and unbound CLI activity retain their meaning.
func TestStoreLinksRoutineAndUnbound(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	issue := storeEvent(EventTaskIssue, "native", "main")
	issue.Task.Trigger = TriggerRoutine
	issued := s.Submit(issue).Durable.Issued
	start := storeEvent(EventTaskStart, "native", "main")
	start.Task.Trigger, start.TaskID = TriggerRoutine, issued.TaskID
	started := s.Submit(start)
	require.Equal(t, issued.TaskID, started.Durable.Issued.TaskID)
	for _, kind := range []EventType{EventSessionClear, EventSessionResume, EventSessionFork} {
		link := storeEvent(kind, "native", "main")
		link.Link = &SessionLink{ParentRecordID: *issued.SessionRecordID}
		got := s.Submit(link)
		require.Equal(t, OutcomeRecorded, got.Outcome)
		require.NotEqual(t, issued.SessionRecordID, got.Durable.Issued.SessionRecordID)
	}
	unbound := storeEvent(EventMetadata, "native", "main")
	unbound.Surface = "cli"
	got := s.Submit(unbound)
	require.Equal(t, OutcomeRecorded, got.Outcome)
	require.Nil(t, got.Durable.Record.Event.TaskID)
	require.Nil(t, got.Durable.Record.Event.BindingID)
	require.NoError(t, s.DeleteContent(issue.ID))
	require.Equal(t, OutcomeExisting, s.Submit(issue).Outcome)
}

// G3.1/G3.2: the store never persists a content class that current consent forbids.
func TestStoreIndependentConsents(t *testing.T) {
	t.Parallel()
	for mask := range 8 {
		t.Run(strconv.Itoa(mask), func(t *testing.T) {
			s := newTestStore(t)
			policy := Consents{Prompt: mask&1 != 0, Command: mask&2 != 0, File: mask&4 != 0}
			require.NoError(t, s.SetConsents(policy))
			e := storeEvent(EventMetadata, "native", "main")
			e.Data = Data{
				Class: ClassContent, Consents: Consents{Prompt: true, Command: true, File: true},
				Content: Content{Prompt: new("PROMPT_SENTINEL"), Command: new("COMMAND_SENTINEL"), File: new("FILE_SENTINEL")}, Redactions: []Redaction{},
			}
			got := s.Submit(e)
			require.Equal(t, OutcomeRecorded, got.Outcome)
			require.Equal(t, policy.Prompt, got.Durable.Record.Event.Data.Content.Prompt != nil)
			require.Equal(t, policy.Command, got.Durable.Record.Event.Data.Content.Command != nil)
			require.Equal(t, policy.File, got.Durable.Record.Event.Data.Content.File != nil)
		})
	}
}

func TestNativeBootstrapCannotWait(t *testing.T) {
	t.Parallel()
	e := storeEvent(EventBootstrap, "native", "main")
	require.Equal(t, testTime(), NewCallBudget(testTime(), time.Time{}).ReadinessDeadline(testTime(), e))
}

// G6.5/G9.5: payload deletion preserves old results and durable revocation.
func TestStoreDeletionAndRevocationSurviveRestart(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	bootstrap := storeEvent(EventBootstrap, "", "bot")
	bootstrap.Session.Key, bootstrap.Session.NativeID = nil, nil
	bootstrap.Bootstrap = &Bootstrap{CooperativeName: "bot"}
	first := s.Submit(bootstrap)
	retire := storeEvent(EventKeyRetire, string(*first.Durable.Issued.SessionKey), "bot")
	retire.Session.NativeID = nil
	require.Equal(t, OutcomeRecorded, s.Submit(retire).Outcome)
	require.NoError(t, s.DeleteContent(bootstrap.ID))
	require.NoError(t, s.Close())
	s, err = OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	require.Equal(t, OutcomeExisting, s.Submit(bootstrap).Outcome)
	bootstrap.ID = EventID(uuid.NewString())
	require.Equal(t, GapBinding, s.Submit(bootstrap).Gap.Reason)
	info, err := os.Stat(path)
	require.NoError(t, err)
	require.Equal(t, os.FileMode(0o600), info.Mode().Perm())
}
