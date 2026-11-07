import { createCsrfMiddleware, createStart } from "@tanstack/react-start";

import { appBindingsMiddleware } from "#/shared/middlewares/app-bindings/app-bindings.mod";

const csrfMiddleware = createCsrfMiddleware({
  // The middleware checks all methods. Keep public page reads open, but protect
  // server functions and state-changing API requests before app bindings run.
  filter: ({ handlerType, request }) =>
    handlerType === "serverFn" ||
    !["GET", "HEAD", "OPTIONS"].includes(request.method),
});

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware, appBindingsMiddleware],
}));
