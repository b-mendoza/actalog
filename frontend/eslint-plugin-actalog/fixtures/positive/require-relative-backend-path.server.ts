import type { KyInstance } from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as wrappedBindings } from "./require-relative-backend-path.server.ts";
import * as bridge from "./require-relative-backend-path.server.ts";

export function request(signal: AbortSignal, id: string) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.post(`/api/uploads/${id}`, { signal });
  client.patch("/", { signal });
  client("/api/health", { signal });
  client.query("/api/health", { signal });
  readBindings().valueOf();
}
export function unrelated(
  client: KyInstance,
  readBindings: () => { httpClient: KyInstance },
  path: string,
) {
  client.get(path);
  readBindings().httpClient.get(path);
}
export const getAppBindings = readBindings;
export function wrapped(path: string) {
  wrappedBindings().httpClient.get(path);
  const { getAppBindings: viaBridge } = bridge;
  viaBridge().httpClient.get(path);
  const { getAppBindings } = bridge;
  getAppBindings().httpClient.get(path);
}
