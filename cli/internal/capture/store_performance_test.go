package capture

import (
	"fmt"
	"slices"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func seedPerformanceHistory(t *testing.T, store *Store, history int) {
	t.Helper()
	require.NoError(t, store.update(func(state *storeState) error {
		for i := range history {
			event := storeEvent(EventMetadata, "native", "main")
			event.ID = EventID(fmt.Sprintf("%08x-1234-4234-8234-123456789abc", i))
			if _, err := state.submit(event, store.random, testTime()); err != nil {
				return err
			}
		}
		return nil
	}))
}

// Exercise accepted NEW events, not the cheap full-capacity rejection path.
// The last row starts with 8172 records so all 20 measurements fit the 8192 cap.
func TestStoreSubmitLatencyDoesNotScanHistory(t *testing.T) {
	const samples = 20
	const generousBound = 47 * time.Millisecond
	var medians []time.Duration
	for _, history := range []int{0, 1024, 4096, MaxStoreRecords - samples} {
		store := newTestStore(t)
		seedPerformanceHistory(t, store, history)
		durations := make([]time.Duration, 0, samples)
		for range samples {
			event := storeEvent(EventMetadata, "native", "main")
			start := time.Now()
			result := store.Submit(event)
			durations = append(durations, time.Since(start))
			require.Equal(t, OutcomeRecorded, result.Outcome)
		}
		slices.Sort(durations)
		median := durations[samples/2]
		medians = append(medians, median)
		t.Logf("new Submit, history=%d..%d, samples=%d, p50=%s, max=%s", history, history+samples-1, samples, median, durations[samples-1])
		require.LessOrEqual(t, median, max(3*medians[0], generousBound))
		require.NoError(t, store.Close())
	}
}
