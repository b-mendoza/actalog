const K = "active";
export const tags = [K];
export const options = { tag: K };

export const emptyArray = (): string[] => [];
export const emptyObject = () => ({});
export const parameter = (tag: string) => [tag];
export const prop = ({ tag }: typeof options) => [tag];
export function local(tag: string) {
  const name = tag.trim();
  return [name];
}
export const captured = (tag: string) => () => [tag];
export function alias() {
  const tag = K;
  return [tag];
}
export const spread = (data: typeof options) => ({ ...data });
export const shorthand = (tag: string) => ({ tag });
export const computed = (tag: string) => ({ [tag]: true });
export const interpolated = (tag: string) => [`name: ${tag}`];
export function callback(tag: string) {
  const name = tag.trim();
  return { read: () => name };
}
export function patterns(data: typeof options, list: string[]) {
  const { tag } = data;
  const [first] = list;
  return first ?? tag;
}
export const receiver = {
  read() {
    return [this];
  },
};
export function callArguments() {
  return [arguments];
}
export function constructorTarget() {
  return [new.target];
}
export const prototype = {
  read() {
    return [super.valueOf()];
  },
};
export function typed() {
  type LocalType = "x";
  return ["x" as LocalType];
}
export function* resumed(): Generator<undefined, string[], string> {
  return [yield];
}
const locales = ["en", "es"];
export const handlers: (() => { locale: string })[] = [];
for (const locale of locales) {
  handlers.push(() => ({ locale }));
}
