import { expect, test } from "@playwright/test";

const HTTP_OK = 200;
const JSON_LD_SCRIPT_COUNT = 2;
const SINGLE_HEAD_ENTRY = 1;
const HYDRATION_DIAGNOSTIC_PATTERN =
  /hydrat|mismatch|unclaimed|did not match|STRICT_[A-Z_]+|LAZY_ASSET_UNMAPPED|CLEANUP_IN_FORBIDDEN_SCOPE/iv;

const RETAIN_SERVER_NODES_SCRIPT = `(() => {
  const retained = { hero: null, terminalButton: null };
  globalThis.__actalogRetainedNodes = retained;
  const capture = () => {
    if (retained.hero === null) {
      retained.hero = document.querySelector("#hero-heading");
    }
    if (retained.terminalButton === null) {
      retained.terminalButton = document.querySelector(
        "button[data-landing-terminal-tab]",
      );
    }
    return retained.hero !== null && retained.terminalButton !== null;
  };
  if (capture()) {
    return;
  }
  const observer = new MutationObserver(() => {
    if (capture()) {
      observer.disconnect();
    }
  });
  observer.observe(document, { childList: true, subtree: true });
})();`;

const CHECK_RETAINED_NODES_SCRIPT = `(() => {
  const retained = globalThis.__actalogRetainedNodes;
  return {
    heroSame:
      retained != null &&
      retained.hero !== null &&
      retained.hero === document.querySelector("#hero-heading"),
    terminalButtonSame:
      retained != null &&
      retained.terminalButton !== null &&
      retained.terminalButton ===
        document.querySelector("button[data-landing-terminal-tab]"),
  };
})()`;

test("the server landing hydrates in place", async ({ page }) => {
  const pageErrors: string[] = [];
  const hydrationDiagnostics: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("console", (message) => {
    const messageType = message.type();
    if (messageType !== "warning" && messageType !== "error") {
      return;
    }
    const text = message.text();
    if (HYDRATION_DIAGNOSTIC_PATTERN.test(text)) {
      hydrationDiagnostics.push(text);
    }
  });
  await page.addInitScript({ content: RETAIN_SERVER_NODES_SCRIPT });

  const response = await page.goto("/");
  expect(response?.status()).toBe(HTTP_OK);
  const html = await response?.text();
  expect(html).toContain('id="hero-heading"');
  expect(html).toContain('id="design-partner"');
  expect(html).toContain('id="waitlist"');

  await expect(page.locator("head meta[charset]")).toHaveCount(
    SINGLE_HEAD_ENTRY,
  );
  await expect(
    page.locator('head link[rel="preload"][as="style"][href$=".css"]'),
  ).toHaveCount(SINGLE_HEAD_ENTRY);
  await expect(
    page.locator(
      'head link[rel="preload"][as="font"][type="font/woff2"][crossorigin="anonymous"][href$=".woff2"]',
    ),
  ).toHaveCount(SINGLE_HEAD_ENTRY);

  const logTab = page.getByRole("button", { name: "Log" });
  await logTab.click();
  await expect(logTab).toHaveAttribute("aria-pressed", "true");

  const waitlist = page.locator("#waitlist");
  await waitlist.getByRole("button").click();
  await expect(waitlist.getByLabel("Email (required)")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(waitlist.locator("#waitlist-email-error")).toBeVisible();

  const nodeIdentity = await page.evaluate(CHECK_RETAINED_NODES_SCRIPT);
  expect(nodeIdentity).toEqual({
    heroSame: true,
    terminalButtonSame: true,
  });
  expect(pageErrors).toEqual([]);
  expect(hydrationDiagnostics).toEqual([]);
});

test("the landing publishes canonical metadata", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://actalog.com/",
  );
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(
    JSON_LD_SCRIPT_COUNT,
  );
});

test("robots.txt publishes the sitemap URL", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(HTTP_OK);
  const body = await response.text();
  expect(body).toContain("Allow: /");
  expect(body).toContain("Sitemap: https://actalog.com/sitemap.xml");
});

test("sitemap.xml uses the public site URL", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.status()).toBe(HTTP_OK);
  expect(await response.text()).toContain("<loc>https://actalog.com/</loc>");
});

test("Light overrides a dark system theme; reload restores the system theme with neither radio selected", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByRole("radio", { name: "Light" }).check();

  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );

  await page.reload();

  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.getByRole("radio", { name: "Dark" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
});

test("Dark overrides a light system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/", { waitUntil: "networkidle" });
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.getByRole("radio", { name: "Dark" }).check();

  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Light" })).not.toBeChecked();
  await expect(page.locator("main")).toHaveCSS(
    "background-color",
    "rgb(11, 11, 12)",
  );
});
