export function guarded() {
  try {
    return "done";
  } catch {
    return "failed";
  }
}
export function cleanup() {
  try {
    return "done";
  } finally {
    console.log("cleanup");
  }
}
