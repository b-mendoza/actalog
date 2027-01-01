import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import * as Result from "effect/Result";
import * as Schema from "effect/Schema";
import { expect, test } from "vitest";

import {
  designPartnerFormSchema,
  earlyAccessInputSchema,
  EMAIL_MAX_LENGTH,
  FRAMEWORK_MAX_LENGTH,
  INCIDENT_MAX_LENGTH,
  waitlistFormSchema,
} from "#/domains/landing/early-access-form.mod";

const VALID_EMAIL = "founder@company.com";
const VALID_WAITLIST_INPUT = {
  companyWebsite: "",
  email: VALID_EMAIL,
  form: "waitlist" as const,
  framework: "Cursor",
};
const VALID_DESIGN_PARTNER_INPUT = {
  companyWebsite: "",
  email: VALID_EMAIL,
  form: "design_partner" as const,
  framework: "Claude Code",
  incident: "Agent deleted a migration before review.",
};

const RESOLVER_OPTIONS = {
  fields: {},
  shouldUseNativeValidation: false,
};

const EMAIL_DOMAIN_SUFFIX = "@example.com";
const BLANK_SPACE_COUNT = 3;
const BLANK_FRAMEWORK = " ".repeat(BLANK_SPACE_COUNT);

function emailWithLength(length: number): string {
  const localPartLength = length - EMAIL_DOMAIN_SUFFIX.length;
  return `${"a".repeat(localPartLength)}${EMAIL_DOMAIN_SUFFIX}`;
}

test("waitlistFormSchema and designPartnerFormSchema normalize valid inputs", () => {
  const waitlistResult = Schema.decodeUnknownResult(waitlistFormSchema)({
    companyWebsite: "  https://ignored-at-form-layer.example  ",
    email: VALID_EMAIL,
    form: "waitlist",
    framework: "  Cursor \t\n ",
  });
  expect.assert(Result.isSuccess(waitlistResult));
  expect(waitlistResult.success).toStrictEqual({
    companyWebsite: "https://ignored-at-form-layer.example",
    email: VALID_EMAIL,
    form: "waitlist",
    framework: "Cursor",
  });

  const partnerResult = Schema.decodeUnknownResult(designPartnerFormSchema)({
    companyWebsite: "  https://ignored-at-form-layer.example  ",
    email: VALID_EMAIL,
    form: "design_partner",
    framework: "  Claude Code  ",
    incident: "\n  Agent retried a destructive tool call. \t ",
  });
  expect.assert(Result.isSuccess(partnerResult));
  expect(partnerResult.success).toStrictEqual({
    companyWebsite: "https://ignored-at-form-layer.example",
    email: VALID_EMAIL,
    form: "design_partner",
    framework: "Claude Code",
    incident: "Agent retried a destructive tool call.",
  });
});

test("waitlist accepts an empty framework string but rejects a missing required string key", () => {
  const emptyFramework = Schema.decodeUnknownResult(waitlistFormSchema)({
    ...VALID_WAITLIST_INPUT,
    framework: BLANK_FRAMEWORK,
  });
  expect.assert(Result.isSuccess(emptyFramework));
  expect(emptyFramework.success.framework).toBe("");

  const { framework: _omittedFramework, ...missingFramework } =
    VALID_WAITLIST_INPUT;
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)(missingFramework),
    ),
  ).toBe(true);

  const { email: _omittedEmail, ...missingEmail } = VALID_WAITLIST_INPUT;
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)(missingEmail),
    ),
  ).toBe(true);

  const { companyWebsite: _omittedWebsite, ...missingWebsite } =
    VALID_WAITLIST_INPUT;
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)(missingWebsite),
    ),
  ).toBe(true);

  const { incident: _omittedIncident, ...missingIncident } =
    VALID_DESIGN_PARTNER_INPUT;
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(designPartnerFormSchema)(missingIncident),
    ),
  ).toBe(true);
});

