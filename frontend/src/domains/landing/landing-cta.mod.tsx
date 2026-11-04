import { DesignPartnerForm } from "#/domains/landing/design-partner-form.mod";
import type { LandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { WaitlistForm } from "#/domains/landing/waitlist-form.mod";

export function LandingCta(
  props: Readonly<Omit<LandingPageData, "analytics" | "siteUrl">>,
) {
  return (
    <section
      aria-labelledby="cta-heading"
      className="mx-auto w-full max-w-[1200px] px-4 py-16 md:px-6 md:py-24"
      data-landing-section="cta"
      id="cta"
    >
      <h2 className="sr-only" id="cta-heading">
        Design partner and waitlist
      </h2>
      <div className="flex max-w-[680px] flex-col gap-12">
        <DesignPartnerForm
          contactUrl={props.contactUrl}
          isAvailable={props.isEarlyAccessAvailable}
          privacyContactEmail={props.privacyContactEmail}
        />
        <WaitlistForm
          isAvailable={props.isEarlyAccessAvailable}
          privacyContactEmail={props.privacyContactEmail}
        />
      </div>
    </section>
  );
}
