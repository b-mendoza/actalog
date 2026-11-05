import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";

import type { EarlyAccessInput } from "#/domains/landing/early-access.mod";
import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import {
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
  readDesignPartnerIncidentError,
  readEarlyAccessEmailError,
  readEarlyAccessEmailErrorType,
  readEarlyAccessField,
  readEarlyAccessFrameworkError,
  readEarlyAccessFrameworkProperty,
  readEarlyAccessSaveErrorType,
} from "#/domains/landing/early-access-form.mod";
import type { LandingEvent } from "#/domains/landing/landing-analytics.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  DESIGN_PARTNER_EMAIL_HINT,
  DESIGN_PARTNER_HEADING,
  DESIGN_PARTNER_OFFER,
  DESIGN_PARTNER_PRIVACY_NOTICE,
  EARLY_ACCESS_SAVE_FAILED_STATUS,
  EARLY_ACCESS_STORED_STATUS,
  EARLY_ACCESS_SUBMITTING_STATUS,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  EMAIL_FIELD_LABEL,
  FRAMEWORK_EMPTY_ERROR,
  FRAMEWORK_FIELD_LABEL,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_EMPTY_ERROR,
  LAST_INCIDENT_FIELD_LABEL,
  PRIMARY_CTA_LABEL,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  readPrivacyMailtoHref,
  readPrivacyRemovalLine,
} from "#/domains/landing/landing-labels.mod";

export function DesignPartnerForm(
  props: Readonly<{
    contactUrl: string;
    isAvailable: boolean;
    privacyContactEmail: string;
  }>,
) {
  if (!props.isAvailable) {
    const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
    return (
      <section
        aria-labelledby="design-partner-heading"
        className="flex max-w-[680px] flex-col gap-4"
        id="design-partner"
      >
        <h2
          className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
          id="design-partner-heading"
        >
          {DESIGN_PARTNER_HEADING}
        </h2>
        <p className="max-w-[68ch] text-base leading-[1.625]">
          {DESIGN_PARTNER_OFFER}
        </p>
        <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
          {EARLY_ACCESS_UNAVAILABLE_STATUS}
        </p>
        <p>
          <a
            className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
            data-landing-cta="primary_design_partner"
            data-landing-cta-location="design_partner"
            href={readPrimaryCtaHref(props.contactUrl)}
            rel="noreferrer"
            onClick={() => {
              trackLandingEvent({
                name: "form_unavailable",
                properties: { form: "design_partner" },
              });
            }}
          >
            {readPrimaryCtaLabel(props.contactUrl)}
          </a>
        </p>
        {privacyMailto != null && (
          <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
            <a
              className="landing-focusable landing-inline-link"
              href={privacyMailto}
            >
              {props.privacyContactEmail}
            </a>
          </p>
        )}
      </section>
    );
  }
  return (
    <DesignPartnerAvailableForm
      privacyContactEmail={props.privacyContactEmail}
    />
  );
}

function DesignPartnerAvailableForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const [emailError, setEmailError] = useState<string | null>(null);
  const [frameworkError, setFrameworkError] = useState<string | null>(null);
  const [incidentError, setIncidentError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isStored, setIsStored] = useState(false);
  const isReadOnly = isSubmitting || isStored;
  const emailRef = useRef<HTMLInputElement>(null);
  const frameworkRef = useRef<HTMLInputElement>(null);
  const incidentRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const privacyRemoval = readPrivacyRemovalLine(props.privacyContactEmail);
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  const emailDescribedBy = readPartnerEmailDescribedBy(emailError);
  const submitLabel = readPartnerSubmitLabel(isSubmitting);

  const onValidationFailure = (
    nextEmailError: string | null,
    nextFrameworkError: string | null,
    nextIncidentError: string | null,
  ): void => {
    let errorType: Extract<
      LandingEvent,
      { name: "form_error" }
    >["properties"]["error_type"] =
      nextIncidentError === LAST_INCIDENT_EMPTY_ERROR
        ? "empty_incident"
        : "validation";
    let field: HTMLInputElement | HTMLTextAreaElement | null =
      incidentRef.current;
    if (nextFrameworkError != null) {
      errorType =
        nextFrameworkError === FRAMEWORK_EMPTY_ERROR
          ? "empty_framework"
          : "validation";
      field = frameworkRef.current;
    }
    if (nextEmailError != null) {
      errorType = readEarlyAccessEmailErrorType(nextEmailError);
      field = emailRef.current;
    }
    trackLandingEvent({
      name: "form_error",
      properties: { error_type: errorType, form: "design_partner" },
    });
    field?.focus();
  };

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    setIsSubmitting(false);
    if (result.stored) {
      setIsStored(true);
      setStatus(EARLY_ACCESS_STORED_STATUS);
      trackLandingEvent({
        name: "form_submitted",
        properties: {
          form: "design_partner",
          framework: readEarlyAccessFrameworkProperty(input.framework, "other"),
        },
      });
    } else {
      submitLockRef.current = false;
      setStatus(EARLY_ACCESS_SAVE_FAILED_STATUS);
      trackLandingEvent({
        name: "form_error",
        properties: {
          error_type: readEarlyAccessSaveErrorType(result.reason),
          form: "design_partner",
        },
      });
    }
    const statusFocusDelayMs = 0;
    setTimeout(() => {
      statusRef.current?.focus();
    }, statusFocusDelayMs);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (isStored || submitLockRef.current) {
      return;
    }
    const formData = new FormData(event.currentTarget);
    const email = readEarlyAccessField(formData, "email");
    const framework = readEarlyAccessField(formData, "framework");
    const incident = readEarlyAccessField(formData, "incident");
    const honeypot = readEarlyAccessField(formData, HONEYPOT_FIELD_NAME);
    const nextEmailError = readEarlyAccessEmailError(email);
    const nextFrameworkError = readEarlyAccessFrameworkError(
      framework,
      "design_partner",
    );
    const nextIncidentError = readDesignPartnerIncidentError(incident);
    setEmailError(nextEmailError);
    setFrameworkError(nextFrameworkError);
    setIncidentError(nextIncidentError);
    if (
      nextEmailError != null ||
      nextFrameworkError != null ||
      nextIncidentError != null
    ) {
      setStatus("");
      onValidationFailure(
        nextEmailError,
        nextFrameworkError,
        nextIncidentError,
      );
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    void save({
      email,
      form: "design_partner",
      framework,
      honeypot,
      incident,
    });
  };

  return (
    <form
      noValidate
      aria-labelledby="design-partner-heading"
      className="flex max-w-[680px] flex-col gap-4"
      id="design-partner"
      onFocusCapture={() => {
        if (hasStartedRef.current) {
          return;
        }
        hasStartedRef.current = true;
        trackLandingEvent({
          name: "form_started",
          properties: { form: "design_partner" },
        });
      }}
      onSubmit={onSubmit}
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="design-partner-heading"
      >
        {DESIGN_PARTNER_HEADING}
      </h2>
      <p className="max-w-[68ch] text-base leading-[1.625]">
        {DESIGN_PARTNER_OFFER}
      </p>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        {DESIGN_PARTNER_PRIVACY_NOTICE} {privacyRemoval}
      </p>
      {privacyMailto != null && (
        <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
          <a
            className="landing-focusable landing-inline-link"
            href={privacyMailto}
          >
            {props.privacyContactEmail}
          </a>
        </p>
      )}
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-email"
        >
          {EMAIL_FIELD_LABEL}
        </label>
        <input
          ref={emailRef}
          required
          aria-describedby={emailDescribedBy}
          aria-invalid={emailError != null}
          autoComplete="email"
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-email"
          maxLength={EMAIL_MAX_LENGTH}
          name="email"
          placeholder="name@company.com"
          readOnly={isReadOnly}
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="partner-email-hint"
        >
          {DESIGN_PARTNER_EMAIL_HINT}
        </p>
        {emailError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-email-error"
          >
            {emailError}
          </p>
        )}
      </div>
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label htmlFor="partner-company-website">{HONEYPOT_FIELD_LABEL}</label>
        <input
          autoComplete="off"
          id="partner-company-website"
          name={HONEYPOT_FIELD_NAME}
          tabIndex={-1}
          type="text"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-framework"
        >
          {FRAMEWORK_FIELD_LABEL} (required)
        </label>
        <input
          ref={frameworkRef}
          required
          aria-invalid={frameworkError != null}
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-framework"
          maxLength={FRAMEWORK_MAX_LENGTH}
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          readOnly={isReadOnly}
          type="text"
          {...(frameworkError == null
            ? {}
            : { "aria-describedby": "partner-framework-error" })}
        />
        {frameworkError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-framework-error"
          >
            {frameworkError}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-incident"
        >
          {LAST_INCIDENT_FIELD_LABEL}
        </label>
        <textarea
          ref={incidentRef}
          required
          aria-invalid={incidentError != null}
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-24 w-full rounded-[6px] border px-3 py-2"
          id="partner-incident"
          maxLength={INCIDENT_MAX_LENGTH}
          name="incident"
          readOnly={isReadOnly}
          {...(incidentError == null
            ? {}
            : { "aria-describedby": "partner-incident-error" })}
        />
        {incidentError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-incident-error"
          >
            {incidentError}
          </p>
        )}
      </div>
      <button
        aria-disabled={isReadOnly}
        className="landing-focusable bg-actalog-accent text-actalog-primary-fg inline-flex min-h-11 min-w-11 items-center justify-center rounded-[6px] px-5 text-[length:0.875rem] leading-[1.43] font-medium"
        type="submit"
      >
        {submitLabel}
      </button>
      <output
        ref={statusRef}
        aria-live="polite"
        className="text-[length:0.875rem] leading-[1.43]"
        id="partner-status"
        tabIndex={-1}
      >
        {status}
      </output>
    </form>
  );
}

function readPartnerEmailDescribedBy(emailError: string | null): string {
  if (emailError == null) {
    return "partner-email-hint";
  }
  return "partner-email-hint partner-email-error";
}

function readPartnerSubmitLabel(isSubmitting: boolean): string {
  if (isSubmitting) {
    return EARLY_ACCESS_SUBMITTING_STATUS;
  }
  return PRIMARY_CTA_LABEL;
}
