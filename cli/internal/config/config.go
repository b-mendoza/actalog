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

// Mode selects the settings needed by one startup path.
type Mode string

const (
	// Local keeps recovery commands independent of health and telemetry settings.
	Local Mode = "local"

	// Health selects the deployed HTTP service, which requires telemetry credentials.
	Health Mode = "health"
)

// Config contains validated settings for the selected mode. Other fields are unset.
type Config struct {
	Port                int
	PostHogProjectToken string
	DataDir             string
}

type localEnvironment struct {
	DataDir string `env:"ACTALOG_DATA_DIR,expand" envDefault:"${HOME}/.local/share/actalog" validate:"required,absolute"`
}

type healthEnvironment struct {
	Port                int    `env:"PORT" envDefault:"8080" validate:"gte=1,lte=65535"`
	PostHogProjectToken string `env:"POSTHOG_PROJECT_TOKEN" validate:"notblank,startswith=phc_"`
}

// Load parses and validates only the selected mode's environment settings.
func Load(mode Mode) (Config, error) {
	configValidator, err := newConfigValidator()
	if err != nil {
		return Config{}, fmt.Errorf("creating configuration validator: %w", err)
	}
	var cfg Config
	var validationErr error
	switch mode {
	case Local:
		local, err := env.ParseAs[localEnvironment]()
		if err != nil {
			return Config{}, fmt.Errorf("reading environment: %w", err)
		}
		validationErr = configValidator.Struct(local)
		cfg.DataDir = local.DataDir
	case Health:
		health, err := env.ParseAs[healthEnvironment]()
		if err != nil {
			return Config{}, fmt.Errorf("reading environment: %w", err)
		}
		health.PostHogProjectToken = strings.TrimSpace(health.PostHogProjectToken)
		validationErr = configValidator.Struct(health)
		cfg.Port = health.Port
		cfg.PostHogProjectToken = health.PostHogProjectToken
	default:
		return Config{}, fmt.Errorf("invalid configuration mode: %q", mode)
	}

	if validationErr != nil {
		return Config{}, fmt.Errorf("invalid configuration: %w", validationErr)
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
