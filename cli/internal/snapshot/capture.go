package snapshot

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strings"

	"actalog/internal/recovery"
)

// Snapshot saves a native stash, restores user state, then retains a durable copy.
func Snapshot(ctx context.Context, repoPath string, dataDir string) recovery.Result {
	return resultFinisher(recovery.Finish).snapshot(ctx, repoPath, dataDir)
}

func (finish resultFinisher) snapshot(ctx context.Context, repoPath string, dataDir string) recovery.Result {
	result := recovery.New("git.snapshot")
	storeDir := filepath.Join(dataDir, "git")
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		return result.Fail("UNSUPPORTED_TARGET", err)
	}
	if err = repo.checkStore(dataDir); err != nil {
		return result.Fail("INVALID_INPUT", err)
	}
	if err = repo.preflight(ctx); err != nil {
		return recovery.Finish(storeDir, result.Fail("UNSUPPORTED_TARGET", err), err)
	}
	lockPath, err := repo.lock()
	if err != nil {
		return recovery.Finish(storeDir, result, err)
	}
	result, err = repo.capture(ctx, dataDir, result)
	return releaseLock(lockPath, finish(storeDir, result, err))
}

func (repo repository) capture(ctx context.Context, dataDir string, result recovery.Result) (recovery.Result, error) {
	before, err := repo.state(ctx)
	if err != nil {
		return result, err
	}
	result, sha, refErr := repo.captureStash(ctx, result)
	if sha == "" {
		return result, refErr
	}
	ref := "refs/actalog/snapshots/" + result.OperationID
	stateErr := repo.verifyState(ctx, before)
	if stateErr != nil {
		err = errors.Join(refErr, fmt.Errorf("%w; inspect %s before further changes", stateErr, ref))
		return result, err
	}
	if refErr != nil {
		result.Effect = "none"
		return result, refErr
	}
	dir := dataDir
	for _, component := range []string{"", "git", "snapshots"} {
		dir = filepath.Join(dir, component)
		if err := recovery.PrivateDirectory(dir); err != nil {
			return result, err
		}
	}
	if err := repo.writeBundle(ctx, dir, result.OperationID); err != nil {
		return result, err
	}
	result.SnapshotID = &result.OperationID
	result.Effect = "completed"
	return result, nil
}

func (repo repository) verifyState(ctx context.Context, before string) error {
	after, err := repo.state(ctx)
	if err != nil {
		return err
	}
	if before != after {
		return errors.New("git did not restore the original index and work-tree bytes")
	}
	return nil
}

func (repo repository) captureStash(ctx context.Context, result recovery.Result) (recovery.Result, string, error) {
	message := "actalog snapshot " + result.OperationID
	result.Effect = "unknown"
	output, err := repo.git(ctx, "stash", "push", "--include-untracked", "--message", message)
	if err != nil {
		return result, "", err
	}
	if strings.Contains(string(output), "No local changes to save") {
		result.Effect = "none"
		return result, "", nil
	}
	result.Effect = "partial"
	output, err = repo.git(ctx, "stash", "list", "-1", "--format=%H%x00%gs")
	if err != nil {
		return result, "", err
	}
	sha, subject, _ := strings.Cut(strings.TrimSpace(string(output)), "\x00")
	_, text, hasPrefix := strings.Cut(subject, ": ")
	if !hasPrefix || text != message || validateObjectID(sha) != nil {
		return result, "", errors.New("cannot identify the new top stash entry; the stash was kept; inspect git stash list")
	}
	ref := "refs/actalog/snapshots/" + result.OperationID
	_, refErr := repo.git(ctx, "update-ref", ref, sha, "")
	_, popErr := repo.git(ctx, "stash", "pop", "--index")
	if popErr != nil {
		err = errors.Join(refErr, popErr)
		result = result.Fail("OPERATION_FAILED", err)
		result.Next = &recovery.Next{Action: "inspect_state", Message: "The stash entry was kept. Inspect the repository and git stash list, then consider git stash pop --index or git stash apply --index " + sha}
		return result, "", err
	}
	return result, sha, refErr
}
