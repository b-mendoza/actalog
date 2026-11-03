import { expect, test } from "vitest";

import {
  isAuthorizedLandingPageUrl,
  readAuthorizedLandingHost,
  shouldCaptureLandingAnalytics,
} from "#/domains/landing/landing-site-environment.mod";

test("production captures when a project token is set", () => {
  expect(
    shouldCaptureLandingAnalytics({
      captureNonProduction: false,
      projectToken: "phc_test_public_token",
      siteEnvironment: "production",
    }),
  ).toBe(true);
});

test("preview and development do not capture unless explicitly enabled", () => {
  expect(
    shouldCaptureLandingAnalytics({
      captureNonProduction: false,
      projectToken: "phc_test_public_token",
      siteEnvironment: "preview",
    }),
  ).toBe(false);
  expect(
    shouldCaptureLandingAnalytics({
      captureNonProduction: true,
      projectToken: "phc_test_public_token",
      siteEnvironment: "preview",
    }),
  ).toBe(true);
  expect(
    shouldCaptureLandingAnalytics({
      captureNonProduction: false,
      projectToken: "phc_test_public_token",
      siteEnvironment: "development",
    }),
  ).toBe(false);
});

test("an empty token never captures", () => {
  expect(
    shouldCaptureLandingAnalytics({
      captureNonProduction: true,
      projectToken: "",
      siteEnvironment: "production",
    }),
  ).toBe(false);
});

test("an authorized host accepts only that host", () => {
  expect(readAuthorizedLandingHost("https://actalog.com")).toBe("actalog.com");
  expect(readAuthorizedLandingHost("")).toBe("");
  expect(
    isAuthorizedLandingPageUrl("https://actalog.com/path", "actalog.com"),
  ).toBe(true);
  expect(
    isAuthorizedLandingPageUrl(
      "https://preview.vercel.app/path",
      "actalog.com",
    ),
  ).toBe(false);
  expect(isAuthorizedLandingPageUrl("https://preview.vercel.app/", "")).toBe(
    true,
  );
});
