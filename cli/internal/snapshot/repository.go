// Package snapshot preserves local Git changes with native stash objects and bundles.
package snapshot

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"actalog/internal/recovery"
)

type repository struct {
	path      string
	gitDir    string
	commonDir string
}

func (repo repository) git(ctx context.Context, args ...string) ([]byte, error) {
	return repo.gitInput(ctx, nil, args...)
}

func (repo repository) gitInput(ctx context.Context, input []byte, args ...string) ([]byte, error) {
	var stdout bytes.Buffer
	err := repo.runGit(ctx, input, &stdout, args...)
	return stdout.Bytes(), err
}

func (repo repository) runGit(ctx context.Context, input []byte, stdout io.Writer, args ...string) error {
	const gitTimeout = 30 * time.Second
	commandCtx, cancel := context.WithTimeout(ctx, gitTimeout)
	defer cancel()
	commandArgs := []string{"-C", repo.path, "-c", "user.name=Actalog", "-c", "user.email=actalog@localhost"}
	if repo.gitDir != "" {
		commandArgs = append(commandArgs, "--git-dir="+repo.gitDir, "--work-tree="+repo.path)
	}
	//nolint:gosec // Git arguments are separate; refs and object IDs are constructed or validated.
	command := exec.CommandContext(commandCtx, "git", append(commandArgs, args...)...)
	command.WaitDelay = 2 * time.Second
	command.Env = gitEnvironment(command.Environ())
	command.Stdin = bytes.NewReader(input)
	var stderr bytes.Buffer
	command.Stdout = stdout
	command.Stderr = &stderr
	err := command.Run()
	if err != nil {
		return fmt.Errorf("git %s: %s: %w", strings.Join(args, " "), strings.TrimSpace(stderr.String()), err)
	}
	return nil
}

func openRepository(ctx context.Context, path string) (repository, error) {
	repo := repository{path: path}
	root, err := repo.git(ctx, "rev-parse", "--show-toplevel")
	if err != nil {
		return repo, fmt.Errorf("requires a non-bare repository with a work tree: %w", err)
	}
	repo.path, err = filepath.EvalSymlinks(strings.TrimSpace(string(root)))
	if err != nil {
		return repo, err
	}
	gitDir, err := repo.git(ctx, "rev-parse", "--absolute-git-dir")
	if err != nil {
		return repo, err
	}
	repo.gitDir = strings.TrimSpace(string(gitDir))
	commonDir, err := repo.git(ctx, "rev-parse", "--path-format=absolute", "--git-common-dir")
	if err != nil {
		return repo, err
	}
	repo.commonDir, err = filepath.EvalSymlinks(strings.TrimSpace(string(commonDir)))
	return repo, err
}

var activeGitStateMarkers = []string{"MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD", "rebase-apply", "rebase-merge", "sequencer", "BISECT_START", "index.lock"}

func (repo repository) preflight(ctx context.Context) error {
	if _, err := repo.git(ctx, "rev-parse", "--verify", "HEAD^{commit}"); err != nil {
		return fmt.Errorf("requires an existing HEAD commit: %w", err)
	}
	for _, marker := range activeGitStateMarkers {
		_, err := os.Lstat(filepath.Join(repo.gitDir, marker))
		if err == nil {
			return fmt.Errorf("repository has an active Git state: %s", marker)
		}
		if !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	paths, err := repo.git(ctx, "diff", "--name-only", "--diff-filter=U", "-z")
	if err != nil {
		return err
	}
	if len(paths) > 0 {
		return errors.New("repository has unmerged index entries")
	}
	return repo.checkBytePreservation(ctx)
}

func (repo repository) lock() (string, error) {
	dir := filepath.Join(repo.commonDir, "actalog")
	if err := recovery.PrivateDirectory(dir); err != nil {
		return "", err
	}
	path := filepath.Join(dir, "operation.lock")
	//nolint:gosec // The lock path is constructed under the Git directory discovered from this repository.
	file, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, privateMode)
	if err != nil {
		lockErr := fmt.Errorf("cannot acquire operation lock %s: %w", path, err)
		if errors.Is(err, fs.ErrExist) {
			return "", &recovery.CommandError{Code: "LOCK_HELD", Message: lockErr.Error()}
		}
		return "", lockErr
	}
	if err := file.Close(); err != nil {
		return "", errors.Join(err, os.Remove(path))
	}
	return path, nil
}

type resultFinisher func(string, recovery.Result, error) recovery.Result

type recoveryStore struct {
	repo      repository
	dataDir   string
	logDir    string
	bundleDir string
}

// openRecoveryStore is the guard for result appends. Do not attempt an append
// until the repository opens and the store check passes.
func openRecoveryStore(ctx context.Context, repoPath string, dataDir string) (recoveryStore, *recovery.CommandError) {
	repo, err := openRepository(ctx, repoPath)
	if err != nil {
		return recoveryStore{}, &recovery.CommandError{Code: "UNSUPPORTED_TARGET", Message: err.Error()}
	}
	if !filepath.IsAbs(dataDir) {
		return recoveryStore{}, &recovery.CommandError{Code: "INVALID_INPUT", Message: "ACTALOG_DATA_DIR must be an absolute path"}
	}
	// Keep the cleaned paths so the writers can still reject a symlink at
	// the final component of a store directory.
	store := recoveryStore{repo: repo, dataDir: filepath.Clean(dataDir)}
	store.logDir = filepath.Join(store.dataDir, "git")
	store.bundleDir = filepath.Join(store.logDir, "snapshots")
	if err := store.checkStore(); err != nil {
		return recoveryStore{}, &recovery.CommandError{Code: "INVALID_INPUT", Message: err.Error()}
	}
	return store, nil
}

