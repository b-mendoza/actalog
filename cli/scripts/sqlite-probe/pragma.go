package main

import (
	"context"
	"strings"
)

// sqlc v1.31.1 cannot generate PRAGMA statements. These five constant reads
// are the only SQL outside queries.sql. This list also sets the accepted -pragma names.
var pragmaReads = []string{
	"PRAGMA journal_mode",
	"PRAGMA synchronous",
	"PRAGMA wal_autocheckpoint",
	"PRAGMA fullfsync",
	"PRAGMA checkpoint_fullfsync",
}

func (w *workload) readPragmas(ctx context.Context) error {
	for _, query := range pragmaReads {
		var value string
		if err := w.conn.QueryRowContext(ctx, query).Scan(&value); err != nil {
			return err
		}
		w.report = append(w.report, ("effective." + strings.TrimPrefix(query, "PRAGMA ") + "=" + value + "\n")...)
	}
	return nil
}
