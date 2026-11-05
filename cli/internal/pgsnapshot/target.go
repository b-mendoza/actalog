package pgsnapshot

import (
	"errors"
	"net"
	"net/url"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

const (
	maxDatabaseBytes = 63
	defaultPort      = "5432"
)

type target struct {
	host     string
	port     uint16
	database string
	config   *pgx.ConnConfig
}

func parseTarget(value string) (target, error) {
	parsed, err := url.Parse(value)
	if err != nil {
		return target{}, &CommandError{Code: "INVALID_INPUT", Message: "invalid Postgres URL"}
	}
	if validationErr := validateURL(parsed); validationErr != nil {
		return target{}, &CommandError{Code: "INVALID_INPUT", Message: validationErr.Error()}
	}
	database := strings.TrimPrefix(parsed.Path, "/")
	if validationErr := validateDatabase(database); validationErr != nil {
		return target{}, validationErr
	}
	config, err := maintenanceConfig(parsed)
	if err != nil {
		return target{}, &CommandError{Code: "INVALID_INPUT", Message: err.Error()}
	}
	return target{host: strings.ToLower(config.Host), port: config.Port, database: database, config: config}, nil
}

func validateURL(parsed *url.URL) error {
	if (parsed.Scheme != "postgres" && parsed.Scheme != "postgresql") || parsed.Hostname() == "" || parsed.User == nil || parsed.User.Username() == "" || parsed.Fragment != "" {
		return errors.New("use a Postgres URL with a host, user, and database")
	}
	return nil
}

func sslMode(rawQuery string) (string, error) {
	query, err := url.ParseQuery(rawQuery)
	if err != nil {
		return "", errors.New("invalid Postgres URL query")
	}
	for key := range query {
		if key != "sslmode" {
			return "", errors.New("only sslmode is supported in the Postgres URL query")
		}
	}
	mode := query.Get("sslmode")
	if mode == "" {
		mode = "require"
	}
	if mode != "disable" && mode != "require" {
		return "", errors.New("sslmode must be disable or require")
	}
	return mode, nil
}

func maintenanceConfig(parsed *url.URL) (*pgx.ConnConfig, error) {
	mode, err := sslMode(parsed.RawQuery)
	if err != nil {
		return nil, err
	}
	port := parsed.Port()
	if port == "" {
		port = defaultPort
	}
	number, err := strconv.ParseUint(port, 10, 16)
	if err != nil || number == 0 {
		return nil, errors.New("invalid Postgres port")
	}
	// Supply connection fields explicitly so driver environment defaults cannot select another database.
	password, _ := parsed.User.Password()
	parsed.User = url.UserPassword(parsed.User.Username(), password)
	parsed.Path, parsed.RawPath = "/postgres", ""
	parsed.Host = net.JoinHostPort(parsed.Hostname(), port)
	parsed.RawQuery = "sslmode=" + mode + "&connect_timeout=5"
	config, err := pgx.ParseConfig(parsed.String())
	if err != nil {
		return nil, errors.New("invalid Postgres connection settings")
	}
	config.Password = password
	config.RuntimeParams = map[string]string{}
	config.Fallbacks = nil
	return config, nil
}

func validateDatabase(name string) error {
	if name == "" || len(name) > maxDatabaseBytes || strings.ContainsAny(name, "/\x00") {
		return &CommandError{Code: "INVALID_INPUT", Message: "database name must contain 1 to 63 bytes without a slash or NUL"}
	}
	if name == "postgres" || name == "template0" || name == "template1" || strings.HasPrefix(name, "actalog_snap_") {
		return &CommandError{Code: "INVALID_INPUT", Message: "system and snapshot databases cannot be targets"}
	}
	return nil
}
