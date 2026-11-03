package snapshot

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func validID(id string) bool {
	if len(id) != idBytes*2 || strings.ToLower(id) != id {
		return false
	}
	_, err := hex.DecodeString(id)
	return err == nil
}

func (repo repository) load(ctx context.Context, id string) (Record, Manifest, error) {
	var record Record
	var manifest Manifest
	record, err := repo.readRecord(ctx, id)
	if err != nil {
		return record, manifest, err
	}
	data, err := repo.git(ctx, "", nil, "cat-file", "blob", record.Manifest)
	if err != nil {
		return record, manifest, err
	}
	if decodeErr := json.Unmarshal(data, &manifest); decodeErr != nil {
		return record, manifest, decodeErr
	}
	if manifest.ID != id || manifest.RepoPath != repo.path {
		return record, manifest, errors.New("snapshot manifest identity does not match")
	}
	return record, manifest, repo.validateInventory(ctx, record, manifest)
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

func (repo repository) validateRecord(record Record, id string) error {
	if record.ID != id || record.RepoPath != repo.path || record.Version != 1 || record.StateRef != "refs/bedrock/snapshots/"+id {
		return errors.New("snapshot identity, version, or repository does not match")
	}
	for _, object := range []string{record.Head, record.StateCommit, record.IndexTree, record.WorktreeTree, record.Manifest} {
		if err := validateObjectID(object); err != nil {
			return err
		}
	}
	return nil
}

func validateObjectID(object string) error {
	const sha1Length, sha256Length = 40, 64
	if len(object) != sha1Length && len(object) != sha256Length {
		return errors.New("invalid snapshot object ID")
	}
	_, err := hex.DecodeString(object)
	return err
}

func (repo repository) validateObjects(ctx context.Context, record Record) error {
	if _, err := repo.git(ctx, "", nil, "symbolic-ref", "-q", record.StateRef); err == nil {
		return errors.New("snapshot ref must be direct")
	}
	checks := map[string]string{record.StateRef: record.StateCommit, record.StateCommit + "^": record.Head, record.StateCommit + ":index": record.IndexTree, record.StateCommit + ":worktree": record.WorktreeTree, record.StateCommit + ":manifest": record.Manifest}
	for revision, expected := range checks {
		actual, err := repo.git(ctx, "", nil, "rev-parse", "--verify", revision)
		if err != nil {
			return err
		}
		if strings.TrimSpace(string(actual)) != expected {
			return fmt.Errorf("snapshot object does not match %s", revision)
		}
	}
	return repo.validateBranch(ctx, record.Branch)
}

func (repo repository) validateBranch(ctx context.Context, branch string) error {
	if branch == "detached" {
		return nil
	}
	if !strings.HasPrefix(branch, "refs/heads/") {
		return errors.New("snapshot branch is not a local branch")
	}
	if _, err := repo.git(ctx, "", nil, "check-ref-format", branch); err != nil {
		return err
	}
	if _, err := repo.git(ctx, "", nil, "symbolic-ref", "-q", branch); err == nil {
		return errors.New("snapshot branch must not be symbolic")
	}
	return nil
}

func (repo repository) validateInventory(ctx context.Context, record Record, manifest Manifest) error {
	entries, err := inventoryEntries(manifest.Files)
	if err != nil {
		return err
	}
	tree, err := repo.git(ctx, "", nil, "ls-tree", "-rz", record.WorktreeTree)
	if err != nil {
		return err
	}
	return matchInventory(tree, entries)
}

func matchInventory(tree []byte, entries map[string]string) error {
	for line := range strings.SplitSeq(strings.TrimSuffix(string(tree), "\x00"), "\x00") {
		if line == "" {
			continue
		}
		value, path, found := strings.Cut(line, "\t")
		if !found || entries[path] != value {
			return errors.New("snapshot inventory does not match the tree")
		}
		delete(entries, path)
	}
	if len(entries) != 0 {
		return errors.New("snapshot inventory has extra files")
	}
	return nil
}

func inventoryEntries(files []Entry) (map[string]string, error) {
	entries := make(map[string]string, len(files))
	for _, entry := range files {
		if err := validatePath(entry.Path); err != nil {
			return nil, err
		}
		if err := validateEntryMode(entry.Mode); err != nil {
			return nil, err
		}
		if _, exists := entries[entry.Path]; exists {
			return nil, errors.New("duplicate snapshot file")
		}
		entries[entry.Path] = entry.Mode + " blob " + entry.Blob
	}
	return entries, nil
}

func validateEntryMode(mode string) error {
	if mode != "100644" && mode != "100755" && mode != "120000" {
		return errors.New("unsupported snapshot file mode")
	}
	return nil
}

type restorePlan struct {
	files   map[string][]byte
	remove  []string
	entries []Entry
	index   string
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

func (repo repository) planRestore(ctx context.Context, manifest Manifest) (restorePlan, error) {
	plan := restorePlan{files: make(map[string][]byte, len(manifest.Files)), entries: manifest.Files}
	for _, entry := range manifest.Files {
		if err := repo.checkDestination(entry.Path); err != nil {
			return plan, err
		}
		data, err := repo.git(ctx, "", nil, "cat-file", "blob", entry.Blob)
		if err != nil {
			return plan, err
		}
		plan.files[entry.Path] = data
	}
	paths, err := repo.scope(ctx, manifest.IncludeIgnored)
	if err != nil {
		return plan, err
	}
	plan.remove, err = repo.removalPaths(paths, plan.files)
	return plan, err
}

func (repo repository) removalPaths(paths []string, saved map[string][]byte) ([]string, error) {
	var remove []string
	for _, path := range paths {
		if _, exists := saved[path]; exists {
			continue
		}
		if err := repo.checkDestination(path); err != nil {
			return nil, err
		}
		remove = append(remove, path)
	}
	return remove, nil
}

func (repo repository) restore(ctx context.Context, record Record, manifest Manifest, result Result) (Result, error) {
	plan, err := repo.planRestore(ctx, manifest)
	if err != nil {
		return result, err
	}
	if pathErr := repo.safePath(".git/index"); pathErr != nil {
		return result, pathErr
	}
	workspace, err := os.MkdirTemp(filepath.Join(repo.path, storePath), "restore-")
	if err != nil {
		return result, err
	}
	index := filepath.Join(workspace, "index")
	_, err = repo.git(ctx, index, nil, "read-tree", record.IndexTree)
	plan.index = index
	if err == nil {
		result, err = repo.applyRestore(ctx, record, plan, result)
	}
	return result, errors.Join(err, os.RemoveAll(workspace))
}

func (repo repository) applyRestore(ctx context.Context, record Record, plan restorePlan, result Result) (Result, error) {
	result.Effect = "partial"
	result.Next = "git -C " + shellQuote(repo.path) + " status --short # stop other writers and inspect HEAD, index, and files"
	if err := repo.restoreHead(ctx, record); err != nil {
		return result, err
	}
	if err := repo.removeExtraFiles(plan.remove); err != nil {
		return result, err
	}
	for _, entry := range plan.entries {
		if err := repo.restoreFile(entry, plan.files[entry.Path]); err != nil {
			return result, err
		}
	}
	if err := os.Rename(plan.index, filepath.Join(repo.path, ".git", "index")); err != nil {
		return result, err
	}
	result.Effect = "completed"
	result.Next = "git -C " + shellQuote(repo.path) + " status --short"
	return result, nil
}

func (repo repository) restoreHead(ctx context.Context, record Record) error {
	if record.Branch == "detached" {
		_, err := repo.git(ctx, "", nil, "update-ref", "--no-deref", "HEAD", record.Head)
		return err
	}
	if _, err := repo.git(ctx, "", nil, "update-ref", record.Branch, record.Head); err != nil {
		return err
	}
	_, err := repo.git(ctx, "", nil, "symbolic-ref", "HEAD", record.Branch)
	return err
}

func (repo repository) restoreFile(entry Entry, data []byte) error {
	if err := repo.root.MkdirAll(filepath.Dir(entry.Path), directoryMode); err != nil {
		return err
	}
	if err := repo.root.Remove(entry.Path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	if entry.Mode == "120000" {
		return repo.root.Symlink(string(data), entry.Path)
	}
	mode := fs.FileMode(privateMode)
	if entry.Mode == "100755" {
		mode = executableMode
	}
	return repo.root.WriteFile(entry.Path, data, mode)
}

func (repo repository) removeExtraFiles(paths []string) error {
	for _, path := range paths {
		if err := repo.root.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return nil
}
