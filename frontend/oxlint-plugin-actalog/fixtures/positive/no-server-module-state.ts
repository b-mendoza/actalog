export const state = { value: 0 };
export function run() {
  let local = 0;
  var other = 1;
  return ++local + other;
}
{
  let block = 0;
  console.log(block);
}
for (let index = 0; index < 1; index++) console.log(index);

{
  var hoisted = 0;
  console.log(hoisted);
}
