import type { KyInstance, Options } from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as wrappedBindings } from "./accepted.mod.server.ts";
import * as bridge from "./accepted.mod.server.ts";

export function request(signal: AbortSignal, options: Options) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.get("/api/health", { signal });
  client.post("/api/uploads", { ...options, signal: signal ?? null });
  client.patch("/api/uploads", { signal, ["timeout"]: 100 });
  client.delete("/api/uploads", { signal: null });
}
export function unrelated(
  client: KyInstance,
  readBindings: () => { httpClient: KyInstance },
) {
  client.get("/api/health");
  readBindings().httpClient.get("/api/health");
}
export const getAppBindings = readBindings;
export function wrapped() {
  wrappedBindings().httpClient.get("/api/health");
  const { getAppBindings: viaBridge } = bridge;
  viaBridge().httpClient.get("/api/health");
  const { getAppBindings } = bridge;
  getAppBindings().httpClient.get("/api/health");
}
