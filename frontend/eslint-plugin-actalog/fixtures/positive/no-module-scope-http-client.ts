import type { KyInstance } from "ky";
import request from "ky";
import {
  createHttpClient as buildClient,
  resolveBackendUrl,
} from "#/shared/libs/ky/http-client.mod.server";

export const backendUrl = resolveBackendUrl("https://backend.test");

export function appBindingsMiddleware(baseUrl: URL) {
  const client = buildClient(baseUrl);
  return { client, extended: request.extend({}), fresh: request.create({}) };
}
export function deriveClient(shared: KyInstance) {
  return shared.extend({});
}
const local = { create: () => ({}) };
export const unrelatedClient = local.create();

{
  const request = { create: () => ({}) };
  const buildClient = () => ({});
  request.create();
  buildClient();
}

const readClient = () => request;
export const client = readClient();

const withClient = (client = request.create()) => client.get;
export const suppliedClient = withClient(request);

const withSecondDefault = (
  name: string,
  client: KyInstance | null = request.create(),
  ...labels: string[]
) => ({ name, client, labels });
declare const labels: string[];
export const suppliedSecondClient = withSecondDefault(
  "sample",
  request,
  ...labels,
);
export const suppliedNullClient = withSecondDefault("sample", null);

const withOptions = ({ client } = { client: request.create() }) => client.get;
export const suppliedOptions = withOptions({ client: request });

const pickClient = ({ client = request.create() }: { client?: KyInstance }) =>
  client;
export const suppliedProperty = pickClient({ client: request });
declare const options: { client?: KyInstance };
export const suppliedAfterSpread = pickClient({
  ...options,
  client: request,
});

const withBothDefaults = (
  { client = request.create() }: { client?: KyInstance } = {
    client: request.extend({}),
  },
) => client;
export const suppliedWithBothDefaults = withBothDefaults({ client: request });

function* clients() {
  yield request.create();
}
export const iterator = clients();

function* clientsWithDefault(client = request.create()) {
  yield client;
}
export const iteratorWithSuppliedClient = clientsWithDefault(request);

const choose = (clients = new Map([["api", request.create()]])) =>
  clients.get("api");
export const suppliedMap = choose(new Map([["api", request]]));

function build(this: void, client = request.create(), label = "") {
  return { client, label };
}
export const suppliedClientWithThis = build(request);
