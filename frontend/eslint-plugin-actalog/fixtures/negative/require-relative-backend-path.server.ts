import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";
import { getAppBindings as bridgedBindings } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

export function request(signal: AbortSignal, backendUrl: string, path: string) {
  const { httpClient: client } = readBindings();
  client.get(`${backendUrl}/api/health`, { signal });
  client.post(path, { signal });
  client.put("https://backend.test/api/uploads", { signal });
  client.patch("//backend.test/api/uploads", { signal });
  client.head("/\\backend.test", { signal });
  client.get("/\t/other.example", { signal });
  client.get("/\r\n/other.example", { signal });
  readBindings().httpClient("https://backend.test/api/health", { signal });
  const alias = client;
  alias("https://backend.test/api/health", { signal });
  client.query("https://backend.test/api/health", { signal });
  // @ts-expect-error TS2554: The fixture checks a missing path argument.
  readBindings().httpClient.get();
}
export function bridged(signal: AbortSignal) {
  bridgedBindings().httpClient.get("https://backend.test", { signal });
  bridge.getAppBindings().httpClient.get("https://backend.test", { signal });
  const { getAppBindings: viaBridge } = bridge;
  viaBridge().httpClient.get("https://backend.test", { signal });
  const { getAppBindings } = bridge;
  getAppBindings().httpClient.get("https://backend.test", { signal });
}
