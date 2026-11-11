package capture

import (
	"context"
	"errors"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"
)

const readinessPoll = 2 * time.Millisecond

// Client uses only existing-file control reads and non-blocking claims.
// Executable is trusted installation configuration, never an event field.
type Client struct {
	Directory  string
	Executable string
	Consents   Consents
	observe    func(Event)
	before     boundaryHook
	peer       func(*net.UnixConn) (uint32, error)
	command    func() *exec.Cmd
	launchExit func(error)
	waits      time.Duration // Test-only override; zero keeps the approved profile.
}

func (c Client) Submit(ctx context.Context, event Event) SubmitResult {
	start := time.Now()
	deadline, _ := ctx.Deadline()
	budget := newCallBudget(start, deadline, c.waits)
	callCtx, cancel := context.WithDeadline(ctx, budget.Deadline())
	defer cancel()
	if !event.valid() {
		return unavailable(event.ID, GapInvalid, RemedyCorrect)
	}
	event = Sanitize(event, c.Consents)
	if c.observe != nil {
		c.observe(event)
	}
	request := Request{Version: Version, Method: MethodSubmitEvent, Event: &event}
	if _, err := EncodeRequest(request); err != nil {
		return unavailable(event.ID, GapInvalid, RemedyCorrect)
	}
	connection, err := c.connect(callCtx, budget.ReadinessDeadline(start, event))
	if err != nil {
		return clientConnectFailure(event.ID, err)
	}
	response, sendErr := connection.exchange(callCtx, request, budget.Deadline())
	closeErr := connection.close()
	if sendErr != nil || closeErr != nil {
		return SubmitResult{EventID: event.ID, Outcome: OutcomeUnknown}
	}
	return checkedSubmitReply(event.ID, response)
}

func checkedSubmitReply(id EventID, response Response) SubmitResult {
	if response.Method != MethodSubmitEvent || response.Submit.EventID != id {
		return SubmitResult{EventID: id, Outcome: OutcomeUnknown}
	}
	return *response.Submit
}

func clientConnectFailure(id EventID, err error) SubmitResult {
	if errors.Is(err, errDisabled) {
		return unavailable(id, GapDisabled, RemedyEnable)
	}
	if errors.Is(err, errUnsafe) {
		return unavailable(id, GapUnavailable, RemedySetup)
	}
	return unavailable(id, GapUnavailable, RemedyRetry)
}

type clientConnection struct {
	socket *net.UnixConn
	claim  *launchClaim
}

func (c *clientConnection) close() error { return errors.Join(closeSocket(c.socket), c.claim.close()) }

func (c *clientConnection) exchange(ctx context.Context, request Request, deadline time.Time) (Response, error) {
	frame, err := EncodeRequest(request)
	if err != nil {
		return Response{}, err
	}
	if deadlineErr := setConnectionDeadline(c.socket, deadline); deadlineErr != nil {
		return Response{}, deadlineErr
	}
	cancelResults := make(chan error, 1)
	stop := context.AfterFunc(ctx, func() { cancelResults <- closeSocket(c.socket) })
	response, exchangeErr := c.sendAndRead(frame, request)
	if !stop() {
		exchangeErr = errors.Join(exchangeErr, <-cancelResults)
	}
	return response, exchangeErr
}

func (c *clientConnection) sendAndRead(frame []byte, request Request) (Response, error) {
	// A lifecycle transition must not compete with its own shared check.
	if request.Event != nil && request.Event.Type == EventCaptureOff {
		if err := c.claim.close(); err != nil {
			return Response{}, err
		}
	}
	writeErr := writeBytes(c.socket, frame)
	closeErr := c.claim.close()
	if err := errors.Join(writeErr, closeErr); err != nil {
		return Response{}, err
	}
	return ReadResponse(c.socket)
}

func (c Client) connect(ctx context.Context, readyDeadline time.Time) (*clientConnection, error) {
	for {
		connection, err := c.attempt(ctx)
		if err == nil {
			return connection, nil
		}
		if !canRetryReadiness(err, readyDeadline) {
			return nil, err
		}
		if waitErr := c.waitForReadiness(ctx); waitErr != nil {
			return nil, waitErr
		}
	}
}

func canRetryReadiness(err error, deadline time.Time) bool {
	return !errors.Is(err, errDisabled) && !errors.Is(err, errUnsafe) && time.Now().Before(deadline)
}

