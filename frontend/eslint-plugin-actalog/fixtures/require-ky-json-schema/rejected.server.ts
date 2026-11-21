import type { KyInstance } from "ky";
import request from "ky";
import * as kyModule from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

type JsonReader = { json(): unknown };

export function load(signal: AbortSignal) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `client.get`
  (client.get("/api/health", { signal }) as JsonReader).json();
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `request`
  (request("/api/health") as JsonReader).json();
  const fetchJson = request;
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `fetchJson.post`
  (fetchJson.post("/api/uploads") as JsonReader)["json"]();
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `kyModule.default`
  kyModule.default("/api/health").json();
}
export function loadTyped(c: KyInstance) {
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `c.get`
  return c.get("/api/health").json();
}
export function loadStored() {
  const stored = request("/api/health");
  // eslint-disable-next-line actalog/require-ky-json-schema -- missingSchema `stored`
  return stored.json();
}
