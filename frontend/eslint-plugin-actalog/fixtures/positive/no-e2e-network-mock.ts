declare const page: {
  route(): void;
  unroute(): void;
  router(): void;
  [key: string]: () => void;
};
declare function route(): void;
declare const router: { route(path: string): void };
route();
page.unroute();
page.router();
router.route("/x");
