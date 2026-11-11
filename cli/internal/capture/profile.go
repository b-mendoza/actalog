package capture

import "time"

// The user approved these limits on 2026-11-09 as part of the 20-row resource
// profile in docs/capture-contract.md. This file holds only the rows that the
// wire contract enforces.
const (
	// FramePrefixBytes is the size of the big-endian body length that starts each frame.
	FramePrefixBytes = 4
	// MaxBodyBytes is the largest frame body. The prefix is not part of it.
	MaxBodyBytes = 64 << 10
	// CallerWait is the whole wait that one hook call may spend on capture.
	CallerWait = 500 * time.Millisecond
	// ControlReadinessWait is the longest wait for relay readiness. Only the
	// control events that mayWaitForReadiness accepts may use it.
	ControlReadinessWait = 350 * time.Millisecond
	// FeedbackWait is the longest wait for one feedback read.
	FeedbackWait = 50 * time.Millisecond
)

// CallBudget turns the relative profile waits into absolute deadlines. Every wait
// of one call ends at or before Deadline, so waits never add up to more than one budget.
type CallBudget struct {
	deadline time.Time
	waits    time.Duration
}

// A nonzero override lets behavior tests use deadlines only as stuck-test bounds.
func profileWait(override time.Duration, profile time.Duration) time.Duration {
	if override != 0 {
		return override
	}
	return profile
}

// NewCallBudget starts a budget at start. A non-zero callerDeadline, such as a hook
// timeout, can shorten the budget. It cannot extend it.
func NewCallBudget(start time.Time, callerDeadline time.Time) CallBudget {
	return newCallBudget(start, callerDeadline, 0)
}

func newCallBudget(start time.Time, callerDeadline time.Time, waits time.Duration) CallBudget {
	deadline := start.Add(profileWait(waits, CallerWait))
	if !callerDeadline.IsZero() && callerDeadline.Before(deadline) {
		deadline = callerDeadline
	}

	return CallBudget{deadline: deadline, waits: waits}
}

// Deadline is the absolute end of every wait in this call.
func (b CallBudget) Deadline() time.Time {
	return b.deadline
}

// ReadinessDeadline returns the end of a readiness wait that starts at now. Task
// start and bootstrap may wait. Every other event type gets now, which means no wait.
func (b CallBudget) ReadinessDeadline(now time.Time, event Event) time.Time {
	if !mayWaitForReadiness(event) {
		return now
	}

	return b.within(now.Add(profileWait(b.waits, ControlReadinessWait)))
}

// FeedbackDeadline returns the end of a feedback read that starts at now.
func (b CallBudget) FeedbackDeadline(now time.Time) time.Time {
	return b.within(now.Add(profileWait(b.waits, FeedbackWait)))
}

func (b CallBudget) within(limit time.Time) time.Time {
	if limit.After(b.deadline) {
		return b.deadline
	}

	return limit
}

// mayWaitForReadiness examines native identity even before schema validation.
// Invalid native bootstrap requests must not acquire a readiness allowance.
func mayWaitForReadiness(event Event) bool {
	return event.Type == EventTaskStart || (event.Type == EventBootstrap && event.Session.NativeID == nil)
}
