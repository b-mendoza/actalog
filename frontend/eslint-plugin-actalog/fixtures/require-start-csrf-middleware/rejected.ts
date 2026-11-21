import {
  createStart as start,
  createCsrfMiddleware,
} from "@tanstack/react-start";
const protection = createCsrfMiddleware();
declare const useProtection: boolean;
declare const overrides: Record<string, unknown>;
// eslint-disable-next-line actalog/require-start-csrf-middleware -- missing
export const missing = start(() => ({}));
// eslint-disable-next-line actalog/require-start-csrf-middleware -- missing
export const mixed = start(
  (): {
    requestMiddleware: ReturnType<typeof createCsrfMiddleware>[];
  } => {
    if (useProtection) return { requestMiddleware: [protection] };
    return { requestMiddleware: [] };
  },
);
// eslint-disable-next-line actalog/require-start-csrf-middleware -- missing
export const spread = start(() => ({
  requestMiddleware: [protection],
  ...overrides,
}));

const wrappedFactory = () => createCsrfMiddleware();
const wrappedProtection = wrappedFactory();
// eslint-disable-next-line actalog/require-start-csrf-middleware -- missing
export const wrapped = start(() => ({
  requestMiddleware: [wrappedProtection],
}));

// eslint-disable-next-line actalog/require-start-csrf-middleware -- missing
export const nested = start(() => {
  function getOptions() {
    return { requestMiddleware: [protection] };
  }
  throw new Error("Missing Start options", { cause: getOptions() });
});
