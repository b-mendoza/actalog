import { getAppBindings as readBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export function request(signal: AbortSignal, backendUrl: string, path: string) {
  const { httpClient: client } = readBindings();
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `client.get`
  client.get(`${backendUrl}/api/health`, { signal });
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `client.post`
  client.post(path, { signal });
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `client.put`
  client.put("https://backend.test/api/uploads", { signal });
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `client.patch`
  client.patch("//backend.test/api/uploads", { signal });
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `client.head`
  client.head("/\\backend.test", { signal });
  // @ts-expect-error TS2554: The fixture checks a missing path argument.
  // eslint-disable-next-line actalog/require-relative-backend-path -- relativePath `readBindings().httpClient.get`
  readBindings().httpClient.get();
}
