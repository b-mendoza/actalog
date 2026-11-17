import {
  createStart,
  createCsrfMiddleware as csrf,
} from "@tanstack/react-start";
import { createCsrfMiddleware as bridgedCsrf } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

const bridgedProtection = bridgedCsrf();
export const bridgedStart = createStart(() => ({
  requestMiddleware: [bridgedProtection],
}));
const namespaceFactory = bridge.createCsrfMiddleware;
const namespaceProtection = namespaceFactory();
export const namespaceStart = createStart(() => ({
  requestMiddleware: [namespaceProtection],
}));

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
