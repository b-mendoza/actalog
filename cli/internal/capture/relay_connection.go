package capture

import (
	"errors"
	"net"
	"time"
)

func (r *relay) accept() {
	for {
		connection, err := r.listener.AcceptUnix()
		if err != nil {
			return
		}
		if !r.addConnection(connection) {
			r.transportError(closeSocket(connection))
			continue
		}
		r.handlers.Go(func() {
			serveErr := r.serve(connection)
			r.transportError(serveErr)
			r.removeConnection(connection)
			if r.options.handled != nil {
				r.options.handled()
			}
		})
	}
}

func (r *relay) transportError(err error) {
	if err != nil && r.options.onTransportError != nil {
		r.options.onTransportError(ErrTransport)
	}
}

func (r *relay) addConnection(connection *net.UnixConn) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.stopping || len(r.connections) >= MaxConnections {
		return false
	}
	r.connections[connection] = true
	return true
}

func (r *relay) removeConnection(connection *net.UnixConn) {
	r.transportError(closeSocket(connection))
	r.mu.Lock()
	delete(r.connections, connection)
	r.mu.Unlock()
}

func (r *relay) serve(connection *net.UnixConn) error {
	deadline := time.Now().Add(profileWait(r.options.waits, CallerWait))
	if err := setConnectionDeadline(connection, deadline); err != nil {
		return err
	}
	if err := verifyPeer(connection, r.options.peer); err != nil {
		return err
	}
	request, err := ReadRequest(connection)
	if err != nil {
		return err
	}
	if request.Method == MethodGetFeedback {
		return r.feedback(connection, *request.Feedback)
	}
	work, result := r.admit(*request.Event, connection)
	if work == nil {
		return writeResponse(connection, Response{Version: Version, Method: MethodSubmitEvent, Submit: &result})
	}
	return r.awaitResult(connection, *work, deadline)
}

func (r *relay) awaitResult(connection *net.UnixConn, work relayWork, deadline time.Time) error {
	defer close(work.sent)
	if err := atBoundary(r.options.before, "await-result"); err != nil {
		return err
	}
	timer := time.NewTimer(time.Until(deadline))
	defer timer.Stop()
	result := SubmitResult{EventID: work.event.ID, Outcome: OutcomePending}
	select {
	case result = <-work.done:
	case <-timer.C:
	}
	if err := atBoundary(r.options.before, "response"); err != nil {
		return err
	}
	return writeResponse(connection, Response{Version: Version, Method: MethodSubmitEvent, Submit: &result})
}

func (r *relay) admit(event Event, connection *net.UnixConn) (*relayWork, SubmitResult) {
	select {
	case r.admission <- struct{}{}:
	default:
		return nil, unavailable(event.ID, GapCapacity, RemedyRetry)
	}
	defer r.releaseAdmission()
	claim, err := checkEnabled(r.directory.Name(), r.options.before)
	if err != nil {
		return nil, controlFailure(event.ID, err)
	}
	work, result := r.reserveEvent(event, connection)
	closeErr := claim.close()
	if work != nil {
		close(work.ready)
	}
	if closeErr != nil {
		r.transportError(closeErr)
	}
	return work, result
}

func (r *relay) releaseAdmission() { <-r.admission }

func (r *relay) reserveEvent(event Event, connection *net.UnixConn) (*relayWork, SubmitResult) {
	sanitized := Sanitize(event, r.policy)
	frame, err := EncodeRequest(Request{Version: Version, Method: MethodSubmitEvent, Event: &sanitized})
	if err != nil {
		return nil, unavailable(event.ID, GapInvalid, RemedyCorrect)
	}
	if !r.reserve(len(frame)) {
		return nil, unavailable(event.ID, GapCapacity, RemedyRetry)
	}
	work := relayWork{event: sanitized, connection: connection, bytes: len(frame), done: make(chan SubmitResult, 1), sent: make(chan struct{}), ready: make(chan struct{})}
	if r.options.observe != nil {
		r.options.observe("queue", sanitized)
	}
	r.queue <- work // The reservation counts active work, so this send cannot block.
	return &work, SubmitResult{EventID: event.ID, Outcome: OutcomePending}
}

func controlFailure(id EventID, err error) SubmitResult {
	if errors.Is(err, errDisabled) {
		return unavailable(id, GapDisabled, RemedyEnable)
	}
	if errors.Is(err, errContended) {
		return unavailable(id, GapUnavailable, RemedyRetry)
	}
	return unavailable(id, GapUnavailable, RemedySetup)
}

func (r *relay) feedback(connection *net.UnixConn, query FeedbackQuery) error {
	if err := setConnectionDeadline(connection, time.Now().Add(profileWait(r.options.waits, FeedbackWait))); err != nil {
		return err
	}
	if err := atBoundary(r.options.before, "feedback"); err != nil {
		return err
	}
	select {
	case r.admission <- struct{}{}:
	default:
		return ErrTransport
	}
	defer r.releaseAdmission()
	claim, err := checkEnabled(r.directory.Name(), r.options.before)
	if err != nil {
		return err
	}
	deliveryErr := r.deliverFeedback(connection, query)
	return errors.Join(deliveryErr, claim.close())
}

func (r *relay) deliverFeedback(connection *net.UnixConn, query FeedbackQuery) error {
	result := FeedbackResult{Status: FeedbackAbsent}
	// Do not wait behind disk I/O. The final binding check and bounded send share
	// the store mutex, so a lifecycle mutation cannot intervene before delivery.
	if !r.store.mu.TryLock() {
		return writeResponse(connection, Response{Version: Version, Method: MethodGetFeedback, Feedback: &result})
	}
	defer r.store.mu.Unlock()
	live, err := r.store.liveBindingUnlocked(query)
	if err != nil {
		return err
	}
	if live && r.options.FakeFeedback {
		result.Status = FeedbackAvailable
		result.Item = &Feedback{ID: FeedbackID("fake-" + string(query.BindingID)), Binding: query, Text: "Synthetic capture feedback."}
	}
	return writeResponse(connection, Response{Version: Version, Method: MethodGetFeedback, Feedback: &result})
}
