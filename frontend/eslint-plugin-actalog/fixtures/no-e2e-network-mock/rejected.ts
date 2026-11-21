import type { BrowserContext, Page } from "@playwright/test";

interface OverridingPage extends Page {
  route(...args: Parameters<Page["route"]>): ReturnType<Page["route"]>;
}
declare const page: Page;
declare const context: BrowserContext;
declare const untyped: any;
declare const routeOnly: Pick<Page, "route">;
declare const overridingPage: OverridingPage;
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
page.routeFromHAR("network.har");
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
page.routeWebSocket("/socket", () => undefined);
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
context.route("/x", () => undefined);
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
page["route"]("/x", () => undefined);
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
untyped.route("/x");
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
routeOnly.route("/x", () => undefined);
// eslint-disable-next-line actalog/no-e2e-network-mock -- policy
overridingPage.route("/x", () => undefined);
