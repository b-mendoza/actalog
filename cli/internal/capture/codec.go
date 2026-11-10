package capture

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"reflect"
	"slices"
	"strings"
	"time"
)

// message is a wire message. validate checks the version, the method, and the
// structure, so encode and decode accept the same set of values.
type message interface {
	Request | Response
	validate() error
}

// transportError marks a failed read from the connection. Its text is fixed. The
// cause stays available to errors.Is, so a caller can still see a deadline.
type transportError struct {
	cause error
}

func (e transportError) Error() string {
	return string(ErrTransport)
}

func (e transportError) Unwrap() error {
	return e.cause
}

func (e transportError) Is(target error) bool {
	return target == ErrTransport
}

// EncodeRequest validates request and returns one frame: a 4-byte big-endian body
// length followed by the JSON body. It returns ErrFrame when the body is too large.
func EncodeRequest(request Request) ([]byte, error) {
	return encodeMessage(request)
}

// EncodeResponse validates response and returns one frame.
func EncodeResponse(response Response) ([]byte, error) {
	return encodeMessage(response)
}

// DecodeRequest decodes one complete frame. The frame must hold no bytes after its body.
func DecodeRequest(frame []byte) (Request, error) {
	body, err := unframe(frame)
	if err != nil {
		return Request{}, err
	}

	return decodeMessage[Request](body)
}

// DecodeResponse decodes one complete frame.
func DecodeResponse(frame []byte) (Response, error) {
	body, err := unframe(frame)
	if err != nil {
		return Response{}, err
	}

	return decodeMessage[Response](body)
}

// ReadRequest reads one frame from reader. It checks the declared length before
// it allocates the body. Bytes after the frame stay in reader for the next read.
func ReadRequest(reader io.Reader) (Request, error) {
	body, err := readBody(reader)
	if err != nil {
		return Request{}, err
	}

	return decodeMessage[Request](body)
}

// ReadResponse reads one frame from reader with the same bounds as ReadRequest.
func ReadResponse(reader io.Reader) (Response, error) {
	body, err := readBody(reader)
	if err != nil {
		return Response{}, err
	}

	return decodeMessage[Response](body)
}

func encodeMessage[T message](value T) ([]byte, error) {
	if err := value.validate(); err != nil {
		return nil, err
	}
	body, err := json.Marshal(value)
	if err != nil {
		return nil, ErrSchema
	}
	size := len(body)
	if size > MaxBodyBytes {
		return nil, ErrFrame
	}
	frame := make([]byte, FramePrefixBytes, FramePrefixBytes+size)
	binary.BigEndian.PutUint32(frame, uint32(size))

	return append(frame, body...), nil
}

func validBodySize(size uint32) bool {
	return size > 0 && size <= MaxBodyBytes
}

func unframe(frame []byte) ([]byte, error) {
	if len(frame) < FramePrefixBytes {
		return nil, ErrFrame
	}
	size := binary.BigEndian.Uint32(frame)
	body := frame[FramePrefixBytes:]
	if !validBodySize(size) || uint64(size) != uint64(len(body)) {
		return nil, ErrFrame
	}

	return body, nil
}

func readBody(reader io.Reader) ([]byte, error) {
	var prefix [FramePrefixBytes]byte
	if err := readFull(reader, prefix[:]); err != nil {
		return nil, err
	}
	size := binary.BigEndian.Uint32(prefix[:])
	if !validBodySize(size) {
		return nil, ErrFrame
	}
	body := make([]byte, size)
	if err := readFull(reader, body); err != nil {
		return nil, err
	}

	return body, nil
}

// readFull maps a short read to ErrFrame and any other read failure to ErrTransport.
func readFull(reader io.Reader, buffer []byte) error {
	_, err := io.ReadFull(reader, buffer)
	if err == nil {
		return nil
	}
	if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
		return ErrFrame
	}

	return transportError{cause: err}
}

