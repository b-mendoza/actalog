// Package config loads and validates health settings and the local data directory from environment variables.
package config

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/caarlos0/env/v11"
	"github.com/go-playground/validator/v10"
)

// Health holds the deployed HTTP service settings.
type Health struct {
	Port                int    `env:"PORT" envDefault:"8080" validate:"gte=1,lte=65535"`
	PostHogProjectToken string `env:"POSTHOG_PROJECT_TOKEN" validate:"required,startswith=phc_"`
}

type dataDirectory struct {
	DataDir string `env:"ACTALOG_DATA_DIR,expand" envDefault:"${HOME}/.local/share/actalog" validate:"required,absolute"`
}

// LoadHealth parses and validates the deployed HTTP service settings.
func LoadHealth() (Health, error) {
	cfg, err := env.ParseAs[Health]()
	if err != nil {
		return Health{}, fmt.Errorf("reading environment: %w", err)
	}
	cfg.PostHogProjectToken = strings.TrimSpace(cfg.PostHogProjectToken)
	if err := validate(cfg); err != nil {
		return Health{}, err
	}
	return cfg, nil
}

// LoadDataDir parses and validates the local data directory.
func LoadDataDir() (string, error) {
	cfg, err := env.ParseAs[dataDirectory]()
	if err != nil {
		return "", fmt.Errorf("reading environment: %w", err)
	}
	if err := validate(cfg); err != nil {
		return "", err
	}
	return cfg.DataDir, nil
}

func validate[T Health | dataDirectory](cfg T) error {
	configValidator := validator.New(validator.WithRequiredStructEnabled())
	if err := configValidator.RegisterValidation("absolute", func(field validator.FieldLevel) bool {
		return filepath.IsAbs(field.Field().String())
	}); err != nil {
		return fmt.Errorf("registering absolute path configuration validation: %w", err)
	}
	if err := configValidator.Struct(cfg); err != nil {
		return fmt.Errorf("invalid configuration: %w", err)
	}
	return nil
}
