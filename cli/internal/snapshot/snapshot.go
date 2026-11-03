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
	"path/filepath"
	"strings"
	"time"
)

const (
	privateMode    = 0o600
	directoryMode  = 0o700
	executableMode = 0o755
	idBytes        = 16
	storePath      = ".git/bedrock"
	lockPath       = storePath + "/operation.lock"
)

// Entry describes one raw work-tree file.
type Entry struct {
	Path string `json:"path"`
	Mode string `json:"mode"`
	Blob string `json:"blob"`
}

// Selection freezes whether an explicitly selected path is a directory.
type Selection struct {
	Path      string `json:"path"`
	Directory bool   `json:"directory"`
}

// Manifest defines the captured files and explicit ignored selection.
type Manifest struct {
	ID             string      `json:"id"`
	RepoPath       string      `json:"repo_path"`
	IncludeIgnored []Selection `json:"include_ignored"`
	Files          []Entry     `json:"files"`
}

// Record identifies retained Git objects and the saved branch.
type Record struct {
	Version      int    `json:"version"`
	ID           string `json:"id"`
	RepoPath     string `json:"repo_path"`
	Time         string `json:"time"`
	Head         string `json:"head"`
	Branch       string `json:"branch"`
	StateRef     string `json:"state_ref"`
	StateCommit  string `json:"state_commit"`
	IndexTree    string `json:"index_tree"`
	WorktreeTree string `json:"worktree_tree"`
	Manifest     string `json:"manifest"`
	Result       Result `json:"-"`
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
func Snapshot(ctx context.Context, repoPath string, includeIgnored []string) (Record, error) {
	result := NewResult("snapshot")
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		return Record{Result: failedResult(result, err)}, err
	}
	record, operationErr := repo.captureLocked(ctx, includeIgnored, result)
	closeErr := repo.root.Close()
	combined := errors.Join(operationErr, closeErr)
	if combined != nil {
		record.Result = failedResult(record.Result, combined)
	}
	return record, combined
}

func (repo repository) captureLocked(ctx context.Context, includeIgnored []string, result Result) (Record, error) {
	if err := repo.lock(); err != nil {
		return Record{Result: failedResult(result, err)}, err
	}
	record, err := repo.capture(ctx, includeIgnored)
	if err == nil {
		result.SnapshotID, result.Effect = record.ID, "completed"
		result.Next = "bedrock rollback --repo " + shellQuote(repo.path) + " " + record.ID
	}
	if err != nil && record.StateRef != "" {
		result.Effect = "unknown"
		result.Next = "git -C " + shellQuote(repo.path) + " show " + record.StateRef
	}
	result, err = repo.finish(result, err)
	record.Result = result
	return record, errors.Join(err, repo.root.Remove(lockPath))
}

func (repo repository) capture(ctx context.Context, supplied []string) (Record, error) {
	record := Record{Version: 1, RepoPath: repo.path, Time: time.Now().UTC().Format(time.RFC3339), ID: NewResult("snapshot").OperationID}
	head, err := repo.git(ctx, "", nil, "rev-parse", "HEAD")
	if err != nil {
		return record, err
	}
	record.Head = strings.TrimSpace(string(head))
	branch, branchErr := repo.git(ctx, "", nil, "symbolic-ref", "-q", "HEAD")
	record.Branch = "detached"
	if branchErr == nil {
		record.Branch = strings.TrimSpace(string(branch))
	}
	selections, err := repo.selections(supplied)
	if err != nil {
		return record, err
	}
	manifest := Manifest{ID: record.ID, RepoPath: repo.path, IncludeIgnored: selections}
	workspace, err := os.MkdirTemp(filepath.Join(repo.path, storePath), "capture-")
	if err != nil {
		return record, err
	}
	record, err = repo.buildSnapshot(ctx, record, manifest, workspace)
	return record, errors.Join(err, os.RemoveAll(workspace))
}

func (repo repository) buildSnapshot(ctx context.Context, record Record, manifest Manifest, workspace string) (Record, error) {
	indexTree, err := repo.captureIndex(ctx, workspace)
	if err != nil {
		return record, err
	}
	record.IndexTree = indexTree
	manifest.Files, err = repo.captureEntries(ctx, manifest.IncludeIgnored)
	if err != nil {
		return record, err
	}
	record.WorktreeTree, err = repo.buildWorktree(ctx, manifest.Files, filepath.Join(workspace, "worktree-index"))
	if err != nil {
		return record, err
	}
	return repo.publishSnapshot(ctx, record, manifest)
}

func (repo repository) captureEntries(ctx context.Context, selections []Selection) ([]Entry, error) {
	paths, err := repo.scope(ctx, selections)
	if err != nil {
		return nil, err
	}
	var entries []Entry
	for _, path := range paths {
		entry, exists, captureErr := repo.captureFile(ctx, path)
		if captureErr != nil {
			return nil, captureErr
		}
		if exists {
			entries = append(entries, entry)
		}
	}
	return entries, nil
}

func (repo repository) captureIndex(ctx context.Context, workspace string) (string, error) {
	index, err := repo.root.ReadFile(".git/index")
	if err != nil {
		return "", err
	}
	copyPath := filepath.Join(workspace, "index-copy")
	relative, err := filepath.Rel(repo.path, copyPath)
	if err != nil {
		return "", err
	}
	if writeErr := repo.root.WriteFile(relative, index, privateMode); writeErr != nil {
		return "", writeErr
	}
	tree, err := repo.git(ctx, copyPath, nil, "write-tree")
	return strings.TrimSpace(string(tree)), err
}

func (repo repository) publishSnapshot(ctx context.Context, record Record, manifest Manifest) (Record, error) {
	data, err := json.Marshal(manifest)
	if err != nil {
		return record, err
	}
	blob, err := repo.git(ctx, "", data, "hash-object", "--no-filters", "-w", "--stdin")
	if err != nil {
		return record, err
	}
	record.Manifest = strings.TrimSpace(string(blob))
	top := "040000 tree " + record.IndexTree + "\tindex\n040000 tree " + record.WorktreeTree + "\tworktree\n100644 blob " + record.Manifest + "\tmanifest\n"
	tree, err := repo.git(ctx, "", []byte(top), "mktree")
	if err != nil {
		return record, err
	}
	commit, err := repo.git(ctx, "", []byte("bedrock snapshot\n"), "commit-tree", strings.TrimSpace(string(tree)), "-p", record.Head)
	if err != nil {
		return record, err
	}
	record.StateCommit = strings.TrimSpace(string(commit))
	record.StateRef = "refs/bedrock/snapshots/" + record.ID
	if _, refErr := repo.git(ctx, "", nil, "update-ref", record.StateRef, record.StateCommit, ""); refErr != nil {
		return record, refErr
	}
	data, err = json.Marshal(record)
	if err != nil {
		return record, err
	}
	err = repo.root.WriteFile(storePath+"/snapshots/"+record.ID+".json", data, privateMode)
	return record, err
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
	record, manifest, err := repo.load(ctx, id)
	if err == nil {
		result, err = repo.restore(ctx, record, manifest, result)
	}
	result, err = repo.finish(result, err)
	return result, errors.Join(err, repo.root.Remove(lockPath))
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
