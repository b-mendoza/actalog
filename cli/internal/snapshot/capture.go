package snapshot

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"path/filepath"
	"strings"
	"time"
)

// Snapshot saves a native stash, restores user state, then retains a durable copy.
func Snapshot(ctx context.Context, repoPath string, dataDir string) (Result, error) {
	result := NewResult("git.snapshot")
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		result.fail("UNSUPPORTED_TARGET", err)
		return result, err
	}
	if err := repo.checkStore(dataDir); err != nil {
		result.fail("INVALID_INPUT", err)
		return result, err
	}
	return repo.lockedCapture(ctx, dataDir, result)
}

func (repo repository) lockedCapture(ctx context.Context, dataDir string, result Result) (Result, error) {
	if err := repo.preflight(ctx); err != nil {
		result.fail("UNSUPPORTED_TARGET", err)
		return finish(dataDir, result, err)
	}
	unlock, err := repo.lock()
	if err != nil {
		code := "OPERATION_FAILED"
		if errors.Is(err, fs.ErrExist) {
			code = "LOCK_HELD"
		}
		result.fail(code, err)
		return finish(dataDir, result, err)
	}
	result, err = repo.capture(ctx, dataDir, result)
	cleanupErr := unlock()
	if cleanupErr != nil && err == nil {
		result.fail("OPERATION_FAILED", cleanupErr)
	}
	return finish(dataDir, result, errors.Join(err, cleanupErr))
}

func (repo repository) capture(ctx context.Context, dataDir string, result Result) (Result, error) {
	before, err := repo.state(ctx)
	if err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	record, err := repo.captureRecord(ctx, result.OperationID)
	if err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	result, record, err = repo.captureStash(ctx, result, record)
	if err != nil {
		return result, err
	}
	if err = repo.verifyState(ctx, before); err != nil {
		result.Effect = "partial"
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	result.Effect = "partial"
	dir := recordDirectory(dataDir, record.ID)
	err = repo.persistSnapshot(ctx, dir, record)
	if err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	result.SnapshotID = &record.ID
	result.Effect = "completed"
	if record.StashCommit != nil {
		result.Next = repo.dropStash(ctx, *record.StashCommit)
	}
	return result, nil
}

func (repo repository) verifyState(ctx context.Context, before string) error {
	after, err := repo.state(ctx)
	if err != nil {
		return err
	}
	if before != after {
		return errors.New("git did not restore the original index and work-tree bytes; inspect the retained stash before further changes")
	}
	return nil
}

func (repo repository) captureStash(ctx context.Context, result Result, record Record) (Result, Record, error) {
	result.Effect = "unknown"
	output, err := repo.git(ctx, "stash", "push", "--include-untracked", "--message", "actalog snapshot "+record.ID)
	if err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, record, err
	}
	if strings.Contains(string(output), "No local changes to save") {
		return result, record, nil
	}
	return repo.retainStash(ctx, result, record)
}

func (repo repository) captureRecord(ctx context.Context, id string) (Record, error) {
	head, err := repo.git(ctx, "rev-parse", "HEAD")
	if err != nil {
		return Record{}, err
	}
	branch, err := repo.git(ctx, "symbolic-ref", "-q", "HEAD")
	branchName := "detached"
	if err == nil {
		branchName = strings.TrimSpace(string(branch))
	}
	return Record{Version: 1, ID: id, Time: time.Now().UTC().Format(time.RFC3339), RepoPath: repo.path, Head: strings.TrimSpace(string(head)), Branch: branchName}, nil
}

func (repo repository) retainStash(ctx context.Context, result Result, record Record) (Result, Record, error) {
	sha, err := repo.findCapture(ctx, "actalog snapshot "+record.ID)
	if err != nil {
		result.Effect = "partial"
		result.fail("OPERATION_FAILED", err)
		return result, record, err
	}
	record.StashCommit = &sha
	ref := "refs/actalog/snapshots/" + record.ID
	_, refErr := repo.git(ctx, "update-ref", ref, sha, "")
	_, applyErr := repo.git(ctx, "stash", "apply", "--index", sha)
	if applyErr != nil {
		err = errors.Join(refErr, applyErr)
		result.Effect = "partial"
		result.fail("OPERATION_FAILED", err)
		result.Next = &Next{Action: "inspect_state", Message: "The stash entry was kept. Inspect the repository, then consider: " + recoveryCommand(sha)}
		return result, record, err
	}
	if refErr != nil {
		result.Effect = "partial"
		result.fail("OPERATION_FAILED", refErr)
		result.Next = &Next{Action: "inspect_state", Message: "The original state was restored. The stash entry is kept because its private ref could not be saved: " + sha}
		return result, record, refErr
	}
	return result, record, nil
}

func (repo repository) findCapture(ctx context.Context, message string) (string, error) {
	output, err := repo.git(ctx, "stash", "list", "--format=%H%x00%gs")
	if err != nil {
		return "", err
	}
	for line := range strings.SplitSeq(strings.TrimSpace(string(output)), "\n") {
		sha, subject, found := strings.Cut(line, "\x00")
		_, text, hasPrefix := strings.Cut(subject, ": ")
		if found && hasPrefix && text == message {
			return sha, validateObjectID(sha)
		}
	}
	return "", errors.New("cannot find the new stash entry by its exact snapshot message; inspect git stash list")
}

func (repo repository) persistSnapshot(ctx context.Context, dir string, record Record) error {
	if err := privateDirectory(filepath.Dir(filepath.Dir(filepath.Dir(dir)))); err != nil {
		return err
	}
	if err := privateDirectory(filepath.Dir(filepath.Dir(dir))); err != nil {
		return err
	}
	if err := privateDirectory(filepath.Dir(dir)); err != nil {
		return err
	}
	if err := privateDirectory(dir); err != nil {
		return err
	}
	if record.StashCommit != nil {
		if err := repo.writeBundle(ctx, dir, "refs/actalog/snapshots/"+record.ID); err != nil {
			return err
		}
	}
	if err := writeRecord(filepath.Join(dir, "record.json"), record); err != nil {
		return err
	}
	return syncDirectory(filepath.Dir(dir))
}

func (repo repository) dropStash(ctx context.Context, sha string) *Next {
	selector, err := repo.stashSelector(ctx, sha)
	if err == nil && selector == "" {
		return nil
	}
	if err == nil {
		err = repo.dropSelectedStash(ctx, selector, sha)
	}
	if err == nil {
		return nil
	}
	return &Next{Action: "inspect_state", Message: fmt.Sprintf("The snapshot is saved. Its extra stash entry %s could not be dropped; inspect git stash list. %s", sha, err)}
}

func (repo repository) stashSelector(ctx context.Context, sha string) (string, error) {
	output, err := repo.git(ctx, "stash", "list", "--format=%H%x00%gd")
	if err != nil {
		return "", err
	}
	for line := range strings.SplitSeq(strings.TrimSpace(string(output)), "\n") {
		entry, selector, found := strings.Cut(line, "\x00")
		if found && entry == sha {
			return selector, nil
		}
	}
	return "", nil
}

func (repo repository) dropSelectedStash(ctx context.Context, selector string, sha string) error {
	current, err := repo.git(ctx, "rev-parse", "--verify", selector)
	if err != nil {
		return err
	}
	if strings.TrimSpace(string(current)) != sha {
		return errors.New("stash list changed before the drop")
	}
	_, err = repo.git(ctx, "stash", "drop", selector)
	return err
}
