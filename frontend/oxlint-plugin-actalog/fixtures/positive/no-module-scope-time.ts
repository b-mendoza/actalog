export const fixed = new Date("2020-01-01");
export function clock() {
  return [new Date(), Date.now(), performance.now()];
}
{
  const Date = { now: () => 0 };
  Date.now();
}
