//go:build measurement

package capture

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type coldCondition struct {
	name      string
	populated bool
	loaded    bool
}

type coldMeasurement struct {
	Case          string  `json:"case"`
	Index         int     `json:"index"`
	History       int     `json:"history"`
	DatabaseBytes int     `json:"database_bytes"`
	Native        bool    `json:"native"`
	ControlMS     float64 `json:"control_ms"`
	FirstActionMS float64 `json:"first_action_ms"`
	Outcome       Outcome `json:"outcome"`
	PeakRSS       int64   `json:"peak_rss_os_units"`
	OS            string  `json:"os"`
}

// G4/G5: these are measurements, not timing-dependent correctness assertions.
// The measurement build tag selects this file.
// Run this test on a quiet machine because it measures real cold starts
// against the production deadlines.
// Run from the repository root:
// go -C cli test -count=1 -tags measurement -run '^TestColdStartMeasurements$' ./internal/capture/
// Every sample still requires the real cold control and first action to succeed.
func TestColdStartMeasurements(t *testing.T) {
	template := newTestStore(t)
	const history = MaxStoreRecords - 4
	seedPerformanceHistory(t, template, history)
	templatePath := template.path
	require.NoError(t, template.Close())
	//nolint:gosec // The template path comes from this test's private real store.
	templateBytes, err := os.ReadFile(templatePath)
	require.NoError(t, err)
	//nolint:usetesting // The task requires persistent raw timing evidence outside automatic test cleanup.
	output, err := os.CreateTemp("", "act6-de-timing-*.jsonl")
	require.NoError(t, err)
	t.Logf("raw timing evidence: %s", output.Name())
	encoder := json.NewEncoder(output)
	for _, condition := range []coldCondition{
		{"normal-empty", false, false}, {"normal-max-history", true, false}, {"loaded-empty", false, true}, {"loaded-max-history", true, true},
	} {
		stopLoad := startMeasurementLoad(condition.loaded)
		t.Cleanup(stopLoad)
		measurements := make([]float64, 0, 25)
		for index := range 25 {
			measurement := measureColdSequence(t, index, condition, templateBytes)
			require.NoError(t, encoder.Encode(measurement))
			measurements = append(measurements, measurement.FirstActionMS)
		}
		stopLoad()
		slices.Sort(measurements)
		t.Logf("%s n=25 first-action p50=%.3fms p95=%.3fms p99/max=%.3fms", condition.name, measurements[12], measurements[23], measurements[24])
	}
	require.NoError(t, output.Sync())
	require.NoError(t, output.Close())
}

func measureColdSequence(t *testing.T, index int, condition coldCondition, template []byte) coldMeasurement {
	t.Helper()
	dir := runtimeDirectory(t)
	require.NoError(t, Setup(dir, true))
	count := 0
	if condition.populated {
		//nolint:gosec // The destination is this sample's private directory, not external input.
		require.NoError(t, os.WriteFile(filepath.Join(dir, databaseName), template, 0o600))
		count = MaxStoreRecords - 4
	}
	exited := make(chan error, 1)
	var command *exec.Cmd
	client := Client{Directory: dir, command: func() *exec.Cmd {
		//nolint:gosec // Only this test executable receives fixture-owned arguments, without a shell.
		command = exec.Command(os.Args[0], "-test.run=^TestCaptureOwnerProcess$", "--", "--capture-test-owner", dir)
		command.Env = append(os.Environ(), "GORACE=atexit_sleep_ms=0")
		return command
	}, launchExit: func(err error) { exited <- err }}
	measurement := coldMeasurement{Case: condition.name, Index: index, History: count, Native: index%2 == 0, OS: runtime.GOOS}
	if condition.populated {
		measurement.DatabaseBytes = len(template)
	}
	session := SessionRef{Key: new(SessionKey("native")), NativeID: new("native"), AgentID: "main"}
	started := time.Now()
	if !measurement.Native {
		session = measureBootstrap(t, client)
	}
	start := storeEvent(EventTaskStart, "native", "main")
	start.Session = session
	result := client.Submit(context.Background(), start)
	measurement.ControlMS = float64(time.Since(started).Microseconds()) / 1000
	require.Equal(t, OutcomeRecorded, result.Outcome, "cold case %s sample %d", condition.name, index)
	action := boundAction(start, result.Durable.Issued)
	action.Session.NativeID = session.NativeID
	accepted := client.Submit(context.Background(), action)
	measurement.FirstActionMS = float64(time.Since(started).Microseconds()) / 1000
	measurement.Outcome = accepted.Outcome
	require.Equal(t, OutcomeRecorded, accepted.Outcome)
	off := storeEvent(EventCaptureOff, "native", "main")
	off.Session = session
	require.Equal(t, OutcomeRecorded, client.Submit(context.Background(), off).Outcome)
	select {
	case err := <-exited:
		require.NoError(t, err)
	case <-time.After(5 * time.Second):
		t.Fatal("measurement child not reaped")
	}
	usage, ok := command.ProcessState.SysUsage().(*syscall.Rusage)
	require.True(t, ok)
	measurement.PeakRSS = usage.Maxrss
	return measurement
}

func measureBootstrap(t *testing.T, client Client) SessionRef {
	t.Helper()
	event := storeEvent(EventBootstrap, "", "main")
	event.Session.Key = nil
	event.Session.NativeID = nil
	event.Bootstrap = &Bootstrap{CooperativeName: "measurement"}
	result := client.Submit(context.Background(), event)
	require.Equal(t, OutcomeRecorded, result.Outcome)
	return SessionRef{Key: result.Durable.Issued.SessionKey, AgentID: "main"}
}

func startMeasurementLoad(enabled bool) func() {
	ctx, cancel := context.WithCancel(context.Background())
	var workers sync.WaitGroup
	if enabled {
		for range min(runtime.NumCPU()/2, 4) {
			workers.Go(func() { measurementLoad(ctx) })
		}
	}
	return func() { cancel(); workers.Wait() }
}

func measurementLoad(ctx context.Context) {
	data := []byte("fixed measurement load")
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}
		sum := sha256.Sum256(data)
		data = sum[:]
	}
}
