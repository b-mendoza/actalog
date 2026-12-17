package pgsnapshot

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/recovery"
)

func TestTargetUsesMaintenanceDatabase(t *testing.T) {
	target, err := parseTarget("postgresql://demo:secret@localhost:5544/actalog_demo_case%22db?sslmode=disable")
	require.NoError(t, err)
	require.Equal(t, "actalog_demo_case\"db", target.Database)
	require.Equal(t, "localhost", target.Host)
	require.Equal(t, uint16(5544), target.Port)
	require.Equal(t, "postgres", target.config.Database)
	require.Equal(t, "secret", target.config.Password)
}

func TestInvalidTargetsAreRejected(t *testing.T) {
	for _, value := range []string{
		"https://demo@localhost/actalog_demo_fixture",
		"postgres://demo@localhost/",
		"postgres://demo@localhost/actalog_demo_a%00b",
		"postgres://demo@localhost/actalog_demo_a/b",
		"postgres://demo@localhost/actalog_demo_fixture?host=other",
		"postgres://demo@localhost:0/actalog_demo_fixture",
	} {
		t.Run(value, func(t *testing.T) {
			_, err := parseTarget(value)
			var cmdErr *recovery.CommandError
			require.ErrorAs(t, err, &cmdErr)
			require.Equal(t, "INVALID_INPUT", cmdErr.Code)
		})
	}
}

func TestSnapshotRejectsNamesOutsideDemoBoundary(t *testing.T) {
	for _, database := range []string{"demo", "actalog_demo", "other_actalog_demo_fixture", "Actalog_demo_fixture"} {
		t.Run(database, func(t *testing.T) {
			listener, _, connected := listenForConnections(t, database)
			store := t.TempDir()

			result := Snapshot(t.Context(), "postgres://demo@"+listener.Addr().String()+"/"+database+"?sslmode=disable", store)

			require.NoError(t, listener.Close())
			require.False(t, <-connected, "validation must not connect to Postgres")
			require.False(t, result.OK)
			require.Equal(t, "pg.snapshot", result.Operation)
			require.Equal(t, "none", result.Effect)
			require.Empty(t, result.SnapshotID)
			require.NotNil(t, result.Error)
			require.Contains(t, result.Error.Message, "database name must start with actalog_demo_")
			require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
			require.NotNil(t, result.Next)
			require.Equal(t, "inspect_state", result.Next.Action)
			require.Equal(t, "written", result.Log)
			entries, err := os.ReadDir(store)
			require.NoError(t, err)
			require.Len(t, entries, 1)
			require.Equal(t, "log.jsonl", entries[0].Name())
		})
	}
}

func TestRollbackRejectsNamesOutsideDemoBoundary(t *testing.T) {
	database := "actalog_demo"
	listener, saved, connected := listenForConnections(t, database)
	store := t.TempDir()
	id := "01234567-89ab-4def-8123-456789abcdef"
	data, err := json.Marshal(saved)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(store, id+".json"), data, 0o600))

	result := Rollback(t.Context(), "postgres://demo@"+listener.Addr().String()+"/"+database+"?sslmode=disable", store, id)

	require.NoError(t, listener.Close())
	require.False(t, <-connected, "validation must not connect to Postgres")
	require.False(t, result.OK)
	require.Equal(t, "pg.rollback", result.Operation)
	require.Equal(t, "none", result.Effect)
	require.NotNil(t, result.SnapshotID)
	require.Equal(t, id, *result.SnapshotID)
	require.NotNil(t, result.Error)
	require.Equal(t, "UNSUPPORTED_TARGET", result.Error.Code)
	require.NotNil(t, result.Next)
	require.Equal(t, "inspect_state", result.Next.Action)
	require.Equal(t, "written", result.Log)
	//nolint:gosec // Read only a record or log in the temporary test store.
	onDisk, err := os.ReadFile(filepath.Join(store, id+".json"))
	require.NoError(t, err)
	require.Equal(t, data, onDisk)
	entries, err := os.ReadDir(store)
	require.NoError(t, err)
	require.Len(t, entries, 2)
}

func listenForConnections(t *testing.T, database string) (net.Listener, record, <-chan bool) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	t.Cleanup(func() {
		if closeErr := listener.Close(); closeErr != nil && !errors.Is(closeErr, net.ErrClosed) {
			t.Error(closeErr)
		}
	})
	host, port, err := net.SplitHostPort(listener.Addr().String())
	require.NoError(t, err)
	portNumber, err := strconv.ParseUint(port, 10, 16)
	require.NoError(t, err)
	connected := make(chan bool, 1)
	go func() {
		connected <- acceptOneConnection(t, listener)
	}()
	return listener, record{Host: host, Port: uint16(portNumber), Database: database}, connected
}

func acceptOneConnection(t *testing.T, listener net.Listener) bool {
	t.Helper()
	connection, acceptErr := listener.Accept()
	if acceptErr != nil {
		if !errors.Is(acceptErr, net.ErrClosed) {
			t.Error(acceptErr)
		}
		return false
	}
	if closeErr := connection.Close(); closeErr != nil {
		t.Error(closeErr)
	}
	return true
}

