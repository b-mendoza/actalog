import { ResultAsync as Result } from "neverthrow";
export async function unused() {
  const response = await fetch("/");
  return response.ok;
}
export async function early() {
  const response = await fetch("/");
  if (!response.ok) return false;
  return response.json();
}
export async function before() {
  const response = await fetch("/");
  const body = await response.text();
  return response.ok ? body : null;
}
export async function wrapped() {
  const result = await Result.fromPromise(fetch("/"), String);
  if (result.isErr()) return;
  if (!result.value.ok) return false;
  return true;
}
export async function globalUnhandled() {
  const response = await globalThis.fetch("/");
  return response.ok;
}
export async function discarded() {
  await fetch("/");
}
