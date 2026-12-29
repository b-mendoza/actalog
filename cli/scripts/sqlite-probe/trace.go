package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"maps"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

const (
	unknownPrefix    = "unknown:"
	reasonMissing    = "missing begin marker"
	reasonMarker     = "invalid marker"
	reasonOwner      = "foreign tid"
	reasonOutsideOp  = "record outside operation"
	reasonTarget     = "invalid target"
	reasonDescriptor = "descriptor mismatch"
	reasonNumber     = "invalid numeric field"
	reasonUnexpected = "unexpected trace record"
	fdArgPat         = `(\d+)<(/[^<>]+(?:<char 1:9>)?)>(?:\(deleted\))?`
)

var (
	markerPathRE        = regexp.MustCompile(`^` + markerRoot + `/([a-z0-9][a-z0-9-]*)/(begin|end|commit)$`)
	accessRE            = regexp.MustCompile(`^(\d+)\s+(?:faccessat\(AT_FDCWD(?:<[^<>]+>)?,\s*|access\()"((?:\\.|[^"\\])*)", ([A-Z0-9_|]+)\)\s+=\s+(0|-1 [A-Z0-9_]+)(?: \([^)]+\))?$`)
	openRE              = regexp.MustCompile(`^(\d+)\s+(?:openat\((?:AT_FDCWD(?:<[^<>]+>)?|(\d+)<(/[^<>]+)>),\s*|open\()"([^"\\]+)",\s*((?:O_RDONLY|O_WRONLY|O_RDWR)(?:\|(?:O_CREAT|O_EXCL|O_LARGEFILE|O_NOFOLLOW|O_CLOEXEC|O_DIRECTORY))*)(?:,\s*(0[0-7]{3,4}))?\)\s+=\s+` + fdArgPat + `$`)
	failedRuntimeOpenRE = regexp.MustCompile(`^\d+\s+(?:openat\(AT_FDCWD(?:<[^<>]+>)?,\s*|open\()"(/[^"\\<>]+)",\s*O_RDONLY(?:\|O_CLOEXEC)?\)\s+=\s+-1 [A-Z][A-Z0-9_]*(?: \([^)]+\))?$`)
	pathCallRE          = regexp.MustCompile(`^(\d+)\s+(?:mkdirat\(AT_FDCWD(?:<[^<>]+>)?,\s*"(/[^"\\]+)",\s*0700|unlinkat\(AT_FDCWD(?:<[^<>]+>)?,\s*"(/[^"\\]+)",\s*0|unlink\("(/[^"\\]+)")\)\s+=\s+0$`)
	fdCallRE            = regexp.MustCompile(`^(\d+)\s+(?:(close|fsync|fdatasync)\(` + fdArgPat + `\)\s+=\s+0|(ftruncate)\(` + fdArgPat + `,\s*(\d+)\)\s+=\s+0|(pwrite64)\(` + fdArgPat + `,\s*""\.\.\.,\s*(\d+),\s*(\d+)\)\s+=\s+(\d+))$`)
	writeRE             = regexp.MustCompile(`^\d+\s+write\((?:1<(/[^<>]+)>|(\d+)<(?:\{eventfd-[^<>]+\}|anon_inode:\[eventfd\])>),\s*""\.\.\.,\s*\d+\)\s+=\s+\d+$`)
	unfinishedRE        = regexp.MustCompile(`^(\d+)\s+(([a-z][a-z0-9_]*)\(.*) <unfinished \.\.\.>$`)
	resumedRE           = regexp.MustCompile(`^(\d+)\s+<\.\.\. ([a-z][a-z0-9_]*) resumed>(.*)$`)
	detachedRE          = regexp.MustCompile(`^(\d+)\s+(?:\?\?\?\((?: <(?:detached|unfinished) \.\.\.>|\)\s+= \?)|<\.\.\. \?\?\? resumed>\)\s+= \?)$`)
)

type pendingCall struct {
	name, body, raw string
	line            int
}

type trace struct {
	tid, active              string
	closed, killed           bool
	fileSyncs, dirSyncs, txs int
	files                    *files
	pending                  map[string]pendingCall
	rows                     []byte
}

