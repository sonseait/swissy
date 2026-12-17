package config

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadDefaultsWhenDotEnvMissing(t *testing.T) {
	t.Chdir(t.TempDir())
	for _, key := range append([]string{"SWISSY_ENV_FILE"}, envKeys...) {
		t.Setenv(key, "")
	}

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() unexpected error: %v", err)
	}
	if cfg.DBPath != DefaultDBPath {
		t.Fatalf("DBPath = %q, want %q", cfg.DBPath, DefaultDBPath)
	}
	if cfg.HTTPAddr != DefaultHTTPAddr {
		t.Fatalf("HTTPAddr = %q, want %q", cfg.HTTPAddr, DefaultHTTPAddr)
	}
	if cfg.SMTPAddr != DefaultSMTPAddr {
		t.Fatalf("SMTPAddr = %q, want %q", cfg.SMTPAddr, DefaultSMTPAddr)
	}
	if cfg.SMTPHostname != DefaultSMTPHostname {
		t.Fatalf("SMTPHostname = %q, want %q", cfg.SMTPHostname, DefaultSMTPHostname)
	}
	if !cfg.S3.UseSSL || cfg.S3.Region != DefaultS3Region {
		t.Fatalf("unexpected S3 defaults: %+v", cfg.S3)
	}
}

func TestLoadFromDotEnvAndEnvPrecedence(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	for _, key := range append([]string{"SWISSY_ENV_FILE"}, envKeys...) {
		t.Setenv(key, "")
	}

	dotEnv := `
SWISSY_DB=./data/from-file.db
HTTP_ADDR=127.0.0.1:9090
SMTP_ADDR=:2525
SMTP_HOSTNAME=mail.example.test
S3_ENDPOINT=s3.example.test:9000
S3_BUCKET=mail-bucket
S3_ACCESS_KEY=demo-key
S3_SECRET_KEY=demo-secret
S3_USE_SSL=false
S3_REGION=
`
	if err := os.WriteFile(filepath.Join(dir, ".env"), []byte(dotEnv), 0o600); err != nil {
		t.Fatalf("write .env: %v", err)
	}

	// Process env overrides .env file values.
	t.Setenv("HTTP_ADDR", "127.0.0.1:8888")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() unexpected error: %v", err)
	}
	if cfg.DBPath != "./data/from-file.db" {
		t.Fatalf("DBPath = %q, want ./data/from-file.db", cfg.DBPath)
	}
	if cfg.HTTPAddr != "127.0.0.1:8888" {
		t.Fatalf("HTTPAddr = %q, want 127.0.0.1:8888", cfg.HTTPAddr)
	}
	if cfg.SMTPAddr != ":2525" || cfg.SMTPHostname != "mail.example.test" {
		t.Fatalf("unexpected SMTP config: %+v", cfg)
	}
	if cfg.S3.Endpoint != "s3.example.test:9000" || cfg.S3.Bucket != "mail-bucket" {
		t.Fatalf("unexpected S3 endpoint/bucket: %+v", cfg.S3)
	}
	if cfg.S3.AccessKey != "demo-key" || cfg.S3.SecretKey != "demo-secret" {
		t.Fatalf("unexpected S3 credentials: %+v", cfg.S3)
	}
	if cfg.S3.UseSSL {
		t.Fatalf("S3.UseSSL = true, want false")
	}
	if cfg.S3.Region != DefaultS3Region {
		t.Fatalf("S3.Region = %q, want default %q when blank in .env", cfg.S3.Region, DefaultS3Region)
	}
}

func TestLoadExplicitEnvFileErrors(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("SWISSY_ENV_FILE", filepath.Join(dir, "missing.env"))
	if _, err := Load(); err == nil {
		t.Fatal("expected error when SWISSY_ENV_FILE does not exist")
	}

	badPath := filepath.Join(dir, "bad.env")
	if err := os.WriteFile(badPath, []byte("S3_USE_SSL=maybe\n"), 0o600); err != nil {
		t.Fatalf("write bad.env: %v", err)
	}
	t.Setenv("SWISSY_ENV_FILE", badPath)
	if _, err := Load(); err == nil {
		t.Fatal("expected error for invalid S3_USE_SSL value")
	}
}
