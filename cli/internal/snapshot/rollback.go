package snapshot

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"strings"

	"actalog/internal/recovery"
)

// Rollback applies a saved stash on top of current state without moving HEAD.
func Rollback(ctx context.Context, repoPath string, dataDir string, id string) recovery.Result {
	return resultFinisher(recovery.Finish).rollback(ctx, repoPath, dataDir, id)
}

func (finish resultFinisher) rollback(ctx context.Context, repoPath string, dataDir string, id string) recovery.Result {
	result := recovery.New("git.rollback")
	if recovery.ValidID(id) {
		result.SnapshotID = &id
	}
	store, guardErr := openRecoveryStore(ctx, repoPath, dataDir)
	if guardErr != nil {
		return result.Fail(guardErr.Code, guardErr)
	}
	// Keep this lookup after the store guard so rollback can log ID and lookup errors.
	// Do it before preflight and locking so those errors take priority.
	// Read bundle contents only under the lock.
	bundle, err := rollbackBundle(store.bundleDir, result.SnapshotID)
	if err != nil {
		return recovery.Finish(store.logDir, result, err)
	}
	return finish.withLock(ctx, store, result, func() (recovery.Result, error) {
		return store.repo.rollback(ctx, bundle, id, result)
	})
}

func rollbackBundle(bundleDir string, id *string) (string, error) {
	if id == nil {
		return "", &recovery.CommandError{Code: "INVALID_INPUT", Message: "snapshot ID must be a canonical lowercase UUID v4"}
	}
	bundle := filepath.Join(bundleDir, *id+".bundle")
	selected, err := os.Stat(bundle)
	if errors.Is(err, fs.ErrNotExist) {
		return "", lookupFailure("SNAPSHOT_NOT_FOUND", *id, err)
	}
	if err == nil {
		bundle, err = resolveSelected(bundle, selected)
	}
	if err != nil {
		return "", lookupFailure("OPERATION_FAILED", *id, err)
	}
	return bundle, nil
}

func lookupFailure(code string, id string, err error) *recovery.CommandError {
	return &recovery.CommandError{Code: code, Message: fmt.Sprintf("cannot read snapshot %s: %v", id, err)}
}

// The Git child runs in the work tree, where a path through a process-relative link names another file.
// Link text can differ from the link's target, so the resolved path must name the file that the CLI selected.
func resolveSelected(bundle string, selected fs.FileInfo) (string, error) {
	resolved, err := filepath.EvalSymlinks(bundle)
	if err != nil {
		return "", err
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", err
	}
	if !os.SameFile(selected, info) {
		return "", fmt.Errorf("%s resolves to another file at %s", bundle, resolved)
	}
	return resolved, nil
}

func (repo repository) rollback(ctx context.Context, bundle string, id string, result recovery.Result) (recovery.Result, error) {
	sha, err := repo.ensureRef(ctx, bundle, id)
	if err != nil {
		return result, err
	}
	if prepareErr := repo.prepareApply(ctx, sha); prepareErr != nil {
		return result, prepareErr
	}
	before, err := repo.state(ctx)
	if err != nil {
		return result, err
	}
	result.Effect = "unknown"
	_, applyErr := repo.git(ctx, "stash", "apply", "--index", sha)
	message := "Compare the work tree with the snapshot: git diff " + sha
	if applyErr != nil && strings.Contains(strings.ToLower(applyErr.Error()), "conflicts in index. try without --index") {
		_, applyErr = repo.git(ctx, "stash", "apply", sha)
		message = "The staged state was not restored. " + message
	}
	if applyErr != nil {
		return repo.applyFailure(ctx, result, before, applyErr)
	}
	result.Effect = "completed"
	result.Next = &recovery.Next{Action: "inspect_state", Message: message}
	return result, nil
}

