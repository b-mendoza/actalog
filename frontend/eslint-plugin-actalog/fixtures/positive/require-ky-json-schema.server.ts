import request from "ky";
import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

type JsonReader = { json(): unknown };

export function load(signal: AbortSignal, schema: import("zod").ZodType) {
  const { httpClient: client } = readBindings();
  client.get("/api/health", { signal }).json(schema);
  client("/api/health", { signal }).json(schema);
  client.query("/api/health", { signal }).json(schema);
  request("/api/health").json(schema);
  request.post("/api/uploads").json(schema);
  const stored = request("/api/health");
  stored.json(schema);
}
export function unrelated(
  request: (path: string) => JsonReader,
  client: { get(path: string): JsonReader },
  response: Response,
  readBindings: () => { httpClient: { get(path: string): JsonReader } },
) {
  request("/api/health").json();
  client.get("/api/health").json();
  response.json();
  readBindings().httpClient.get("/api/health").json();
  new Request("/api/health").json();
  const lookAlike: JsonReader = { json: () => null };
  lookAlike.json();
}
