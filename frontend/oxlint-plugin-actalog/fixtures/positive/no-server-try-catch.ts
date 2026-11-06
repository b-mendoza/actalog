export const result = Promise.resolve("ready").catch(() => "failed");
export function run() {
  return "done";
}
