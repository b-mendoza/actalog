import { expect, test } from "vitest";
import * as z from "zod";

import {
  EMAIL_MAX_LENGTH,
  readEarlyAccessEmailError,
} from "#/domains/landing/early-access-form.mod";
import { EMAIL_INVALID_ERROR } from "#/domains/landing/landing-labels.mod";

const ONE_EXTRA_CHARACTER = 1;
const serverEmailSchema = z.email().max(EMAIL_MAX_LENGTH);

test.each([
  { email: "name@company.com", accepted: true },
  { email: "name@@company.com", accepted: false },
  { email: "", accepted: false },
  { email: " name@company.com", accepted: false },
  { email: "name@company.com ", accepted: false },
  { email: "name @company.com", accepted: false },
  { email: ".name@company.com", accepted: false },
  { email: "name.@company.com", accepted: false },
  { email: "first..last@company.com", accepted: false },
  { email: "first.last+tag@sub.company.com", accepted: true },
  { email: "o'connor@company.com", accepted: true },
  { email: "name@localhost", accepted: false },
  { email: "name@company.c", accepted: false },
  { email: "name@company.12", accepted: false },
  { email: "name@-company.com", accepted: false },
  { email: "name@company-.com", accepted: true },
  { email: '"name"@company.com', accepted: false },
  { email: "name@company.com\n", accepted: false },
  {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}`,
    accepted: false,
  },
  {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length - ONE_EXTRA_CHARACTER)}.com`,
    accepted: true,
  },
  {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`,
    accepted: true,
  },
  {
    email: `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`,
    accepted: false,
  },
])("client and storage email rules agree for $email", ({ email, accepted }) => {
  const isAcceptedByServer = serverEmailSchema.validate(email);
  expect(isAcceptedByServer).toBe(accepted);
  expect(readEarlyAccessEmailError(email) == null).toBe(isAcceptedByServer);
});

test("an email with two at signs needs a correction", () => {
  expect(readEarlyAccessEmailError("name@@company.com")).toBe(
    EMAIL_INVALID_ERROR,
  );
});

test("an email at the storage length limit is accepted", () => {
  const email = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length)}.com`;

  expect(readEarlyAccessEmailError(email)).toBeNull();
});

test("an email above the storage length limit needs a correction", () => {
  const email = `a@${"b".repeat(EMAIL_MAX_LENGTH - "a@.com".length + ONE_EXTRA_CHARACTER)}.com`;

  expect(readEarlyAccessEmailError(email)).toBe(
    `Use an email address with ${EMAIL_MAX_LENGTH} characters or fewer.`,
  );
});
