const DEFAULTS = { active: true };

export const emptyObject = (x = {}) => x;
export const emptyArray = (x: string[] = []) => x;
export const named = (x = DEFAULTS) => x;
export const destructured = ({ x = DEFAULTS }) => x;
export const earlier = (p: string, x = [p]) => x;
export function collect(_first: string, values = [arguments[0]]) {
  return values;
}