test("waitlist resolver returns exact email and framework messages without echoing values", async () => {
  const waitlistResolver = effectTsResolver(waitlistFormSchema);

  const emptyEmailResult = await waitlistResolver(
    { ...VALID_WAITLIST_INPUT, email: "" },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(emptyEmailResult.errors.email?.message).toBe(
    "Enter an email address.",
  );

  const invalidEmailValue = "not-an-email-secret-42";
  const invalidEmailResult = await waitlistResolver(
    { ...VALID_WAITLIST_INPUT, email: invalidEmailValue },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(invalidEmailResult.errors.email?.message).toBe(
    "That email looks off. Check it and try again. Example: name@company.com",
  );
  expect(JSON.stringify(invalidEmailResult.errors)).not.toContain(
    invalidEmailValue,
  );

  const overlongEmailValue = emailWithLength(EMAIL_MAX_LENGTH + 1);
  const overlongEmailResult = await waitlistResolver(
    { ...VALID_WAITLIST_INPUT, email: overlongEmailValue },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(overlongEmailResult.errors.email?.message).toBe(
    "Use an email address with 254 characters or fewer.",
  );
  expect(JSON.stringify(overlongEmailResult.errors)).not.toContain(
    overlongEmailValue,
  );

  const overlongFrameworkValue = "f".repeat(FRAMEWORK_MAX_LENGTH + 1);
  const overlongFrameworkResult = await waitlistResolver(
    { ...VALID_WAITLIST_INPUT, framework: overlongFrameworkValue },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(overlongFrameworkResult.errors.framework?.message).toBe(
    "Use a framework name with 120 characters or fewer.",
  );
  expect(JSON.stringify(overlongFrameworkResult.errors)).not.toContain(
    overlongFrameworkValue,
  );
});

test("partner and submission resolvers return exact messages without echoing values", async () => {
  const partnerResolver = effectTsResolver(designPartnerFormSchema);
  const submissionResolver = effectTsResolver(earlyAccessInputSchema);

  const overlongIncidentValue = "i".repeat(INCIDENT_MAX_LENGTH + 1);
  const overlongIncidentResult = await partnerResolver(
    { ...VALID_DESIGN_PARTNER_INPUT, incident: overlongIncidentValue },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(overlongIncidentResult.errors.incident?.message).toBe(
    "Use an incident description with 2000 characters or fewer.",
  );
  expect(JSON.stringify(overlongIncidentResult.errors)).not.toContain(
    overlongIncidentValue,
  );

  const missingPartnerFrameworkResult = await partnerResolver(
    { ...VALID_DESIGN_PARTNER_INPUT, framework: BLANK_FRAMEWORK },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(missingPartnerFrameworkResult.errors.framework?.message).toBe(
    "Say which agent or framework you use.",
  );

  const missingPartnerIncidentResult = await partnerResolver(
    { ...VALID_DESIGN_PARTNER_INPUT, incident: " \t\n " },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(missingPartnerIncidentResult.errors.incident?.message).toBe(
    "Describe the last agent mistake that cost you time.",
  );

  const honeypotValue = "https://spam-secret.example";
  const honeypotResult = await submissionResolver(
    { ...VALID_WAITLIST_INPUT, companyWebsite: honeypotValue },
    undefined,
    RESOLVER_OPTIONS,
  );
  expect(honeypotResult.errors.companyWebsite?.message).toBe(
    "The company website field must stay empty.",
  );
  expect(JSON.stringify(honeypotResult.errors)).not.toContain(honeypotValue);
});

test.each([
  ["leading whitespace", ` ${VALID_EMAIL}`],
  ["trailing whitespace", `${VALID_EMAIL} `],
  ["trailing characters", `${VALID_EMAIL}!extra`],
])("email is not trimmed and rejects %s", async (_case, invalidEmail) => {
  const waitlistResolver = effectTsResolver(waitlistFormSchema);

  const result = await waitlistResolver(
    { ...VALID_WAITLIST_INPUT, email: invalidEmail },
    undefined,
    RESOLVER_OPTIONS,
  );

  expect(result.errors.email?.message).toBe(
    "That email looks off. Check it and try again. Example: name@company.com",
  );
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        email: invalidEmail,
      }),
    ),
  ).toBe(true);
});

test("enforces exact length boundaries for email, trimmed framework, and trimmed incident", () => {
  const maxEmail = emailWithLength(EMAIL_MAX_LENGTH);
  const overMaxEmail = emailWithLength(EMAIL_MAX_LENGTH + 1);
  expect(
    Result.isSuccess(
      Schema.decodeUnknownResult(waitlistFormSchema)({
        ...VALID_WAITLIST_INPUT,
        email: maxEmail,
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)({
        ...VALID_WAITLIST_INPUT,
        email: overMaxEmail,
      }),
    ),
  ).toBe(true);

  const maxFramework = "a".repeat(FRAMEWORK_MAX_LENGTH);
  const overMaxFramework = "a".repeat(FRAMEWORK_MAX_LENGTH + 1);
  const maxFrameworkResult = Schema.decodeUnknownResult(waitlistFormSchema)({
    ...VALID_WAITLIST_INPUT,
    framework: `  ${maxFramework}  `,
  });
  expect.assert(Result.isSuccess(maxFrameworkResult));
  expect(maxFrameworkResult.success.framework).toBe(maxFramework);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)({
        ...VALID_WAITLIST_INPUT,
        framework: `  ${overMaxFramework}  `,
      }),
    ),
  ).toBe(true);

  const maxIncident = "b".repeat(INCIDENT_MAX_LENGTH);
  const overMaxIncident = "b".repeat(INCIDENT_MAX_LENGTH + 1);
  const maxIncidentResult = Schema.decodeUnknownResult(designPartnerFormSchema)(
    {
      ...VALID_DESIGN_PARTNER_INPUT,
      incident: `\n ${maxIncident} \t`,
    },
  );
  expect.assert(Result.isSuccess(maxIncidentResult));
  expect(maxIncidentResult.success.incident).toBe(maxIncident);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(designPartnerFormSchema)({
        ...VALID_DESIGN_PARTNER_INPUT,
        incident: `\n ${overMaxIncident} \t`,
      }),
    ),
  ).toBe(true);
});

