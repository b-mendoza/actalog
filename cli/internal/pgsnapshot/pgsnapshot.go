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
	uuidVersion      = 0x40
	uuidVariant      = 0x80
	uuidVersionMask  = 0xf0
	uuidVariantMask  = 0xc0
)

// Result separates database effects from the local audit log outcome.
type Result struct {
	SchemaVersion int           `json:"schema_version"`
	OK            bool          `json:"ok"`
	Operation     string        `json:"operation"`
	OperationID   string        `json:"operation_id"`
	SnapshotID    *string       `json:"snapshot_id"`
	Effect        string        `json:"effect"`
	Error         *CommandError `json:"error"`
	Conflicts     []string      `json:"conflicts"`
	Log           string        `json:"log"`
	Next          *Next         `json:"next"`
}

// CommandError reports a stable code and a human-readable message.
type CommandError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (failure *CommandError) Error() string { return failure.Message }

// Next describes the next action for the caller.
type Next struct {
	Action  string `json:"action"`
	Message string `json:"message"`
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
	bytes[6] = (bytes[6] &^ uuidVersionMask) | uuidVersion
	bytes[8] = (bytes[8] &^ uuidVariantMask) | uuidVariant
	id := fmt.Sprintf("%x-%x-%x-%x-%x", bytes[:4], bytes[4:6], bytes[6:8], bytes[8:10], bytes[10:])
	return Result{SchemaVersion: 1, Operation: operation, OperationID: id, Effect: "none", Conflicts: []string{}, Log: "not_attempted", Next: &Next{Action: "inspect_state", Message: "Inspect the database before retrying."}}
}

func validateID(id string) error {
	decoded, err := hex.DecodeString(strings.ReplaceAll(id, "-", ""))
	if err != nil || len(decoded) != idBytes {
		return &CommandError{Code: "INVALID_INPUT", Message: "snapshot id must be a lowercase UUID v4"}
	}
	canonical := fmt.Sprintf("%x-%x-%x-%x-%x", decoded[:4], decoded[4:6], decoded[6:8], decoded[8:10], decoded[10:])
	if id != canonical || decoded[6]&uuidVersionMask != uuidVersion || decoded[8]&uuidVariantMask != uuidVariant {
		return &CommandError{Code: "INVALID_INPUT", Message: "snapshot id must be a lowercase UUID v4"}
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
	result := NewResult("pg.snapshot")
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
	exists, attributesErr := destination.checkDatabaseAttributes(ctx, connection)
	if attributesErr != nil {
		return result, attributesErr
	}
	if !exists {
		return result, errors.New("target database does not exist")
	}
	record := Record{ID: result.OperationID, Time: time.Now().UTC().Format(time.RFC3339), Host: destination.host, Port: destination.port, Database: destination.database}
	result.SnapshotID = &record.ID
	if _, err := connection.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", destination.database); err != nil {
		return result, errors.New("cannot disconnect target database clients")
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{"actalog_snap_" + record.ID}.Sanitize()+" TEMPLATE "+pgx.Identifier{destination.database}.Sanitize()+" ALLOW_CONNECTIONS false"); err != nil {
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
	result.Next = &Next{Action: "inspect_state", Message: "actalog pg rollback --url <URL> " + record.ID}
	return result, nil
}

// Rollback replaces a target with its retained copy. The copy remains reusable.
func Rollback(ctx context.Context, targetURL string, storeDir string, id string) (Result, error) {
	result := NewResult("pg.rollback")
	result.SnapshotID = &id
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
		if errors.Is(err, os.ErrNotExist) {
			return Record{}, &CommandError{Code: "SNAPSHOT_NOT_FOUND", Message: "unknown snapshot"}
		}
		return Record{}, fmt.Errorf("cannot read snapshot record: %w", err)
	}
	data, readErr := root.ReadFile(id + ".json")
	if err = errors.Join(readErr, root.Close()); err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return Record{}, &CommandError{Code: "SNAPSHOT_NOT_FOUND", Message: "unknown snapshot"}
		}
		return Record{}, fmt.Errorf("cannot read snapshot record: %w", err)
	}
	var record Record
	if err = json.Unmarshal(data, &record); err != nil {
		return Record{}, errors.New("invalid snapshot record JSON")
	}
	return record, nil
}

