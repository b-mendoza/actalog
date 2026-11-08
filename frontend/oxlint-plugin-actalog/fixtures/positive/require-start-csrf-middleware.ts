import {
  createStart,
  createCsrfMiddleware as csrf,
} from "@tanstack/react-start";
const protection = csrf();
export const start = createStart(() => ({ requestMiddleware: [protection] }));
declare const useCustomOptions: boolean;
export const block = createStart(() => {
  if (useCustomOptions) return { requestMiddleware: [protection] };
  return { requestMiddleware: [protection] };
});
export function local(createStart: Function) {
  return createStart(() => ({}));
}
