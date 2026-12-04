import type { BrowserContext, Page } from "@playwright/test";

interface AppPage extends Page {
  signIn(): Promise<void>;
}
interface OverridingPage extends Page {
  route(...args: Parameters<Page["route"]>): ReturnType<Page["route"]>;
}
declare const page: Page;
declare const context: BrowserContext;
declare const untyped: any;
declare const appPage: AppPage;
declare const routeOnly: Pick<Page, "route">;
declare const overridingPage: OverridingPage;
page.route("/x", () => undefined);
page.routeFromHAR("network.har");
page.routeWebSocket("/socket", () => undefined);
context.route("/x", () => undefined);
page["route"]("/x", () => undefined);
untyped.route("/x");
appPage.route("/x", () => undefined);
routeOnly.route("/x", () => undefined);
overridingPage.route("/x", () => undefined);
const key = "route";
page[key]("/x", () => undefined);
