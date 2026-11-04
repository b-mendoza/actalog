declare module "#/shared/middlewares/app-bindings/app-bindings.mod" {
  export function getAppBindings(): {
    httpClient: import("ky").KyInstance;
    telemetryHttpClient: import("ky").KyInstance;
  };
}

declare module "#/shared/libs/ky/http-client.mod.server" {
  export function createHttpClient(baseUrl: URL): import("ky").KyInstance;
}

declare module "#/shared/libs/ky/telemetry-http-client.mod.server" {
  export function createTelemetryHttpClient(
    baseUrl: URL,
  ): import("ky").KyInstance;
}
