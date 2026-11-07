export const result = Promise.resolve("ready").catch(() => "failed");
export function cleanup() {
  try {
  } finally {
  }
}
