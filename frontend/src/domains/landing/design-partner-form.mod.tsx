import { zodResolver } from "@hookform/resolvers/zod";
import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import type * as z from "zod";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";
import {
  designPartnerFormSchema,
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
  toFrameworkProperty,
} from "#/domains/landing/early-access-form.mod";
import type { LandingEventProperties } from "#/domains/landing/landing-analytics.mod";
import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";

const DESIGN_PARTNER_FORM_OPTIONS = {
  resolver: zodResolver(designPartnerFormSchema),
  defaultValues: {
    form: "design_partner",
  },
  reValidateMode: "onSubmit",
} as const;
const FORM_STARTED_PROPERTIES = { form: "design_partner" } as const;
const FRAMEWORK_ERROR_PROPS = { "aria-describedby": "partner-framework-error" };
const INCIDENT_ERROR_PROPS = { "aria-describedby": "partner-incident-error" };

export function DesignPartnerForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const defaultValues = structuredClone(
    DESIGN_PARTNER_FORM_OPTIONS.defaultValues,
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<
    z.input<typeof designPartnerFormSchema>,
    unknown,
    z.output<typeof designPartnerFormSchema>
  >({ ...DESIGN_PARTNER_FORM_OPTIONS, defaultValues });
  const emailError = errors.email;
  const frameworkError = errors.framework;
  const incidentError = errors.incident;
  const { ref: emailRef, ...emailField } = register("email");
  const { ref: companyWebsiteRef, ...companyWebsiteField } =
    register("companyWebsite");
  const { ref: frameworkRef, ...frameworkField } = register("framework");
  const { ref: incidentRef, ...incidentField } = register("incident");
  const isReadOnly = isSubmitting || isSubmitSuccessful;
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  // Resolver validation yields before saving, so state alone cannot lock two synchronous submits.
  const submitLockRef = useRef(false);
  const [status, setStatus] = useState("");
  const emailDescribedBy = readPartnerEmailDescribedBy(emailError != null);
  const submitLabel = isSubmitting
    ? "Sending…"
    : "Talk about your last incident";

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    if (result.stored) {
      setStatus("Thanks. We stored this on the early access list.");
      trackLandingEvent("form_submitted", {
        form: "design_partner",
        framework: toFrameworkProperty(input.framework),
      });
    } else {
      // A resolved storage failure must not mark the form as successfully submitted.
      setError("root.server", { type: result.reason });
      submitLockRef.current = false;
      setStatus(
        "We could not save that. Try again, or reach us on X or LinkedIn.",
      );
      trackLandingEvent("form_error", {
        error_type: result.reason === "invalid" ? "validation" : result.reason,
        form: "design_partner",
      });
    }
    const statusFocusDelayMs = 0;
    setTimeout(() => {
      statusRef.current?.focus();
    }, statusFocusDelayMs);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    void handleSubmit(save, (fieldErrors) => {
      submitLockRef.current = false;
      setStatus("");
      let errorType: LandingEventProperties["form_error"]["error_type"] =
        "validation";
      if (fieldErrors.email != null) {
        errorType =
          fieldErrors.email.type === "too_small"
            ? "empty_email"
            : "invalid_email";
      } else if (fieldErrors.framework?.type === "too_small") {
        errorType = "empty_framework";
      } else if (
        fieldErrors.incident?.type === "too_small" &&
        fieldErrors.framework == null
      ) {
        errorType = "empty_incident";
      }
      trackLandingEvent("form_error", {
        error_type: errorType,
        form: "design_partner",
      });
    })(event);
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
        trackLandingEvent("form_started", FORM_STARTED_PROPERTIES);
      }}
      onSubmit={onSubmit}
    >
      <h2
        className="text-[length:1.75rem] leading-[1.22] font-semibold tracking-[-0.01em] wrap-anywhere md:text-[length:2.25rem]"
        id="design-partner-heading"
      >
        Help shape it
      </h2>
      <p className="max-w-[68ch] text-base leading-[1.625]">
        A 30-minute conversation about your last agent incident. No cost. Early
        access when a build exists.
      </p>
      <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
        We store your email, stack, and the incident you describe only to run
        the design-partner program. We do not sell this. We keep it until you
        ask us to delete it. Write to {props.privacyContactEmail} to be removed.
      </p>
      <p className="text-actalog-text-secondary max-w-[68ch] text-[length:0.875rem] leading-[1.43]">
        <a
          className="landing-focusable landing-inline-link"
          href={`mailto:${props.privacyContactEmail}`}
        >
          {props.privacyContactEmail}
        </a>
      </p>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-email"
        >
          Email (required)
        </label>
        <input
          required
          aria-describedby={emailDescribedBy}
          aria-invalid={emailError != null}
          autoComplete="email"
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-email"
          maxLength={EMAIL_MAX_LENGTH}
          {...emailField}
          ref={emailRef}
          placeholder="name@company.com"
          readOnly={isReadOnly}
          type="email"
        />
        <p
          className="text-actalog-text-secondary text-[length:0.875rem] leading-[1.43]"
          id="partner-email-hint"
        >
          We use this only to run the design-partner program.
        </p>
        {emailError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-email-error"
          >
            {emailError.message}
          </p>
        )}
      </div>
      <div
        aria-hidden="true"
        className="absolute -left-[10000px] h-px w-px overflow-hidden"
      >
        <label htmlFor="partner-company-website">Leave this field empty</label>
        <input
          autoComplete="off"
          id="partner-company-website"
          {...companyWebsiteField}
          ref={companyWebsiteRef}
          tabIndex={-1}
          type="text"
        />
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-framework"
        >
          Which agent or framework do you use? (required)
        </label>
        <input
          required
          aria-invalid={frameworkError != null}
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-11 w-full rounded-[6px] border px-3"
          id="partner-framework"
          maxLength={FRAMEWORK_MAX_LENGTH}
          {...frameworkField}
          ref={frameworkRef}
          placeholder="Claude Code, Cursor, Codex"
          readOnly={isReadOnly}
          type="text"
          {...(frameworkError == null ? {} : FRAMEWORK_ERROR_PROPS)}
        />
        {frameworkError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-framework-error"
          >
            {frameworkError.message}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <label
          className="text-[length:0.875rem] leading-[1.43] font-medium"
          htmlFor="partner-incident"
        >
          What was the last agent mistake that cost you time? (required)
        </label>
        <textarea
          required
          aria-invalid={incidentError != null}
          className="landing-focusable landing-placeholder border-actalog-input-border bg-actalog-surface text-actalog-text aria-invalid:border-actalog-error min-h-24 w-full rounded-[6px] border px-3 py-2"
          id="partner-incident"
          maxLength={INCIDENT_MAX_LENGTH}
          {...incidentField}
          ref={incidentRef}
          readOnly={isReadOnly}
          {...(incidentError == null ? {} : INCIDENT_ERROR_PROPS)}
        />
        {incidentError != null && (
          <p
            className="text-actalog-error text-[length:0.875rem] leading-[1.43]"
            id="partner-incident-error"
          >
            {incidentError.message}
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

function readPartnerEmailDescribedBy(hasError: boolean): string {
  if (hasError) {
    return "partner-email-hint partner-email-error";
  }
  return "partner-email-hint";
}
