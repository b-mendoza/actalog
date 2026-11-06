declare const page: {
  [key: string]: () => void;
  route(): void;
  routeFromHAR(): void;
  routeWebSocket(): void;
};
page.route();
page.routeFromHAR();
page.routeWebSocket();
page["route"]();
page["routeFromHAR"]();
page["routeWebSocket"]();
const route = "route";
const routeFromHAR = "routeFromHAR";
const routeWebSocket = "routeWebSocket";
page[route]();
page[routeFromHAR]();
page[routeWebSocket]();

export class Router {
  #route() {}
  call() {
    this.#route();
  }
}
