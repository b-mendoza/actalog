package config_test

import (
	"os"
	"testing"

	"github.com/stretchr/testify/require"

	"actalog/internal/config"
)

func TestLoadHealthDefaultsPortWhenUnset(t *testing.T) {
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("PORT", "")
	require.NoError(t, os.Unsetenv("PORT"))

	cfg, err := config.LoadHealth()

	require.NoError(t, err)
	require.Equal(t, 8080, cfg.Port)
}

func TestLoadHealthValidatesPortBounds(t *testing.T) {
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
			t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
			t.Setenv("PORT", testCase.port)

			cfg, err := config.LoadHealth()

			if testCase.want == 0 {
				require.Equal(t, config.Health{}, cfg)
				require.ErrorContains(t, err, "invalid configuration")
				require.ErrorContains(t, err, "Port")
				return
			}
			require.NoError(t, err)
			require.Equal(t, testCase.want, cfg.Port)
		})
	}
}

func TestLoadHealthRejectsAbsentOrBlankToken(t *testing.T) {
	for _, token := range []string{"absent", "", " \t\n"} {
		t.Run(token, func(t *testing.T) {
			t.Setenv("PORT", "8080")
			t.Setenv("POSTHOG_PROJECT_TOKEN", token)
			if token == "absent" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}

			cfg, err := config.LoadHealth()

			require.Equal(t, config.Health{}, cfg)
			require.ErrorContains(t, err, "invalid configuration")
			require.ErrorContains(t, err, "PostHogProjectToken")
		})
	}
}

func TestLoadHealthDoesNotDiscloseTokenInErrors(t *testing.T) {
	for _, testCase := range []struct {
		name          string
		port          string
		projectKey    string
		errorCategory string
		errorField    string
	}{
		{name: "validation failure", port: "8080", projectKey: "phx_project_sentinel_6023", errorCategory: "invalid configuration", errorField: "PostHogProjectToken"},
		{name: "parse failure", port: "not-a-port", projectKey: "phc_project_sentinel_6023", errorCategory: "reading environment"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.projectKey)
			t.Setenv("PORT", testCase.port)

			cfg, err := config.LoadHealth()

			require.Equal(t, config.Health{}, cfg)
			require.ErrorContains(t, err, testCase.errorCategory)
			if testCase.errorField != "" {
				require.ErrorContains(t, err, testCase.errorField)
			}
			require.NotContains(t, err.Error(), testCase.projectKey)
		})
	}
}

func TestLoadDataDirIgnoresHealthSettings(t *testing.T) {
	for _, testCase := range []struct {
		name       string
		projectKey string
		port       string
	}{
		{name: "absent token", port: "8080"},
		{name: "malformed token", projectKey: "invalid", port: "8080"},
		{name: "malformed port", projectKey: "phc_synthetic_project_token", port: "invalid"},
	} {
		t.Run(testCase.name, func(t *testing.T) {
			dataDir := t.TempDir()
			t.Setenv("ACTALOG_DATA_DIR", dataDir)
			t.Setenv("PORT", testCase.port)
			t.Setenv("POSTHOG_PROJECT_TOKEN", testCase.projectKey)
			if testCase.name == "absent token" {
				require.NoError(t, os.Unsetenv("POSTHOG_PROJECT_TOKEN"))
			}

			got, err := config.LoadDataDir()

			require.NoError(t, err)
			require.Equal(t, dataDir, got)
		})
	}
}

func TestLoadHealthIgnoresLocalStorage(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("POSTHOG_PROJECT_TOKEN", "phc_synthetic_project_token")
	t.Setenv("ACTALOG_DATA_DIR", "relative")

	cfg, err := config.LoadHealth()

	require.NoError(t, err)
	require.Equal(t, 8080, cfg.Port)
}

func TestLoadHealthMapsEnvironmentAndTrimsToken(t *testing.T) {
	t.Setenv("POSTHOG_PROJECT_TOKEN", " \tphc_synthetic_project_token \r\n")
	t.Setenv("PORT", "3000")

	cfg, err := config.LoadHealth()

	require.NoError(t, err)
	require.Equal(t, 3000, cfg.Port)
	require.Equal(t, "phc_synthetic_project_token", cfg.PostHogProjectToken)
}

func TestLoadDataDirDefaultsToHomeDataDirectory(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("ACTALOG_DATA_DIR", "")
	require.NoError(t, os.Unsetenv("ACTALOG_DATA_DIR"))

	dataDir, err := config.LoadDataDir()

	require.NoError(t, err)
	require.Equal(t, home+"/.local/share/actalog", dataDir)
}

func TestLoadDataDirRejectsRelativeDataDirectory(t *testing.T) {
	for _, path := range []string{"relative", "~/data"} {
		t.Run(path, func(t *testing.T) {
			t.Setenv("ACTALOG_DATA_DIR", path)

			dataDir, err := config.LoadDataDir()

			require.Empty(t, dataDir)
			require.ErrorContains(t, err, "invalid configuration")
			require.ErrorContains(t, err, "DataDir")
		})
	}
}
