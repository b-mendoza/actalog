// Package pgsnapshot copies local Postgres databases for a recovery demo.
package pgsnapshot

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	privateMode      = 0o600
	directoryMode    = 0o700
	idBytes          = 16
	operationTimeout = 30 * time.Second
)

// Result separates database effects from the local audit log outcome.
type Result struct {
	OK          bool    `json:"ok"`
	Operation   string  `json:"operation"`
	OperationID string  `json:"operation_id"`
	SnapshotID  string  `json:"snapshot_id"`
	Effect      string  `json:"effect"`
	Error       *string `json:"error"`
	Log         string  `json:"log"`
	Next        string  `json:"next"`
}

// Record identifies a database copy without storing credentials.
type Record struct {
	ID       string `json:"id"`
	Time     string `json:"time"`
	Host     string `json:"host"`
	Port     uint16 `json:"port"`
	Database string `json:"database"`
}

// NewResult identifies one command attempt.
func NewResult(operation string) Result {
	bytes := make([]byte, idBytes)
	rand.Read(bytes)
	return Result{Operation: operation, OperationID: hex.EncodeToString(bytes), Effect: "none", Log: "not_attempted", Next: "Inspect the database before retrying."}
}

func validateID(id string) error {
	decoded, err := hex.DecodeString(id)
	if err != nil || len(decoded) != idBytes || strings.ToLower(id) != id {
		return errors.New("snapshot id must be 32 lowercase hex characters")
	}
	return nil
}

func (record Record) validate(destination target, id string) error {
	if record.ID != id {
		return errors.New("invalid snapshot record")
	}
	if record.Host != destination.host || record.Port != destination.port || record.Database != destination.database {
		return errors.New("snapshot record does not match the target host, port, and database")
	}
	if _, err := time.Parse(time.RFC3339, record.Time); err != nil {
		return errors.New("invalid snapshot record time")
	}
	return nil
}

// Snapshot creates a retained database copy and a local record.
func Snapshot(ctx context.Context, targetURL string, storeDir string) (Result, error) {
	result := NewResult("snapshot")
	destination, err := parseTarget(targetURL)
	if err != nil {
		return finish(storeDir, result, err)
	}
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	connection, err := pgx.ConnectConfig(ctx, destination.config)
	if err != nil {
		return finish(storeDir, result, errors.New("cannot connect to the Postgres maintenance database"))
	}
	result, err = destination.capture(ctx, connection, storeDir, result)
	closeErr := connection.Close(ctx)
	if closeErr != nil {
		err = errors.Join(err, errors.New("cannot close the Postgres connection"))
	}
	return finish(storeDir, result, err)
}

func (destination target) capture(ctx context.Context, connection *pgx.Conn, storeDir string, result Result) (Result, error) {
	if err := os.MkdirAll(storeDir, directoryMode); err != nil {
		return result, err
	}
	root, err := os.OpenRoot(storeDir)
	if err != nil {
		return result, err
	}
	result, err = destination.copyDatabase(ctx, connection, root, result)
	return result, errors.Join(err, root.Close())
}

func (destination target) copyDatabase(ctx context.Context, connection *pgx.Conn, root *os.Root, result Result) (Result, error) {
	record := Record{ID: result.OperationID, Time: time.Now().UTC().Format(time.RFC3339), Host: destination.host, Port: destination.port, Database: destination.database}
	result.SnapshotID = record.ID
	if _, err := connection.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", destination.database); err != nil {
		return result, errors.New("cannot disconnect target database clients")
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{"bedrock_snap_" + record.ID}.Sanitize()+" TEMPLATE "+pgx.Identifier{destination.database}.Sanitize()); err != nil {
		return result, errors.New("database copy failed; inspect the server before retrying")
	}
	result.Effect = "completed"
	data, err := json.Marshal(record)
	if err != nil {
		return result, err
	}
	if err = root.WriteFile(record.ID+".json", data, privateMode); err != nil {
		return result, fmt.Errorf("database copy took effect but the record could not be saved: %w", err)
	}
	result.Next = "bedrock pg rollback --url <URL> --store <DIR> " + record.ID
	return result, nil
}

