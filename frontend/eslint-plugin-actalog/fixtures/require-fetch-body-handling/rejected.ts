import { ResultAsync as Result } from "neverthrow";
export async function unused() {
  // eslint-disable-next-line actalog/require-fetch-body-handling -- unhandled
  const response = await fetch("/");
  return response.ok;
}
export async function early() {
  const response = await fetch("/");
  // eslint-disable-next-line actalog/require-fetch-body-handling -- unhandled
  if (!response.ok) return false;
  return response.json();
}
export async function before() {
  const response = await fetch("/");
  // eslint-disable-next-line actalog/require-fetch-body-handling -- bodyBeforeStatus
  const body = await response.text();
  return response.ok ? body : null;
}
export async function wrapped() {
  // eslint-disable-next-line actalog/require-fetch-body-handling -- unhandled
  const result = await Result.fromPromise(fetch("/"), String);
  if (result.isErr()) return;
  if (!result.value.ok) return false;
  return true;
}
