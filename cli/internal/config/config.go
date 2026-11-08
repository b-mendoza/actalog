// Package config parses and validates environment variables into typed backend configuration.
package config

import (
	"fmt"
	"path/filepath"
	"strings"

	"github.com/caarlos0/env/v11"
	"github.com/go-playground/validator/v10"
	"github.com/go-playground/validator/v10/non-standard/validators"
)

// Config is the validated environment configuration. Every field is guaranteed
// to satisfy its validation tags once Load returns without error.
type Config struct {
	// Port is the TCP port the HTTP server listens on.
	Port int `env:"PORT" envDefault:"8080" validate:"gte=1,lte=65535"`
	// PostHogProjectToken is required and has no surrounding whitespace.
	// It authenticates PostHog events, error tracking, and logs.
	PostHogProjectToken string `env:"POSTHOG_PROJECT_TOKEN" validate:"notblank,startswith=phc_"`
	DataDir             string `env:"ACTALOG_DATA_DIR,expand" envDefault:"${HOME}/.local/share/actalog" validate:"required,absolute"`
}

// Load parses and validates the environment into Config.
func Load() (Config, error) {
	cfg, err := env.ParseAs[Config]()
	if err != nil {
		return Config{}, fmt.Errorf("reading environment: %w", err)
	}

	cfg.PostHogProjectToken = strings.TrimSpace(cfg.PostHogProjectToken)

	configValidator, err := newConfigValidator()
	if err != nil {
		return Config{}, fmt.Errorf("creating configuration validator: %w", err)
	}

	if err := configValidator.Struct(cfg); err != nil {
		return Config{}, fmt.Errorf("invalid configuration: %w", err)
	}

	return cfg, nil
}

func newConfigValidator() (*validator.Validate, error) {
	configValidator := validator.New(validator.WithRequiredStructEnabled())
	if err := configValidator.RegisterValidation("notblank", validators.NotBlank); err != nil {
		return nil, fmt.Errorf("registering notblank configuration validation: %w", err)
	}

	if err := configValidator.RegisterValidation("absolute", func(field validator.FieldLevel) bool {
		return filepath.IsAbs(field.Field().String())
	}); err != nil {
		return nil, fmt.Errorf("registering absolute path configuration validation: %w", err)
	}
	return configValidator, nil
}