func (c Client) waitForReadiness(ctx context.Context) error {
	if err := atBoundary(c.before, "readiness-wait"); err != nil {
		return err
	}
	timer := time.NewTimer(readinessPoll)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return ErrTransport
	}
}

func (c Client) readPeer(connection *net.UnixConn) (uint32, error) {
	if c.peer != nil {
		return c.peer(connection)
	}
	return peerUID(connection)
}

func (c Client) attempt(ctx context.Context) (*clientConnection, error) {
	claim, err := checkEnabled(c.Directory, c.before)
	if err != nil {
		return nil, err
	}
	if ctx.Err() != nil {
		return nil, errors.Join(ErrTransport, claim.close())
	}
	connection, err := connectPrivate(ctx, claim.directory, c.readPeer)
	if err == nil {
		return &clientConnection{socket: connection, claim: claim}, nil
	}
	if claimErr := claim.acquireOwner(c.before); claimErr != nil {
		return nil, errors.Join(ErrTransport, claim.close())
	}
	// One winner retains these descriptions while Start or storage is stalled.
	go c.launch(claim)
	return nil, errLaunch
}

func (c Client) launch(claim *launchClaim) {
	err := c.spawn(claim)
	if c.launchExit != nil {
		c.launchExit(err)
	}
}

func (c Client) spawn(claim *launchClaim) error {
	if err := atBoundary(c.before, "spawn"); err != nil {
		return errors.Join(err, claim.close())
	}
	command, err := c.ownerCommand()
	if err != nil {
		return errors.Join(err, claim.close())
	}
	command.ExtraFiles = append([]*os.File{claim.owner, claim.fence}, command.ExtraFiles...)
	command.Stdin, command.Stdout, command.Stderr = nil, nil, nil
	command.SysProcAttr = &syscall.SysProcAttr{Setsid: true}
	startErr := command.Start()
	if startErr != nil {
		return errors.Join(startErr, claim.close())
	}
	// Keep one close-only reference until reap. A child that exits before Wait
	// must not free the launch slot while its launcher still owns unfinished work.
	owner := claim.owner
	claim.owner = nil
	closeErr := claim.close()
	waitErr := command.Wait()
	return errors.Join(closeErr, waitErr, owner.Close())
}

func (c Client) ownerCommand() (*exec.Cmd, error) {
	if c.command != nil {
		return c.command(), nil
	}
	executable := c.Executable
	if executable == "" {
		var err error
		executable, err = os.Executable()
		if err != nil {
			return nil, errLaunch
		}
	}
	if !filepath.IsAbs(executable) {
		return nil, errLaunch
	}
	//nolint:gosec // The executable is a trusted installation path, never a request field; no shell runs.
	return exec.Command(executable, "--capture-owner", c.Directory), nil
}

// GetFeedback never launches a relay or waits for readiness.
func (c Client) GetFeedback(ctx context.Context, query FeedbackQuery) FeedbackResult {
	if !query.valid() {
		return FeedbackResult{Status: FeedbackGap, Gap: &Gap{Reason: GapInvalid, Remedy: RemedyCorrect}}
	}
	parentDeadline, _ := ctx.Deadline()
	deadline := newCallBudget(time.Now(), parentDeadline, c.waits).FeedbackDeadline(time.Now())
	readCtx, cancel := context.WithDeadline(ctx, deadline)
	defer cancel()
	connection, err := c.feedbackConnection(readCtx)
	if err != nil {
		return FeedbackResult{Status: FeedbackAbsent}
	}
	response, readErr := connection.exchange(readCtx, Request{Version: Version, Method: MethodGetFeedback, Feedback: &query}, deadline)
	closeErr := connection.close()
	if readErr != nil || closeErr != nil || response.Method != MethodGetFeedback {
		return FeedbackResult{Status: FeedbackAbsent}
	}
	return *response.Feedback
}

func (c Client) feedbackConnection(ctx context.Context) (*clientConnection, error) {
	claim, err := checkEnabled(c.Directory, c.before)
	if err != nil {
		return nil, err
	}
	connection, err := connectPrivate(ctx, claim.directory, c.readPeer)
	if err != nil {
		return nil, errors.Join(err, claim.close())
	}
	return &clientConnection{socket: connection, claim: claim}, nil
}