// withLock calls the injected finisher only while it owns the lock. This lets
// tests check that the lock stays in place through the append attempt.
func (finish resultFinisher) withLock(ctx context.Context, store recoveryStore, result recovery.Result, work func() (recovery.Result, error)) recovery.Result {
	if err := store.repo.preflight(ctx); err != nil {
		return recovery.Finish(store.logDir, result.Fail("UNSUPPORTED_TARGET", err), err)
	}
	lockPath, err := store.repo.lock()
	if err != nil {
		return recovery.Finish(store.logDir, result, err)
	}
	result, err = work()
	return releaseLock(lockPath, finish(store.logDir, result, err))
}

func releaseLock(path string, result recovery.Result) recovery.Result {
	cleanupErr := os.Remove(path)
	if cleanupErr == nil {
		return result
	}
	if result.Error == nil {
		return result.Fail("OPERATION_FAILED", cleanupErr)
	}
	result.OK = false
	result.Error.Message = errors.Join(result.Error, cleanupErr).Error()
	return result
}

func (repo repository) state(ctx context.Context) (string, error) {
	index, err := repo.git(ctx, "ls-files", "--stage", "-z")
	if err != nil {
		return "", err
	}
	paths, err := repo.git(ctx, "ls-files", "--cached", "--others", "--exclude-standard", "-z")
	if err != nil {
		return "", err
	}
	root, err := os.OpenRoot(repo.path)
	if err != nil {
		return "", err
	}
	state, readErr := worktreeState(root, index, paths)
	return state, errors.Join(readErr, root.Close())
}

func worktreeState(root *os.Root, index []byte, paths []byte) (string, error) {
	hash := sha256.New()
	if _, err := hash.Write(index); err != nil {
		return "", err
	}
	for path := range strings.SplitSeq(string(paths), "\x00") {
		if path == "" {
			continue
		}
		data, err := stateEntry(root, path)
		if err != nil {
			return "", err
		}
		if _, err := fmt.Fprintf(hash, "%d:%s%d:%s", len(path), path, len(data), data); err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func stateEntry(root *os.Root, path string) ([]byte, error) {
	info, err := root.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return []byte("missing"), nil
	}
	if err != nil {
		return nil, err
	}
	if info.Mode()&os.ModeSymlink != 0 {
		target, linkErr := root.Readlink(path)
		return []byte("link:" + target), linkErr
	}
	if info.IsDir() {
		return []byte("directory"), nil
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("unsupported file kind at %s", path)
	}
	data, err := root.ReadFile(path)
	const executeBits = 0o111
	return append(fmt.Appendf(nil, "%s:%o:", info.Mode().Type(), info.Mode().Perm()&executeBits), data...), err
}

func gitEnvironment(inherited []string) []string {
	environment := make([]string, 0, len(inherited)+1)
	for _, entry := range inherited {
		name, _, _ := strings.Cut(entry, "=")
		switch name {
		case "GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES", "GIT_NAMESPACE", "GIT_CEILING_DIRECTORIES", "GIT_DISCOVERY_ACROSS_FILESYSTEM", "GIT_PREFIX", "GIT_INTERNAL_SUPER_PREFIX", "LC_ALL":
			continue
		default:
			environment = append(environment, entry)
		}
	}
	return append(environment, "LC_ALL=C")
}

func (repo repository) checkBytePreservation(ctx context.Context) error {
	autocrlf, err := repo.git(ctx, "config", "--default", "false", "--get", "core.autocrlf")
	if err != nil {
		return err
	}
	switch strings.ToLower(strings.TrimSpace(string(autocrlf))) {
	case "false", "no", "off", "0":
	default:
		return errors.New("native stash cannot guarantee original bytes with core.autocrlf enabled")
	}
	symlinks, err := repo.git(ctx, "config", "--type=bool", "--default", "true", "--get", "core.symlinks")
	if err != nil {
		return err
	}
	if strings.TrimSpace(string(symlinks)) != "true" {
		return errors.New("native stash cannot preserve symlinks with core.symlinks disabled")
	}
	paths, err := repo.git(ctx, "ls-files", "--cached", "--others", "--exclude-standard", "-z")
	if err != nil {
		return err
	}
	return repo.checkPathAttributes(ctx, paths)
}

func (repo repository) checkPathAttributes(ctx context.Context, paths []byte) error {
	attributes, err := repo.gitInput(ctx, paths, "check-attr", "-z", "--all", "--stdin")
	if err != nil {
		return err
	}
	fields := strings.Split(strings.TrimSuffix(string(attributes), "\x00"), "\x00")
	const attributeFields = 3
	for index := 0; index+attributeFields <= len(fields); index += attributeFields {
		name, value := fields[index+1], fields[index+2]
		if value == "unset" || value == "unspecified" {
			continue
		}
		switch name {
		case "filter", "working-tree-encoding", "ident", "text", "eol", "crlf":
			return fmt.Errorf("native stash cannot guarantee original bytes for %s with Git attribute %s=%s", fields[index], name, value)
		}
	}
	return nil
}
