package config_test

import (
	"os"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/config"
)

const (
	portEnvKey                = "PORT"
	postHogProjectTokenEnvKey = "POSTHOG_PROJECT_TOKEN" //nolint:gosec // This constant names an environment variable, not a credential.

	validPostHogProjectToken = "phc_synthetic_project_token" //nolint:gosec // This token is synthetic test input, not a credential.
)

func setValidEnvironment(t *testing.T) {
	t.Helper()

	t.Setenv(portEnvKey, "8080")
	t.Setenv(postHogProjectTokenEnvKey, validPostHogProjectToken)
}

func TestLoadDefaultsPortWhenUnset(t *testing.T) {
	setValidEnvironment(t)
	t.Setenv(portEnvKey, "")
	require.NoError(t, os.Unsetenv(portEnvKey))

	cfg, err := config.Load()

	require.NoError(t, err)
	require.Equal(t, 8080, cfg.Port)
}

func TestLoadValidatesPortBounds(t *testing.T) {
	for _, testCase := range []struct {
		name string
		port string
		want int
	}{
		{name: "rejects zero", port: "0"},
		{name: "accepts minimum", port: "1", want: 1},
		{name: "accepts maximum", port: "65535", want: 65535},
		{name: "rejects above maximum", port: "65536"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			setValidEnvironment(t)
			t.Setenv(portEnvKey, testCase.port)

			cfg, err := config.Load()

			if testCase.want == 0 {
				require.Equal(t, config.Config{}, cfg)
				require.ErrorContains(t, err, "invalid configuration")
				require.ErrorContains(t, err, "Port")
				return
			}
			require.NoError(t, err)
			require.Equal(t, testCase.want, cfg.Port)
		})
	}
}

func TestLoadRejectsAbsentOrBlankRequiredValues(t *testing.T) {
	setValidEnvironment(t)
	t.Setenv(postHogProjectTokenEnvKey, " \t\n")

	cfg, err := config.Load()

	require.Equal(t, config.Config{}, cfg)
	require.ErrorContains(t, err, "invalid configuration")
	require.ErrorContains(t, err, "PostHogProjectToken")
}

func TestLoadDoesNotDiscloseConfigurationValuesInErrors(t *testing.T) {
	for _, testCase := range []struct {
		name          string
		port          string
		projectKey    string
		errorCategory string
	}{
		{name: "validation failure", port: "8080", projectKey: "phx_project_sentinel_6023", errorCategory: "invalid configuration"},
		{name: "parse failure", port: "not-a-port", projectKey: "phc_project_sentinel_6023", errorCategory: "reading environment"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			setValidEnvironment(t)
			t.Setenv(postHogProjectTokenEnvKey, testCase.projectKey)
			t.Setenv(portEnvKey, testCase.port)

			_, err := config.Load()

			require.ErrorContains(t, err, testCase.errorCategory)
			require.NotContains(t, err.Error(), testCase.projectKey)
		})
	}
}

func TestLoadMapsEnvironmentAndTrimsPostHogToken(t *testing.T) {
	setValidEnvironment(t)
	t.Setenv(postHogProjectTokenEnvKey, " \t"+validPostHogProjectToken+" \r\n")
	t.Setenv(portEnvKey, "3000")

	cfg, err := config.Load()

	require.NoError(t, err)
	require.Equal(t, config.Config{
		Port:                3000,
		PostHogProjectToken: validPostHogProjectToken,
	}, cfg)
}

func TestLoadLocalDefaultsToHomeDataDirectory(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("ACTALOG_DATA_DIR", "")
	require.NoError(t, os.Unsetenv("ACTALOG_DATA_DIR"))
	t.Setenv(portEnvKey, "invalid")
	t.Setenv(postHogProjectTokenEnvKey, "")
	cfg, err := config.LoadLocal()
	require.NoError(t, err)
	require.Equal(t, home+"/.local/share/actalog", cfg.DataDir)
}

func TestLoadLocalExpandsDataDirectory(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("ACTALOG_DATA_DIR", "${HOME}/custom")
	cfg, err := config.LoadLocal()
	require.NoError(t, err)
	require.Equal(t, home+"/custom", cfg.DataDir)
}

func TestLoadLocalRejectsRelativeDataDirectory(t *testing.T) {
	for _, path := range []string{"relative", "~/data"} {
		t.Run(path, func(t *testing.T) {
			t.Setenv("ACTALOG_DATA_DIR", path)
			cfg, err := config.LoadLocal()
			require.Equal(t, config.Local{}, cfg)
			require.ErrorContains(t, err, "invalid configuration")
			require.ErrorContains(t, err, "DataDir")
		})
	}
}

func TestLoadIgnoresInvalidLocalConfiguration(t *testing.T) {
	setValidEnvironment(t)
	t.Setenv("ACTALOG_DATA_DIR", "relative")
	_, err := config.Load()
	require.NoError(t, err)
}
