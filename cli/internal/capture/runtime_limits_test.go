package capture

import (
	"os"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCaptureStoreRejectsHardLinkedFile(t *testing.T) {
	original := privateStorePath(t)
	store, err := OpenStore(original)
	require.NoError(t, err)
	require.NoError(t, store.Close())
	linked := privateStorePath(t)
	require.NoError(t, os.Link(original, linked))
	opened, openErr := OpenStore(linked)
	if opened != nil {
		require.NoError(t, opened.Close())
	}
	require.ErrorIs(t, openErr, ErrStore)
}
