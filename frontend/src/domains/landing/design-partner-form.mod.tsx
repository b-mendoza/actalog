import { useRef, useState } from "react";

import { handlePartnerSubmit } from "#/domains/landing/design-partner-submit.mod";
import { DesignPartnerUnavailable } from "#/domains/landing/design-partner-unavailable.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  DESIGN_PARTNER_EMAIL_HINT,
  DESIGN_PARTNER_HEADING,
  DESIGN_PARTNER_OFFER,
  DESIGN_PARTNER_PRIVACY_NOTICE,
  EARLY_ACCESS_SUBMITTING_STATUS,
  EMAIL_FIELD_LABEL,
  FRAMEWORK_FIELD_LABEL,
  HONEYPOT_FIELD_LABEL,
  HONEYPOT_FIELD_NAME,
  LAST_INCIDENT_FIELD_LABEL,
  PRIMARY_CTA_LABEL,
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
    return (
      <DesignPartnerUnavailable
        contactUrl={props.contactUrl}
        privacyContactEmail={props.privacyContactEmail}
      />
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
  const emailRef = useRef<HTMLInputElement>(null);
  const frameworkRef = useRef<HTMLInputElement>(null);
  const incidentRef = useRef<HTMLTextAreaElement>(null);
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const emailDescribedBy = readPartnerEmailDescribedBy(emailError);
  const submitLabel = readPartnerSubmitLabel(isSubmitting);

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
        Object.assign(hasStartedRef, { current: true });
        trackLandingEvent({
          name: "form_started",
          properties: { form: "design_partner" },
        });
      }}
      onSubmit={(event) => {
        handlePartnerSubmit({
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
        });
      }}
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
      <PartnerPrivacyNote privacyContactEmail={props.privacyContactEmail} />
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
          className={readPartnerFieldClass(emailError)}
          id="partner-email"
          name="email"
          placeholder="name@company.com"
          readOnly={isStored}
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="partner-email-hint"
        >
          {DESIGN_PARTNER_EMAIL_HINT}
        </p>
        {emailError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-email-error"
          >
            {emailError}
          </p>
        )}
      </div>
      <PartnerHoneypotField />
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
          className={readPartnerFieldClass(frameworkError)}
          id="partner-framework"
          name="framework"
          placeholder="Claude Code, Cursor, Codex"
          readOnly={isStored}
          type="text"
          {...(frameworkError == null
            ? {}
            : { "aria-describedby": "partner-framework-error" })}
        />
        {frameworkError == null ? null : (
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
          className={readPartnerIncidentClass(incidentError)}
          id="partner-incident"
          name="incident"
          readOnly={isStored}
          {...(incidentError == null
            ? {}
            : { "aria-describedby": "partner-incident-error" })}
        />
        {incidentError == null ? null : (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-incident-error"
          >
            {incidentError}
          </p>
        )}
      </div>
      <button
        aria-disabled={isSubmitting || isStored}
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

function PartnerHoneypotField() {
  return (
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
  );
}

function PartnerPrivacyNote(props: Readonly<{ privacyContactEmail: string }>) {
  const privacyRemoval = readPrivacyRemovalLine(props.privacyContactEmail);
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  return (
    <>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        {DESIGN_PARTNER_PRIVACY_NOTICE} {privacyRemoval}
      </p>
      {privacyMailto == null ? null : (
        <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
          <a
            className="landing-focusable landing-inline-link"
            href={privacyMailto}
          >
            {props.privacyContactEmail}
          </a>
        </p>
      )}
    </>
  );
}

function readPartnerFieldClass(error: string | null): string {
  if (error == null) {
    return "landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3";
  }
  return "landing-focusable landing-placeholder border-actalog-error bg-actalog-surface text-actalog-text min-h-11 w-full rounded-[6px] border px-3";
}

function readPartnerIncidentClass(error: string | null): string {
  if (error == null) {
    return "landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text min-h-24 w-full rounded-[6px] border px-3 py-2";
  }
  return "landing-focusable landing-placeholder border-actalog-error bg-actalog-surface text-actalog-text min-h-24 w-full rounded-[6px] border px-3 py-2";
}
