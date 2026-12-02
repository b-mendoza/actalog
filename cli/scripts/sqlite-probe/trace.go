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
	// With 12-digit operands, even 2 * 10^12 bytes per line fit in an int64 sum at this limit.
	maxTraceLines = 200000
	// The limit bounds the read work for one input. A capture of the threshold workload has less than 3 MiB.
	maxTraceBytes = 67108864
)

const (
	fdNumber     = `0|[1-9][0-9]{0,8}`
	pathChar     = `[A-Za-z0-9_./-]`
	absolutePath = `/` + pathChar + `*`
	annotation   = `<(?P<at>` + absolutePath + `)>`
	fdOperand    = `(?P<fd>` + fdNumber + `)` + annotation + `(?P<deleted>\(deleted\))?`
	dirOperand   = `(?:AT_FDCWD|(?P<fd>` + fdNumber + `))` + annotation
	pathname     = `"(?P<arg>` + pathChar + `+)"`
	modeOperand  = `0[0-7]{3}`
	openFlag     = `O_(?:RDONLY|WRONLY|RDWR|CREAT|EXCL|CLOEXEC|NOFOLLOW|DIRECTORY|LARGEFILE|TRUNC)`
	flagOperand  = `(?P<flags>` + openFlag + `(?:\|` + openFlag + `)*)`
	countOperand = `[0-9]{1,12}`
	writeArgs    = fdOperand + `, ""\.\.\., (?P<size>[1-9][0-9]{0,11})`
	written      = `(?P<ret>` + countOperand + `)`
)

var (
	linePattern = regexp.MustCompile(`^([1-9]\d*) +([a-z0-9_]+)(\(.*)$`)
	forms       = []struct {
		name    string
		pattern *regexp.Regexp
	}{
		{"openat", form(dirOperand+`, `+pathname+`, `+flagOperand+`(?:, (?P<mode>`+modeOperand+`))?`, `(?P<rfd>`+fdNumber+`)<(?P<rat>`+absolutePath+`)>`)},
		{"close", form(fdOperand, "0")},
		{"fsync", form(fdOperand, "0")},
		{"fdatasync", form(fdOperand, "0")},
		{"ftruncate", form(fdOperand+`, (?P<size>`+countOperand+`)`, "0")},
		{"pwrite64", form(writeArgs+`, (?P<offset>`+countOperand+`)`, written)},
		{"write", form(writeArgs, written)},
		{"unlinkat", form(dirOperand+`, `+pathname+`, 0`, "0")},
		{"mkdirat", form(dirOperand+`, `+pathname+`, `+modeOperand, "0")},
		{markerCall, form(`AT_FDCWD`+annotation+`, `+pathname+`, F_OK`, "0")},
	}
	otherCalls = strings.Fields("sync_file_range msync syncfs sync fallocate renameat renameat2 linkat writev pwritev fchmod fchmodat fchown fchownat")
	traceCalls = traceCallNames()
	pathGroups = []string{"at", "rat", "arg"}
)

func form(args string, result string) *regexp.Regexp {
	return regexp.MustCompile(`^\((?:` + args + `)\) = (?:` + result + `|-1 (?P<errno>E[A-Z0-9]+) \([^()]+\))$`)
}

func traceCallNames() []string {
	names := make([]string, 0, len(forms)+len(otherCalls))
	for _, f := range forms {
		names = append(names, f.name)
	}
	return append(names, otherCalls...)
}

type call struct {
	line                                        int
	thread, name, fd, at, path, rfd, rat, errno string
	flags                                       []string
	deleted, hasMode                            bool
	size, offset, ret                           int64
}

type fields struct {
	pattern *regexp.Regexp
	values  []string
}

func (f fields) text(name string) string {
	if i := f.pattern.SubexpIndex(name); i >= 0 {
		return f.values[i]
	}
	return ""
}

