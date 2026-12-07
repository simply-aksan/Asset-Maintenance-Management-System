package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config holds all runtime configuration loaded from environment variables.
type Config struct {
	AppEnv             string
	Port               string
	DatabaseURL        string
	AutoMigrate        bool
	JWTSecret          string
	JWTExpiry          time.Duration
	CORSAllowedOrigins []string
}

// Load reads optional .env file and parses required environment variables.
func Load() (*Config, error) {
	// Load .env if present (ignore error in production where real env vars are used)
	_ = godotenv.Load()

	port := getEnv("PORT", "8080")
	appEnv := getEnv("APP_ENV", "development")
	dbURL := os.Getenv("DATABASE_URL")
	jwtSecret := getEnv("JWT_SECRET", "")
	if jwtSecret == "" {
		if appEnv == "production" {
			return nil, fmt.Errorf("JWT_SECRET is required in production")
		}
		jwtSecret = "dev-only-insecure-secret-change-in-env"
	}

	expHours := 24
	if raw := os.Getenv("JWT_EXPIRES_HOURS"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			return nil, fmt.Errorf("invalid JWT_EXPIRES_HOURS: %q", raw)
		}
		expHours = parsed
	}

	autoMigrate := strings.EqualFold(getEnv("AUTO_MIGRATE", "true"), "true")

	rawOrigins := getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
	var origins []string
	for _, o := range strings.Split(rawOrigins, ",") {
		trimmed := strings.TrimSpace(o)
		if trimmed != "" {
			origins = append(origins, trimmed)
		}
	}

	return &Config{
		AppEnv:             appEnv,
		Port:               port,
		DatabaseURL:        dbURL,
		AutoMigrate:        autoMigrate,
		JWTSecret:          jwtSecret,
		JWTExpiry:          time.Duration(expHours) * time.Hour,
		CORSAllowedOrigins: origins,
	}, nil
}

func getEnv(key, fallback string) string {
	if val, ok := os.LookupEnv(key); ok && strings.TrimSpace(val) != "" {
		return strings.TrimSpace(val)
	}
	return fallback
}
