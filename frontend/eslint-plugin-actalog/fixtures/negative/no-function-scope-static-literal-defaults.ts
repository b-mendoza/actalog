const K = "active";

export const arrayDefault = (x = [K]) => x;
export const nestedDefault = ({ x = { active: true } }) => x;
export const keysDefault = (x = Object.keys({ active: true })) => x;
