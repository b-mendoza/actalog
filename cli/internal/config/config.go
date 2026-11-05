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

// configValidator is shared across calls; the validator caches per-struct
// reflection metadata, so it and its custom validations are initialized once.
var configValidator = newConfigValidator()

// Config is the validated environment configuration. Every field is guaranteed
// to satisfy its validation tags once Load returns without error.
type Config struct {
	// Port is the TCP port the HTTP server listens on.
	Port int `env:"PORT" envDefault:"8080" validate:"gte=1,lte=65535"`
	// PostHogProjectToken is required and has no surrounding whitespace.
	// It authenticates PostHog events, error tracking, and logs.
	PostHogProjectToken string `env:"POSTHOG_PROJECT_TOKEN" validate:"notblank,startswith=phc_"`
}

// Local is the validated configuration for local recovery commands.
type Local struct {
	DataDir string `env:"ACTALOG_DATA_DIR,expand" envDefault:"${HOME}/.local/share/actalog" validate:"required,absolute"`
}

// LoadLocal parses local configuration independently of HTTP and telemetry settings.
func LoadLocal() (Local, error) {
	cfg, err := env.ParseAs[Local]()
	if err != nil {
		return Local{}, fmt.Errorf("reading environment: %w", err)
	}
	if err := configValidator.Struct(cfg); err != nil {
		return Local{}, fmt.Errorf("invalid configuration: %w", err)
	}
	return cfg, nil
}

// Load parses and validates the environment into Config.
func Load() (Config, error) {
	cfg, err := env.ParseAs[Config]()
	if err != nil {
		return Config{}, fmt.Errorf("reading environment: %w", err)
	}

	cfg.PostHogProjectToken = strings.TrimSpace(cfg.PostHogProjectToken)

	if err := configValidator.Struct(cfg); err != nil {
		return Config{}, fmt.Errorf("invalid configuration: %w", err)
	}

	return cfg, nil
}

func newConfigValidator() *validator.Validate {
	configValidator := validator.New(validator.WithRequiredStructEnabled())
	if err := configValidator.RegisterValidation("notblank", validators.NotBlank); err != nil {
		panic(fmt.Sprintf("registering notblank configuration validation: %v", err))
	}

	if err := configValidator.RegisterValidation("absolute", func(field validator.FieldLevel) bool {
		return filepath.IsAbs(field.Field().String())
	}); err != nil {
		panic(fmt.Sprintf("registering absolute path configuration validation: %v", err))
	}
	return configValidator
}