func (f fields) number(name string) int64 {
	// Each captured number fits in int64. An absent group has value zero.
	n, err := strconv.ParseInt(f.text(name), 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func (f fields) checkPaths() error {
	for _, name := range pathGroups {
		p := f.text(name)
		if p == "" {
			continue
		}
		first, _, _ := strings.Cut(p, "/")
		if filepath.Clean(p) != p || first == ".." {
			return fmt.Errorf("path is not clean: %s", p)
		}
	}
	return nil
}

func (f fields) path(name string) string {
	arg := f.text("arg")
	if name == markerCall || filepath.IsAbs(arg) {
		return arg
	}
	return filepath.Join(f.text("at"), arg)
}

func decode(line int, text string) (call, error) {
	m := linePattern.FindStringSubmatch(text)
	if m == nil {
		return call{}, errors.New("not a call line")
	}
	for _, form := range forms {
		if form.name != m[2] {
			continue
		}
		values := form.pattern.FindStringSubmatch(m[3])
		if values == nil {
			return call{}, fmt.Errorf("unsupported form of %s", form.name)
		}
		f := fields{form.pattern, values}
		if err := f.checkPaths(); err != nil {
			return call{}, err
		}
		return call{
			line: line, thread: m[1], name: form.name, fd: f.text("fd"), at: f.text("at"), path: f.path(form.name),
			flags: strings.Split(f.text("flags"), "|"), deleted: f.text("deleted") != "", hasMode: f.text("mode") != "",
			rfd: f.text("rfd"), rat: f.text("rat"), errno: f.text("errno"), size: f.number("size"), offset: f.number("offset"), ret: f.number("ret"),
		}, nil
	}
	return call{}, fmt.Errorf("call outside the model: %s", m[2])
}

type file struct {
	path, name                                      string
	linked                                          bool
	open, creates, removes, truncates, unlinkedOpen int
	size, peak                                      int64
	peakLine                                        int
}
type writeCount struct {
	calls int
	bytes int64
}
type operation struct {
	name                                     string
	first, last, fileSyncs, dirSyncs, failed int
	syncs, changes                           []string
	writes                                   map[string]writeCount
}
type peak struct {
	value int64
	line  int
	op    string
}
type replay struct {
	lines, pairs, oneSync      int
	thread, dir, last, firstDB string
	active                     *operation
	ops                        []*operation
	files                      map[string]*file
	fds                        map[string]*file
	failed                     []string
	bytes, inputBytes          int64
	bytePeak, fdPeak           peak
}

func summarize(args []string, in io.Reader, out io.Writer, diag io.Writer) int {
	if len(args) != 0 {
		return diagnose(diag, 2, errors.New("usage: probe summarize < <strace output>"))
	}
	r := replay{files: make(map[string]*file), fds: make(map[string]*file), firstDB: "none", bytePeak: peak{op: "none"}, fdPeak: peak{op: "none"}}
	scanner := bufio.NewScanner(in)
	scanner.Split(r.scanLine)
	for scanner.Scan() {
		r.lines++
		if err := r.consume(scanner.Text()); err != nil {
			return diagnose(diag, 1, fmt.Errorf("line %d: %w", r.lines, err))
		}
	}
	if err := scanner.Err(); err != nil {
		return diagnose(diag, 1, fmt.Errorf("line %d: %w", r.lines+1, err))
	}
	if r.last != opClose {
		return diagnose(diag, 1, fmt.Errorf("line %d: trace ends before %s", r.lines+1, opClose+"/"+edgeEnd))
	}
	if _, err := out.Write(r.summary()); err != nil {
		return diagnose(diag, 1, err)
	}
	return 0
}

// scanLine stops the scanner at the first line that ends after the byte limit. The count includes each line end.
func (r *replay) scanLine(data []byte, atEOF bool) (advance int, token []byte, err error) {
	advance, token, err = bufio.ScanLines(data, atEOF)
	r.inputBytes += int64(advance)
	if r.inputBytes > maxTraceBytes {
		return 0, nil, errors.New("trace byte limit exceeded")
	}
	return advance, token, err
}

func (r *replay) consume(text string) error {
	if r.lines > maxTraceLines {
		return errors.New("trace line limit exceeded")
	}
	c, err := decode(r.lines, text)
	if err != nil {
		return err
	}
	if c.name == markerCall {
		return r.marker(&c)
	}
	return r.apply(&c)
}

func (r *replay) marker(c *call) error {
	name, edge, ok := parseMarker(c.path)
	if !ok || c.errno != "ENOTDIR" {
		return errors.New("not a marker")
	}
	if r.thread == "" {
		r.thread = c.thread
	}
	if r.thread != c.thread {
		return errors.New("marker on another thread")
	}
	switch edge {
	case edgeBegin:
		return r.begin(name, c.line)
	case edgeEnd:
		return r.end(name, c.line)
	default:
		return errors.New("unknown marker edge")
	}
}

func (r *replay) begin(name string, line int) error {
	if r.active != nil || !r.next(name) {
		return fmt.Errorf("unexpected begin: %s", name)
	}
	r.active = &operation{name: name, first: line, writes: make(map[string]writeCount)}
	r.ops = append(r.ops, r.active)
	return nil
}

func (r *replay) next(name string) bool {
	switch r.last {
	case "":
		return name == opSetup
	case opSetup:
		return name == commitName(1)
	case opVerify:
		return name == opClose
	case opClose:
		return false
	default:
		return name == opVerify || name == commitName(r.pairs+1)
	}
}

func (r *replay) end(name string, line int) error {
	op := r.active
	if op == nil || op.name != name {
		return fmt.Errorf("unexpected end: %s", name)
	}
	if r.files[databaseName] == nil {
		return fmt.Errorf("setup did not create %s in the measured directory", databaseName)
	}
	if strings.HasPrefix(name, commitPrefix) {
		r.pairs++
		if len(op.syncs) == 1 && op.failed == 0 {
			r.oneSync++
		}
	}
	op.last = line
	r.last = name
	r.active = nil
	return nil
}

func (r *replay) scope(path string) bool {
	return r.dir != "" && (path == r.dir || strings.HasPrefix(path, r.dir+"/"))
}

func (r *replay) agreement(c *call) error {
	if c.fd == "" {
		return nil
	}
	f := r.fds[c.fd]
	if f == nil {
		if r.scope(c.at) {
			return fmt.Errorf("descriptor %s has no open in trace", c.fd)
		}
		return nil
	}
	if f.path != c.at {
		return fmt.Errorf("descriptor %s names %s, not %s", c.fd, c.at, f.path)
	}
	if c.deleted == f.linked {
		return fmt.Errorf("descriptor %s (deleted) marker disagrees with link state", c.fd)
	}
	return nil
}

func (r *replay) openResult(c *call) error {
	if c.rfd == "" {
		return nil
	}
	if r.fds[c.rfd] != nil {
		return fmt.Errorf("descriptor %s opened twice", c.rfd)
	}
	if (r.scope(c.path) || r.scope(c.rat)) && c.path != c.rat {
		return fmt.Errorf("open returned %s for %s", c.rat, c.path)
	}
	return nil
}

func (r *replay) setupDirectory(c *call) bool {
	// setup/begin sets the thread. setup/end requires a database in the selected directory.
	return r.dir == "" && c.name == "mkdirat" && c.errno == "" && c.thread == r.thread
}

func (r *replay) apply(c *call) error {
	if err := r.agreement(c); err != nil {
		return err
	}
	if r.setupDirectory(c) {
		r.dir = c.path
		return r.create(&file{path: r.dir, name: "."})
	}
	if err := r.openResult(c); err != nil {
		return err
	}
	if !r.scope(c.path) {
		return c.outsideDirectory()
	}
	if c.thread != r.thread || r.active == nil {
		return errors.New("call outside a workload marker pair")
	}
	return r.applyResult(c)
}

func (c *call) outsideDirectory() error {
	switch {
	case c.errno != "", c.name == "write", c.name == "close":
		return nil
	case c.name == "openat":
		for _, flag := range c.flags {
			switch flag {
			case "O_CREAT", "O_WRONLY", "O_RDWR", "O_TRUNC":
				return fmt.Errorf("openat with %s outside measured directory: %s", flag, c.path)
			}
		}
		return nil
	default:
		return fmt.Errorf("%s outside measured directory: %s", c.name, c.path)
	}
}

func (r *replay) name(path string) string {
	if path == r.dir {
		return "."
	}
	return strings.TrimPrefix(path, r.dir+"/")
}

func (r *replay) applyResult(c *call) error {
	if c.errno != "" {
		r.active.failed++
		r.failed = append(r.failed, fmt.Sprintf("failed line=%d op=%s call=%s file=%s errno=%s", c.line, r.active.name, c.name, r.name(c.path), c.errno))
		// Linux releases a valid descriptor before reporting a late close error.
		if c.name != "close" {
			return nil
		}
	}
	f := r.files[r.name(c.path)]
	switch c.name {
	case "openat":
		return r.open(c, f)
	case "close":
		r.close(c, f)
	case "fsync", "fdatasync":
		r.sync(c, f)
	default:
		return r.modify(c, f)
	}
	return nil
}

func (r *replay) modify(c *call, f *file) error {
	if c.path == r.dir {
		return fmt.Errorf("%s on directory", c.name)
	}
	switch c.name {
	case "unlinkat":
		return r.unlink(f)
	case "pwrite64":
		return r.write(c, f)
	case "ftruncate":
		r.truncate(f, c.size)
	default:
		return fmt.Errorf("%s in measured directory", c.name)
	}
	return nil
}

func (r *replay) create(f *file) error {
	// The reader accepts only a path that probe run -dir accepts.
	if !directorySyntax.MatchString(f.path) {
		return fmt.Errorf("invalid path: %s", f.path)
	}
	if f.open != 0 {
		return errors.New("file created again while removed file is open")
	}
	r.files[f.name] = f
	f.linked = true
	f.creates++
	r.active.changes = append(r.active.changes, "create("+f.name+")")
	return nil
}

func (c *call) checkOpenFlags(linked bool) error {
	create := slices.Contains(c.flags, "O_CREAT")
	switch {
	case create && !c.hasMode:
		return errors.New("O_CREAT without mode")
	case !linked && !create:
		return errors.New("open of a file the trace did not create")
	case linked && create && slices.Contains(c.flags, "O_EXCL"):
		return errors.New("O_CREAT with O_EXCL on a file that exists")
	}
	return nil
}

func (r *replay) open(c *call, f *file) error {
	if f == nil {
		f = &file{path: c.path, name: r.name(c.path)}
	}
	if err := c.checkOpenFlags(f.linked); err != nil {
		return err
	}
	if !f.linked {
		if err := r.create(f); err != nil {
			return err
		}
	}
	if slices.Contains(c.flags, "O_TRUNC") {
		r.truncate(f, 0)
	}
	f.open++
	r.fds[c.rfd] = f
	r.fdPeak.observe(int64(len(r.fds)), c.line, r.active.name)
	return nil
}

func (r *replay) close(c *call, f *file) {
	delete(r.fds, c.fd)
	f.open--
	r.drop(f)
}

func (r *replay) unlink(f *file) error {
	if f == nil || !f.linked {
		return errors.New("unlink of a file the trace did not create")
	}
	f.linked = false
	f.removes++
	r.active.changes = append(r.active.changes, "unlink("+f.name+")")
	if f.open != 0 {
		f.unlinkedOpen++
	}
	r.drop(f)
	return nil
}

func (r *replay) drop(f *file) {
	if !f.linked && f.open == 0 {
		r.resize(f, 0)
	}
}

func (r *replay) sync(c *call, f *file) {
	op := r.active
	op.syncs = append(op.syncs, c.name+"("+f.name+")")
	if f.path == r.dir {
		op.dirSyncs++
	} else {
		op.fileSyncs++
	}
	if f.name == databaseName && strings.HasPrefix(op.name, commitPrefix) && r.firstDB == "none" {
		r.firstDB = strings.TrimPrefix(op.name, commitPrefix)
	}
}

func (r *replay) write(c *call, f *file) error {
	if c.ret != c.size {
		return errors.New("write result differs from length")
	}
	w := r.active.writes[f.name]
	w.calls++
	w.bytes += c.size
	r.active.writes[f.name] = w
	r.resize(f, max(f.size, c.offset+c.size))
	return nil
}

func (r *replay) truncate(f *file, size int64) {
	f.truncates++
	r.active.changes = append(r.active.changes, "truncate("+f.name+")")
	r.resize(f, size)
}

func (r *replay) resize(f *file, size int64) {
	r.bytes += size - f.size
	f.size = size
	if size > f.peak {
		f.peak = size
		f.peakLine = r.lines
	}
	r.bytePeak.observe(r.bytes, r.lines, r.active.name)
}

func (p *peak) observe(value int64, line int, op string) {
	if value > p.value {
		*p = peak{value, line, op}
	}
}

func list(parts []string) string {
	if len(parts) == 0 {
		return "none"
	}
	return strings.Join(parts, ",")
}

func (op *operation) record() string {
	var writes []string
	for _, name := range slices.Sorted(maps.Keys(op.writes)) {
		w := op.writes[name]
		writes = append(writes, fmt.Sprintf("%s:%d:%d", name, w.calls, w.bytes))
	}
	return fmt.Sprintf("op=%s lines=%d-%d file_syncs=%d dir_syncs=%d failed=%d syncs=%s writes=%s files=%s\n", op.name, op.first, op.last, op.fileSyncs, op.dirSyncs, op.failed, list(op.syncs), list(writes), list(op.changes))
}

func (f *file) record() string {
	end := "removed"
	if f.linked {
		end = "present"
	}
	return fmt.Sprintf("file=%s creates=%d removes=%d truncates=%d unlinked_open=%d peak_bytes=%d peak_line=%d end=%s\n", f.name, f.creates, f.removes, f.truncates, f.unlinkedOpen, f.peak, f.peakLine, end)
}

func (r *replay) summary() []byte {
	b := fmt.Appendf(nil, "trace.lines=%d\ntrace.thread=%s\ntrace.dir=%s\nmarkers.commit_pairs=%d\ncommits.one_sync=%d\ncommits.first_database_sync=%s\n", r.lines, r.thread, r.dir, r.pairs, r.oneSync, r.firstDB)
	for _, op := range r.ops {
		b = append(b, op.record()...)
	}
	for _, name := range slices.Sorted(maps.Keys(r.files)) {
		b = append(b, r.files[name].record()...)
	}
	b = fmt.Appendf(b, "peak.bytes=%d line=%d op=%s\npeak.descriptors=%d line=%d op=%s\n", r.bytePeak.value, r.bytePeak.line, r.bytePeak.op, r.fdPeak.value, r.fdPeak.line, r.fdPeak.op)
	for _, line := range r.failed {
		b = append(b, line...)
		b = append(b, '\n')
	}
	return b
}
