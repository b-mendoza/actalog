package capture

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	bolt "go.etcd.io/bbolt"
)

// G6.1: a transaction held after Put has no durable response or visible partial task.
func TestStoreHeldTransaction(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	entered, release, finished := make(chan struct{}), make(chan struct{}), make(chan SubmitResult, 1)
	s.beforeCommit = func() error { close(entered); <-release; return nil }
	go func() { finished <- s.Submit(storeEvent(EventTaskStart, "native", "main")) }()
	<-entered
	select {
	case <-finished:
		t.Fatal("durable result preceded commit")
	default:
	}
	close(release)
	result := <-finished
	require.Equal(t, OutcomeRecorded, result.Outcome)
	require.NotNil(t, result.Durable.Issued.TaskID)
	require.NotNil(t, result.Durable.Issued.BindingID)
}

// G8.2: a failed randomness source must not produce a task or a partial session.
func TestStoreRandomFailure(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	s.random = bytes.NewReader(nil)
	e := storeEvent(EventTaskStart, "native", "main")
	result := s.Submit(e)
	require.Equal(t, OutcomeUnknown, result.Outcome)
	require.Nil(t, result.Durable)
}

// G9.3: an enqueued control record is not an accepted call or a usable binding.
func TestStorePendingFailureAndNoExpiry(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	e := storeEvent(EventTaskStart, "native", "main")
	require.Equal(t, OutcomeSpooled, s.SavePending(e).Outcome)
	s.now = func() time.Time { return testTime().AddDate(10, 0, 0) }
	items, err := s.Pending()
	require.NoError(t, err)
	require.Len(t, items, 1)
	require.Equal(t, OutcomeRecorded, s.Replay(e.ID).Outcome)
	items, err = s.Pending()
	require.NoError(t, err)
	require.Empty(t, items)
	invalid := storeEvent(EventMetadata, "unknown", "main")
	invalid.Session.NativeID = nil
	require.Equal(t, OutcomeSpooled, s.SavePending(invalid).Outcome)
	require.Equal(t, GapBinding, s.Replay(invalid.ID).Gap.Reason)
	items, err = s.Pending()
	require.NoError(t, err)
	require.Len(t, items, 1)
}

// G3.1/G3.4: inspect actual fresh database bytes for forbidden data at rest.
func TestStoreMetadataDiskAndFirstWriteWins(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	e := storeEvent(EventTaskStart, "native", "main")
	e.Task.Instructions = new("PRIVATE_INSTRUCTIONS_SENTINEL")
	e.Data.Content = Content{Prompt: new("PRIVATE_PROMPT_SENTINEL"), Command: new("PRIVATE_COMMAND_SENTINEL"), File: new("PRIVATE_FILE_SENTINEL")}
	e.Data.Class = ClassContent
	e.Data.Consents = Consents{Prompt: true, Command: true, File: true}
	require.Equal(t, OutcomeSpooled, s.SavePending(e).Outcome)
	require.Equal(t, OutcomeRecorded, s.Replay(e.ID).Outcome)
	require.NoError(t, s.Close())
	root, err := os.OpenRoot(filepath.Dir(path))
	require.NoError(t, err)
	data, err := root.ReadFile(filepath.Base(path))
	require.NoError(t, err)
	require.NoError(t, root.Close())
	require.NotContains(t, string(data), "SENTINEL")
	s, err = OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	require.NoError(t, s.SetConsents(Consents{Prompt: true, Command: true, File: true}))
	retry := s.Submit(e)
	require.Equal(t, OutcomeExisting, retry.Outcome)
	require.Nil(t, retry.Durable.Record.Event.Task.Instructions)
	require.Equal(t, Content{}, retry.Durable.Record.Event.Data.Content)
}

// G9.3/G9.4: a completion may not move to a new binding or start a second completion.
func TestStoreInvalidCompletions(t *testing.T) {
	t.Parallel()
	for _, change := range []string{"call", "binding", "agent", "session", "task", "tool", "record"} {
		t.Run(change, func(t *testing.T) {
			s := newTestStore(t)
			start := storeEvent(EventTaskStart, "native", "main")
			issued := s.Submit(start).Durable.Issued
			begin := boundAction(start, issued)
			require.Equal(t, OutcomeRecorded, s.Submit(begin).Outcome)
			closeEvent := storeEvent(EventTaskClose, "native", "main")
			closeEvent.TaskID, closeEvent.BindingID = issued.TaskID, issued.BindingID
			require.Equal(t, OutcomeRecorded, s.Submit(closeEvent).Outcome)
			done := begin
			done.ID, done.Action = EventID(uuid.NewString()), &Action{Phase: ActionComplete}
			done = changeCompletion(done, change)
			got := s.Submit(done)
			require.Equal(t, OutcomeRejected, got.Outcome)
			require.Equal(t, GapBinding, got.Gap.Reason)
		})
	}
}

