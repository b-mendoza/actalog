package snapshot

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"path/filepath"
	"strings"
)

// Rollback applies a saved stash on top of current state without moving HEAD.
func Rollback(ctx context.Context, repoPath string, dataDir string, id string) (Result, error) {
	result := NewResult("git.rollback")
	if !validID(id) {
		err := errors.New("snapshot ID must be a canonical lowercase UUID v4")
		result.fail("INVALID_INPUT", err)
		return finish(dataDir, result, err)
	}
	result.SnapshotID = &id
	record, err := loadRecord(dataDir, id)
	if err != nil {
		code := "OPERATION_FAILED"
		if errors.Is(err, fs.ErrNotExist) {
			code = "SNAPSHOT_NOT_FOUND"
		}
		result.fail(code, fmt.Errorf("cannot read snapshot %s: %w", id, err))
		return finish(dataDir, result, err)
	}
	if record.StashCommit == nil {
		result.Next = &Next{Action: "inspect_state", Message: "This snapshot has no saved changes; the repository was not changed."}
		return finish(dataDir, result, nil)
	}
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		result.fail("UNSUPPORTED_TARGET", err)
		return finish(dataDir, result, err)
	}
	return repo.applyRecord(ctx, dataDir, record, result)
}

func (repo repository) applyRecord(ctx context.Context, dataDir string, record Record, result Result) (Result, error) {
	if err := repo.checkStore(dataDir); err != nil {
		result.fail("INVALID_INPUT", err)
		return result, err
	}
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
	result, err = repo.rollback(ctx, dataDir, record, result)
	cleanupErr := unlock()
	if cleanupErr != nil && err == nil {
		result.fail("OPERATION_FAILED", cleanupErr)
	}
	return finish(dataDir, result, errors.Join(err, cleanupErr))
}

func (repo repository) rollback(ctx context.Context, dataDir string, record Record, result Result) (Result, error) {
	if err := repo.prepareApply(ctx, dataDir, record); err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	before, err := repo.state(ctx)
	if err != nil {
		result.fail("OPERATION_FAILED", err)
		return result, err
	}
	sha := *record.StashCommit
	result.Effect = "unknown"
	_, applyErr := repo.git(ctx, "stash", "apply", "--index", sha)
	stagedRestored := true
	if applyErr != nil && strings.Contains(strings.ToLower(applyErr.Error()), "conflicts in index. try without --index") {
		_, applyErr = repo.git(ctx, "stash", "apply", sha)
		stagedRestored = false
	}
	if applyErr != nil {
		return repo.applyFailure(ctx, result, before, applyErr)
	}
	result.Effect = "completed"
	message := "Compare the work tree with the snapshot: git diff " + sha
	if !stagedRestored {
		message = "The staged state was not restored. " + message
	}
	result.Next = &Next{Action: "inspect_state", Message: message}
	return result, nil
}

func (repo repository) ensureRef(ctx context.Context, dataDir string, record Record) error {
	current, err := repo.resolveRef(ctx, dataDir, record.ID)
	if err != nil {
		return err
	}
	if strings.TrimSpace(string(current)) != *record.StashCommit {
		return errors.New("snapshot ref SHA does not match record.stash_commit; no files were changed")
	}
	return nil
}

func (repo repository) resolveRef(ctx context.Context, dataDir string, id string) ([]byte, error) {
	ref := "refs/actalog/snapshots/" + id
	current, err := repo.git(ctx, "rev-parse", "--verify", "--quiet", ref)
	if err == nil {
		return current, nil
	}
	if err := repo.importBundle(ctx, dataDir, id); err != nil {
		return nil, err
	}
	return repo.git(ctx, "rev-parse", "--verify", ref)
}

func (repo repository) importBundle(ctx context.Context, dataDir string, id string) error {
	bundle := filepath.Join(recordDirectory(dataDir, id), "snapshot.bundle")
	if _, err := repo.git(ctx, "bundle", "verify", bundle); err != nil {
		return fmt.Errorf("cannot verify snapshot bundle; fetch each missing prerequisite commit named below from the remote, then retry: %w", err)
	}
	ref := "refs/actalog/snapshots/" + id
	_, err := repo.git(ctx, "fetch", "--no-tags", bundle, ref+":"+ref)
	return err
}

func (repo repository) applyFailure(ctx context.Context, result Result, before string, applyErr error) (Result, error) {
	paths, err := repo.git(ctx, "diff", "--name-only", "--diff-filter=U", "-z")
	if err != nil {
		result.fail("OPERATION_FAILED", errors.Join(applyErr, err))
		return result, errors.Join(applyErr, err)
	}
	if len(paths) > 0 {
		result.Conflicts = strings.Split(strings.TrimSuffix(string(paths), "\x00"), "\x00")
		result.Effect = "partial"
		result.fail("MERGE_CONFLICTS", applyErr)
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
	result.fail(code, errors.Join(applyErr, stateErr))
	result.Next = &Next{Action: "inspect_state", Message: "Inspect git status and git diff. Keep current changes safe before retrying; stash apply may restore other paths before it refuses an overlap."}
	return result, errors.Join(applyErr, stateErr)
}

func (repo repository) prepareApply(ctx context.Context, dataDir string, record Record) error {
	if err := repo.ensureRef(ctx, dataDir, record); err != nil {
		return err
	}
	ignored, err := repo.git(ctx, "ls-files", "--others", "--ignored", "--exclude-standard", "-z")
	if err != nil {
		return err
	}
	if len(ignored) == 0 {
		return nil
	}
	for _, ref := range []string{*record.StashCommit, *record.StashCommit + "^1", *record.StashCommit + "^2"} {
		paths, err := repo.git(ctx, "ls-tree", "-r", "--name-only", "-z", ref)
		if err != nil {
			return err
		}
		if collision := ignoredOverlap(paths, ignored); collision != "" {
			return &CommandError{Code: "LOCAL_CHANGES_WOULD_BE_OVERWRITTEN", Message: "ignored file may be overwritten by this stash; keep it safe before retrying: " + collision}
		}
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
