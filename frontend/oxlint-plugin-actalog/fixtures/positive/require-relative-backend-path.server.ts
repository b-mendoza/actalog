import type { KyInstance } from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as wrappedBindings } from "./require-relative-backend-path.server.ts";

export function request(signal: AbortSignal, id: string) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.post(`/api/uploads/${id}`, { signal });
  client.patch("/", { signal });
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
}
