package store

import (
	"database/sql"
	"path/filepath"
	"testing"
)

func TestTOTPRememberMigrationAndCRUD(t *testing.T) {
	dbPath := filepath.Join(t.TempDir(), "legacy.db")

	// Simulate an existing legacy DB without the remember column.
	rawDB, err := sql.Open("sqlite", dbPath)
	if err != nil {
		t.Fatalf("open raw db: %v", err)
	}
	if _, err := rawDB.Exec(`
		CREATE TABLE totps (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL DEFAULT '',
			secret TEXT NOT NULL UNIQUE,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);
		INSERT INTO totps (name, secret, created_at, updated_at)
		VALUES ('Legacy GitHub', 'JBSWY3DPEHPK3PXP', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
	`); err != nil {
		t.Fatalf("seed legacy table: %v", err)
	}
	_ = rawDB.Close()

	// Opening via Store must migrate safely without losing legacy data.
	st, err := Open(dbPath)
	if err != nil {
		t.Fatalf("open migrated store: %v", err)
	}
	defer st.Close()

	list, err := st.ListTOTPs()
	if err != nil || len(list) != 1 || list[0].Name != "Legacy GitHub" || list[0].Remember != "" {
		t.Fatalf("unexpected migrated totps: list=%+v err=%v", list, err)
	}

	// Upsert with remember note preserves existing name and stores remember.
	rem := "Personal account"
	updated, err := st.UpsertTOTP("", &rem, "JBSWY3DPEHPK3PXP")
	if err != nil {
		t.Fatalf("upsert remember: %v", err)
	}
	if updated.Name != "Legacy GitHub" || updated.Remember != "Personal account" {
		t.Fatalf("unexpected upserted entry: %+v", updated)
	}

	// Upsert with nil remember preserves existing remember.
	same, err := st.UpsertTOTP("", nil, "JBSWY3DPEHPK3PXP")
	if err != nil {
		t.Fatalf("upsert nil remember: %v", err)
	}
	if same.Remember != "Personal account" {
		t.Fatalf("expected remember preserved, got %q", same.Remember)
	}

	// UpdateTOTP updates remember directly by ID (including clearing).
	newRem := "Work prod"
	patched, err := st.UpdateTOTP("1", nil, &newRem)
	if err != nil {
		t.Fatalf("update totp: %v", err)
	}
	if patched.Remember != "Work prod" || patched.Name != "Legacy GitHub" {
		t.Fatalf("unexpected patched entry: %+v", patched)
	}
}
