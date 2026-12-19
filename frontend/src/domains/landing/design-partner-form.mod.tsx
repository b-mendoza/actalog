import { zodResolver } from "@hookform/resolvers/zod";
import type { SyntheticEvent } from "react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useForm } from "react-hook-form";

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

const FORM_STARTED_PROPERTIES = { form: "design_partner" } as const;
const STATUS_MESSAGES = {
  error: "We could not save that. Try again.",
  idle: "",
  success: "Thanks. We stored this on the early access list.",
} as const;

export function DesignPartnerForm(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isSubmitSuccessful },
    // eslint-disable-next-line actalog/no-function-scope-static-literal -- TypeScript infers the form types only from inline options. A module constant needs explicit type arguments.
  } = useForm({
    resolver: zodResolver(designPartnerFormSchema),
    defaultValues: {
      form: "design_partner",
    },
    reValidateMode: "onSubmit",
  });
  const emailError = errors.email;
  const frameworkError = errors.framework;
  const incidentError = errors.incident;
  const isReadOnly = isSubmitting || isSubmitSuccessful;
  const statusRef = useRef<HTMLOutputElement>(null);
  const hasStartedRef = useRef(false);
  // Resolver validation yields before saving, so state alone cannot lock two synchronous submits.
  const submitLockRef = useRef(false);
  const [statusTone, setStatusTone] = useState<"idle" | "error" | "success">(
    "idle",
  );
  const emailDescribedBy = readErrorId(emailError, "partner-email-error");
  const frameworkDescribedBy = readErrorId(
    frameworkError,
    "partner-framework-error",
  );
  const incidentDescribedBy = readErrorId(
    incidentError,
    "partner-incident-error",
  );
  const submitLabel = isSubmitting ? "Sending…" : "Send my application";

  const save = async (input: EarlyAccessInput): Promise<void> => {
    const result = await requestEarlyAccess(input);
    if (result.stored) {
      trackLandingEvent("form_submitted", {
        form: "design_partner",
        framework: toFrameworkProperty(input.framework),
      });
    } else {
      // A resolved storage failure must not mark the form as successfully submitted.
      setError("root.server", { type: result.reason });
      submitLockRef.current = false;
      trackLandingEvent("form_error", {
        error_type: result.reason === "invalid" ? "validation" : result.reason,
        form: "design_partner",
      });
    }
    // eslint-disable-next-line @eslint-react/dom-no-flush-sync -- Empty <output> has display:none in CSS, so React must commit the status text before focus().
    flushSync(() => {
      setStatusTone(result.stored ? "success" : "error");
    });
    statusRef.current?.focus();
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    void handleSubmit(save, (fieldErrors) => {
      submitLockRef.current = false;
      setStatusTone("idle");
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
      data-layout="signup-form"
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
      <p className="text-actalog-text-secondary text-landing-small hidden noscript:block">
        Enable JavaScript to send this form.
      </p>
      <div className="noscript:hidden">
        <div data-layout="signup-fields">
          <div>
            <label htmlFor="partner-email">Email (required)</label>
            <input
              {...register("email")}
              required
              aria-describedby={emailDescribedBy}
              aria-invalid={emailError != null}
              autoComplete="email"
              className="landing-field landing-focusable"
              id="partner-email"
              maxLength={EMAIL_MAX_LENGTH}
              placeholder="name@company.com"
              readOnly={isReadOnly}
              type="email"
            />
            {emailError != null && (
              <p
                className="text-actalog-error text-landing-small"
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
            <label htmlFor="partner-company-website">
              Leave this field empty
            </label>
            <input
              {...register("companyWebsite")}
              autoComplete="off"
              id="partner-company-website"
              tabIndex={-1}
              type="text"
            />
          </div>
          <div>
            <label htmlFor="partner-framework">
              Which agent or framework do you use? (required)
            </label>
            <input
              {...register("framework")}
              required
              aria-describedby={frameworkDescribedBy}
              aria-invalid={frameworkError != null}
              className="landing-field landing-focusable"
              id="partner-framework"
              list="partner-frameworks"
              maxLength={FRAMEWORK_MAX_LENGTH}
              placeholder="Claude Code, Cursor, Codex"
              readOnly={isReadOnly}
              type="text"
            />
            {frameworkError != null && (
              <p
                className="text-actalog-error text-landing-small"
                id="partner-framework-error"
              >
                {frameworkError.message}
              </p>
            )}
            <datalist id="partner-frameworks">
              <option value="Claude Code">Claude Code</option>
              <option value="Cursor">Cursor</option>
              <option value="Codex">Codex</option>
              <option value="LangGraph">LangGraph</option>
            </datalist>
          </div>
          <div>
            <label htmlFor="partner-incident">
              What was the last agent mistake that cost you time? (required)
            </label>
            <textarea
              {...register("incident")}
              required
              aria-describedby={incidentDescribedBy}
              aria-invalid={incidentError != null}
              className="landing-field landing-focusable"
              id="partner-incident"
              maxLength={INCIDENT_MAX_LENGTH}
              readOnly={isReadOnly}
              rows={4}
            />
            {incidentError != null && (
              <p
                className="text-actalog-error text-landing-small"
                id="partner-incident-error"
              >
                {incidentError.message}
              </p>
            )}
          </div>
          <button
            aria-disabled={isReadOnly}
            className="landing-secondary landing-focusable noscript:hidden"
            type="submit"
          >
            {submitLabel}
          </button>
        </div>
      </div>
      <output
        ref={statusRef}
        aria-live="polite"
        className={readPartnerStatusClassName(statusTone)}
        id="partner-status"
        tabIndex={-1}
      >
        {STATUS_MESSAGES[statusTone]}
      </output>
      <p className="text-actalog-text-secondary text-landing-small">
        We store your email, tool name and incident description only to run the
        design-partner program. We do not sell this data. We keep it until you
        request deletion. For removal, email{" "}
        <a
          className="landing-focusable landing-inline-link"
          href={`mailto:${props.privacyContactEmail}`}
        >
          {props.privacyContactEmail}
        </a>
        .
      </p>
    </form>
  );
}

function readErrorId(error: unknown, id: string): string | undefined {
  return error == null ? undefined : id;
}

function readPartnerStatusClassName(
  tone: "idle" | "error" | "success",
): string {
  if (tone === "error") {
    return "landing-focusable text-actalog-error text-landing-small";
  }
  if (tone === "success") {
    return "landing-focusable text-actalog-pass text-landing-small";
  }
  return "landing-focusable text-landing-small";
}
