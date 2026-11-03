import type { SyntheticEvent } from "react";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { LandingFormFramework } from "#/domains/landing/landing-analytics.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EMAIL_EMPTY_ERROR,
  EMAIL_INVALID_ERROR,
  FRAMEWORK_EMPTY_ERROR,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_EMPTY_ERROR,
} from "#/domains/landing/landing-labels.mod";

const EMAIL_AT_MIN_INDEX = 1;
const EMAIL_DOMAIN_LABEL_MIN_LENGTH = 1;
const STATUS_FOCUS_DELAY_MS = 0;

export function handlePartnerSubmit(input: {
  emailRef: { current: HTMLInputElement | null };
  event: SyntheticEvent<HTMLFormElement>;
  frameworkRef: { current: HTMLInputElement | null };
  incidentRef: { current: HTMLTextAreaElement | null };
  isStored: boolean;
  setEmailError: (error: string | null) => void;
  setFrameworkError: (error: string | null) => void;
  setIncidentError: (error: string | null) => void;
  setIsStored: (isStored: boolean) => void;
  setIsSubmitting: (isSubmitting: boolean) => void;
  setStatus: (status: string) => void;
  statusRef: { current: HTMLElement | null };
  submitLockRef: { current: boolean };
}): void {
  const {
    emailRef,
    event,
    frameworkRef,
    incidentRef,
    isStored,
    setEmailError,
    setFrameworkError,
    setIncidentError,
    setIsStored,
    setIsSubmitting,
    setStatus,
    statusRef,
    submitLockRef,
  } = input;
  event.preventDefault();
  if (isStored || submitLockRef.current) {
    return;
  }
  const formData = new FormData(event.currentTarget);
  const email = readPartnerField(formData, "email");
  const framework = readPartnerField(formData, "framework");
  const incident = readPartnerField(formData, "incident");
  const honeypot = readPartnerField(formData, HONEYPOT_FIELD_NAME);
  const nextEmailError = readPartnerEmailError(email);
  const nextFrameworkError = readPartnerFrameworkError(framework);
  const nextIncidentError = readPartnerIncidentError(incident);
  setEmailError(nextEmailError);
  setFrameworkError(nextFrameworkError);
  setIncidentError(nextIncidentError);
  if (
    nextEmailError != null ||
    nextFrameworkError != null ||
    nextIncidentError != null
  ) {
    setStatus("");
    trackPartnerFormError(
      nextEmailError,
      nextFrameworkError,
      nextIncidentError,
    );
    focusFirstPartnerError({
      emailError: nextEmailError,
      emailRef,
      frameworkError: nextFrameworkError,
      frameworkRef,
      incidentRef,
    });
    return;
  }
  submitLockRef.current = true;
  setIsSubmitting(true);
  void submitPartnerRow({
    email,
    framework,
    honeypot,
    incident,
    setIsStored,
    setIsSubmitting,
    setStatus,
    statusRef,
    submitLockRef,
  });
}

async function submitPartnerRow(input: {
  email: string;
  framework: string;
  honeypot: string;
  incident: string;
  setIsStored: (isStored: boolean) => void;
  setIsSubmitting: (isSubmitting: boolean) => void;
  setStatus: (status: string) => void;
  statusRef: { current: HTMLElement | null };
  submitLockRef: { current: boolean };
}): Promise<void> {
  const { setIsStored, setIsSubmitting, setStatus, statusRef, submitLockRef } =
    input;
  const result = await requestEarlyAccess({
    email: input.email,
    form: "design_partner",
    framework: input.framework,
    honeypot: input.honeypot,
    incident: input.incident,
  });
  setIsSubmitting(false);
  if (!result.stored) {
    submitLockRef.current = false;
    setStatus(EARLY_ACCESS_SAVE_FAILED_STATUS);
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: readPartnerSaveErrorType(result.reason),
        form: "design_partner",
      },
    });
    focusStatusMessage(statusRef);
    return;
  }
  setIsStored(true);
  setStatus(EARLY_ACCESS_STORED_STATUS);
  trackLandingEvent({
    name: "form_submitted",
    properties: {
      form: "design_partner",
      framework: readPartnerFrameworkProperty(input.framework),
    },
  });
  focusStatusMessage(statusRef);
}

function focusFirstPartnerError(input: {
  emailError: string | null;
  emailRef: { current: HTMLInputElement | null };
  frameworkError: string | null;
  frameworkRef: { current: HTMLInputElement | null };
  incidentRef: { current: HTMLTextAreaElement | null };
}): void {
  if (input.emailError != null) {
    input.emailRef.current?.focus();
    return;
  }
  if (input.frameworkError != null) {
    input.frameworkRef.current?.focus();
    return;
  }
  input.incidentRef.current?.focus();
}

function trackPartnerFormError(
  emailError: string | null,
  frameworkError: string | null,
  incidentError: string | null,
): void {
  if (emailError != null) {
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: readPartnerEmailErrorType(emailError),
        form: "design_partner",
      },
    });
    return;
  }
  if (frameworkError != null) {
    trackLandingEvent({
      name: "form_error",
      properties: {
        error_type: "empty_framework",
        form: "design_partner",
      },
    });
    return;
  }
  if (incidentError == null) {
    return;
  }
  trackLandingEvent({
    name: "form_error",
    properties: {
      error_type: "empty_incident",
      form: "design_partner",
    },
  });
}

function focusStatusMessage(statusRef: { current: HTMLElement | null }): void {
  setTimeout(() => {
    statusRef.current?.focus();
  }, STATUS_FOCUS_DELAY_MS);
}

function readPartnerField(formData: FormData, name: string): string {
  const value = formData.get(name);
  if (typeof value === "string") {
    return value;
  }
  return "";
}

function readPartnerEmailError(email: string): string | null {
  if (email === "") {
    return EMAIL_EMPTY_ERROR;
  }
  if (isPartnerEmailShape(email)) {
    return null;
  }
  return EMAIL_INVALID_ERROR;
}

function readPartnerFrameworkError(framework: string): string | null {
  if (framework === "") {
    return FRAMEWORK_EMPTY_ERROR;
  }
  return null;
}

function readPartnerIncidentError(incident: string): string | null {
  if (incident.trim() === "") {
    return LAST_INCIDENT_EMPTY_ERROR;
  }
  return null;
}

function readPartnerFrameworkProperty(value: string): LandingFormFramework {
  const normalized = value.trim().toLowerCase();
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

function readPartnerSaveErrorType(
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

function readPartnerEmailErrorType(
  error: string,
): "empty_email" | "invalid_email" {
  if (error === EMAIL_EMPTY_ERROR) {
    return "empty_email";
  }
  return "invalid_email";
}

function isPartnerEmailShape(email: string): boolean {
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
