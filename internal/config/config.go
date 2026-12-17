// Package config loads runtime configuration via Viper from an optional .env file and process environment variables.
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"

	"github.com/spf13/viper"
)

const (
	DefaultEnvFile      = ".env"
	DefaultDBPath       = "/data/swissy.db"
	DefaultHTTPAddr     = ":8080"
	DefaultSMTPAddr     = ":25"
	DefaultSMTPHostname = "swissy.local"
	DefaultS3UseSSL     = true
	DefaultS3Region     = "us-east-1"
)

type S3Config struct {
	Endpoint  string
	Bucket    string
	AccessKey string
	SecretKey string
	UseSSL    bool
	Region    string
}

type Config struct {
	DBPath       string
	HTTPAddr     string
	SMTPAddr     string
	SMTPHostname string
	S3           S3Config
}

var envKeys = []string{
	"SWISSY_DB",
	"HTTP_ADDR",
	"SMTP_ADDR",
	"SMTP_HOSTNAME",
	"S3_ENDPOINT",
	"S3_BUCKET",
	"S3_ACCESS_KEY",
	"S3_SECRET_KEY",
	"S3_USE_SSL",
	"S3_REGION",
}

// Load reads configuration from SWISSY_ENV_FILE (defaulting to .env when present)
// and overlays process environment variables with higher precedence.
func Load() (Config, error) {
	explicitPath := strings.TrimSpace(os.Getenv("SWISSY_ENV_FILE"))
	if explicitPath != "" {
		return loadFromFile(explicitPath, true)
	}
	return loadFromFile(DefaultEnvFile, false)
}

// LoadFromFile loads configuration from the specified dotenv file path (which must exist)
// and overlays process environment variables.
func LoadFromFile(path string) (Config, error) {
	return loadFromFile(path, true)
}

func loadFromFile(path string, required bool) (Config, error) {
	v := viper.New()
	v.SetConfigFile(path)
	v.SetConfigType("dotenv")
	v.AutomaticEnv()

	for _, key := range envKeys {
		if err := v.BindEnv(key); err != nil {
			return Config{}, fmt.Errorf("bind env %s: %w", key, err)
		}
	}

	if err := v.ReadInConfig(); err != nil {
		var notFound viper.ConfigFileNotFoundError
		if !required && (errors.Is(err, os.ErrNotExist) || errors.As(err, &notFound)) {
			// Default .env is optional (e.g. containers and CI pass env vars directly).
		} else {
			return Config{}, fmt.Errorf("read env file %q: %w", path, err)
		}
	}

	useSSL, err := boolOrDefault(v, "S3_USE_SSL", DefaultS3UseSSL)
	if err != nil {
		return Config{}, err
	}

	return Config{
		DBPath:       stringOrDefault(v, "SWISSY_DB", DefaultDBPath),
		HTTPAddr:     stringOrDefault(v, "HTTP_ADDR", DefaultHTTPAddr),
		SMTPAddr:     stringOrDefault(v, "SMTP_ADDR", DefaultSMTPAddr),
		SMTPHostname: stringOrDefault(v, "SMTP_HOSTNAME", DefaultSMTPHostname),
		S3: S3Config{
			Endpoint:  strings.TrimSpace(v.GetString("S3_ENDPOINT")),
			Bucket:    strings.TrimSpace(v.GetString("S3_BUCKET")),
			AccessKey: strings.TrimSpace(v.GetString("S3_ACCESS_KEY")),
			SecretKey: strings.TrimSpace(v.GetString("S3_SECRET_KEY")),
			UseSSL:    useSSL,
			Region:    stringOrDefault(v, "S3_REGION", DefaultS3Region),
		},
	}, nil
}

func stringOrDefault(v *viper.Viper, key, def string) string {
	if val := strings.TrimSpace(v.GetString(key)); val != "" {
		return val
	}
	return def
}

func boolOrDefault(v *viper.Viper, key string, def bool) (bool, error) {
	raw := strings.TrimSpace(v.GetString(key))
	if raw == "" {
		return def, nil
	}
	parsed, err := strconv.ParseBool(raw)
	if err != nil {
		return false, fmt.Errorf("invalid boolean for %s (%q): %w", key, raw, err)
	}
	return parsed, nil
}
