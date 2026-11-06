// Package snapshot preserves local Git changes with native stash objects and bundles.
package snapshot

import (
	"encoding/hex"
	"errors"
	"fmt"
)

const (
	privateMode   = 0o600
	directoryMode = 0o700
)

// Record identifies a durable stash snapshot, or a clean capture.
type Record struct {
	Version     int     `json:"version"`
	ID          string  `json:"id"`
	Time        string  `json:"time"`
	RepoPath    string  `json:"repo_path"`
	Head        string  `json:"head"`
	Branch      string  `json:"branch"`
	StashCommit *string `json:"stash_commit"`
}

func validateObjectID(id string) error {
	const sha1Length, sha256Length = 40, 64
	if len(id) != sha1Length && len(id) != sha256Length {
		return errors.New("invalid snapshot commit SHA")
	}
	_, err := hex.DecodeString(id)
	return err
}

func invalidRecord(record Record, id string) error {
	if record.Version != 1 || record.ID != id {
		return errors.New("snapshot record version or ID does not match")
	}
	if err := validateObjectID(record.Head); err != nil {
		return err
	}
	if record.StashCommit != nil {
		return validateObjectID(*record.StashCommit)
	}
	return nil
}

func recoveryCommand(sha string) string {
	return fmt.Sprintf("git stash apply --index %s", sha)
}
