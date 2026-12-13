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
  await fetch("/");
  return response.ok;
}
export async function globalHandled() {
  const response = await globalThis.fetch("https://example.invalid");
  if (!response.ok) {
    await response.body?.cancel();
    return;
  }
  return response.json();
}
export async function cancelledInline() {
  await (await fetch("/")).body?.cancel();
}

export async function bytes() {
  const response = await fetch("/");
  void response.status;
  return response.bytes();
}
