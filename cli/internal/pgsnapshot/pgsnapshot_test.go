package pgsnapshot

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestTargetUsesMaintenanceDatabase(t *testing.T) {
	target, err := parseTarget("postgresql://demo:secret@localhost:5544/case%22db?sslmode=disable")
	require.NoError(t, err)
	require.Equal(t, "case\"db", target.database)
	require.Equal(t, "localhost", target.host)
	require.Equal(t, uint16(5544), target.port)
	require.Equal(t, "postgres", target.config.Database)
	require.Equal(t, "secret", target.config.Password)
}

func TestInvalidTargetsAreRejected(t *testing.T) {
	for _, value := range []string{"", "https://demo@localhost/demo", "postgres://demo@localhost/", "postgres://demo@localhost/postgres", "postgres://demo@localhost/template1", "postgres://demo@localhost/actalog_snap_test", "postgres://demo@localhost/a%00b", "postgres://demo@localhost/a/b", "postgres://demo@localhost/demo?host=other", "postgres://demo@localhost:0/demo"} {
		t.Run(value, func(t *testing.T) {
			_, err := parseTarget(value)
			require.Error(t, err)
		})
	}
}

func TestInvalidIDsAreRejected(t *testing.T) {
	for _, id := range []string{"", "../record", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "0123456789abcdef0123456789abcdeg", "01234567-89ab-1def-8123-456789abcdef", "01234567-89ab-4def-7123-456789abcdef", "0123456789ab4def8123456789abcdef", "01234567-89AB-4DEF-8123-456789ABCDEF"} {
		require.Error(t, validateID(id))
	}
	require.NoError(t, validateID("01234567-89ab-4def-8123-456789abcdef"))
}

func TestRecordMustMatchTarget(t *testing.T) {
	target, err := parseTarget("postgres://demo@localhost:5544/demo?sslmode=disable")
	require.NoError(t, err)
	id := "01234567-89ab-4def-8123-456789abcdef"
	record := Record{ID: id, Time: time.Now().UTC().Format(time.RFC3339), Host: "localhost", Port: 5544, Database: "demo"}
	require.NoError(t, record.validate(target, id))
	record.Database = "other"
	require.Error(t, record.validate(target, id))
	record.Database = "demo"
	record.Host = "other"
	require.Error(t, record.validate(target, id))
	record.Host = "localhost"
	record.Port = 5545
	require.Error(t, record.validate(target, id))
	record.Port = 5544
	record.ID = "fedcba9876543210fedcba9876543210"
	require.Error(t, record.validate(target, id))
}

func TestUnknownSnapshotDoesNotConnect(t *testing.T) {
	store := filepath.Join(t.TempDir(), "data", "postgres")
	result, err := Rollback(t.Context(), "postgres://demo@localhost:1/demo?sslmode=disable", store, "01234567-89ab-4def-8123-456789abcdef")
	require.ErrorContains(t, err, "unknown snapshot")
	require.Equal(t, "none", result.Effect)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	data, err := root.ReadFile("log.jsonl")
	require.NoError(t, err)
	require.NoError(t, root.Close())
	var logged Result
	require.NoError(t, json.Unmarshal(data, &logged))
	require.False(t, logged.OK)
	require.Equal(t, result, logged)
	require.Equal(t, "pg.rollback", logged.Operation)
	require.NotNil(t, logged.Error)
	require.Equal(t, "SNAPSHOT_NOT_FOUND", logged.Error.Code)
	require.NotNil(t, logged.Next)
	require.Equal(t, "inspect_state", logged.Next.Action)
}

func TestLogFailureReportsCompletedChange(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result, err := finish(store, Result{Operation: "snapshot", Effect: "completed"}, nil)
	require.ErrorContains(t, err, "change took effect")
	require.Equal(t, "failed", result.Log)
	require.False(t, result.OK)
	require.Equal(t, "LOG_FAILED", result.Error.Code)
	require.Equal(t, "completed", result.Effect)
}

func TestResultWireContract(t *testing.T) {
	store := filepath.Join(t.TempDir(), "data", "postgres")
	result, err := Snapshot(t.Context(), "invalid", store)
	require.Error(t, err)
	data, err := json.Marshal(result)
	require.NoError(t, err)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	logData, err := root.ReadFile("log.jsonl")
	require.NoError(t, err)
	require.NoError(t, root.Close())
	var logged Result
	require.NoError(t, json.Unmarshal(logData, &logged))
	require.Equal(t, result, logged)
	require.False(t, logged.OK)
	require.Equal(t, "written", logged.Log)
	require.NotNil(t, logged.Next)
	require.Equal(t, "correct_input", logged.Next.Action)
	var wire map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(data, &wire))
	require.JSONEq(t, `1`, string(wire["schema_version"]))
	require.JSONEq(t, `"pg.snapshot"`, string(wire["operation"]))
	require.JSONEq(t, `null`, string(wire["snapshot_id"]))
	require.JSONEq(t, `[]`, string(wire["conflicts"]))
	require.JSONEq(t, `{"code":"INVALID_INPUT","message":"use a Postgres URL with a host, user, and database"}`, string(wire["error"]))
	require.Regexp(t, `^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, result.OperationID)
}

func TestLogFailurePreservesPrimaryError(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result, err := Rollback(t.Context(), "postgres://demo@localhost:1/demo?sslmode=disable", store, "01234567-89ab-4def-8123-456789abcdef")
	require.ErrorContains(t, err, "unknown snapshot")
	require.False(t, result.OK)
	require.Equal(t, "failed", result.Log)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "SNAPSHOT_NOT_FOUND", result.Error.Code)
	require.Contains(t, result.Error.Message, "log.jsonl")
	require.NotNil(t, result.Next)
	require.Equal(t, "inspect_state", result.Next.Action)
}

func TestCompletedOperationAndLogSucceed(t *testing.T) {
	store := t.TempDir()
	attempt := NewResult("pg.snapshot")
	attempt.Effect = "completed"
	id := attempt.OperationID
	attempt.SnapshotID = &id
	attempt.Next = nil
	result, err := finish(store, attempt, nil)
	require.NoError(t, err)
	require.True(t, result.OK)
	require.Nil(t, result.Error)
	require.Equal(t, "written", result.Log)
	root, err := os.OpenRoot(store)
	require.NoError(t, err)
	data, err := root.ReadFile("log.jsonl")
	require.NoError(t, root.Close())
	require.NoError(t, err)
	var logged Result
	require.NoError(t, json.Unmarshal(data, &logged))
	require.Equal(t, result, logged)
}

func TestRollbackRejectsInvalidIDBeforeRecordAccess(t *testing.T) {
	result, err := Rollback(t.Context(), "postgres://demo@localhost:1/demo?sslmode=disable", t.TempDir(), "../outside")
	require.Error(t, err)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}

func TestRecordFailureIsNotSnapshotNotFound(t *testing.T) {
	store := t.TempDir()
	id := "01234567-89ab-4def-8123-456789abcdef"
	require.NoError(t, os.Mkdir(filepath.Join(store, id+".json"), 0o700))
	result, err := Rollback(t.Context(), "postgres://demo@localhost:1/demo?sslmode=disable", store, id)
	require.Error(t, err)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Equal(t, "none", result.Effect)
}

func TestInvalidInputActionSurvivesLogFailure(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result, err := Snapshot(t.Context(), "invalid", store)
	require.Error(t, err)
	require.False(t, result.OK)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "failed", result.Log)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}