func summarize(dir string, in io.Reader, out io.Writer) error {
	scanner, line := bufio.NewScanner(in), 0
	t := trace{files: &files{dir: dir, live: map[string]*object{}, stats: map[string]*fileStats{}}, pending: map[string]pendingCall{}}
	for scanner.Scan() {
		line++
		if err := t.consume(line, scanner.Text()); err != nil {
			return fmt.Errorf("line %d: %s %s: %s", line, unknownPrefix, err.Error(), scanner.Text())
		}
	}
	if err := scanner.Err(); err != nil {
		return fmt.Errorf("line %d: %w", line+1, err)
	}
	if len(t.pending) > 0 {
		first := slices.MinFunc(slices.Collect(maps.Values(t.pending)), func(a, b pendingCall) int { return a.line - b.line })
		return fmt.Errorf("line %d: %s %s: %s", first.line, unknownPrefix, reasonUnexpected, first.raw)
	}
	if t.tid == "" {
		return fmt.Errorf("%s %s", unknownPrefix, reasonMissing)
	}
	if t.active != "" {
		t.finish("")
	}
	peakText := strconv.FormatInt(t.files.peakBytes, 10)
	if slices.ContainsFunc(slices.Collect(maps.Values(t.files.stats)), func(st *fileStats) bool { return st.unknown }) {
		peakText = "unknown"
	}
	buf := fmt.Appendf(nil, "event_transactions=%d peak_bytes=%s peak_descriptors=%d\n", t.txs, peakText, t.files.peakFDs)
	_, err := out.Write(append(t.files.appendRows(buf), t.rows...))
	return err
}

func (t *trace) finish(edge string) {
	tx, suffix := 0, ""
	if edge == edgeCommit {
		tx, t.txs = 1, t.txs+1
	} else if edge == "" {
		suffix = " interrupted"
	}
	t.rows = fmt.Appendf(t.rows, "op=%s event_transactions=%d file_syncs=%d dir_syncs=%d%s\n", t.active, tx, t.fileSyncs, t.dirSyncs, suffix)
	t.closed, t.active = edge != "" && t.active == "close", ""
}

