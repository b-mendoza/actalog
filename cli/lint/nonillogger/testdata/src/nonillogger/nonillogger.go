package nonillogger

import (
	"log/slog"
	"unsafe"
)

type loggerPtr *slog.Logger

func definedPointerNilCheck(logger loggerPtr) bool {
	return logger == nil // want "remove this nil check"
}

func genericNilCheck[T interface{ *slog.Logger }](logger T) bool {
	return logger == nil // want "remove this nil check"
}

type loggerOrLocal interface{ *slog.Logger | loggerPtr }
type loggerOrInt interface{ *slog.Logger | *int }

func intersectedConstraint[T interface {
	loggerOrLocal
	loggerOrInt
}](logger T) bool {
	return logger == nil // want "remove this nil check"
}

func methodRestrictedConstraint[T interface {
	*slog.Logger | *int
	With(...any) *slog.Logger
}](logger T) bool {
	return logger == nil // want "remove this nil check"
}

func typedNilCheck(logger *slog.Logger) bool {
	return logger == (*slog.Logger)(nil) // want "remove this nil check"
}

func unsafeNilConversion(logger *slog.Logger) bool {
	return logger == (*slog.Logger)(unsafe.Pointer(nil)) // want "remove this nil check"
}

type service struct {
	logger *slog.Logger
}

func newService(logger *slog.Logger) *service {
	if logger == nil { // want "remove this nil check and require a non-nil \\*slog\\.Logger from the caller; a nil-logger fallback hides a missing dependency"
		logger = slog.New(slog.DiscardHandler)
	}
	return &service{logger: logger}
}

func (instance *service) hasLogger() bool {
	return nil != instance.logger // want "remove this nil check and require a non-nil \\*slog\\.Logger from the caller"
}
