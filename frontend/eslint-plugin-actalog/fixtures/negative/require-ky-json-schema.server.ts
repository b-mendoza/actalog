import type { KyInstance } from "ky";
import request from "ky";
import * as kyModule from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export function load(signal: AbortSignal) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.get("/api/health", { signal }).json();
  readBindings().httpClient("/api/health", { signal }).json();
  client.query("/api/health", { signal }).json();
  request("/api/health").json();
  request.get("/api/health").json();
  const fetchJson = request;
  fetchJson.post("/api/uploads")["json"]();
  kyModule.default("/api/health").json();
}
export function loadTyped(c: KyInstance) {
  return c.get("/api/health").json();
}
export function loadStored() {
  const stored = request("/api/health");
  return stored.json();
}