func changeCompletion(done Event, change string) Event {
	switch change {
	case "call":
		done.CallID = new(CallID("other"))
	case "binding":
		done.BindingID = new(BindingID("other"))
	case "agent":
		done.Session.AgentID = "other"
	case "session":
		done.Session.Key, done.Session.NativeID = new(SessionKey("other")), new("other")
	case "task":
		done.TaskID = new(TaskID("other"))
	case "tool":
		done.Tool = new("other")
	case "record":
		done.Session.RecordID = new(RecordID("other"))
	}
	return done
}

// G5.5/G7.4: both accepted history and pending capacity fail visibly without eviction.
func TestStoreCapacity(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	// Seed through one real transaction to exercise the production maximum without
	// thousands of full-image fsyncs. Each row still uses the public acceptance rule.
	var oldest EventID
	err := s.update(func(state *storeState) error {
		for i := range MaxStoreRecords {
			e := storeEvent(EventMetadata, "native", "main")
			if i == 0 {
				oldest = e.ID
			}
			if _, submitErr := state.submit(e, s.random, testTime()); submitErr != nil {
				return submitErr
			}
		}
		return nil
	})
	require.NoError(t, err)
	rejected := s.Submit(storeEvent(EventMetadata, "native", "main"))
	require.Equal(t, GapCapacity, rejected.Gap.Reason)
	_, found, err := s.Lookup(oldest)
	require.NoError(t, err)
	require.True(t, found)
}

// Process arguments, not environment variables, select this test helper. It uses
// only the production store. The parent owns all child shutdown and temp paths.
func TestStoreProcess(t *testing.T) {
	args := os.Args
	marker := -1
	for i, arg := range args {
		if arg == "act6-store-child" {
			marker = i
			break
		}
	}
	if marker < 0 {
		return
	}
	mode, path, payload := args[marker+1], args[marker+2], args[marker+3]
	var event Event
	require.NoError(t, json.Unmarshal([]byte(payload), &event))
	s, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	if mode == "hold" {
		s.beforeCommit = pauseStoreProcess
	}
	if mode == "privacy-hold" {
		require.NoError(t, s.SetConsents(Consents{Prompt: true, Command: true, File: true}))
		require.Equal(t, OutcomeSpooled, s.SavePending(event).Outcome)
		require.Equal(t, OutcomeRecorded, s.Submit(event).Outcome)
		s.beforeRewrite = pauseStoreProcess
		require.NoError(t, s.SetConsents(Consents{}))
		return
	}
	result := s.Submit(event)
	if mode == "commit-hold" {
		require.NoError(t, pauseStoreProcess())
		return
	}
	require.NoError(t, json.NewEncoder(os.Stdout).Encode(result))
}

func pauseStoreProcess() error {
	if _, err := os.Stdout.WriteString("held\n"); err != nil {
		return err
	}
	_, err := io.ReadFull(os.Stdin, make([]byte, 1))
	return err
}

func killStoreAtBoundary(t *testing.T, mode string, path string, event Event) {
	t.Helper()
	cmd := storeChild(t, mode, path, event)
	output, err := cmd.StdoutPipe()
	require.NoError(t, err)
	input, err := cmd.StdinPipe()
	require.NoError(t, err)
	require.NoError(t, cmd.Start())
	t.Cleanup(func() { cleanupStoreChild(t, cmd, input) })
	line := make([]byte, len("held\n"))
	_, err = io.ReadFull(output, line)
	require.NoError(t, err)
	require.Equal(t, "held\n", string(line))
	require.NoError(t, cmd.Process.Kill())
	require.Error(t, cmd.Wait())
}

// G6.3: kill a process inside a real bbolt write transaction; no task or retry
// result is visible after recovery. The process never acknowledged acceptance.
func TestStoreProcessCrash(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	event := storeEvent(EventTaskStart, "native", "main")
	cmd := storeChild(t, "hold", path, event)
	output, err := cmd.StdoutPipe()
	require.NoError(t, err)
	input, err := cmd.StdinPipe()
	require.NoError(t, err)
	require.NoError(t, cmd.Start())
	t.Cleanup(func() { cleanupStoreChild(t, cmd, input) })
	line := make([]byte, len("held\n"))
	_, err = io.ReadFull(output, line)
	require.NoError(t, err)
	require.Equal(t, "held\n", string(line))
	require.NoError(t, cmd.Process.Kill())
	require.Error(t, cmd.Wait())
	s, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	_, found, err := s.Lookup(event.ID)
	require.NoError(t, err)
	require.False(t, found)
	require.Equal(t, OutcomeRecorded, s.Submit(event).Outcome)
}

