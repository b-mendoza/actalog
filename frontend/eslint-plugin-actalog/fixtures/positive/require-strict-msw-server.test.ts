import { setupServer as createServer } from "msw/node";
import * as msw from "msw/node";
import { afterAll as finish, afterEach as reset } from "vitest";
import * as vitest from "vitest";
import * as bridge from "../support/reexports.ts";
import { setupServer as bridgedSetupServer } from "../support/reexports.ts";

const server = createServer();
const alias = server;
alias.listen({ onUnhandledFrame: "error" });
reset(() => alias.resetHandlers());
finish(() => server.close());
const other = msw.setupServer();
other.listen({ onUnhandledFrame: "error" });
vitest.afterEach(() => other.resetHandlers());
vitest.afterAll(() => other.close());
const policy = "error";
const aliasedFactory = bridgedSetupServer;
const strict = aliasedFactory();
strict.listen({ onUnhandledFrame: policy });
reset(() => strict.resetHandlers());
finish(() => strict.close());
function unrelated(createServer: () => { listen: () => void }) {
  const local = createServer();
  local.listen();
}
void unrelated;

const bracketServer = bridge["setupServer"]();
bracketServer.listen({ onUnhandledFrame: "error" });
reset(() => bracketServer.resetHandlers());
finish(() => bracketServer.close());

const unrelatedNamespace = { setupServer: () => ({}) };
unrelatedNamespace["setupServer"]();
