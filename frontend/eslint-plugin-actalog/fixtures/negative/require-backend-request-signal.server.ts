import type { Options } from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as bridgedBindings } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

export function request(signal: AbortSignal, options: Options, key: string) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.get("/api/health");
  client.post("/api/uploads", {});
  client.put("/api/uploads", options);
  client.delete("/api/uploads", { signal, ...options });
  readBindings().httpClient.get("/api/health");
  client.get("/api/health", { signal, [key]: null });
  const alias = client;
  alias["get"]("/api/health", {});
  readBindings().httpClient("/api/health");
  alias("/api/health");
  client.query("/api/health");
  const method = "query";
  client[method]("/api/health");
}
export function bridged() {
  bridgedBindings().httpClient.get("/api/health");
  bridge.getAppBindings().httpClient.get("/api/health");
  const { getAppBindings: viaBridge } = bridge;
  viaBridge().httpClient.get("/api/health");
  const { getAppBindings } = bridge;
  getAppBindings().httpClient.get("/api/health");
}
