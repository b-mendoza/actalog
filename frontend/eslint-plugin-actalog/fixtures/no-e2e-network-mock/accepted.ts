import type { Page } from "@playwright/test";

declare const playwrightPage: Page;
declare const router: { route(path: string): void };
playwrightPage.unroute("/x");
router.route("/x");