// Rollback replaces a target with its retained copy. The copy remains reusable.
func Rollback(ctx context.Context, targetURL string, storeDir string, id string) (Result, error) {
	result := NewResult("rollback")
	result.SnapshotID = id
	destination, err := parseTarget(targetURL)
	if err != nil {
		return finish(storeDir, result, err)
	}
	if err = validateID(id); err != nil {
		return finish(storeDir, result, err)
	}
	record, err := readRecord(storeDir, id)
	if err != nil {
		return finish(storeDir, result, err)
	}
	if err = record.validate(destination, id); err != nil {
		return finish(storeDir, result, err)
	}
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	connection, err := pgx.ConnectConfig(ctx, destination.config)
	if err != nil {
		return finish(storeDir, result, errors.New("cannot connect to the Postgres maintenance database"))
	}
	result, err = destination.restore(ctx, connection, record, result)
	closeErr := connection.Close(ctx)
	if closeErr != nil {
		err = errors.Join(err, errors.New("cannot close the Postgres connection"))
	}
	return finish(storeDir, result, err)
}

func readRecord(storeDir string, id string) (Record, error) {
	root, err := os.OpenRoot(storeDir)
	if err != nil {
		return Record{}, fmt.Errorf("unknown snapshot: %w", err)
	}
	data, readErr := root.ReadFile(id + ".json")
	if err = errors.Join(readErr, root.Close()); err != nil {
		return Record{}, fmt.Errorf("unknown snapshot: %w", err)
	}
	var record Record
	if err = json.Unmarshal(data, &record); err != nil {
		return Record{}, errors.New("invalid snapshot record JSON")
	}
	return record, nil
}

func (destination target) restore(ctx context.Context, connection *pgx.Conn, record Record, result Result) (Result, error) {
	var exists bool
	if err := connection.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_database WHERE datname = $1)", "bedrock_snap_"+record.ID).Scan(&exists); err != nil {
		return result, errors.New("cannot check the snapshot database")
	}
	if !exists {
		return result, errors.New("snapshot database does not exist")
	}
	if _, err := connection.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", destination.database); err != nil {
		return result, errors.New("cannot disconnect target database clients")
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "DROP DATABASE "+pgx.Identifier{destination.database}.Sanitize()); err != nil {
		return result, errors.New("cannot drop target database; inspect the server before retrying")
	}
	result.Effect = "partial"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{destination.database}.Sanitize()+" TEMPLATE "+pgx.Identifier{"bedrock_snap_" + record.ID}.Sanitize()); err != nil {
		return result, errors.New("target database was dropped but could not be restored; the snapshot database remains")
	}
	result.Effect = "completed"
	result.Next = "Check restored table counts and constraints."
	return result, nil
}

func finish(storeDir string, result Result, operationErr error) (Result, error) {
	result.OK = operationErr == nil
	result.Log = "written"
	if operationErr != nil {
		message := operationErr.Error()
		result.Error = &message
	}
	logErr := appendLog(storeDir, result)
	if logErr == nil {
		return result, operationErr
	}
	result.Log, result.OK = "failed", false
	combined := errors.Join(operationErr, logErr)
	if result.Effect == "completed" {
		combined = fmt.Errorf("the change took effect but logging failed: %w", combined)
	}
	message := combined.Error()
	result.Error = &message
	return result, combined
}

func appendLog(storeDir string, result Result) error {
	if err := os.MkdirAll(storeDir, directoryMode); err != nil {
		return err
	}
	root, err := os.OpenRoot(storeDir)
	if err != nil {
		return err
	}
	file, err := root.OpenFile("log.jsonl", os.O_CREATE|os.O_WRONLY|os.O_APPEND, privateMode)
	if err != nil {
		return errors.Join(err, root.Close())
	}
	encodeErr := json.NewEncoder(file).Encode(result)
	return errors.Join(encodeErr, file.Close(), root.Close())
}