func (t *trace) consume(line int, text string) error {
	// After SIGKILL, strace can report sibling threads as detached while the last operation is still open.
	if m := detachedRE.FindStringSubmatch(text); m != nil && (t.closed || (t.active != "" && m[1] != t.tid)) {
		t.killed = !t.closed
		return nil
	}
	if t.killed {
		return errors.New(reasonUnexpected)
	}
	if m := unfinishedRE.FindStringSubmatch(text); m != nil {
		if _, exists := t.pending[m[1]]; exists {
			return errors.New(reasonUnexpected)
		}
		t.pending[m[1]] = pendingCall{name: m[3], body: m[2], raw: text, line: line}
		return nil
	}
	if m := resumedRE.FindStringSubmatch(text); m != nil {
		p, ok := t.pending[m[1]]
		if !ok || p.name != m[2] {
			return errors.New(reasonUnexpected)
		}
		delete(t.pending, m[1])
		text = m[1] + " " + p.body + m[3]
	}
	if m := accessRE.FindStringSubmatch(text); m != nil {
		if !strings.Contains(m[2], markerRoot) {
			return nil
		}
		mm := markerPathRE.FindStringSubmatch(m[2])
		if mm == nil || m[3] != "F_OK" || m[4] != "-1 ENOTDIR" {
			return errors.New(reasonMarker)
		}
		op, edge := mm[1], mm[2]
		if edge == edgeBegin && t.tid == "" {
			t.tid = m[1]
		}
		if m[1] != t.tid {
			return errors.New(reasonOwner)
		}
		if (edge == edgeBegin && t.active != "") || (edge != edgeBegin && op != t.active) {
			return errors.New(reasonMarker)
		}
		if edge == edgeBegin {
			t.active, t.fileSyncs, t.dirSyncs, t.closed = op, 0, 0, false
		} else {
			t.finish(edge)
		}
		return nil
	}
	if m := writeRE.FindStringSubmatch(text); m != nil {
		if (m[2] != "" && t.files.live[m[2]] == nil) || (m[1] != "" && t.files.live["1"] == nil && !t.files.inside(filepath.Clean(stripDeleted(m[1])))) {
			return nil
		}
		return errors.New(reasonUnexpected)
	}
	// The Go runtime tolerates these failed startup reads.
	if m := failedRuntimeOpenRE.FindStringSubmatch(text); m != nil && t.tid == "" && isRuntimePath(m[1]) {
		return nil
	}
	if m := openRE.FindStringSubmatch(text); m != nil {
		tid, dirFD, dirPath, argPath, flags, mode, fd, retPath := m[1], m[2], stripDeleted(m[3]), m[4], m[5], m[6], m[7], stripDeleted(m[8])
		if t.files.live[fd] == nil && isRuntimePath(argPath) && isRuntimePath(retPath) {
			return nil
		}
		if err := t.requireOwner(tid); err != nil {
			return err
		}
		if !strings.HasPrefix(argPath, "/") && dirFD != "" {
			if _, err := t.files.lookup(dirFD, dirPath); err != nil {
				return err
			}
			argPath = dirPath + "/" + argPath
		}
		if !cleanTrackedPath(argPath) || argPath != retPath {
			return errors.New(reasonTarget)
		}
		return t.files.open(fd, retPath, flags, mode)
	}
	if m := fdCallRE.FindStringSubmatch(text); m != nil {
		tid, call, fd, path := m[1], m[2]+m[5]+m[9], m[3]+m[6]+m[10], stripDeleted(m[4]+m[7]+m[11])
		if call == "close" && t.files.live[fd] == nil && isRuntimePath(path) {
			return nil
		}
		if err := t.requireOwner(tid); err != nil {
			return err
		}
		obj, err := t.files.lookup(fd, path)
		if err != nil {
			return err
		}
		switch call {
		case "close":
			delete(t.files.live, fd)
		case "fsync", "fdatasync":
			if obj.path == t.files.dir {
				t.dirSyncs++
			} else {
				t.fileSyncs++
			}
			t.rows = fmt.Appendf(t.rows, "sync op=%s call=%s target=%s\n", t.active, call, obj.path)
		case "ftruncate":
			size, err := strconv.ParseInt(m[8], 10, 64)
			if err != nil {
				return errors.New(reasonNumber)
			}
			return t.files.resize(obj, size)
		case "pwrite64":
			req, e0 := strconv.ParseInt(m[12], 10, 64)
			off, e1 := strconv.ParseInt(m[13], 10, 64)
			ret, e2 := strconv.ParseInt(m[14], 10, 64)
			if e0 != nil || e1 != nil || e2 != nil || ret > req || off+ret < off {
				return errors.New(reasonNumber)
			}
			if ret > 0 && off+ret > obj.size {
				return t.files.resize(obj, off+ret)
			}
		}
		return nil
	}
	if m := pathCallRE.FindStringSubmatch(text); m != nil {
		if err := t.requireOwner(m[1]); err != nil {
			return err
		}
		if m[2] == t.files.dir && !t.files.fresh {
			t.files.fresh = true
			return nil
		}
		if path := m[3] + m[4]; m[2] == "" && cleanTrackedPath(path) {
			return t.files.unlink(path)
		}
		return errors.New(reasonTarget)
	}
	return errors.New(reasonUnexpected)
}

func (t *trace) requireOwner(tid string) error {
	if t.active == "" {
		return errors.New(reasonOutsideOp)
	}
	if tid != t.tid {
		return errors.New(reasonOwner)
	}
	return nil
}

func cleanTrackedPath(p string) bool { return directorySyntax.MatchString(p) && filepath.Clean(p) == p }
func stripDeleted(p string) string   { return strings.TrimSuffix(p, " (deleted)") }

func isRuntimePath(p string) bool {
	return p == "/dev/urandom" || p == "/dev/urandom<char 1:9>" ||
		((strings.HasPrefix(p, "/proc/") || strings.HasPrefix(p, "/sys/")) && filepath.Clean(p) == p)
}
