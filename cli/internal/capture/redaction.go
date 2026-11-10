package capture

import "slices"

// Sanitize copies an event and removes content without both event and current
// consent. Call it before retaining an event at an in-memory or durable boundary.
// It never changes immutable retry facts or mutates the caller's pointers.
func Sanitize(event Event, current Consents) Event {
	event.Data.Redactions = slices.Clone(event.Data.Redactions)
	if event.Data.Redactions == nil {
		event.Data.Redactions = []Redaction{}
	}
	if event.Task != nil {
		task := *event.Task
		event.Task = &task
	}
	event.Data.Consents = Consents{
		Prompt:  event.Data.Consents.Prompt && current.Prompt,
		Command: event.Data.Consents.Command && current.Command,
		File:    event.Data.Consents.File && current.File,
	}
	for _, field := range []ContentField{FieldPrompt, FieldCommand, FieldFile} {
		if !event.Data.Consents.allows(field) {
			event = removeContent(event, field)
		}
	}
	event.Data.Class = event.contentClass()
	return event
}

func (e Event) contentClass() DataClass {
	if slices.ContainsFunc([]ContentField{FieldPrompt, FieldCommand, FieldFile}, e.holds) {
		return ClassContent
	}
	return ClassMetadata
}

// A retry may remove content, never replace it. A new masking instruction drops
// the retained field rather than comparing or replacing its original bytes.
func restrictRetry(original Event, retry Event) Event {
	original = Sanitize(original, retry.Data.Consents)
	for _, redaction := range retry.Data.Redactions {
		original = removeContent(original, redaction.Field)
	}
	original.Data.Class = original.contentClass()
	return original
}

func dropsContent(before Event, after Event) bool {
	return slices.ContainsFunc([]ContentField{FieldPrompt, FieldCommand, FieldFile}, func(field ContentField) bool {
		return before.holds(field) && !after.holds(field)
	})
}

func removeContent(event Event, field ContentField) Event {
	if event.holds(field) {
		event = markRemoved(event, field)
	}
	switch field {
	case FieldPrompt:
		event.Data.Content.Prompt = nil
		if event.Task != nil {
			event.Task.Instructions = nil
		}
	case FieldCommand:
		event.Data.Content.Command = nil
	case FieldFile:
		event.Data.Content.File = nil
	}
	return event
}

func markRemoved(event Event, field ContentField) Event {
	for i := range event.Data.Redactions {
		if event.Data.Redactions[i].Field == field {
			event.Data.Redactions[i].Action = RedactionRemoved
			return event
		}
	}
	event.Data.Redactions = append(event.Data.Redactions, Redaction{Field: field, Action: RedactionRemoved})
	return event
}
