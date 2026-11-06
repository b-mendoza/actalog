// Package recovery owns local recovery results and durable result logs.
package recovery

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/google/uuid"
)

const (
	privateMode   = 0o600
	directoryMode = 0o700
)

var canonicalID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)

// CommandError gives clients a stable failure code and an explanation.
type CommandError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (failure *CommandError) Error() string { return failure.Message }

// Next is advice for an agent to inspect, not an instruction to execute.
type Next struct {
	Action  string `json:"action"`
	Message string `json:"message"`
}

// Result reports operation effects independently from local logging.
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

// New assigns a canonical UUID v4 to each attempt.
func New(operation string) Result {
	return Result{SchemaVersion: 1, Operation: operation, OperationID: uuid.NewString(), Effect: "none", Conflicts: []string{}, Log: "not_attempted"}
}

// ValidID accepts only canonical lowercase UUID v4 values.
func ValidID(id string) bool { return canonicalID.MatchString(id) }

// Fail records an operation failure without changing its effect or log state.
func (result Result) Fail(code string, err error) Result {
	if failure, ok := errors.AsType[*CommandError](err); ok {
		code = failure.Code
	}
	result.OK = false
	result.Error = &CommandError{Code: code, Message: err.Error()}
	action := "inspect_state"
	switch code {
	case "INVALID_INPUT":
		action = "correct_input"
	case "LOCK_HELD":
		action = "wait_for_lock"
	case "MERGE_CONFLICTS":
		action = "resolve_conflicts"
	}
	result.Next = &Next{Action: action, Message: err.Error()}
	return result
}

// Finish records the operation outcome and reports local log failures separately.
func Finish(storeDir string, result Result, operationErr error) Result {
	if operationErr != nil && result.Error == nil {
		result = result.Fail("OPERATION_FAILED", operationErr)
	} else if operationErr != nil {
		result.Error = &CommandError{Code: result.Error.Code, Message: operationErrorMessage(result.Error, operationErr)}
	}
	result.OK = operationErr == nil
	result.Log = "written"
	data, err := json.Marshal(result)
	if err == nil {
		err = appendLog(storeDir, append(data, '\n'))
	}
	if err == nil {
		return result
	}
	result.OK = false
	result.Log = "failed"
	logErr := fmt.Errorf("local log failed: %w", err)
	if result.Error == nil {
		result = result.Fail("LOG_FAILED", logErr)
	} else {
		result.Error.Message += "; " + logErr.Error()
	}
	return result
}

func operationErrorMessage(recorded *CommandError, operationErr error) string {
	message := operationErr.Error()
	if strings.Contains(recorded.Message, message) {
		return recorded.Message
	}
	if strings.Contains(message, recorded.Message) {
		return message
	}
	return errors.Join(recorded, operationErr).Error()
}

func appendLog(storeDir string, data []byte) error {
	// Each store is a child of the data directory, so check that directory on every log write.
	if err := PrivateDirectory(filepath.Dir(storeDir)); err != nil {
		return err
	}
	if err := PrivateDirectory(storeDir); err != nil {
		return err
	}
	root, err := os.OpenRoot(storeDir)
	if err != nil {
		return err
	}
	writeErr := writeLog(root, data)
	return errors.Join(writeErr, root.Close(), SyncDirectory(storeDir))
}

func writeLog(root *os.Root, data []byte) error {
	info, err := root.Lstat("log.jsonl")
	if err == nil && !info.Mode().IsRegular() {
		return errors.New("log.jsonl must be a regular file")
	}
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	file, err := root.OpenFile("log.jsonl", os.O_CREATE|os.O_WRONLY|os.O_APPEND, privateMode)
	if err != nil {
		return err
	}
	_, writeErr := file.Write(data)
	return errors.Join(writeErr, file.Chmod(privateMode), file.Sync(), file.Close())
}

// PrivateDirectory creates missing parents privately and rejects non-directories.
func PrivateDirectory(path string) error {
	if err := makePrivateDirectory(path); err != nil {
		return err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("store directory is not a directory: %s", path)
	}
	return errors.Join(os.Chmod(path, directoryMode), SyncDirectory(path), SyncDirectory(filepath.Dir(path)))
}

func makePrivateDirectory(path string) error {
	err := os.Mkdir(path, directoryMode)
	if err == nil || errors.Is(err, fs.ErrExist) {
		return nil
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if err := PrivateDirectory(filepath.Dir(path)); err != nil {
		return err
	}
	return os.Mkdir(path, directoryMode)
}

// SyncDirectory persists directory entries after store writes.
func SyncDirectory(path string) error {
	//nolint:gosec // The caller supplies a constructed store directory to sync, not a file to deserialize.
	dir, err := os.Open(path)
	if err != nil {
		return err
	}
	return errors.Join(dir.Sync(), dir.Close())
}