func cleanupStoreChild(t *testing.T, cmd *exec.Cmd, input io.Closer) {
	t.Helper()
	if cmd.ProcessState == nil {
		require.NoError(t, cmd.Process.Kill())
		require.Error(t, cmd.Wait())
	}
	err := input.Close()
	if !errors.Is(err, os.ErrClosed) {
		require.NoError(t, err)
	}
}

func storeChild(t *testing.T, mode string, path string, event Event) *exec.Cmd {
	t.Helper()
	executable, err := os.Executable()
	require.NoError(t, err)
	payload, err := json.Marshal(event)
	require.NoError(t, err)
	const processTestTimeout = 10 * time.Second
	ctx, cancel := context.WithTimeout(context.Background(), processTestTimeout)
	t.Cleanup(cancel)
	//nolint:gosec // Run this test binary with separate argv; no shell or external executable is selected.
	return exec.CommandContext(ctx, executable, "-test.run=^TestStoreProcess$", "--", "act6-store-child", mode, path, string(payload))
}

// G8.6: separate fake Bot processes use one actual store in sequence. The second
// process cannot borrow the first Bot's task or binding, including after reopen.
func TestStoreSeparateBotProcesses(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	a := storeEvent(EventTaskStart, "bot-a", "bot-a")
	firstOut, err := storeChild(t, "submit", path, a).Output()
	require.NoError(t, err)
	var first SubmitResult
	require.NoError(t, json.Unmarshal(bytes.SplitN(firstOut, []byte("\n"), 2)[0], &first))
	require.Equal(t, OutcomeRecorded, first.Outcome)
	b := storeEvent(EventTaskStart, "bot-b", "bot-b")
	secondOut, err := storeChild(t, "submit", path, b).Output()
	require.NoError(t, err)
	var second SubmitResult
	require.NoError(t, json.Unmarshal(bytes.SplitN(secondOut, []byte("\n"), 2)[0], &second))
	require.Equal(t, OutcomeRecorded, second.Outcome)
	crossed := boundAction(b, first.Durable.Issued)
	crossedOut, err := storeChild(t, "submit", path, crossed).Output()
	require.NoError(t, err)
	var rejected SubmitResult
	require.NoError(t, json.Unmarshal(bytes.SplitN(crossedOut, []byte("\n"), 2)[0], &rejected))
	require.Equal(t, GapBinding, rejected.Gap.Reason)
	s, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, s)
	_, found, err := s.Lookup(crossed.ID)
	require.NoError(t, err)
	require.False(t, found)
	for _, id := range []EventID{a.ID, b.ID} {
		_, found, err = s.Lookup(id)
		require.NoError(t, err)
		require.True(t, found)
	}
}

func TestStoreRetryRedactionAndResponseBound(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	require.NoError(t, s.SetConsents(Consents{Prompt: true}))
	e := storeEvent(EventMetadata, "native", "main")
	e.Data.Class, e.Data.Consents.Prompt, e.Data.Content.Prompt = ClassContent, true, new("original")
	require.Equal(t, OutcomeRecorded, s.Submit(e).Outcome)
	e.Data.Content.Prompt, e.Data.Class = nil, ClassMetadata
	e.Data.Redactions = []Redaction{{Field: FieldPrompt, Action: RedactionRemoved}}
	restricted := s.Submit(e)
	require.Equal(t, OutcomeExisting, restricted.Outcome)
	require.Nil(t, restricted.Durable.Record.Event.Data.Content.Prompt)
	large := storeEvent(EventTaskStart, "native", "main")
	large.Data.Class, large.Data.Consents.Prompt, large.Data.Content.Prompt = ClassContent, true, new("")
	raw, err := json.Marshal(Request{Version: Version, Method: MethodSubmitEvent, Event: &large})
	require.NoError(t, err)
	large.Data.Content.Prompt = new(strings.Repeat("x", MaxBodyBytes-len(raw)))
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &large})
	require.NoError(t, err)
	require.Len(t, frame, MaxBodyBytes+FramePrefixBytes)
	result := s.Submit(large)
	require.Equal(t, OutcomeRejected, result.Outcome)
	require.Equal(t, GapCapacity, result.Gap.Reason)
}

func TestStoreRejectsCorruptRecordWhenRead(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	event := storeEvent(EventTaskStart, "native", "main")
	require.Equal(t, OutcomeRecorded, s.Submit(event).Outcome)
	require.NoError(t, s.db.Update(func(tx *bolt.Tx) error {
		state, readErr := readState(tx)
		if readErr != nil {
			return readErr
		}
		record, _ := state.findRecord(event.ID)
		record.Result.Issued = nil
		state.putRecord(event.ID, record)
		return writeState(tx, state)
	}))
	require.NoError(t, s.Close())
	reopened, err := OpenStore(path)
	require.NoError(t, err)
	defer closeTestStore(t, reopened)
	_, found, err := reopened.Lookup(event.ID)
	require.ErrorIs(t, err, ErrStore)
	require.False(t, found)
}

