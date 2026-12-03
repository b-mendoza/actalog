// strace -f -tt -T -yy -s 0 --quiet=attach,personality,exit --signal=none -e trace="$("$probe" trace-calls)" -o "$trace" "$probe" run "$@"
package main

import (
	"bufio"
	"cmp"
	"errors"
	"fmt"
	"io"
	"maps"
	"math"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// The header is a thread ID and -tt timestamp. Capture the errno without its
// explanation, and the -yy descriptor without the trailing -T duration.
const (
	traceHeader   = `^(\d+)\s+\d\d:\d\d:\d\d\.\d+\s+`
	syscallBody   = `([a-z][a-z0-9_]*)\((.*)\)\s+=\s+`
	syscallResult = `(-1 [A-Z][A-Z0-9_]*|\d+<[^\n]*?>+(?:\(deleted\))?|\S+)(?: \(.*\))?(?: <[0-9.]+>)?`
	partialCall   = `(.*<unfinished \.{3}>|<\.{3} .* resumed>.*|\?\?\?\( <detached \.{3}>)`
	quotedArg     = `"(?:\\.|[^"\\])*"`
	fdPath        = `(?:\d+|AT_FDCWD)<(/[^<>]+)[<>]`
)

var (
	traceCalls = strings.Split("openat,close,fsync,fdatasync,ftruncate,pwrite64,write,unlinkat,mkdirat,faccessat,msync,sync_file_range,syncfs,sync,fallocate,renameat,renameat2,linkat,writev,pwritev,pwritev2,fchmod,fchmodat,fchown,fchownat,?access,?open,?creat,?truncate,?unlink,?mkdir,?rename,?link", ",")
	lineRE     = regexp.MustCompile(traceHeader + "(?:" + syscallBody + syscallResult + "|" + partialCall + ")$")
	// Only pathname calls interpret quoted operands. Otherwise skip strings, including fd-like text within them.
	pathCall   = regexp.MustCompile(`^(?:access|faccessat|open|openat|creat|mkdir|mkdirat|unlink|unlinkat|truncate|rename|renameat|renameat2|link|linkat|fchmodat|fchownat)$`)
	pathRE     = regexp.MustCompile(`(?:(?:\d+|AT_FDCWD)<([^<>]+)>, )?(` + quotedArg + `)|` + fdPath)
	numberRE   = regexp.MustCompile(`^\d+`)
	sizingCall = regexp.MustCompile(`^(?:writev?|pwrite.*|f?truncate|fallocate)$`)
	markerRE   = regexp.MustCompile(`^(?:` + markerCall + `|access) ` + markerRoot + `/`)
	writeOpen  = regexp.MustCompile(`O_WRONLY|O_RDWR`)
	optionRE   = regexp.MustCompile(`O_CREAT|O_TMPFILE|\b0[0-7]+\b`)
)

type call struct{ name, args, result, path, target, fd string }

// With -s 0, write buffers are empty quotes. Pathname arguments are still visible.
func operand(base string, quoted string) string {
	p := strings.Trim(quoted, `"`)
	if filepath.IsAbs(p) {
		return p
	}
	return filepath.Join(base, p)
}

func paths(name string, text string) []string {
	var found []string
	for _, m := range pathRE.FindAllStringSubmatch(text, -1) {
		// An fd annotation can precede a quoted buffer as well as a pathname.
		p := cmp.Or(m[3], m[1])
		if m[2] != "" && pathCall.MatchString(name) {
			p = operand(m[1], m[2])
		}
		if p != "" {
			found = append(found, strings.TrimSuffix(p, " (deleted)"))
		}
	}
	return found
}

type tally map[string]int64

type inode struct {
	size int64
	kind string
}
type operation struct {
	Name  string
	Count int
	Calls tally
}
type summary struct {
	Store       string
	Interrupted string
	CommitPairs int
	PeakFDs     int
	Operations  []operation
	Files       map[string]tally
	PeakBytes   map[string]int64 // The empty key is the total. Unknown peaks have no numeric value.
	Unknown     map[string]string
	Failures    []string
	closed      bool
	tid         string
	line        int
	live        map[string]*inode // Both a pathname and an fd can refer to one inode.
	splits      map[string]int
}

func (s *summary) inside(path string) bool {
	return path != "" && strings.HasPrefix(path+"/", strings.TrimSuffix(s.Store, "/")+"/")
}

func (s *summary) store(path string) bool {
	return s.inside(path) || s.Files[path]["o_creat"]+s.Files[path]["o_tmpfile"] > 0
}

func (s *summary) unknown(reason string, paths ...string) {
	s.Unknown[""] = cmp.Or(s.Unknown[""], reason)
	for _, p := range paths {
		if p != "" && s.Files[p] == nil {
			s.Files[p] = tally{}
		}
		s.Unknown[p] = cmp.Or(s.Unknown[p], reason)
	}
}

func (s *summary) observe() {
	seen := map[*inode]bool{}
	var total int64
	fds := 0
	for alias, n := range s.live {
		if !filepath.IsAbs(alias) {
			fds++
		}
		if seen[n] {
			continue
		}
		seen[n] = true
		if n.size > math.MaxInt64-total {
			s.unknown("size overflow")
			continue
		}
		total += n.size
	}
	s.PeakFDs = max(s.PeakFDs, fds)
	s.PeakBytes[""] = max(s.PeakBytes[""], total)
}

func (s *summary) object(c call, alias string, flags string) *inode {
	n := cmp.Or(s.live[alias], &inode{kind: "unknown"})
	switch {
	case strings.Contains(flags, "O_TMPFILE"):
		n.kind = "file"
	case strings.Contains(flags, "O_DIRECTORY"), flags != "" && c.path == s.Store:
		n.kind = "dir"
	case strings.Contains(flags, "O_CREAT") && (strings.Contains(flags, "O_EXCL") || s.fresh(c.path)):
		n.kind = "file"
	case s.live[alias] == nil:
		s.unknown("preexisting "+c.path, c.path)
	}
	return n
}

func (s *summary) fresh(path string) bool { return s.Files[s.Store]["mkdir"] != 0 && s.inside(path) }

func (s *summary) open(c call, f tally) {
	flags := c.args[strings.LastIndex(c.args, `"`)+1:]
	if c.name == "creat" {
		flags += " O_CREAT O_TRUNC O_WRONLY"
	}
	f["opens"]++
	for _, flag := range optionRE.FindAllString(flags, -1) {
		f[strings.ToLower(flag)]++
	}
	n := s.object(c, c.path, flags)
	if writeOpen.MatchString(flags) {
		n.kind = "file"
	}
	if !strings.Contains(flags, "O_TMPFILE") {
		s.live[c.path] = n
	}
	if strings.Contains(flags, "O_TRUNC") {
		n.size = 0
	}
	s.live[numberRE.FindString(c.result)] = n
}

func (s *summary) resize(c call, n *inode) {
	offset, err := strconv.ParseInt(c.args[strings.LastIndex(c.args, " ")+1:], 10, 64)
	written, we := strconv.ParseInt(c.result, 10, 64)
	switch {
	case err != nil || we != nil || offset < 0 || offset > math.MaxInt64-written:
		s.unknown(c.name, c.path)
	case c.name != "pwrite64":
		n.size = offset
	case written > 0:
		n.size = max(n.size, offset+written)
	}
	s.PeakBytes[c.path] = max(s.PeakBytes[c.path], n.size)
}

func (s *summary) account(c call, counts tally) {
	if s.Files[c.path] == nil {
		s.Files[c.path] = tally{}
		s.PeakBytes[c.path] = 0
	}
	f := s.Files[c.path]
	switch c.name {
	case "open", "openat", "creat":
		s.open(c, f)
	case "mkdir", "mkdirat":
		s.live[c.path] = &inode{kind: "dir"}
		f["mkdir"]++
	case "unlink", "unlinkat":
		s.object(c, c.path, "")
		delete(s.live, c.path)
		f["unlinks"]++
	case "fsync", "fdatasync":
		counts[s.object(c, cmp.Or(c.fd, c.path), "").kind+"_syncs"]++
	case "pwrite64", "ftruncate", "truncate":
		s.resize(c, s.object(c, cmp.Or(c.fd, c.path), ""))
	case "write", "writev", "pwritev", "pwritev2", "fallocate", "rename", "renameat", "renameat2", "link", "linkat":
		s.unknown(c.name, c.path, c.target)
	}
	s.observe()
}

func (s *summary) reportWrite(c call) bool {
	return c.name == "write" && (c.fd == "1" || c.fd == "2") && strings.HasPrefix(c.args, c.fd+"<") && !s.inside(c.path)
}

func (s *summary) apply(c call) error {
	counts := s.Operations[len(s.Operations)-1].Calls
	paths := cmp.Or(c.path, "-")
	if c.target != "" {
		paths += "->" + c.target
	}
	key := c.name + "(" + paths + ")"
	if c.name == "close" && c.result != "-1 EBADF" {
		delete(s.live, c.fd)
	}
	if strings.HasPrefix(c.result, "-1 ") {
		counts[key+" failed="+c.result[3:]]++
		s.Failures = append(s.Failures, fmt.Sprintf("line=%d op=%s %s %s", s.line, s.Interrupted, key, c.result[3:]))
		return nil
	}
	counts[key]++
	return s.success(c, counts)
}

func (s *summary) success(c call, counts tally) error {
	switch {
	case strings.Contains(c.args+c.result, "<char "), s.reportWrite(c):
	case filepath.IsAbs(c.path), c.name == "fsync", c.name == "fdatasync":
		s.account(c, counts)
	case sizingCall.MatchString(c.name):
		s.unknown("unresolved " + c.name + " path")
	case pathCall.MatchString(c.name):
		return fmt.Errorf("unresolved %s path", c.name)
	}
	return nil
}

func (s *summary) end(op string) {
	s.Interrupted = ""
	s.closed = op == opClose || op == "after-close"
	if strings.HasPrefix(op, commitPrefix) {
		s.CommitPairs++
		i := len(s.Operations) - 1
		if i > 0 && strings.HasPrefix(s.Operations[i-1].Name, commitPrefix) && maps.Equal(s.Operations[i].Calls, s.Operations[i-1].Calls) {
			s.Operations[i-1].Count++
			s.Operations = s.Operations[:i]
		}
	}
}

func (s *summary) marker(c call, tid string) error {
	op, edge, _ := parseMarker(c.path)
	s.tid = cmp.Or(s.tid, tid)
	switch {
	case s.splits[tid] != 0:
		return fmt.Errorf("line %d: split syscall on workload thread", s.splits[tid])
	case tid != s.tid, c.result != "-1 ENOTDIR", op == "":
		return errors.New("invalid workload marker")
	case edge == edgeBegin && s.Interrupted == "":
		s.closed = false
		s.Interrupted = op
		s.Operations = append(s.Operations, operation{op, 1, tally{}})
	case edge == edgeEnd && op == s.Interrupted:
		s.end(op)
	default:
		return fmt.Errorf("unexpected marker %s/%s", op, edge)
	}
	return nil
}

func (s *summary) split(tid string, body string) error {
	if body == "???( <detached ...>" {
		if s.closed {
			return nil
		}
		return errors.New("detached before close")
	}
	s.splits[tid] = cmp.Or(s.splits[tid], s.line)
	name, _, _ := strings.Cut(strings.TrimPrefix(body, "<... "), "(")
	name, _, _ = strings.Cut(name, " resumed>")
	if tid == s.tid || slices.ContainsFunc(paths(name, body), s.store) {
		return errors.New("split syscall touching workload")
	}
	return nil
}

func (s *summary) consume(text string) error {
	m := lineRE.FindStringSubmatch(text)
	if m == nil {
		return errors.New("malformed syscall")
	}
	if m[5] != "" {
		return s.split(m[1], m[5])
	}
	operands := append(paths(m[2], m[3]), "", "")
	returned := append(paths("", m[4]), "")
	c := call{m[2], m[3], m[4], cmp.Or(returned[0], operands[0]), operands[1], numberRE.FindString(m[3])}
	switch {
	case markerRE.MatchString(c.name + " " + c.path):
		return s.marker(c, m[1])
	case m[1] == s.tid && s.Interrupted != "":
		return s.apply(c)
	case s.store(c.path) || slices.ContainsFunc(operands, s.store):
		return errors.New("store call outside a workload marker pair")
	}
	return nil
}

func (s *summary) report(in io.Reader, out io.Writer) error {
	scanner := bufio.NewScanner(in)
	for scanner.Scan() {
		s.line++
		if err := s.consume(scanner.Text()); err != nil {
			return fmt.Errorf("line %d: %w", s.line, err)
		}
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	if s.tid == "" {
		return errors.New("missing begin marker")
	}
	return s.write(out)
}

func (s *summary) peak(path string) string {
	if why := s.Unknown[path]; why != "" {
		return "unknown reason=" + why
	}
	return strconv.FormatInt(s.PeakBytes[path], 10)
}

func appendCalls(b []byte, counts tally) []byte {
	for _, k := range slices.Sorted(maps.Keys(counts)) {
		if strings.Contains(k, "(") {
			b = fmt.Appendf(b, " %s=%d", k, counts[k])
		}
	}
	return b
}

func (s *summary) write(out io.Writer) error {
	b := fmt.Appendf(nil, "markers.commit_pairs=%d\npeak.bytes=%s\npeak.descriptors=%d\n", s.CommitPairs, s.peak(""), s.PeakFDs)
	for i, op := range s.Operations {
		state := ""
		if i == len(s.Operations)-1 && op.Name == s.Interrupted {
			state = " interrupted"
		}
		b = fmt.Appendf(b, "op=%s%s count=%d file_syncs=%d dir_syncs=%d unknown_syncs=%d", op.Name, state, op.Count, op.Calls["file_syncs"], op.Calls["dir_syncs"], op.Calls["unknown_syncs"])
		b = appendCalls(b, op.Calls)
		b = append(b, '\n')
	}
	for _, f := range s.Failures {
		b = fmt.Appendf(b, "failed %s\n", f)
	}
	for _, p := range slices.Sorted(maps.Keys(s.Files)) {
		where := "outside"
		if s.inside(p) {
			where = "inside"
		}
		b = fmt.Appendf(b, "file=%s %s peak.bytes=%s flags_modes_counts=%v\n", p, where, s.peak(p), s.Files[p])
	}
	_, err := out.Write(b)
	return err
}

func summarize(args []string, in io.Reader, out io.Writer, diag io.Writer) int {
	if len(args) != 2 || args[0] != "-dir" || !filepath.IsAbs(args[1]) {
		return diagnose(diag, 2, errors.New(usage))
	}
	s := summary{Store: filepath.Clean(args[1]), Files: map[string]tally{}, PeakBytes: map[string]int64{"": 0}, Unknown: map[string]string{}, live: map[string]*inode{}, splits: map[string]int{}}
	if err := s.report(in, out); err != nil {
		return diagnose(diag, 1, err)
	}
	return 0
}