func TestRecordMustMatchTarget(t *testing.T) {
	for _, tc := range []struct {
		name        string
		mutate      func(*record)
		wantConnect bool
	}{
		{name: "matching record", mutate: func(*record) {}, wantConnect: true},
		{name: "host", mutate: func(r *record) { r.Host = "other" }},
		{name: "port", mutate: func(r *record) { r.Port++ }},
		{name: "database", mutate: func(r *record) { r.Database = "actalog_demo_other" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			listener, saved, connected := listenForConnections(t, "actalog_demo_fixture")
			tc.mutate(&saved)
			store := t.TempDir()
			id := "01234567-89ab-4def-8123-456789abcdef"
			data, err := json.Marshal(saved)
			require.NoError(t, err)
			require.NoError(t, os.WriteFile(filepath.Join(store, id+".json"), data, 0o600))

			result := Rollback(t.Context(), "postgres://demo@"+listener.Addr().String()+"/actalog_demo_fixture?sslmode=disable", store, id)

			require.NoError(t, listener.Close())
			require.Equal(t, tc.wantConnect, <-connected, "only a matching record may connect to Postgres")
			require.False(t, result.OK)
			require.NotNil(t, result.Error)
			require.Equal(t, "OPERATION_FAILED", result.Error.Code)
			require.Equal(t, "none", result.Effect)
			//nolint:gosec // Read only a record or log in the temporary test store.
			onDisk, err := os.ReadFile(filepath.Join(store, id+".json"))
			require.NoError(t, err)
			require.Equal(t, data, onDisk)
		})
	}
}

func TestUnknownSnapshotDoesNotConnect(t *testing.T) {
	for _, storeExists := range []bool{false, true} {
		t.Run(fmt.Sprintf("store exists %t", storeExists), func(t *testing.T) {
			listener, _, connected := listenForConnections(t, "actalog_demo_fixture")
			store := filepath.Join(t.TempDir(), "data", "postgres")
			if storeExists {
				require.NoError(t, os.MkdirAll(store, 0o700))
			}
			result := Rollback(t.Context(), "postgres://demo@"+listener.Addr().String()+"/actalog_demo_fixture?sslmode=disable", store, "01234567-89ab-4def-8123-456789abcdef")

			require.NoError(t, listener.Close())
			require.False(t, <-connected, "unknown snapshot must not connect to Postgres")
			require.Equal(t, "none", result.Effect)
			//nolint:gosec // Read only a record or log in the temporary test store.
			data, err := os.ReadFile(filepath.Join(store, "log.jsonl"))
			require.NoError(t, err)
			var logged recovery.Result
			require.NoError(t, json.Unmarshal(data, &logged))
			require.False(t, logged.OK)
			require.Equal(t, result, logged)
			require.Equal(t, "written", logged.Log)
			require.Equal(t, "pg.rollback", logged.Operation)
			require.NotNil(t, logged.Error)
			require.Equal(t, "SNAPSHOT_NOT_FOUND", logged.Error.Code)
			require.NotNil(t, logged.Next)
			require.Equal(t, "inspect_state", logged.Next.Action)
		})
	}
}

func TestResultWireContract(t *testing.T) {
	store := filepath.Join(t.TempDir(), "data", "postgres")
	result := Snapshot(t.Context(), "invalid", store)
	require.NotNil(t, result.Error)
	//nolint:gosec // Read only a fixture or log in the temporary test directory.
	logData, err := os.ReadFile(filepath.Join(store, "log.jsonl"))
	require.NoError(t, err)
	var logged recovery.Result
	require.NoError(t, json.Unmarshal(logData, &logged))
	require.Equal(t, result, logged)
	require.False(t, logged.OK)
	require.Equal(t, "pg.snapshot", logged.Operation)
	require.Equal(t, "INVALID_INPUT", logged.Error.Code)
	require.Equal(t, "written", logged.Log)
	require.NotNil(t, logged.Next)
	require.Equal(t, "correct_input", logged.Next.Action)
	var wire struct {
		SchemaVersion int      `json:"schema_version"`
		OperationID   string   `json:"operation_id"`
		Conflicts     []string `json:"conflicts"`
		Error         struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	require.NoError(t, json.Unmarshal(logData, &wire))
	require.Equal(t, 1, wire.SchemaVersion)
	require.True(t, recovery.ValidID(wire.OperationID))
	require.Equal(t, []string{}, wire.Conflicts)
	require.Equal(t, "INVALID_INPUT", wire.Error.Code)
	require.NotEmpty(t, wire.Error.Message)
}

func TestRollbackRejectsInvalidIDBeforeRecordAccess(t *testing.T) {
	result := Rollback(t.Context(), "postgres://demo@localhost:1/actalog_demo_fixture?sslmode=disable", t.TempDir(), "../outside")
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.Equal(t, "none", result.Effect)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}

func TestRecordFailureIsNotSnapshotNotFound(t *testing.T) {
	store := t.TempDir()
	id := "01234567-89ab-4def-8123-456789abcdef"
	require.NoError(t, os.Mkdir(filepath.Join(store, id+".json"), 0o700))
	result := Rollback(t.Context(), "postgres://demo@localhost:1/actalog_demo_fixture?sslmode=disable", store, id)
	require.NotNil(t, result.Error)
	require.Equal(t, "OPERATION_FAILED", result.Error.Code)
	require.Equal(t, "none", result.Effect)
}

func TestInvalidInputActionSurvivesLogFailure(t *testing.T) {
	store := t.TempDir()
	require.NoError(t, os.Mkdir(filepath.Join(store, "log.jsonl"), 0o700))
	result := Snapshot(t.Context(), "invalid", store)
	require.NotNil(t, result.Error)
	require.False(t, result.OK)
	require.Equal(t, "none", result.Effect)
	require.Equal(t, "failed", result.Log)
	require.NotNil(t, result.Error)
	require.Equal(t, "INVALID_INPUT", result.Error.Code)
	require.NotNil(t, result.Next)
	require.Equal(t, "correct_input", result.Next.Action)
}
