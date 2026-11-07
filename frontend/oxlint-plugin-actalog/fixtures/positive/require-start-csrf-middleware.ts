import {
  createStart,
  createCsrfMiddleware as csrf,
} from "@tanstack/react-start";
const protection = csrf();
export const start = createStart(() => ({ requestMiddleware: [protection] }));
export function local(createStart: Function) {
  return createStart(() => ({}));
}
