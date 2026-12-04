import {
  createStart as start,
  createCsrfMiddleware,
} from "@tanstack/react-start";
import { createStart as bridgedStart } from "../support/reexports.ts";
const protection = createCsrfMiddleware();
declare const useProtection: boolean;
declare const overrides: Record<string, unknown>;
export const instance = start(() => ({ requestMiddleware: [] }));
export const missing = start(() => ({}));
export const mixed = start(
  (): {
    requestMiddleware: ReturnType<typeof createCsrfMiddleware>[];
  } => {
    if (useProtection) return { requestMiddleware: [protection] };
    return { requestMiddleware: [] };
  },
);
export const spread = start(() => ({
  requestMiddleware: [protection],
  ...overrides,
}));

const wrappedFactory = () => createCsrfMiddleware();
const wrappedProtection = wrappedFactory();
export const wrapped = start(() => ({
  requestMiddleware: [wrappedProtection],
}));
export const bridged = bridgedStart(() => ({}));
