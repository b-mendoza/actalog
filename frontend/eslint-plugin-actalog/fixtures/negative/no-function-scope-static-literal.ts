import { sep } from "node:path";

const K = "active";
const BASE = { active: true };
type Shape = { tag: string };

export function declared() {
  const tags = [K] as const;
  return tags;
}
export function returned() {
  return { tag: K } satisfies Shape;
}
export const concise = () => [K] as readonly string[];
export const branch = (enabled: boolean) => (enabled ? { [K]: true } : null);
export const argument = () => Object.keys({ ...BASE });
export const constructed = () => new Set([K]);
export const receiver = (input: string) => [K].includes(input);
export const shorthand = () => ({ K });
export const interpolated = () => [`${K}${sep}`];
export const callback = () => ({ map: (item: string) => item });
export const clock = () => ({ now: Date.now() });
export const emptyChildren = () => [{}, []];
export function changed(input: string) {
  const tags = [K];
  tags.push(input);
  return tags;
}
export const factory = {
  make() {
    return [K];
  },
};
export const keyed = () => ({ arguments: K });
export function* emitted() {
  yield [K];
}
export function labelStates() {
  return ["active", "archived", "scheduled", "completed"];
}

export const progress = () => ({
  kind: "in progress" as const,
});
