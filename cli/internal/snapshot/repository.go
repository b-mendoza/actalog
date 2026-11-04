package snapshot

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

type repository struct {
	path string
	root *os.Root
}

func (repo repository) git(ctx context.Context, index string, input []byte, args ...string) ([]byte, error) {
	commandArgs := []string{"-C", repo.path, "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "user.name=actalog", "-c", "user.email=actalog@localhost"}
	// An explicit environment prevents inherited Git path overrides and lazy fetches.
	//nolint:gosec // Git takes separate arguments; callers validate paths and refs before mutations.
	command := exec.CommandContext(ctx, "git", append(commandArgs, args...)...)
	command.Env = []string{"PATH=/usr/bin:/bin:/usr/local/bin", "GIT_CONFIG_GLOBAL=/dev/null", "GIT_CONFIG_NOSYSTEM=1", "GIT_NO_REPLACE_OBJECTS=1", "GIT_NO_LAZY_FETCH=1", "GIT_TERMINAL_PROMPT=0", "LC_ALL=C"}
	if index != "" {
		command.Env = append(command.Env, "GIT_INDEX_FILE="+index)
	}
	command.Stdin = bytes.NewReader(input)
	var stderr bytes.Buffer
	command.Stderr = &stderr
	output, err := command.Output()
	if err != nil {
		return nil, fmt.Errorf("git %s: %s: %w", strings.Join(args, " "), strings.TrimSpace(stderr.String()), err)
	}
	return output, nil
}

func openRepository(ctx context.Context, path string) (repository, error) {
	repo := repository{path: path}
	output, err := repo.git(ctx, "", nil, "rev-parse", "--show-toplevel")
	if err != nil {
		return repo, fmt.Errorf("requires a non-bare repository with a work tree: %w", err)
	}
	repo.path, err = filepath.EvalSymlinks(strings.TrimSpace(string(output)))
	if err != nil {
		return repo, err
	}
	root, err := os.OpenRoot(repo.path)
	if err != nil {
		return repo, err
	}
	repo.root = root
	if err = repo.preflight(ctx); err != nil {
		return repository{}, errors.Join(err, root.Close())
	}
	return repo, nil
}

func (repo repository) preflight(ctx context.Context) error {
	if err := repo.safePath(".git"); err != nil {
		return err
	}
	info, err := repo.root.Lstat(".git")
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return errors.New("linked worktrees and external Git directories are not supported")
	}
	if _, err = repo.git(ctx, "", nil, "rev-parse", "--verify", "HEAD^{commit}"); err != nil {
		return fmt.Errorf("requires an existing HEAD commit: %w", err)
	}
	if err := repo.checkMarkers(); err != nil {
		return err
	}
	if err := repo.safePath(storePath + "/snapshots"); err != nil {
		return err
	}
	if err := repo.safePath(lockPath); err != nil {
		return err
	}
	return repo.root.MkdirAll(storePath+"/snapshots", directoryMode)
}

func (repo repository) checkMarkers() error {
	markers := []string{"MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "REBASE_HEAD", "rebase-apply", "rebase-merge", "sequencer", "index.lock", "HEAD.lock", "info/grafts"}
	for _, marker := range markers {
		_, err := repo.root.Lstat(".git/" + marker)
		if !errors.Is(err, fs.ErrNotExist) {
			return fmt.Errorf("repository has an active or unsupported Git state: %s", marker)
		}
	}
	return nil
}

func validatePath(path string) error {
	if path == "" || filepath.IsAbs(path) || strings.ContainsRune(path, '\x00') {
		return fmt.Errorf("invalid repository-relative path %q", path)
	}
	return validatePathParts(path)
}

func validatePathParts(path string) error {
	for part := range strings.SplitSeq(filepath.ToSlash(path), "/") {
		if part == ".." || strings.EqualFold(part, ".git") {
			return fmt.Errorf("unsafe repository path %q", path)
		}
	}
	if filepath.Clean(path) == "." || !utf8.ValidString(path) {
		return errors.New("cannot select the repository root")
	}
	return nil
}

func (repo repository) safePath(path string) error {
	parts := strings.Split(filepath.Clean(path), string(filepath.Separator))
	current := ""
	for _, part := range parts {
		current = filepath.Join(current, part)
		info, err := repo.root.Lstat(current)
		if errors.Is(err, fs.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("symlink in protected path %q", current)
		}
	}
	return nil
}

func (repo repository) captureFile(ctx context.Context, path string) (Entry, bool, error) {
	if err := validatePath(path); err != nil {
		return Entry{}, false, err
	}
	if err := repo.safePath(filepath.Dir(path)); err != nil {
		return Entry{}, false, err
	}
	info, err := repo.root.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return Entry{}, false, nil
	}
	if err != nil {
		return Entry{}, false, err
	}
	mode, data, err := repo.fileBytes(path, info)
	if err != nil {
		return Entry{}, false, err
	}
	output, err := repo.git(ctx, "", data, "hash-object", "--no-filters", "-w", "--stdin")
	return Entry{Path: path, Mode: mode, Blob: strings.TrimSpace(string(output))}, true, err
}

func (repo repository) fileBytes(path string, info fs.FileInfo) (string, []byte, error) {
	if info.Mode()&os.ModeSymlink != 0 {
		target, err := repo.root.Readlink(path)
		return "120000", []byte(target), err
	}
	if !info.Mode().IsRegular() {
		return "", nil, fmt.Errorf("unsupported file kind at %q", path)
	}
	mode := "100644"
	const executeBits = 0o111
	if info.Mode()&executeBits != 0 {
		mode = "100755"
	}
	data, err := repo.root.ReadFile(path)
	return mode, data, err
}

func (repo repository) buildWorktree(ctx context.Context, entries []Entry, index string) (string, error) {
	if _, err := repo.git(ctx, index, nil, "read-tree", "--empty"); err != nil {
		return "", err
	}
	var list strings.Builder
	for _, entry := range entries {
		list.WriteString(entry.Mode + " " + entry.Blob + "\t" + entry.Path + "\x00")
	}
	if _, err := repo.git(ctx, index, []byte(list.String()), "update-index", "-z", "--index-info"); err != nil {
		return "", err
	}
	tree, err := repo.git(ctx, index, nil, "write-tree")
	return strings.TrimSpace(string(tree)), err
}

func decodeEntry(line string) (Entry, error) {
	header, path, found := strings.Cut(line, "\t")
	fields := strings.Fields(header)
	if !found || len(fields) != 3 || fields[1] != "blob" {
		return Entry{}, errors.New("invalid snapshot tree entry")
	}
	if err := validatePath(path); err != nil {
		return Entry{}, err
	}
	switch fields[0] {
	case "100644", "100755", "120000":
	default:
		return Entry{}, errors.New("unsupported snapshot file mode")
	}
	if err := validateObjectID(fields[2]); err != nil {
		return Entry{}, err
	}
	return Entry{Path: path, Mode: fields[0], Blob: fields[2]}, nil
}

func (repo repository) checkDestination(path string) error {
	if err := validatePath(path); err != nil {
		return err
	}
	if err := repo.safePath(filepath.Dir(path)); err != nil {
		return err
	}
	info, err := repo.root.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if info.IsDir() {
		return fmt.Errorf("restore collision: %q is a directory; inspect it before recovery", path)
	}
	return nil
}
