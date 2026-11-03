import { expect, test } from "vitest";

import { parseEarlyAccessInput } from "#/domains/landing/early-access-input.mod.server";

test("a valid waitlist payload is accepted", () => {
  expect(
    parseEarlyAccessInput({
      email: "name@company.com",
      form: "waitlist",
      framework: "Claude Code",
      honeypot: "",
      incident: "",
    }),
  ).toStrictEqual({
    email: "name@company.com",
    form: "waitlist",
    framework: "Claude Code",
    honeypot: "",
    incident: "",
  });
});

test("a filled honeypot is rejected", () => {
  expect(
    parseEarlyAccessInput({
      email: "name@company.com",
      form: "waitlist",
      framework: "",
      honeypot: "https://spam.test",
      incident: "",
    }),
  ).toBeNull();
});

test("an invalid email is rejected", () => {
  expect(
    parseEarlyAccessInput({
      email: "not-an-email",
      form: "waitlist",
      framework: "",
      honeypot: "",
      incident: "",
    }),
  ).toBeNull();
});
