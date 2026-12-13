package main

import (
	"errors"
	"fmt"
	"maps"
	"math"
	"slices"
	"strconv"
	"strings"
)

type object struct {
	path string
	size int64
}

type fileStats struct {
	opens, oCreat, unlinks int
	modes                  map[string]int
	peakBytes              int64
	unknown                bool
}

type files struct {
	dir       string
	fresh     bool
	live      map[string]*object // Linked absolute paths and open decimal fds.
	stats     map[string]*fileStats
	peakBytes int64
	peakFDs   int
}

func (f *files) inside(path string) bool { return path == f.dir || strings.HasPrefix(path, f.dir+"/") }

func (f *files) isDirectChild(path string) bool {
	name, ok := strings.CutPrefix(path, f.dir+"/")
	return ok && name != "" && !strings.Contains(name, "/")
}

func (f *files) stat(path string) *fileStats {
	if f.stats[path] == nil {
		f.stats[path] = &fileStats{modes: map[string]int{}}
	}
	return f.stats[path]
}

func (f *files) open(fd, path, flags, mode string) error {
	if f.live[fd] != nil {
		return errors.New(reasonDescriptor)
	}
	hasCreat, hasExcl := strings.Contains(flags, "O_CREAT"), strings.Contains(flags, "O_EXCL")
	if (hasCreat && mode == "") || (path == f.dir && hasCreat) {
		return errors.New(reasonUnexpected)
	}
	obj := f.live[path]
	if path != f.dir {
		inside := f.isDirectChild(path)
		if (!inside && f.inside(path)) || (!hasCreat && obj == nil && (f.fresh || !inside)) || (hasCreat && hasExcl && obj != nil) {
			return errors.New(reasonTarget)
		}
		st := f.stat(path)
		st.opens++
		if hasCreat {
			st.oCreat++
			st.modes[mode]++
		}
		if obj == nil && !((hasCreat && hasExcl) || (f.fresh && inside && hasCreat)) {
			st.unknown = true
		}
	}
	if obj == nil {
		obj = &object{path: path}
		f.live[path] = obj
	}
	f.live[fd] = obj
	return f.observe()
}

func (f *files) lookup(fd, path string) (*object, error) {
	if path != f.dir && !f.isDirectChild(path) && f.stats[path] == nil {
		return nil, errors.New(reasonTarget)
	}
	if obj := f.live[fd]; obj != nil && obj.path == path {
		return obj, nil
	}
	return nil, errors.New(reasonDescriptor)
}

func (f *files) unlink(path string) error {
	inside := f.isDirectChild(path)
	if path == f.dir || (f.live[path] == nil && (f.fresh || !inside)) {
		return errors.New(reasonTarget)
	}
	st := f.stat(path)
	if f.live[path] == nil {
		st.unknown = true
	}
	st.unlinks++
	delete(f.live, path)
	return nil
}

func (f *files) resize(obj *object, size int64) error {
	if obj.path == f.dir {
		return errors.New(reasonTarget)
	}
	obj.size = size
	f.stat(obj.path).peakBytes = max(f.stat(obj.path).peakBytes, size)
	return f.observe()
}

func (f *files) observe() error {
	seen, total, fds := make(map[*object]bool, len(f.live)), int64(0), 0
	for key, obj := range f.live {
		if !strings.HasPrefix(key, "/") {
			fds++
		}
		if !seen[obj] {
			if obj.size > math.MaxInt64-total {
				return errors.New(reasonNumber)
			}
			seen[obj] = true
			total += obj.size
		}
	}
	f.peakFDs, f.peakBytes = max(f.peakFDs, fds), max(f.peakBytes, total)
	return nil
}

func (f *files) appendRows(buf []byte) []byte {
	for _, path := range slices.Sorted(maps.Keys(f.stats)) {
		st := f.stats[path]
		scope, modeText, peakText := "outside", "unknown", strconv.FormatInt(st.peakBytes, 10)
		if f.isDirectChild(path) {
			scope = "inside"
		}
		if st.unknown {
			peakText = "unknown"
		}
		if len(st.modes) > 0 {
			var parts []string
			for _, m := range slices.Sorted(maps.Keys(st.modes)) {
				parts = append(parts, fmt.Sprintf("%s:%d", m, st.modes[m]))
			}
			modeText = strings.Join(parts, ",")
		}
		buf = fmt.Appendf(buf, "file=%s scope=%s opens=%d o_creat=%d unlinks=%d requested_modes=%s peak_bytes=%s\n",
			path, scope, st.opens, st.oCreat, st.unlinks, modeText, peakText)
	}
	return buf
}
