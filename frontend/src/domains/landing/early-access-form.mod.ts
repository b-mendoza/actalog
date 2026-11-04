import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";
import {
  EMAIL_EMPTY_ERROR,
  EMAIL_INVALID_ERROR,
} from "#/domains/landing/landing-labels.mod";

const EMAIL_AT_MIN_INDEX = 1;
const EMAIL_DOMAIN_LABEL_MIN_LENGTH = 1;
const STATUS_FOCUS_DELAY_MS = 0;

export function focusEarlyAccessStatus(statusRef: {
  current: HTMLElement | null;
}): void {
  setTimeout(() => {
    statusRef.current?.focus();
  }, STATUS_FOCUS_DELAY_MS);
}

export function readEarlyAccessField(formData: FormData, name: string): string {
  const value = formData.get(name);
  if (typeof value === "string") {
    return value;
  }
  return "";
}

export function readEarlyAccessEmailError(email: string): string | null {
  if (email === "") {
    return EMAIL_EMPTY_ERROR;
  }
  if (isEarlyAccessEmailShape(email)) {
    return null;
  }
  return EMAIL_INVALID_ERROR;
}

export function readEarlyAccessEmailErrorType(
  error: string,
): "empty_email" | "invalid_email" {
  if (error === EMAIL_EMPTY_ERROR) {
    return "empty_email";
  }
  return "invalid_email";
}

export function readEarlyAccessFrameworkProperty(
  value: string,
  emptyValue: "none" | "other",
): LandingFormFramework {
  const normalized = value.trim().toLowerCase();
  if (normalized === "") {
    return emptyValue;
  }
  if (normalized === "claude code") {
    return "claude_code";
  }
  if (normalized === "cursor") {
    return "cursor";
  }
  if (normalized === "codex") {
    return "codex";
  }
  if (normalized === "langgraph") {
    return "langgraph";
  }
  return "other";
}

export function readEarlyAccessSaveErrorType(
  reason: "invalid" | "network" | "server" | "unavailable",
): "network" | "server" | "validation" {
  if (reason === "invalid") {
    return "validation";
  }
  if (reason === "network") {
    return "network";
  }
  return "server";
}

function isEarlyAccessEmailShape(email: string): boolean {
  const atIndex = email.indexOf("@");
  if (atIndex < EMAIL_AT_MIN_INDEX) {
    return false;
  }
  const domain = email.slice(atIndex + EMAIL_AT_MIN_INDEX);
  const dotIndex = domain.indexOf(".");
  return (
    dotIndex >= EMAIL_DOMAIN_LABEL_MIN_LENGTH &&
    dotIndex < domain.length - EMAIL_DOMAIN_LABEL_MIN_LENGTH
  );
}