// decodeMessage accepts a body only when it is one JSON object that repeats no
// key, names a supported version and method, and has exactly the members of the
// target type with exact case and no null for a required member. The standard
// decoder then fills the value, and validate checks the rules of the contract.
func decodeMessage[T message](body []byte) (T, error) {
	var zero T
	members, ok := objectMembers(body)
	if !ok {
		return zero, ErrSchema
	}
	if err := checkEnvelope(members); err != nil {
		return zero, err
	}
	if !conforms(body, reflect.TypeFor[T]()) {
		return zero, ErrSchema
	}
	var value T
	if json.Unmarshal(body, &value) != nil {
		return zero, ErrSchema
	}
	if err := value.validate(); err != nil {
		return zero, err
	}

	return value, nil
}

func objectMembers(body []byte) (map[string]json.RawMessage, bool) {
	if !singleValueWithUniqueKeys(body) {
		return nil, false
	}
	var members map[string]json.RawMessage
	if json.Unmarshal(body, &members) != nil {
		return nil, false
	}

	return members, members != nil
}

// checkEnvelope reports a version or method error before a schema error, so a
// client built for another version learns the cause.
func checkEnvelope(members map[string]json.RawMessage) error {
	var version, method string
	if json.Unmarshal(members["version"], &version) != nil ||
		json.Unmarshal(members["method"], &method) != nil {
		return ErrSchema
	}
	if version != Version {
		return ErrVersion
	}
	if !knownMethod(Method(method)) {
		return ErrMethod
	}

	return nil
}

// singleValueWithUniqueKeys reports whether body is one JSON value, with no byte
// after it, and no object in it repeats a key. The standard decoder keeps the last
// duplicate silently, so this check runs first.
func singleValueWithUniqueKeys(body []byte) bool {
	decoder := json.NewDecoder(bytes.NewReader(body))
	if !uniqueValue(decoder) {
		return false
	}
	_, err := decoder.Token()

	return errors.Is(err, io.EOF)
}

func uniqueValue(decoder *json.Decoder) bool {
	token, err := decoder.Token()
	if err != nil {
		return false
	}
	delimiter, isDelimiter := token.(json.Delim)
	if !isDelimiter {
		return true
	}
	if delimiter == '{' {
		return uniqueObject(decoder)
	}

	return delimiter == '[' && uniqueArray(decoder)
}

func uniqueObject(decoder *json.Decoder) bool {
	seen := map[string]bool{}
	for decoder.More() {
		token, err := decoder.Token()
		name, isName := token.(string)
		if err != nil || !isName || seen[name] || !uniqueValue(decoder) {
			return false
		}
		seen[name] = true
	}
	_, err := decoder.Token()

	return err == nil
}

func uniqueArray(decoder *json.Decoder) bool {
	for decoder.More() {
		if !uniqueValue(decoder) {
			return false
		}
	}
	_, err := decoder.Token()

	return err == nil
}

// conforms checks raw against the Go type before decoding. Only a pointer may be
// null. A slice must be an array. A struct must have exactly its tagged members.
// The standard decoder checks scalar kinds and the time format afterward.
func conforms(raw json.RawMessage, target reflect.Type) bool {
	if target.Kind() == reflect.Pointer {
		return isNull(raw) || conforms(raw, target.Elem())
	}
	if isNull(raw) {
		return false
	}
	if target.Kind() == reflect.Slice {
		return elementsConform(raw, target.Elem())
	}
	if target.Kind() == reflect.Struct && target != reflect.TypeFor[time.Time]() {
		return membersConform(raw, target)
	}

	return true
}

func isNull(raw json.RawMessage) bool {
	return bytes.Equal(bytes.TrimSpace(raw), []byte("null"))
}

func elementsConform(raw json.RawMessage, element reflect.Type) bool {
	var elements []json.RawMessage
	if json.Unmarshal(raw, &elements) != nil {
		return false
	}

	return !slices.ContainsFunc(elements, func(item json.RawMessage) bool {
		return !conforms(item, element)
	})
}

func membersConform(raw json.RawMessage, target reflect.Type) bool {
	var members map[string]json.RawMessage
	if json.Unmarshal(raw, &members) != nil || len(members) != target.NumField() {
		return false
	}
	for field := range target.Fields() {
		name, _, _ := strings.Cut(field.Tag.Get("json"), ",")
		member, present := members[name]
		if !present || !conforms(member, field.Type) {
			return false
		}
	}

	return true
}
