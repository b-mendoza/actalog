package capture

import (
	"context"
	"errors"
	"net"
	"os"
	"sync"
	"time"
)

const (
	MaxConnections = 16
	MaxQueuedWork  = 64
	MaxQueuedBytes = 4 << 20
	IdleWait       = 60 * time.Second
	ShutdownWait   = 100 * time.Millisecond
)

// RuntimeOptions contains owner dependencies. Boundary hooks hold or fail real
// operations in conformance tests; they never replace a storage implementation.
type RuntimeOptions struct {
	Lifecycle        func(LifecycleResult)
	PendingResult    func(SubmitResult)
	observe          func(string, Event)
	FakeFeedback     bool
	before           boundaryHook
	ready            func()        // Runs after startup replay.
	handled          func()        // Runs after admission release and connection removal.
	waits            time.Duration // Test-only override; zero keeps the approved profile.
	peer             func(*net.UnixConn) (uint32, error)
	idle             <-chan time.Time
	onTransportError func(error)
	startupDeadline  time.Time
}

type relayWork struct {
	event      Event
	bytes      int
	done       chan SubmitResult
	sent       chan struct{}
	ready      chan struct{}
	connection *net.UnixConn
}

type relay struct {
	directory   *os.File
	store       *Store
	policy      Consents
	listener    *net.UnixListener
	options     RuntimeOptions
	queue       chan relayWork
	handlers    sync.WaitGroup
	mu          sync.Mutex
	connections map[*net.UnixConn]bool
	count       int
	bytes       int
	stopping    bool
	admission   chan struct{}
}

// InheritedOwner holds the already-locked descriptions passed through exec.
type InheritedOwner struct {
	Directory string
	Owner     *os.File
	Fence     *os.File
}

func RunOwner(ctx context.Context, inherited InheritedOwner, options RuntimeOptions) error {
	if inherited.Owner == nil || inherited.Fence == nil {
		return errUnsafe
	}
	claim := &launchClaim{owner: inherited.Owner, fence: inherited.Fence}
	dir, err := openPrivateDirectory(inherited.Directory)
	if err != nil {
		return errors.Join(err, claim.close())
	}
	claim.directory = dir
	runErr := runClaim(ctx, claim, options)
	return errors.Join(runErr, claim.close())
}

func runClaim(ctx context.Context, claim *launchClaim, options RuntimeOptions) error {
	options.startupDeadline = time.Now().Add(profileWait(options.waits, ControlReadinessWait))
	if err := validateInheritance(claim.directory, claim.owner, claim.fence); err != nil {
		return err
	}
	enabled, err := readControl(claim.directory, options.before)
	if err != nil {
		return err
	}
	if !enabled {
		return errDisabled
	}
	closeErr := claim.fence.Close()
	claim.fence = nil
	if closeErr != nil {
		return closeErr
	}
	store, err := recoverOwnedStore(ctx, claim.directory, options)
	if err != nil {
		return err
	}
	serveErr := serveStore(ctx, claim.directory, store, options)
	return errors.Join(serveErr, store.Close())
}

func recoverOwnedStore(ctx context.Context, dir *os.File, options RuntimeOptions) (*Store, error) {
	recoveryLimit := profileWait(options.waits, RecoveryWait)
	recoveryDeadline := time.Now().Add(recoveryLimit)
	if err := atBoundary(options.before, "store-open"); err != nil {
		return nil, err
	}
	store, err := openStore(storePath(dir), recoveryLimit)
	if err != nil {
		return nil, err
	}
	if ctx.Err() != nil || time.Now().After(recoveryDeadline) {
		return nil, errors.Join(ErrStore, store.Close())
	}
	return store, nil
}

func serveStore(ctx context.Context, dir *os.File, store *Store, options RuntimeOptions) error {
	if err := atBoundary(options.before, "recovered"); err != nil {
		return err
	}
	if ctx.Err() != nil || time.Now().After(options.startupDeadline) {
		return ErrStore
	}
	policy, err := store.currentConsents()
	if err != nil {
		return err
	}
	listener, socket, err := listenPrivate(dir)
	if err != nil {
		return err
	}
	r := &relay{
		directory: dir, store: store, listener: listener, options: options, policy: policy,
		queue: make(chan relayWork, MaxQueuedWork), connections: make(map[*net.UnixConn]bool), admission: make(chan struct{}, 1),
	}
	if r.options.peer == nil {
		r.options.peer = peerUID
	}
	r.handlers.Go(r.accept)
	runErr := r.run(ctx)
	stopErr := r.stopService()
	r.rejectQueued()
	connectionErr := r.closeConnections()
	r.handlers.Wait()
	return errors.Join(runErr, stopErr, connectionErr, removeSocket(dir, socket))
}

