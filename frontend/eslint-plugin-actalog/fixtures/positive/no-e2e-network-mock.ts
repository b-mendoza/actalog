declare const page: {
  route(): void;
  unroute(): void;
  router(): void;
  [key: string]: () => void;
};
declare function route(): void;
declare const router: { route(path: string): void };
declare const store: { save(): void };
const routeKey = "save";
route();
page.unroute();
page.router();
router.route("/x");
store[routeKey]();
export function checkStore() {
  const route = "save";
  store[route]();
}

import type { Page } from "@playwright/test";
declare const realPage: Page;
void realPage.goto("/");
