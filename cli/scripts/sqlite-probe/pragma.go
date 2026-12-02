package main

import (
	"context"
	"database/sql"
	"strings"
)

// sqlc v1.31.1 cannot generate PRAGMA statements. These five constant reads
// are the only SQL outside queries.sql. This list also sets the accepted -pragma names.
const (
	readJournalMode         = "PRAGMA journal_mode"
	readSynchronous         = "PRAGMA synchronous"
	readWALAutocheckpoint   = "PRAGMA wal_autocheckpoint"
	readFullfsync           = "PRAGMA fullfsync"
	readCheckpointFullfsync = "PRAGMA checkpoint_fullfsync"
)

var pragmaReads = []string{readJournalMode, readSynchronous, readWALAutocheckpoint, readFullfsync, readCheckpointFullfsync}

func readPragmas(ctx context.Context, conn *sql.Conn, report *[]byte) error {
	for _, query := range pragmaReads {
		var value string
		if err := conn.QueryRowContext(ctx, query).Scan(&value); err != nil {
			return err
		}
		*report = append(*report, ("effective." + strings.TrimPrefix(query, "PRAGMA ") + "=" + value + "\n")...)
	}
	return nil
}
