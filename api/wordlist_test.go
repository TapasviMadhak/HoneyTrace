package main

import (
	"database/sql"
	"path/filepath"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

func TestStore_WordlistSummaryCounts(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "wl.db")
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err := initSchema(db); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	_, err = db.Exec(`
		INSERT INTO events (id, timestamp, source_ip, session_id, username, password, event_type, severity, summary, raw_json)
		VALUES
			('a', ?, '198.51.100.1', 's1', 'root', '123456', 'cowrie.login.failed', 'low', '', '{}'),
			('b', ?, '198.51.100.1', 's1', 'root', '123456', 'cowrie.login.failed', 'low', '', '{}'),
			('c', ?, '198.51.100.2', 's2', 'root', '123456', 'cowrie.login.success', 'critical', '', '{}'),
			('d', ?, '198.51.100.3', 's3', 'pi', 'raspberry', 'cowrie.login.failed', 'low', '', '{}');
	`, now, now, now, now)
	if err != nil {
		t.Fatal(err)
	}
	store := &Store{db: db, dbPath: dbPath, stopChan: make(chan struct{}), subscribers: make(map[chan LiveAttackEvent]struct{})}

	got, err := store.GetWordlistSummary()
	if err != nil {
		t.Fatal(err)
	}
	if len(got.PasswordCounts) != 2 || got.PasswordCounts[0] != (NamedCount{"123456", 3}) {
		t.Fatalf("password counts = %+v", got.PasswordCounts)
	}
	if len(got.UsernameCounts) == 0 || got.UsernameCounts[0] != (NamedCount{"root", 3}) {
		t.Fatalf("username counts = %+v", got.UsernameCounts)
	}
	if len(got.TopPairs) == 0 || got.TopPairs[0] != (CredPairHit{"root", "123456", 3, 1}) {
		t.Fatalf("pairs = %+v", got.TopPairs)
	}
}
