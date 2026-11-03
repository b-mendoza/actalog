// Package pgsnapshot copies local Postgres databases for a recovery demo.
package pgsnapshot

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	privateMode      = 0o600
	directoryMode    = 0o700
	idBytes          = 16
	maxDatabaseBytes = 63
	defaultPort      = "5432"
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
	Version          int    `json:"version"`
	ID               string `json:"id"`
	Time             string `json:"time"`
	Host             string `json:"host"`
	Port             uint16 `json:"port"`
	Database         string `json:"database"`
	SnapshotDatabase string `json:"snapshot_database"`
}

type target struct {
	host     string
	port     uint16
	database string
	config   *pgx.ConnConfig
}

// NewResult identifies one command attempt.
func NewResult(operation string) Result {
	bytes := make([]byte, idBytes)
	rand.Read(bytes)
	return Result{Operation: operation, OperationID: hex.EncodeToString(bytes), Effect: "none", Log: "not_attempted", Next: "Inspect the database before retrying."}
}

func parseTarget(value string) (target, error) {
	parsed, err := url.Parse(value)
	if err != nil {
		return target{}, errors.New("invalid Postgres URL")
	}
	if validationErr := validateURL(parsed); validationErr != nil {
		return target{}, validationErr
	}
	database := strings.TrimPrefix(parsed.Path, "/")
	if validationErr := validateDatabase(database); validationErr != nil {
		return target{}, validationErr
	}
	config, err := maintenanceConfig(parsed)
	if err != nil {
		return target{}, err
	}
	return target{host: strings.ToLower(config.Host), port: config.Port, database: database, config: config}, nil
}

func validateURL(parsed *url.URL) error {
	if (parsed.Scheme != "postgres" && parsed.Scheme != "postgresql") || parsed.Hostname() == "" || parsed.User == nil || parsed.User.Username() == "" || parsed.Fragment != "" {
		return errors.New("use a Postgres URL with a host, user, and database")
	}
	return nil
}

func sslMode(rawQuery string) (string, error) {
	query, err := url.ParseQuery(rawQuery)
	if err != nil {
		return "", errors.New("invalid Postgres URL query")
	}
	for key := range query {
		if key != "sslmode" {
			return "", errors.New("only sslmode is supported in the Postgres URL query")
		}
	}
	mode := query.Get("sslmode")
	if mode == "" {
		mode = "require"
	}
	if mode != "disable" && mode != "require" {
		return "", errors.New("sslmode must be disable or require")
	}
	return mode, nil
}

func maintenanceConfig(parsed *url.URL) (*pgx.ConnConfig, error) {
	mode, err := sslMode(parsed.RawQuery)
	if err != nil {
		return nil, err
	}
	port := parsed.Port()
	if port == "" {
		port = defaultPort
	}
	number, err := strconv.ParseUint(port, 10, 16)
	if err != nil || number == 0 {
		return nil, errors.New("invalid Postgres port")
	}
	// Supply connection fields explicitly so driver environment defaults cannot select another database.
	password, _ := parsed.User.Password()
	parsed.User = url.UserPassword(parsed.User.Username(), password)
	parsed.Path, parsed.RawPath = "/postgres", ""
	parsed.Host = net.JoinHostPort(parsed.Hostname(), port)
	parsed.RawQuery = "sslmode=" + mode + "&connect_timeout=5"
	config, err := pgx.ParseConfig(parsed.String())
	if err != nil {
		return nil, errors.New("invalid Postgres connection settings")
	}
	config.Password = password
	config.RuntimeParams = map[string]string{}
	config.Fallbacks = nil
	return config, nil
}

func validateDatabase(name string) error {
	if name == "" || len(name) > maxDatabaseBytes || strings.ContainsAny(name, "/\x00") {
		return errors.New("database name must contain 1 to 63 bytes without a slash or NUL")
	}
	if name == "postgres" || name == "template0" || name == "template1" || strings.HasPrefix(name, "bedrock_snap_") {
		return errors.New("system and snapshot databases cannot be targets")
	}
	return nil
}

func validateID(id string) error {
	decoded, err := hex.DecodeString(id)
	if err != nil || len(decoded) != idBytes || strings.ToLower(id) != id {
		return errors.New("snapshot id must be 32 lowercase hex characters")
	}
	return nil
}

func (record Record) validate(destination target, id string) error {
	if record.Version != 1 || record.ID != id || record.SnapshotDatabase != "bedrock_snap_"+id {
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
	record := Record{Version: 1, ID: result.OperationID, Time: time.Now().UTC().Format(time.RFC3339), Host: destination.host, Port: destination.port, Database: destination.database, SnapshotDatabase: "bedrock_snap_" + result.OperationID}
	result.SnapshotID = record.ID
	if _, err := connection.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", destination.database); err != nil {
		return result, errors.New("cannot disconnect target database clients")
	}
	result.Effect = "unknown"
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{record.SnapshotDatabase}.Sanitize()+" TEMPLATE "+pgx.Identifier{destination.database}.Sanitize()); err != nil {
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
	if err := connection.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_database WHERE datname = $1)", record.SnapshotDatabase).Scan(&exists); err != nil {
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
	if _, err := connection.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{destination.database}.Sanitize()+" TEMPLATE "+pgx.Identifier{record.SnapshotDatabase}.Sanitize()); err != nil {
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
