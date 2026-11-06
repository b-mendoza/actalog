declare const page: {
  route(): void;
  unroute(): void;
  router(): void;
  [key: string]: () => void;
};
declare function route(): void;
route();
page.unroute();
page.router();
page[`route`]();
const method = "route";
page[method]();
