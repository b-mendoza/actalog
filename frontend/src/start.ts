import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const SAFE_REQUEST_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const csrfMiddleware = createCsrfMiddleware({
  // The middleware checks all methods. Keep public page reads open, but protect
  // server functions and state-changing API requests before app bindings run.
  filter: ({ handlerType, request }) =>
    handlerType === "serverFn" || !SAFE_REQUEST_METHODS.has(request.method),
});

export const startInstance = createStart(
  (bindings = appBindingsMiddleware) => ({
    requestMiddleware: [csrfMiddleware, bindings],
  }),
);