func (repo repository) ensureRef(ctx context.Context, bundle string, id string) (string, error) {
	ref := "refs/actalog/snapshots/" + id
	sha, err := repo.bundleCommit(ctx, bundle, ref)
	if err != nil {
		return "", err
	}
	current, err := repo.git(ctx, "rev-parse", "--verify", "--quiet", ref)
	if err != nil {
		if _, err = repo.git(ctx, "fetch", "--no-tags", bundle, ref+":"+ref); err != nil {
			return "", fmt.Errorf("cannot fetch snapshot bundle; fetch each missing prerequisite commit named below from the remote, then retry: %w", err)
		}
		current, err = repo.git(ctx, "rev-parse", "--verify", ref)
	}
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(string(current)) != sha {
		return "", errors.New("snapshot ref SHA does not match the bundle; no files were changed")
	}
	return sha, nil
}

func (repo repository) applyFailure(ctx context.Context, result recovery.Result, before string, applyErr error) (recovery.Result, error) {
	paths, err := repo.git(ctx, "diff", "--name-only", "--diff-filter=U", "-z")
	if err != nil {
		return result, errors.Join(applyErr, err)
	}
	if len(paths) > 0 {
		result.Conflicts = strings.Split(strings.TrimSuffix(string(paths), "\x00"), "\x00")
		result.Effect = "partial"
		result = result.Fail("MERGE_CONFLICTS", applyErr)
		return result, applyErr
	}
	after, stateErr := repo.state(ctx)
	if stateErr == nil {
		result.Effect = "partial"
		if before == after {
			result.Effect = "none"
		}
	}
	code := "OPERATION_FAILED"
	message := strings.ToLower(applyErr.Error())
	if strings.Contains(message, "would be overwritten") || strings.Contains(message, "already exists, no checkout") || strings.Contains(message, "could not restore untracked files") {
		code = "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN"
	}
	result = result.Fail(code, errors.Join(applyErr, stateErr))
	result.Next = &recovery.Next{Action: "inspect_state", Message: "Inspect git status and git diff. Keep current changes safe before retrying; stash apply may restore other paths before it refuses an overlap."}
	return result, errors.Join(applyErr, stateErr)
}

func (repo repository) prepareApply(ctx context.Context, sha string) error {
	refs, err := repo.git(ctx, "rev-list", "--parents", "-n", "1", sha)
	if err != nil {
		return err
	}
	var paths []byte
	// The third parent holds untracked files and is absent in some stashes.
	for ref := range strings.FieldsSeq(string(refs)) {
		treePaths, treeErr := repo.git(ctx, "ls-tree", "-r", "--name-only", "-z", ref)
		if treeErr != nil {
			return treeErr
		}
		paths = append(paths, treePaths...)
	}
	if attributeErr := repo.checkPathAttributes(ctx, paths); attributeErr != nil {
		return &recovery.CommandError{Code: "UNSUPPORTED_TARGET", Message: attributeErr.Error()}
	}
	ignored, err := repo.git(ctx, "ls-files", "--others", "--ignored", "--exclude-standard", "-z")
	if err != nil {
		return err
	}
	if len(ignored) == 0 {
		return nil
	}
	if collision := ignoredOverlap(paths, ignored); collision != "" {
		return &recovery.CommandError{Code: "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", Message: "ignored file may be overwritten by this stash; keep it safe before retrying: " + collision}
	}
	return nil
}

func ignoredOverlap(paths []byte, ignored []byte) string {
	files := make(map[string]string)
	parents := make(map[string]string)
	for existing := range strings.SplitSeq(string(ignored), "\x00") {
		if existing == "" {
			continue
		}
		files[existing] = existing
		for parent := existing; parent != "."; parent = path.Dir(parent) {
			parents[parent] = existing
		}
	}
	for pathname := range strings.SplitSeq(string(paths), "\x00") {
		if collision := ignoredCollision(pathname, files, parents); collision != "" {
			return collision
		}
	}
	return ""
}

func ignoredCollision(pathname string, files map[string]string, parents map[string]string) string {
	if collision := parents[pathname]; collision != "" {
		return collision
	}
	for parent := path.Dir(pathname); parent != "."; parent = path.Dir(parent) {
		if collision := files[parent]; collision != "" {
			return collision
		}
	}
	return ""
}
