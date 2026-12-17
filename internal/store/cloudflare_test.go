package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"path/filepath"
	"strings"
	"testing"
)

func TestCloudflareAccountsCRUD(t *testing.T) {
	st, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	defer st.Close()

	ctx := context.Background()

	acc, err := st.InsertCloudflareAccount(ctx, "Work", CloudflareAuthToken, "", "cf-secret-token-9876")
	if err != nil {
		t.Fatalf("insert account: %v", err)
	}
	if acc.PublicID == "" {
		t.Fatal("expected non-empty public_id")
	}
	if acc.SecretHint != "••••9876" {
		t.Fatalf("unexpected secret_hint: %q", acc.SecretHint)
	}

	// Ensure raw APIKey is never serialized to JSON.
	rawJSON, err := json.Marshal(acc)
	if err != nil {
		t.Fatalf("marshal account: %v", err)
	}
	if strings.Contains(string(rawJSON), "cf-secret-token-9876") {
		t.Fatalf("raw api key leaked into JSON: %s", rawJSON)
	}

	acc2, err := st.InsertCloudflareAccount(ctx, "Personal", CloudflareAuthGlobalKey, "me@example.com", "global-key-1234")
	if err != nil {
		t.Fatalf("insert second account: %v", err)
	}

	list, err := st.ListCloudflareAccounts(ctx)
	if err != nil {
		t.Fatalf("list accounts: %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("expected 2 accounts, got %d", len(list))
	}
	if list[0].Name != "Personal" || list[1].Name != "Work" {
		t.Fatalf("expected alphabetical order, got %q then %q", list[0].Name, list[1].Name)
	}

	// Update name without rotating API key.
	updated, err := st.UpdateCloudflareAccount(ctx, acc.PublicID, "Work Prod", CloudflareAuthToken, "", "")
	if err != nil {
		t.Fatalf("update account keeping key: %v", err)
	}
	if updated.Name != "Work Prod" || updated.APIKey != "cf-secret-token-9876" {
		t.Fatalf("unexpected updated account: %+v", updated)
	}

	// Update with rotated key.
	rotated, err := st.UpdateCloudflareAccount(ctx, acc.PublicID, "Work Prod", CloudflareAuthToken, "", "new-token-abcd")
	if err != nil {
		t.Fatalf("update account rotating key: %v", err)
	}
	if rotated.APIKey != "new-token-abcd" || rotated.SecretHint != "••••abcd" {
		t.Fatalf("unexpected rotated account: %+v", rotated)
	}

	if err := st.DeleteCloudflareAccount(ctx, acc2.PublicID); err != nil {
		t.Fatalf("delete account: %v", err)
	}
	if _, err := st.GetCloudflareAccount(ctx, acc2.PublicID); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("expected sql.ErrNoRows after delete, got %v", err)
	}
}
