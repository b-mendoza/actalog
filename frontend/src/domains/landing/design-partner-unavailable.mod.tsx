import { trackLandingEvent } from "#/domains/landing/landing-analytics.mod";
import {
  DESIGN_PARTNER_HEADING,
  DESIGN_PARTNER_OFFER,
  EARLY_ACCESS_UNAVAILABLE_STATUS,
  readPrimaryCtaHref,
  readPrimaryCtaLabel,
  readPrivacyMailtoHref,
} from "#/domains/landing/landing-labels.mod";

export function DesignPartnerUnavailable(
  props: Readonly<{ contactUrl: string; privacyContactEmail: string }>,
) {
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
          onClick={trackUnavailablePartnerCta}
        >
          {readPrimaryCtaLabel(props.contactUrl)}
        </a>
      </p>
      <PartnerUnavailablePrivacy
        privacyContactEmail={props.privacyContactEmail}
      />
    </section>
  );
}

function trackUnavailablePartnerCta(): void {
  trackLandingEvent({
    name: "form_unavailable",
    properties: { form: "design_partner" },
  });
}

function PartnerUnavailablePrivacy(
  props: Readonly<{ privacyContactEmail: string }>,
) {
  const privacyMailto = readPrivacyMailtoHref(props.privacyContactEmail);
  if (privacyMailto == null) {
    return null;
  }
  return (
    <p className="text-actalog-text-secondary max-w-[68ch] text-base leading-[1.625]">
      <a className="landing-focusable landing-inline-link" href={privacyMailto}>
        {props.privacyContactEmail}
      </a>
    </p>
  );
}