func TestStoreRestrictionRewritesLiveDatabase(t *testing.T) {
	t.Parallel()
	path := privateStorePath(t)
	s, err := OpenStore(path)
	require.NoError(t, err)
	require.NoError(t, s.SetConsents(Consents{Prompt: true}))
	event := storeEvent(EventMetadata, "native", "main")
	event.Data.Class, event.Data.Consents.Prompt, event.Data.Content.Prompt = ClassContent, true, new("PHYSICAL_CONTENT_SENTINEL")
	require.Equal(t, OutcomeRecorded, s.Submit(event).Outcome)
	require.NoError(t, s.SetConsents(Consents{}))
	require.NoError(t, s.Close())
	root, err := os.OpenRoot(filepath.Dir(path))
	require.NoError(t, err)
	defer closeRoot(t, root)
	raw, err := root.ReadFile(filepath.Base(path))
	require.NoError(t, err)
	require.NotContains(t, string(raw), "PHYSICAL_CONTENT_SENTINEL")
}

func TestStoreRebindingRejectsStaleAction(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	start := storeEvent(EventTaskStart, "native", "main")
	issued := s.Submit(start).Durable.Issued
	rebind := storeEvent(EventBind, "native", "main")
	rebind.TaskID = issued.TaskID
	replacement := s.Submit(rebind)
	require.Equal(t, OutcomeRecorded, replacement.Outcome)
	stale := boundAction(start, issued)
	staleResult := s.Submit(stale)
	require.Equal(t, OutcomeRejected, staleResult.Outcome)
	require.Equal(t, GapBinding, staleResult.Gap.Reason)
	fresh := boundAction(start, issued)
	fresh.BindingID = replacement.Durable.Issued.BindingID
	require.Equal(t, OutcomeRecorded, s.Submit(fresh).Outcome)
}

func closeTestStore(t *testing.T, s *Store) { t.Helper(); require.NoError(t, s.Close()) }

// G3.6: optional content remains first-write-wins even with broader consent.
func TestStoreFirstContentAndPendingBounds(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	require.NoError(t, s.SetConsents(Consents{Prompt: true}))
	e := storeEvent(EventMetadata, "native", "main")
	e.Data.Class, e.Data.Consents.Prompt, e.Data.Content.Prompt = ClassContent, true, new("first")
	require.Equal(t, OutcomeRecorded, s.Submit(e).Outcome)
	e.Data.Content.Prompt = new("second")
	require.Equal(t, "first", *s.Submit(e).Durable.Record.Event.Data.Content.Prompt)
	tooLarge := storeEvent(EventMetadata, "native", "main")
	tooLarge.Data.Class, tooLarge.Data.Consents.Prompt, tooLarge.Data.Content.Prompt = ClassContent, true, new(strings.Repeat("x", MaxBodyBytes))
	require.Equal(t, OutcomeRejected, s.SavePending(tooLarge).Outcome)
	e.Data.Content.Prompt = nil
	e.Data.Class = ClassMetadata
	e.Data.Consents.Prompt = false
	require.Equal(t, OutcomeExisting, s.Submit(e).Outcome)
	e.Data.Class, e.Data.Consents.Prompt, e.Data.Content.Prompt = ClassContent, true, new("third")
	require.Nil(t, s.Submit(e).Durable.Record.Event.Data.Content.Prompt)
}

// G9.6: injected time is not a session lease; only an explicit end changes liveness.
func TestStoreLivenessAndAllTriggers(t *testing.T) {
	t.Parallel()
	s := newTestStore(t)
	for i, trigger := range []Trigger{TriggerChat, TriggerRoutine, TriggerWebhook, TriggerXTag, TriggerEmail} {
		e := storeEvent(EventTaskStart, "native", strconv.Itoa(i))
		e.Task.Trigger = trigger
		result := s.Submit(e)
		require.Equal(t, OutcomeRecorded, result.Outcome, fmt.Sprint(trigger))
		query := FeedbackQuery{SessionKey: "native", AgentID: e.Session.AgentID, TaskID: *result.Durable.Issued.TaskID, BindingID: *result.Durable.Issued.BindingID}
		s.now = func() time.Time { return testTime().AddDate(100, 0, 0) }
		live, err := s.LiveBinding(query)
		require.NoError(t, err)
		require.True(t, live)
	}
	end := storeEvent(EventSessionEnd, "native", "main")
	require.Equal(t, OutcomeRecorded, s.Submit(end).Outcome)
	require.Equal(t, GapBinding, s.Submit(storeEvent(EventMetadata, "native", "main")).Gap.Reason)
}
