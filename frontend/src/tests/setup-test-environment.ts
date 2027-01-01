import "@testing-library/jest-dom/vitest";

import { cleanup } from "@solidjs/testing-library";
import { isDev, isServer } from "@solidjs/web";
import type { DiagnosticEvent } from "solid-js";
import { DEV, OBSERVE } from "solid-js";
import { afterAll, afterEach } from "vitest";

const DIAGNOSTICS_SKILL_PATH =
  "node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md";

if (DEV == null || OBSERVE == null || isServer || !isDev) {
  throw new Error("Expected browser dev build");
}

const diagnosticCapture = OBSERVE.diagnostics.capture();

function formatDiagnosticEvent(event: DiagnosticEvent): string {
  const lines = [`[${event.code}] (${event.severity}) ${event.message}`];

  if (event.ownerPath != null && event.ownerPath.length > 0) {
    lines.push(`  in ${event.ownerPath.join(" > ")}`);
  }

  if (event.loc != null && event.loc.length > 0) {
    lines.push(`  at ${event.loc}`);
  }

  lines.push(`  see ${DIAGNOSTICS_SKILL_PATH}`);

  return lines.join("\n");
}

function drainDiagnosticError(): Error | null {
  const formattedEvents = diagnosticCapture.events.map((event) =>
    formatDiagnosticEvent(event),
  );
  diagnosticCapture.clear();

  return formattedEvents.length === 0
    ? null
    : new Error(formattedEvents.join("\n\n"));
}

afterEach(() => {
  let cleanupError: unknown = null;
  let hasCleanupError = false;

  try {
    cleanup();
  } catch (error) {
    cleanupError = error;
    hasCleanupError = true;
  }

  const diagnosticError = drainDiagnosticError();

  if (hasCleanupError && diagnosticError != null) {
    const cleanupMessage =
      cleanupError instanceof Error
        ? cleanupError.message
        : String(cleanupError);

    throw new AggregateError(
      [cleanupError, diagnosticError],
      `Test cleanup and Solid diagnostics both failed:\nCleanup error: ${cleanupMessage}\n${diagnosticError.message}`,
    );
  }

  if (hasCleanupError) {
    throw cleanupError;
  }

  if (diagnosticError != null) {
    throw diagnosticError;
  }
});

afterAll(() => {
  try {
    const diagnosticError = drainDiagnosticError();

    if (diagnosticError != null) {
      throw diagnosticError;
    }
  } finally {
    diagnosticCapture.stop();
  }
});