func (destination target) restore(ctx context.Context, connection *pgx.Conn, record Record, result Result) (Result, error) {
	if err := destination.prepareRestore(ctx, connection, "actalog_snap_"+record.ID); err != nil {
		return result, err
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "DROP DATABASE IF EXISTS "+pgx.Identifier{destination.database}.Sanitize()); err != nil {
		return result, errors.New("cannot drop target database; inspect the server before retrying")
	}
	result.Effect = "partial"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{destination.database}.Sanitize()+" TEMPLATE "+pgx.Identifier{"actalog_snap_" + record.ID}.Sanitize()); err != nil {
		return result, errors.New("target database could not be restored; the snapshot database remains")
	}
	result.Effect = "completed"
	result.Next = &Next{Action: "inspect_state", Message: "Check restored table counts and constraints."}
	return result, nil
}

func (destination target) prepareRestore(ctx context.Context, connection *pgx.Conn, snapshotDatabase string) error {
	var exists bool
	if err := connection.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_database WHERE datname = $1)", snapshotDatabase).Scan(&exists); err != nil {
		return errors.New("cannot check the snapshot database")
	}
	if !exists {
		return &CommandError{Code: "SNAPSHOT_NOT_FOUND", Message: "snapshot database does not exist"}
	}
	if _, err := destination.checkDatabaseAttributes(ctx, connection); err != nil {
		return err
	}
	if _, err := connection.Exec(ctx, "ALTER DATABASE "+pgx.Identifier{snapshotDatabase}.Sanitize()+" WITH ALLOW_CONNECTIONS false"); err != nil {
		return errors.New("cannot prevent connections to the snapshot database")
	}
	var disconnected bool
	if err := connection.QueryRow(ctx, `SELECT COALESCE(bool_and(pg_terminate_backend(pid, 5000)), true)
		FROM pg_stat_activity WHERE datname IN ($1, $2) AND pid <> pg_backend_pid()`, destination.database, snapshotDatabase).Scan(&disconnected); err != nil {
		return errors.New("cannot disconnect target or snapshot database clients")
	}
	if !disconnected {
		return errors.New("target or snapshot database clients remain connected")
	}
	return nil
}

func (destination target) checkDatabaseAttributes(ctx context.Context, connection *pgx.Conn) (bool, error) {
	var restorable bool
	err := connection.QueryRow(ctx, `SELECT pg_get_userbyid(datdba) = current_user
		AND datacl IS NULL
		AND NOT EXISTS (SELECT FROM pg_db_role_setting WHERE setdatabase = pg_database.oid)
		FROM pg_database WHERE datname = $1`, destination.database).Scan(&restorable)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, errors.New("cannot check target database settings")
	}
	if !restorable {
		return true, &CommandError{Code: "UNSUPPORTED_TARGET", Message: "target database has settings this demo cannot restore"}
	}
	return true, nil
}

func finish(storeDir string, result Result, operationErr error) (Result, error) {
	result.OK = operationErr == nil
	result.Log = "written"
	result.Error = nil
	if operationErr != nil {
		result.Error = &CommandError{Code: "OPERATION_FAILED", Message: operationErr.Error()}
	}
	if failure, ok := errors.AsType[*CommandError](operationErr); ok {
		result.Error = &CommandError{Code: failure.Code, Message: operationErr.Error()}
	}
	if result.Error != nil && result.Error.Code == "INVALID_INPUT" {
		result.Next = &Next{Action: "correct_input", Message: "Correct the command input before retrying."}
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
	if result.Error == nil {
		result.Error = &CommandError{Code: "LOG_FAILED", Message: combined.Error()}
	} else {
		result.Error.Message = combined.Error()
	}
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
