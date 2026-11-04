// Package snapshot preserves local Git state without using the stash.
package snapshot

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
)

const (
	privateMode    = 0o600
	directoryMode  = 0o700
	executableMode = 0o755
	idBytes        = 16
	storePath      = ".git/actalog"
	lockPath       = storePath + "/operation.lock"
)

// Entry describes one raw work-tree file.
type Entry struct {
	Path string
	Mode string
	Blob string
}

// Selection freezes whether an explicitly selected path is a directory.
type Selection struct {
	Path      string `json:"path"`
	Directory bool   `json:"directory"`
}

// Record identifies the retained state commit.
type Record struct {
	ID          string `json:"id"`
	RepoPath    string `json:"repo_path"`
	Time        string `json:"time"`
	Head        string `json:"head"`
	Branch      string `json:"branch"`
	StateRef    string `json:"state_ref"`
	StateCommit string `json:"state_commit"`
}

// Result reports both repository effects and the separate log outcome.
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

// NewResult gives each command attempt its own identifier.
func NewResult(operation string) Result {
	id := make([]byte, idBytes)
	rand.Read(id)
	return Result{Operation: operation, OperationID: hex.EncodeToString(id), Effect: "none", Log: "not_attempted", Next: "git status --short"}
}

// Snapshot captures independent HEAD, index, and raw work-tree states.
func Snapshot(ctx context.Context, repoPath string, includeIgnored []string) (Result, error) {
	result := NewResult("snapshot")
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		return failedResult(result, err), err
	}
	result, operationErr := repo.captureLocked(ctx, includeIgnored, result)
	combined := errors.Join(operationErr, repo.root.Close())
	if combined != nil {
		result = failedResult(result, combined)
	}
	return result, combined
}

func (repo repository) captureLocked(ctx context.Context, includeIgnored []string, result Result) (Result, error) {
	if err := repo.lock(); err != nil {
		return failedResult(result, err), err
	}
	record, err := repo.capture(ctx, includeIgnored, result.OperationID)
	if err == nil {
		result.SnapshotID, result.Effect = record.ID, "completed"
		result.Next = "actalog rollback --repo " + shellQuote(repo.path) + " " + record.ID
	}
	if err != nil && record.StateRef != "" {
		result.Effect = "unknown"
		result.Next = "git -C " + shellQuote(repo.path) + " show " + record.StateRef
	}
	result, err = repo.finish(result, err)
	return result, errors.Join(err, repo.root.Remove(lockPath))
}

// Rollback restores one local snapshot. Validation precedes all protected writes.
func Rollback(ctx context.Context, repoPath string, id string) (Result, error) {
	result := NewResult("rollback")
	result.SnapshotID = id
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		return failedResult(result, err), err
	}
	result, operationErr := repo.rollbackLocked(ctx, id, result)
	combined := errors.Join(operationErr, repo.root.Close())
	if combined != nil {
		result = failedResult(result, combined)
	}
	return result, combined
}

func (repo repository) rollbackLocked(ctx context.Context, id string, result Result) (Result, error) {
	if err := repo.lock(); err != nil {
		return failedResult(result, err), err
	}
	record, entries, err := repo.load(ctx, id)
	if err == nil {
		result, err = repo.restore(ctx, record, entries, result)
	}
	result, err = repo.finish(result, err)
	return result, errors.Join(err, repo.root.Remove(lockPath))
}

func (repo repository) readRecord(ctx context.Context, id string) (Record, error) {
	var record Record
	if !validID(id) {
		return record, errors.New("snapshot ID must be 32 lowercase hexadecimal characters")
	}
	path := storePath + "/snapshots/" + id + ".json"
	if err := repo.safePath(path); err != nil {
		return record, err
	}
	data, err := repo.root.ReadFile(path)
	if err != nil {
		return record, fmt.Errorf("cannot read snapshot %s: %w", id, err)
	}
	if decodeErr := json.Unmarshal(data, &record); decodeErr != nil {
		return record, decodeErr
	}
	if recordErr := repo.validateRecord(record, id); recordErr != nil {
		return record, recordErr
	}
	if objectErr := repo.validateObjects(ctx, record); objectErr != nil {
		return record, objectErr
	}
	return record, nil
}

func failedResult(result Result, err error) Result {
	message := err.Error()
	result.OK = false
	result.Error = &message
	return result
}

func (repo repository) lock() error {
	file, err := repo.root.OpenFile(lockPath, os.O_WRONLY|os.O_CREATE|os.O_EXCL, privateMode)
	if err != nil {
		return fmt.Errorf("cannot acquire operation lock; stop other writers and inspect %s: %w", lockPath, err)
	}
	return file.Close()
}

func (repo repository) finish(result Result, operationErr error) (Result, error) {
	result.OK = operationErr == nil
	if operationErr != nil {
		result = failedResult(result, operationErr)
	}
	result.Log = "appended"
	data, err := json.Marshal(result)
	if err == nil {
		err = repo.appendLog(append(data, '\n'))
	}
	if err == nil {
		return result, operationErr
	}
	result.Log = "failed"
	logErr := fmt.Errorf("log append failed: %w", err)
	if result.Effect == "completed" {
		logErr = fmt.Errorf("the change took effect; inspect the state and repair log access: %w", err)
	}
	combined := errors.Join(operationErr, logErr)
	return failedResult(result, combined), combined
}

func (repo repository) appendLog(data []byte) error {
	if err := repo.safePath(storePath + "/log.jsonl"); err != nil {
		return err
	}
	file, err := repo.root.OpenFile(storePath+"/log.jsonl", os.O_WRONLY|os.O_APPEND|os.O_CREATE, privateMode)
	if err != nil {
		return err
	}
	_, writeErr := file.Write(data)
	return errors.Join(writeErr, file.Close())
}

func shellQuote(value string) string { return "'" + strings.ReplaceAll(value, "'", "'\"'\"'") + "'" }

func validID(id string) bool {
	if len(id) != idBytes*2 || strings.ToLower(id) != id {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

func validateObjectID(object string) error {
	const sha1Length, sha256Length = 40, 64
	if len(object) != sha1Length && len(object) != sha256Length {
		return errors.New("invalid snapshot object ID")
	}
	_, err := hex.DecodeString(object)
	return err
}
