package nonilloggernegative

import "log/slog"

type Logger struct{}

func checks(handler slog.Handler, local *Logger, logger *slog.Logger, other *slog.Logger) bool {
	return handler == nil || local == nil || logger == other
}

func approximateConstraint[T interface{ ~*slog.Logger }](logger T) bool {
	return logger == nil
}

func boxedTypedNil(logger *slog.Logger) bool {
	return logger == any((*slog.Logger)(nil))
}

func notAConversion(logger *slog.Logger, call func(*slog.Logger) *slog.Logger) bool {
	return logger == call(nil)
}
