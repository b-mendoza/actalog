package snapshot

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"go.yaml.in/yaml/v3"
)

func (repo repository) capture(ctx context.Context, supplied []string, id string) (Record, error) {
	record := Record{RepoPath: repo.path, Time: time.Now().UTC().Format(time.RFC3339), ID: id}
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
	workspace, err := os.MkdirTemp(filepath.Join(repo.path, storePath), "capture-")
	if err != nil {
		return record, err
	}
	record, err = repo.buildSnapshot(ctx, record, selections, workspace)
	return record, errors.Join(err, os.RemoveAll(workspace))
}

func (repo repository) buildSnapshot(ctx context.Context, record Record, selections []Selection, workspace string) (Record, error) {
	indexTree, err := repo.captureIndex(ctx, workspace)
	if err != nil {
		return record, err
	}
	paths, err := repo.scope(ctx, selections)
	if err != nil {
		return record, err
	}
	var entries []Entry
	for _, path := range paths {
		entry, exists, captureErr := repo.captureFile(ctx, path)
		if captureErr != nil {
			return record, captureErr
		}
		if exists {
			entries = append(entries, entry)
		}
	}
	worktreeTree, err := repo.buildWorktree(ctx, entries, filepath.Join(workspace, "worktree-index"))
	if err != nil {
		return record, err
	}
	top := "040000 tree " + indexTree + "\tindex\n040000 tree " + worktreeTree + "\tworktree\n"
	return repo.publishSnapshot(ctx, record, selections, top)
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

func (repo repository) publishSnapshot(ctx context.Context, record Record, selections []Selection, top string) (Record, error) {
	data, err := json.Marshal(selections)
	if err != nil {
		return record, err
	}
	selectionBlob, err := repo.git(ctx, "", data, "hash-object", "--no-filters", "-w", "--stdin")
	if err != nil {
		return record, err
	}
	top += "100644 blob " + strings.TrimSpace(string(selectionBlob)) + "\tinclude_ignored\n"
	tree, err := repo.git(ctx, "", []byte(top), "mktree")
	if err != nil {
		return record, err
	}
	commit, err := repo.git(ctx, "", []byte("actalog snapshot\n"), "commit-tree", strings.TrimSpace(string(tree)), "-p", record.Head)
	if err != nil {
		return record, err
	}
	record.StateCommit = strings.TrimSpace(string(commit))
	record.StateRef = "refs/actalog/snapshots/" + record.ID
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

type localConfig struct {
	Snapshot struct {
		IncludeIgnored []string `yaml:"include_ignored"`
	} `yaml:"snapshot"`
}

func (repo repository) configuredSelection() ([]string, error) {
	var config localConfig
	data, err := repo.root.ReadFile("actalog.yaml")
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if err := yaml.Unmarshal(data, &config); err != nil {
		return nil, fmt.Errorf("invalid actalog.yaml: %w", err)
	}
	return config.Snapshot.IncludeIgnored, nil
}

func (repo repository) selections(supplied []string) ([]Selection, error) {
	paths, err := repo.configuredSelection()
	if err != nil {
		return nil, err
	}
	if supplied != nil {
		paths = supplied
	}
	selections := make([]Selection, 0, len(paths))
	for _, path := range paths {
		selection, err := repo.selectedPath(path)
		if err != nil {
			return nil, err
		}
		selections = append(selections, selection)
	}
	return selections, nil
}

func (repo repository) selectedPath(path string) (Selection, error) {
	if err := validatePath(path); err != nil {
		return Selection{}, err
	}
	clean := filepath.Clean(path)
	if err := repo.safePath(filepath.Dir(clean)); err != nil {
		return Selection{}, err
	}
	info, err := repo.root.Lstat(clean)
	if err != nil {
		return Selection{}, err
	}
	return Selection{Path: clean, Directory: info.IsDir()}, nil
}

func (repo repository) scope(ctx context.Context, selections []Selection) ([]string, error) {
	output, err := repo.git(ctx, "", nil, "ls-files", "-z", "-c", "-o", "--exclude-standard")
	if err != nil {
		return nil, err
	}
	paths := strings.Split(strings.TrimSuffix(string(output), "\x00"), "\x00")
	head, err := repo.git(ctx, "", nil, "ls-tree", "-rz", "--name-only", "HEAD")
	if err != nil {
		return nil, err
	}
	paths = append(paths, strings.Split(strings.TrimSuffix(string(head), "\x00"), "\x00")...)
	for _, selection := range selections {
		selected, walkErr := repo.selectionFiles(selection)
		if walkErr != nil {
			return nil, walkErr
		}
		paths = append(paths, selected...)
	}
	paths = slices.DeleteFunc(paths, func(path string) bool { return path == "" })
	slices.Sort(paths)
	return slices.Compact(paths), nil
}

func (repo repository) selectionFiles(selection Selection) ([]string, error) {
	if err := validatePath(selection.Path); err != nil {
		return nil, err
	}
	if err := repo.safePath(filepath.Dir(selection.Path)); err != nil {
		return nil, err
	}
	if !selection.Directory {
		return []string{selection.Path}, nil
	}
	if err := repo.safePath(selection.Path); err != nil {
		return nil, err
	}
	return repo.walkSelection(selection.Path)
}

func (repo repository) walkSelection(selectedPath string) ([]string, error) {
	var paths []string
	err := fs.WalkDir(repo.root.FS(), selectedPath, func(path string, entry fs.DirEntry, walkErr error) error {
		if errors.Is(walkErr, fs.ErrNotExist) {
			return nil
		}
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		paths = append(paths, path)
		return nil
	})
	return paths, err
}
