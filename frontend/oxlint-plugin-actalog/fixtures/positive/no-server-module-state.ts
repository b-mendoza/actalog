export const state = { value: 0 };
export function run() {
  let local = 0;
  var other = 1;
  return ++local + other;
}
