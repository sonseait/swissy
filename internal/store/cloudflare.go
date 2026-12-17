package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"
)

const (
	CloudflareAuthToken     = "token"
	CloudflareAuthGlobalKey = "global_key"
)

type CloudflareAccount struct {
	ID         int64  `json:"id"`
	PublicID   string `json:"public_id"`
	Name       string `json:"name"`
	AuthType   string `json:"auth_type"`
	Email      string `json:"email"`
	APIKey     string `json:"-"`
	SecretHint string `json:"secret_hint"`
	CreatedAt  string `json:"created_at"`
	UpdatedAt  string `json:"updated_at"`
}

func maskSecret(s string) string {
	s = strings.TrimSpace(s)
	if len(s) <= 4 {
		return "••••"
	}
	return "••••" + s[len(s)-4:]
}

func (s *Store) ListCloudflareAccounts(ctx context.Context) ([]CloudflareAccount, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, public_id, name, auth_type, email, api_key, created_at, updated_at
		FROM cloudflare_accounts
		ORDER BY LOWER(name) ASC, id ASC`)
	if err != nil {
		return nil, fmt.Errorf("list cloudflare accounts: %w", err)
	}
	defer rows.Close()

	out := []CloudflareAccount{}
	for rows.Next() {
		var a CloudflareAccount
		if err := rows.Scan(
			&a.ID, &a.PublicID, &a.Name, &a.AuthType, &a.Email, &a.APIKey, &a.CreatedAt, &a.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan cloudflare account: %w", err)
		}
		a.SecretHint = maskSecret(a.APIKey)
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate cloudflare accounts: %w", err)
	}
	return out, nil
}

func (s *Store) GetCloudflareAccount(ctx context.Context, publicID string) (*CloudflareAccount, error) {
	var a CloudflareAccount
	err := s.db.QueryRowContext(ctx, `
		SELECT id, public_id, name, auth_type, email, api_key, created_at, updated_at
		FROM cloudflare_accounts
		WHERE public_id = ?`, publicID).Scan(
		&a.ID, &a.PublicID, &a.Name, &a.AuthType, &a.Email, &a.APIKey, &a.CreatedAt, &a.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	a.SecretHint = maskSecret(a.APIKey)
	return &a, nil
}

func (s *Store) InsertCloudflareAccount(ctx context.Context, name, authType, email, apiKey string) (*CloudflareAccount, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	pid := NewPublicID()
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO cloudflare_accounts (public_id, name, auth_type, email, api_key, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`,
		pid, name, authType, email, apiKey, now, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert cloudflare account: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, fmt.Errorf("cloudflare account last insert id: %w", err)
	}
	return &CloudflareAccount{
		ID:         id,
		PublicID:   pid,
		Name:       name,
		AuthType:   authType,
		Email:      email,
		APIKey:     apiKey,
		SecretHint: maskSecret(apiKey),
		CreatedAt:  now,
		UpdatedAt:  now,
	}, nil
}

// UpdateCloudflareAccount updates an account's metadata and optionally rotates its api_key when non-empty.
func (s *Store) UpdateCloudflareAccount(ctx context.Context, publicID, name, authType, email, apiKey string) (*CloudflareAccount, error) {
	existing, err := s.GetCloudflareAccount(ctx, publicID)
	if err != nil {
		return nil, err
	}
	finalKey := existing.APIKey
	if apiKey != "" {
		finalKey = apiKey
	}
	now := time.Now().UTC().Format(time.RFC3339)
	res, err := s.db.ExecContext(ctx, `
		UPDATE cloudflare_accounts
		SET name = ?, auth_type = ?, email = ?, api_key = ?, updated_at = ?
		WHERE public_id = ?`,
		name, authType, email, finalKey, now, publicID,
	)
	if err != nil {
		return nil, fmt.Errorf("update cloudflare account: %w", err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("update cloudflare account rows affected: %w", err)
	}
	if affected == 0 {
		return nil, sql.ErrNoRows
	}
	return s.GetCloudflareAccount(ctx, publicID)
}

func (s *Store) DeleteCloudflareAccount(ctx context.Context, publicID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM cloudflare_accounts WHERE public_id = ?`, publicID)
	if err != nil {
		return fmt.Errorf("delete cloudflare account: %w", err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("delete cloudflare account rows affected: %w", err)
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}
