import {
  createStart,
  createCsrfMiddleware as csrf,
} from "@tanstack/react-start";
import {
  createCsrfMiddleware as bridgedCsrf,
  createStart as bridgedCreateStart,
} from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

const bridgedProtection = bridgedCsrf();
export const bridgedStart = createStart(() => ({
  requestMiddleware: [bridgedProtection],
}));
export const bridgedFactoryStart = bridgedCreateStart(() => ({
  requestMiddleware: [bridgedProtection],
}));
type SelfCallable = { (): void; child: SelfCallable };
// @ts-expect-error TS2448: The fixture checks self-referential alias recursion.
const selfRef: SelfCallable = selfRef.child;
selfRef();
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
