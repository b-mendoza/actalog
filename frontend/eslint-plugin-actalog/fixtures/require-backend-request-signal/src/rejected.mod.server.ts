import type { Options } from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as bridgedBindings } from "../../support/reexports.ts";
import * as bridge from "../../support/reexports.ts";

export function request(signal: AbortSignal, options: Options, key: string) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `client.get`
  client.get("/api/health");
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `client.post`
  client.post("/api/uploads", {});
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `client.put`
  client.put("/api/uploads", options);
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `client.delete`
  client.delete("/api/uploads", { signal, ...options });
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `readBindings().httpClient.get`
  readBindings().httpClient.get("/api/health");
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `client.get`
  client.get("/api/health", { signal, [key]: null });
  const alias = client;
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `alias["get"]`
  alias["get"]("/api/health", {});
}
export function bridged() {
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `bridgedBindings().httpClient.get`
  bridgedBindings().httpClient.get("/api/health");
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `bridge.getAppBindings().httpClient.get`
  bridge.getAppBindings().httpClient.get("/api/health");
  const { getAppBindings: viaBridge } = bridge;
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `viaBridge().httpClient.get`
  viaBridge().httpClient.get("/api/health");
  const { getAppBindings } = bridge;
  // eslint-disable-next-line actalog/require-backend-request-signal -- missingSignal `getAppBindings().httpClient.get`
  getAppBindings().httpClient.get("/api/health");
}