test("rejects wrong form discriminant and wrong primitive types", () => {
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        form: "enterprise",
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(waitlistFormSchema)({
        ...VALID_WAITLIST_INPUT,
        form: "design_partner",
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(designPartnerFormSchema)({
        ...VALID_DESIGN_PARTNER_INPUT,
        form: "waitlist",
      }),
    ),
  ).toBe(true);

  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        email: 123,
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        framework: true,
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        companyWebsite: null,
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_DESIGN_PARTNER_INPUT,
        incident: 42,
      }),
    ),
  ).toBe(true);
});

test("strips extra fields from decoded waitlist and design partner submissions", () => {
  const waitlistResult = Schema.decodeUnknownResult(earlyAccessInputSchema)({
    ...VALID_WAITLIST_INPUT,
    unexpectedExtra: "drop-me",
  });
  expect.assert(Result.isSuccess(waitlistResult));
  expect(waitlistResult.success).toStrictEqual(VALID_WAITLIST_INPUT);
  expect(waitlistResult.success).not.toHaveProperty("unexpectedExtra");

  const partnerResult = Schema.decodeUnknownResult(earlyAccessInputSchema)({
    ...VALID_DESIGN_PARTNER_INPUT,
    unexpectedExtra: "drop-me",
  });
  expect.assert(Result.isSuccess(partnerResult));
  expect(partnerResult.success).toStrictEqual(VALID_DESIGN_PARTNER_INPUT);
  expect(partnerResult.success).not.toHaveProperty("unexpectedExtra");
});

test("accepts whitespace-only companyWebsite and rejects nonempty companyWebsite only in submission schema", () => {
  const whitespaceWaitlist = Schema.decodeUnknownResult(earlyAccessInputSchema)(
    {
      ...VALID_WAITLIST_INPUT,
      companyWebsite: " \t\n ",
    },
  );
  expect.assert(Result.isSuccess(whitespaceWaitlist));
  expect(whitespaceWaitlist.success.companyWebsite).toBe("");

  const whitespacePartner = Schema.decodeUnknownResult(earlyAccessInputSchema)({
    ...VALID_DESIGN_PARTNER_INPUT,
    companyWebsite: " \t\n ",
  });
  expect.assert(Result.isSuccess(whitespacePartner));
  expect(whitespacePartner.success.companyWebsite).toBe("");

  const nonemptyWaitlistForm = Schema.decodeUnknownResult(waitlistFormSchema)({
    ...VALID_WAITLIST_INPUT,
    companyWebsite: "  https://bot.example  ",
  });
  expect.assert(Result.isSuccess(nonemptyWaitlistForm));
  expect(nonemptyWaitlistForm.success.companyWebsite).toBe(
    "https://bot.example",
  );

  const nonemptyPartnerForm = Schema.decodeUnknownResult(
    designPartnerFormSchema,
  )({
    ...VALID_DESIGN_PARTNER_INPUT,
    companyWebsite: "  https://bot.example  ",
  });
  expect.assert(Result.isSuccess(nonemptyPartnerForm));
  expect(nonemptyPartnerForm.success.companyWebsite).toBe(
    "https://bot.example",
  );

  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_WAITLIST_INPUT,
        companyWebsite: "https://bot.example",
      }),
    ),
  ).toBe(true);
  expect(
    Result.isFailure(
      Schema.decodeUnknownResult(earlyAccessInputSchema)({
        ...VALID_DESIGN_PARTNER_INPUT,
        companyWebsite: "https://bot.example",
      }),
    ),
  ).toBe(true);
});
