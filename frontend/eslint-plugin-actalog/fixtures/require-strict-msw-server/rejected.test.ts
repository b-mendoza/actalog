import { setupServer as createServer } from "msw/node";
import * as msw from "msw/node";
import { afterAll, afterEach as reset } from "vitest";

// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `missing`
const missing = createServer();
reset(() => missing.resetHandlers());
afterAll(() => missing.close());
// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `warning`
const warning = createServer();
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `warning.listen`
warning.listen({ onUnhandledFrame: "warn" });
declare const options: { onUnhandledFrame?: "warn" };
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `warning.listen`
warning.listen({ onUnhandledFrame: "error", ...options });
declare const key: string;
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `warning.listen`
warning.listen({ onUnhandledFrame: "error", [key]: "warn" });
reset(() => warning.resetHandlers());
afterAll(() => warning.close());
// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `outside`
const outside = createServer();
outside.listen({ onUnhandledFrame: "error" });
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `outside.listen`
outside.listen();
reset(() => outside.resetHandlers());
outside.close();
// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `shadowed`
const shadowed = createServer();
shadowed.listen({ onUnhandledFrame: "error" });
function configure(reset: (callback: () => void) => void) {
  reset(() => shadowed.resetHandlers());
}
afterAll(() => shadowed.close());
// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `legacy`
const legacy = createServer();
// @ts-expect-error MSW 3 removed onUnhandledRequest. The fixture checks this invalid option.
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `legacy.listen`
legacy.listen({ onUnhandledRequest: "error" });
reset(() => legacy.resetHandlers());
afterAll(() => legacy.close());
void missing;
void configure;

// eslint-disable-next-line actalog/require-strict-msw-server -- missingLifecycle `noOptions`
const noOptions = createServer();
// eslint-disable-next-line actalog/require-strict-msw-server -- unsafeListen `noOptions.listen`
noOptions.listen();
reset(() => noOptions.resetHandlers());
afterAll(() => noOptions.close());
reset(() => {
  const shadowed = { resetHandlers() {} };
  shadowed.resetHandlers();
});

// eslint-disable-next-line actalog/require-strict-msw-server -- unboundServer `msw.setupServer()`
msw.setupServer();
