// Package pgsnapshot copies local Postgres databases for a recovery demo.
package pgsnapshot

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"actalog/internal/recovery"
)

const (
	privateMode      = 0o600
	operationTimeout = 30 * time.Second
)

type record struct {
	Host     string `json:"host"`
	Port     uint16 `json:"port"`
	Database string `json:"database"`
}

// Snapshot creates a retained database copy and a local record.
func Snapshot(ctx context.Context, targetURL string, storeDir string) recovery.Result {
	result := recovery.New("pg.snapshot")
	destination, err := parseTarget(targetURL)
	if err != nil {
		return recovery.Finish(storeDir, result, err)
	}
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	connection, err := pgx.ConnectConfig(ctx, destination.config)
	if err != nil {
		return recovery.Finish(storeDir, result, errors.New("cannot connect to the Postgres maintenance database"))
	}
	result, err = destination.capture(ctx, connection, storeDir, result)
	closeErr := connection.Close(ctx)
	if closeErr != nil {
		err = errors.Join(err, errors.New("cannot close the Postgres connection"))
	}
	return recovery.Finish(storeDir, result, err)
}

func (destination target) capture(ctx context.Context, connection *pgx.Conn, storeDir string, result recovery.Result) (recovery.Result, error) {
	if err := recovery.PrivateDirectory(storeDir); err != nil {
		return result, err
	}
	root, err := os.OpenRoot(storeDir)
	if err != nil {
		return result, err
	}
	result, err = destination.copyDatabase(ctx, connection, root, result)
	return result, errors.Join(err, root.Close())
}

func (destination target) copyDatabase(ctx context.Context, connection *pgx.Conn, root *os.Root, result recovery.Result) (recovery.Result, error) {
	exists, attributesErr := destination.checkDatabaseAttributes(ctx, connection)
	if attributesErr != nil {
		return result, attributesErr
	}
	if !exists {
		return result, errors.New("target database does not exist")
	}
	result.SnapshotID = &result.OperationID
	if _, err := connection.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", destination.Database); err != nil {
		return result, errors.New("cannot disconnect target database clients")
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{"actalog_snap_" + result.OperationID}.Sanitize()+" TEMPLATE "+pgx.Identifier{destination.Database}.Sanitize()+" ALLOW_CONNECTIONS false"); err != nil {
		return result, errors.New("database copy failed; inspect the server before retrying")
	}
	result.Effect = "completed"
	data, err := json.Marshal(destination.record)
	if err != nil {
		return result, err
	}
	if err = root.WriteFile(result.OperationID+".json", data, privateMode); err != nil {
		return result, fmt.Errorf("database copy took effect but the record could not be saved: %w", err)
	}
	result.Next = &recovery.Next{Action: "inspect_state", Message: "actalog pg rollback --url <URL> " + result.OperationID}
	return result, nil
}

// Rollback replaces a target with its retained copy. The copy remains reusable.
func Rollback(ctx context.Context, targetURL string, storeDir string, id string) recovery.Result {
	result := recovery.New("pg.rollback")
	result.SnapshotID = &id
	destination, err := parseTarget(targetURL)
	if err != nil {
		return recovery.Finish(storeDir, result, err)
	}
	if !recovery.ValidID(id) {
		return recovery.Finish(storeDir, result, &recovery.CommandError{Code: "INVALID_INPUT", Message: "snapshot id must be a lowercase UUID v4"})
	}
	saved, err := readRecord(storeDir, id)
	if err != nil {
		return recovery.Finish(storeDir, result, err)
	}
	if saved != destination.record {
		return recovery.Finish(storeDir, result, errors.New("snapshot record does not match the target host, port, and database"))
	}
	ctx, cancel := context.WithTimeout(ctx, operationTimeout)
	defer cancel()
	connection, err := pgx.ConnectConfig(ctx, destination.config)
	if err != nil {
		return recovery.Finish(storeDir, result, errors.New("cannot connect to the Postgres maintenance database"))
	}
	result, err = destination.restore(ctx, connection, id, result)
	closeErr := connection.Close(ctx)
	if closeErr != nil {
		err = errors.Join(err, errors.New("cannot close the Postgres connection"))
	}
	return recovery.Finish(storeDir, result, err)
}

func readRecord(storeDir string, id string) (record, error) {
	root, err := os.OpenRoot(storeDir)
	var data []byte
	if err == nil {
		var readErr error
		data, readErr = root.ReadFile(id + ".json")
		err = errors.Join(readErr, root.Close())
	}
	if errors.Is(err, os.ErrNotExist) {
		return record{}, &recovery.CommandError{Code: "SNAPSHOT_NOT_FOUND", Message: "unknown snapshot"}
	}
	if err != nil {
		return record{}, fmt.Errorf("cannot read snapshot record: %w", err)
	}
	var saved record
	if err := json.Unmarshal(data, &saved); err != nil {
		return record{}, errors.New("invalid snapshot record JSON")
	}
	return saved, nil
}

func (destination target) restore(ctx context.Context, connection *pgx.Conn, id string, result recovery.Result) (recovery.Result, error) {
	if err := destination.prepareRestore(ctx, connection, "actalog_snap_"+id); err != nil {
		return result, err
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "DROP DATABASE IF EXISTS "+pgx.Identifier{destination.Database}.Sanitize()); err != nil {
		return result, errors.New("cannot drop target database; inspect the server before retrying")
	}
	result.Effect = "partial"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{destination.Database}.Sanitize()+" TEMPLATE "+pgx.Identifier{"actalog_snap_" + id}.Sanitize()); err != nil {
		return result, errors.New("target database could not be restored; the snapshot database remains")
	}
	result.Effect = "completed"
	result.Next = &recovery.Next{Action: "inspect_state", Message: "Check restored table counts and constraints."}
	return result, nil
}

func (destination target) prepareRestore(ctx context.Context, connection *pgx.Conn, snapshotDatabase string) error {
	var exists bool
	if err := connection.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_database WHERE datname = $1)", snapshotDatabase).Scan(&exists); err != nil {
		return errors.New("cannot check the snapshot database")
	}
	if !exists {
		return &recovery.CommandError{Code: "SNAPSHOT_NOT_FOUND", Message: "snapshot database does not exist"}
	}
	if _, err := destination.checkDatabaseAttributes(ctx, connection); err != nil {
		return err
	}
	if _, err := connection.Exec(ctx, "ALTER DATABASE "+pgx.Identifier{snapshotDatabase}.Sanitize()+" WITH ALLOW_CONNECTIONS false"); err != nil {
		return errors.New("cannot prevent connections to the snapshot database")
	}
	var disconnected bool
	if err := connection.QueryRow(ctx, `SELECT COALESCE(bool_and(pg_terminate_backend(pid, 5000)), true)
		FROM pg_stat_activity WHERE datname IN ($1, $2) AND pid <> pg_backend_pid()`, destination.Database, snapshotDatabase).Scan(&disconnected); err != nil {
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
		AND datconnlimit = -1
		AND datallowconn
		AND NOT datistemplate
		AND NOT EXISTS (SELECT FROM pg_db_role_setting WHERE setdatabase = pg_database.oid)
		FROM pg_database WHERE datname = $1`, destination.Database).Scan(&restorable)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, errors.New("cannot check target database settings")
	}
	if !restorable {
		return true, &recovery.CommandError{Code: "UNSUPPORTED_TARGET", Message: "target database has settings this demo cannot restore"}
	}
	return true, nil
}
