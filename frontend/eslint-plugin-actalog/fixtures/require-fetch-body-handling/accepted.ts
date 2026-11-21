import { ResultAsync } from "neverthrow";
export async function accepted() {
  const response = await fetch("https://example.invalid");
  if (!response.ok) {
    await response.body?.cancel();
    return;
  }
  return response.json();
}
export async function cancelled() {
  const result = await ResultAsync.fromPromise(
    fetch("https://example.invalid"),
    String,
  );
  if (result.isErr()) return;
  await result.value.body?.cancel();
  return result.value.ok;
}
export async function transfer() {
  const r = await fetch("/");
  return r;
}
export async function local(fetch: any) {
  const response = await fetch("/");
  return response.ok;
}

export async function cleanupOnExit() {
  const response = await fetch("/");
  try {
    if (!response.ok) return;
  } finally {
    await response.body?.cancel();
  }
}

export async function readAfterStatus() {
  const response = await fetch("/");
  const status = response.status;
  return { status, body: await response.text() };
}
