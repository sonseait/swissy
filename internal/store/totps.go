package store

import (
	"database/sql"
	"errors"
	"fmt"
	"time"
)

type TOTPEntry struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Remember  string `json:"remember"`
	Secret    string `json:"secret"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

func (s *Store) ListTOTPs() ([]TOTPEntry, error) {
	rows, err := s.db.Query(`SELECT id, name, remember, secret, created_at, updated_at FROM totps ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, fmt.Errorf("list totps: %w", err)
	}
	defer rows.Close()
	out := []TOTPEntry{}
	for rows.Next() {
		var e TOTPEntry
		if err := rows.Scan(&e.ID, &e.Name, &e.Remember, &e.Secret, &e.CreatedAt, &e.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scan totp: %w", err)
		}
		out = append(out, e)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate totps: %w", err)
	}
	return out, nil
}

// UpsertTOTP inserts a new entry or updates updated_at (and optional name/remember)
// when the secret already exists. Passing a non-nil remember overwrites it.
func (s *Store) UpsertTOTP(name string, remember *string, secret string) (*TOTPEntry, error) {
	now := time.Now().UTC().Format(time.RFC3339)
	var existing TOTPEntry
	err := s.db.QueryRow(
		`SELECT id, name, remember, secret, created_at, updated_at FROM totps WHERE secret = ?`,
		secret,
	).Scan(&existing.ID, &existing.Name, &existing.Remember, &existing.Secret, &existing.CreatedAt, &existing.UpdatedAt)
	if err == nil {
		finalName := existing.Name
		if name != "" {
			finalName = name
		}
		finalRemember := existing.Remember
		if remember != nil {
			finalRemember = *remember
		}
		if _, err := s.db.Exec(
			`UPDATE totps SET name = ?, remember = ?, updated_at = ? WHERE id = ?`,
			finalName, finalRemember, now, existing.ID,
		); err != nil {
			return nil, fmt.Errorf("update totp: %w", err)
		}
		existing.Name = finalName
		existing.Remember = finalRemember
		existing.UpdatedAt = now
		return &existing, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("lookup totp: %w", err)
	}

	rem := ""
	if remember != nil {
		rem = *remember
	}
	res, err := s.db.Exec(
		`INSERT INTO totps (name, remember, secret, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
		name, rem, secret, now, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert totp: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, fmt.Errorf("totp last insert id: %w", err)
	}
	return &TOTPEntry{
		ID:        id,
		Name:      name,
		Remember:  rem,
		Secret:    secret,
		CreatedAt: now,
		UpdatedAt: now,
	}, nil
}

// UpdateTOTP updates name and/or remember on an existing TOTP record by id.
func (s *Store) UpdateTOTP(id string, name, remember *string) (*TOTPEntry, error) {
	var existing TOTPEntry
	err := s.db.QueryRow(
		`SELECT id, name, remember, secret, created_at, updated_at FROM totps WHERE id = ?`,
		id,
	).Scan(&existing.ID, &existing.Name, &existing.Remember, &existing.Secret, &existing.CreatedAt, &existing.UpdatedAt)
	if err != nil {
		return nil, err
	}
	if name != nil {
		existing.Name = *name
	}
	if remember != nil {
		existing.Remember = *remember
	}
	existing.UpdatedAt = time.Now().UTC().Format(time.RFC3339)
	if _, err := s.db.Exec(
		`UPDATE totps SET name = ?, remember = ?, updated_at = ? WHERE id = ?`,
		existing.Name, existing.Remember, existing.UpdatedAt, existing.ID,
	); err != nil {
		return nil, fmt.Errorf("update totp %s: %w", id, err)
	}
	return &existing, nil
}

func (s *Store) DeleteTOTP(id string) error {
	_, err := s.db.Exec(`DELETE FROM totps WHERE id = ?`, id)
	return err
}
