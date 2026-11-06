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