func (r *relay) run(ctx context.Context) error {
	timer := time.NewTimer(IdleWait)
	defer timer.Stop()
	idle := r.options.idle
	if idle == nil {
		idle = timer.C
	}
	// Pending records are bounded by the same disk and memory profile. Replay
	// runs only in this worker and never expires accepted data.
	if err := r.replayPending(); err != nil {
		return err
	}
	if r.options.ready != nil {
		r.options.ready()
	}
	for {
		stop, err := r.next(ctx, idle)
		if stop {
			return err
		}
		timer.Reset(IdleWait)
	}
}

func (r *relay) next(ctx context.Context, idle <-chan time.Time) (bool, error) {
	select {
	case work := <-r.queue:
		return r.complete(work), nil
	case <-ctx.Done():
		if err := r.stopService(); err != nil {
			return true, err
		}
		r.drain()
		return true, nil
	case <-idle:
		return r.idle(), nil
	}
}

func (r *relay) complete(work relayWork) bool {
	<-work.ready
	result, stop := r.process(work.event, work.connection)
	work.done <- result
	r.release(work.bytes)
	if !stop {
		return false
	}
	timer := time.NewTimer(profileWait(r.options.waits, ShutdownWait))
	select {
	case <-work.sent:
	case <-timer.C:
	}
	timer.Stop()
	return true
}

func (r *relay) process(event Event, connection *net.UnixConn) (SubmitResult, bool) {
	if event.Type == EventCaptureOff {
		return r.disable(event, connection)
	}
	if err := atBoundary(r.options.before, "record"); err != nil {
		return storeFailure(event.ID, ErrStore), false
	}
	result := r.store.Submit(event)
	if eligibleSpool(event) && result.Gap != nil && result.Gap.Reason == GapCapacity {
		if err := atBoundary(r.options.before, "spool"); err != nil {
			return storeFailure(event.ID, ErrStore), false
		}
		result = r.store.SavePending(event)
	}
	return result, false
}

func eligibleSpool(event Event) bool {
	return event.Type == EventMetadata || event.Type == EventFailure
}

func (r *relay) drain() {
	for {
		select {
		case work := <-r.queue:
			<-work.ready
			result := unavailable(work.event.ID, GapUnavailable, RemedyRetry)
			if work.event.Type != EventCaptureOff {
				result, _ = r.process(work.event, work.connection)
			}
			work.done <- result
			r.release(work.bytes)
		default:
			return
		}
	}
}

func (r *relay) rejectQueued() {
	for {
		select {
		case work := <-r.queue:
			work.done <- unavailable(work.event.ID, GapUnavailable, RemedyRetry)
			r.release(work.bytes)
		default:
			return
		}
	}
}

func (r *relay) idle() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.count != 0 || len(r.connections) != 0 {
		return false
	}
	r.stopping = true
	return true
}

func (r *relay) reserve(size int) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopping || r.count >= MaxQueuedWork || r.bytes+size > MaxQueuedBytes {
		return false
	}
	r.count++
	r.bytes += size
	return true
}

func (r *relay) release(size int) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.count--
	r.bytes -= size
}

func (r *relay) stopService() error { return r.stopServiceExcept(nil) }

func (r *relay) stopServiceExcept(except *net.UnixConn) error {
	r.mu.Lock()
	r.stopping = true
	r.mu.Unlock()
	err := r.listener.Close()
	if errors.Is(err, net.ErrClosed) {
		err = nil
	}
	return errors.Join(err, r.closeConnectionsExcept(except))
}

func (r *relay) closeConnections() error { return r.closeConnectionsExcept(nil) }

func (r *relay) closeConnectionsExcept(except *net.UnixConn) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	var err error
	for conn := range r.connections {
		if conn != except {
			err = errors.Join(err, closeSocket(conn))
		}
	}
	return err
}

func closeSocket(connection *net.UnixConn) error {
	err := connection.Close()
	if errors.Is(err, net.ErrClosed) {
		return nil
	}
	return err
}

func unavailable(id EventID, reason GapReason, remedy Remedy) SubmitResult {
	return SubmitResult{EventID: id, Outcome: OutcomeRejected, Gap: &Gap{Reason: reason, Remedy: remedy}}
}
