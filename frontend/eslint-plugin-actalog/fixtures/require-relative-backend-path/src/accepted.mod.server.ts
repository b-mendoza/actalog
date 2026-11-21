import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export function request(signal: AbortSignal, id: string) {
  const bindings = readBindings();
  const { httpClient: client } = bindings;
  client.post(`/api/uploads/${id}`, { signal });
  client.patch("/", { signal });
}
