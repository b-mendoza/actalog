// Package snapshot preserves local Git changes with native stash objects and bundles.
package snapshot

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
)

const (
	privateMode   = 0o600
	directoryMode = 0o700
	idBytes       = 16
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

// CommandError gives clients a stable failure code and an explanation.
type CommandError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

func (failure *CommandError) Error() string { return failure.Message }

// Next is advice for an agent to inspect, not an instruction to execute.
type Next struct {
	Action  string `json:"action"`
	Message string `json:"message"`
}

// Result reports operation effects independently from local logging.
type Result struct {
	SchemaVersion int           `json:"schema_version"`
	OK            bool          `json:"ok"`
	Operation     string        `json:"operation"`
	OperationID   string        `json:"operation_id"`
	SnapshotID    *string       `json:"snapshot_id"`
	Effect        string        `json:"effect"`
	Error         *CommandError `json:"error"`
	Conflicts     []string      `json:"conflicts"`
	Log           string        `json:"log"`
	Next          *Next         `json:"next"`
}

// NewResult assigns a canonical UUID v4 to each attempt.
func NewResult(operation string) Result {
	id := make([]byte, idBytes)
	rand.Read(id)
	const versionMask, versionBits, variantMask, variantBits = 0x0f, 0x40, 0x3f, 0x80
	const versionIndex, variantIndex = 6, 8
	id[versionIndex] = id[versionIndex]&versionMask | versionBits
	id[variantIndex] = id[variantIndex]&variantMask | variantBits
	text := hex.EncodeToString(id)
	const first, second, third, fourth = 8, 12, 16, 20
	uuid := text[:first] + "-" + text[first:second] + "-" + text[second:third] + "-" + text[third:fourth] + "-" + text[fourth:]
	return Result{SchemaVersion: 1, Operation: operation, OperationID: uuid, Effect: "none", Conflicts: []string{}, Log: "not_attempted"}
}

func validID(id string) bool {
	return regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`).MatchString(id)
}

func validateObjectID(id string) error {
	const sha1Length, sha256Length = 40, 64
	if len(id) != sha1Length && len(id) != sha256Length {
		return errors.New("invalid snapshot commit SHA")
	}
	_, err := hex.DecodeString(id)
	return err
}

func (result *Result) fail(code string, err error) {
	if failure, ok := errors.AsType[*CommandError](err); ok {
		code = failure.Code
	}
	result.OK = false
	result.Error = &CommandError{Code: code, Message: err.Error()}
	action := "inspect_state"
	switch code {
	case "INVALID_INPUT":
		action = "correct_input"
	case "LOCK_HELD":
		action = "wait_for_lock"
	case "MERGE_CONFLICTS":
		action = "resolve_conflicts"
	}
	result.Next = &Next{Action: action, Message: err.Error()}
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
