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
	for _, value := range []string{"", "https://demo@localhost/demo", "postgres://demo@localhost/", "postgres://demo@localhost/postgres", "postgres://demo@localhost/template1", "postgres://demo@localhost/bedrock_snap_test", "postgres://demo@localhost/a%00b", "postgres://demo@localhost/a/b", "postgres://demo@localhost/demo?host=other", "postgres://demo@localhost:0/demo"} {
		t.Run(value, func(t *testing.T) {
			_, err := parseTarget(value)
			require.Error(t, err)
		})
	}
}

func TestInvalidIDsAreRejected(t *testing.T) {
	for _, id := range []string{"", "../record", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", "0123456789abcdef0123456789abcdeg"} {
		require.Error(t, validateID(id))
	}
	require.NoError(t, validateID("0123456789abcdef0123456789abcdef"))
}

func TestRecordMustMatchTarget(t *testing.T) {
	target, err := parseTarget("postgres://demo@localhost:5544/demo?sslmode=disable")
	require.NoError(t, err)
	id := "0123456789abcdef0123456789abcdef"
	record := Record{Version: 1, ID: id, Time: time.Now().UTC().Format(time.RFC3339), Host: "localhost", Port: 5544, Database: "demo", SnapshotDatabase: "bedrock_snap_" + id}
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
	record.SnapshotDatabase = "demo"
	require.Error(t, record.validate(target, id))
}

func TestUnknownSnapshotDoesNotConnect(t *testing.T) {
	store := t.TempDir()
	result, err := Rollback(t.Context(), "postgres://demo@localhost:1/demo?sslmode=disable", store, "0123456789abcdef0123456789abcdef")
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
	require.Equal(t, result.OperationID, logged.OperationID)
}

func TestLogFailureReportsCompletedChange(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result, err := finish(store, Result{Operation: "snapshot", Effect: "completed"}, nil)
	require.ErrorContains(t, err, "change took effect")
	require.Equal(t, "failed", result.Log)
	require.False(t, result.OK)
}
