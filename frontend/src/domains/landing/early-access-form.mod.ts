import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";
import {
  EMAIL_EMPTY_ERROR,
  EMAIL_INVALID_ERROR,
  FRAMEWORK_EMPTY_ERROR,
  LAST_INCIDENT_EMPTY_ERROR,
} from "#/domains/landing/landing-labels.mod";

export const EMAIL_MAX_LENGTH = 254;
export const FRAMEWORK_MAX_LENGTH = 120;
export const INCIDENT_MAX_LENGTH = 2000;

const EMAIL_LENGTH_ERROR = `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`;
const FRAMEWORK_LENGTH_ERROR = `Use a framework name with ${FRAMEWORK_MAX_LENGTH} characters or fewer.`;
const INCIDENT_LENGTH_ERROR = `Use an incident description with ${INCIDENT_MAX_LENGTH} characters or fewer.`;

// Match Zod's default email rule without adding Zod to the first client bundle.
const EMAIL_PATTERN =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+\-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/v;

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
  if (!EMAIL_PATTERN.test(email)) {
    return EMAIL_INVALID_ERROR;
  }
  if (email.length > EMAIL_MAX_LENGTH) {
    return EMAIL_LENGTH_ERROR;
  }
  return null;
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

export function readEarlyAccessFrameworkError(
  framework: string,
  form: "design_partner" | "waitlist",
): string | null {
  const trimmed = framework.trim();
  if (trimmed.length > FRAMEWORK_MAX_LENGTH) {
    return FRAMEWORK_LENGTH_ERROR;
  }
  if (form === "design_partner" && trimmed === "") {
    return FRAMEWORK_EMPTY_ERROR;
  }
  return null;
}

export function readDesignPartnerIncidentError(
  incident: string,
): string | null {
  const trimmed = incident.trim();
  if (trimmed.length > INCIDENT_MAX_LENGTH) {
    return INCIDENT_LENGTH_ERROR;
  }
  if (trimmed === "") {
    return LAST_INCIDENT_EMPTY_ERROR;
  }
  return null;
}
