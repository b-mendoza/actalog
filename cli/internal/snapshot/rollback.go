package snapshot

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

func (repo repository) load(ctx context.Context, id string) (Record, []Entry, error) {
	record, err := repo.readRecord(ctx, id)
	if err != nil {
		return record, nil, err
	}
	objects := map[string]string{record.StateCommit: "commit", record.StateCommit + ":index": "tree", record.StateCommit + ":worktree": "tree", record.StateCommit + ":include_ignored": "blob"}
	for revision, expected := range objects {
		kind, objectErr := repo.git(ctx, "", nil, "cat-file", "-t", revision)
		if objectErr != nil {
			return record, nil, objectErr
		}
		if strings.TrimSpace(string(kind)) != expected {
			return record, nil, fmt.Errorf("snapshot object %s must be a %s", revision, expected)
		}
	}
	data, err := repo.git(ctx, "", nil, "ls-tree", "-rz", record.StateCommit+":worktree")
	if err != nil {
		return record, nil, err
	}
	entries, err := decodeEntries(data)
	return record, entries, err
}

func decodeEntries(data []byte) ([]Entry, error) {
	var entries []Entry
	if len(data) == 0 {
		return entries, nil
	}
	if data[len(data)-1] != '\x00' {
		return nil, errors.New("snapshot tree output lacks a NUL terminator")
	}
	seen := make(map[string]bool)
	for line := range strings.SplitSeq(string(data[:len(data)-1]), "\x00") {
		entry, err := decodeEntry(line)
		if err != nil {
			return nil, err
		}
		if seen[entry.Path] || filepath.ToSlash(filepath.Clean(entry.Path)) != entry.Path {
			return nil, errors.New("duplicate or noncanonical snapshot file")
		}
		seen[entry.Path] = true
		entries = append(entries, entry)
	}
	return entries, nil
}

func (repo repository) validateRecord(record Record, id string) error {
	if record.ID != id || record.RepoPath != repo.path || record.StateRef != "refs/actalog/snapshots/"+id {
		return errors.New("snapshot identity or repository does not match")
	}
	for _, object := range []string{record.Head, record.StateCommit} {
		if err := validateObjectID(object); err != nil {
			return err
		}
	}
	return nil
}

func (repo repository) validateObjects(ctx context.Context, record Record) error {
	if _, err := repo.git(ctx, "", nil, "symbolic-ref", "-q", record.StateRef); err == nil {
		return errors.New("snapshot ref must be direct")
	}
	checks := map[string]string{record.StateRef: record.StateCommit, record.StateCommit + "^": record.Head}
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

type restoreEntry struct {
	Entry
	data []byte
}

type restorePlan struct {
	files  []restoreEntry
	remove []string
}

func (repo repository) planRestore(ctx context.Context, record Record, entries []Entry) (restorePlan, error) {
	plan := restorePlan{files: make([]restoreEntry, 0, len(entries))}
	saved := make(map[string]struct{}, len(entries))
	for _, entry := range entries {
		if err := repo.checkDestination(entry.Path); err != nil {
			return plan, err
		}
		data, err := repo.git(ctx, "", nil, "cat-file", "blob", entry.Blob)
		if err != nil {
			return plan, err
		}
		plan.files = append(plan.files, restoreEntry{Entry: entry, data: data})
		saved[entry.Path] = struct{}{}
	}
	selections, err := repo.loadSelections(ctx, record.StateCommit)
	if err != nil {
		return plan, err
	}
	paths, err := repo.scope(ctx, selections)
	if err != nil {
		return plan, err
	}
	plan.remove, err = repo.removalPaths(paths, saved)
	return plan, err
}

func (repo repository) loadSelections(ctx context.Context, stateCommit string) ([]Selection, error) {
	data, err := repo.git(ctx, "", nil, "cat-file", "blob", stateCommit+":include_ignored")
	if err != nil {
		return nil, err
	}
	var selections []Selection
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if decodeErr := decoder.Decode(&selections); decodeErr != nil {
		return nil, decodeErr
	}
	if trailingErr := decoder.Decode(new(json.RawMessage)); !errors.Is(trailingErr, io.EOF) {
		return nil, errors.New("snapshot selections have trailing data")
	}
	return selections, nil
}

func (repo repository) removalPaths(paths []string, saved map[string]struct{}) ([]string, error) {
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

func (repo repository) restore(ctx context.Context, record Record, entries []Entry, result Result) (Result, error) {
	plan, err := repo.planRestore(ctx, record, entries)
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
	_, err = repo.git(ctx, index, nil, "read-tree", record.StateCommit+":index")
	if err == nil {
		result, err = repo.applyRestore(ctx, record, plan, result)
	}
	if err == nil {
		err = os.Rename(index, filepath.Join(repo.path, ".git", "index"))
	}
	if err == nil {
		result.Effect = "completed"
		result.Next = "git -C " + shellQuote(repo.path) + " status --short"
	}
	return result, errors.Join(err, os.RemoveAll(workspace))
}

func (repo repository) applyRestore(ctx context.Context, record Record, plan restorePlan, result Result) (Result, error) {
	result.Effect = "partial"
	result.Next = "git -C " + shellQuote(repo.path) + " status --short # stop other writers and inspect HEAD, index, and files"
	if err := repo.restoreHead(ctx, record); err != nil {
		return result, err
	}
	for _, path := range plan.remove {
		if err := repo.root.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return result, err
		}
	}
	for _, entry := range plan.files {
		if err := repo.restoreFile(entry.Entry, entry.data); err != nil {
			return result, err
		}
	}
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
