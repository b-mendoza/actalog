import type { KyInstance } from "ky";
import request from "ky";
import * as kyModule from "ky";
import { createHttpClient as buildClient } from "#/shared/libs/ky/http-client.mod.server";
import * as httpClients from "#/shared/libs/ky/http-client.mod.server";
import { createHttpClient as bridgedCreateHttpClient } from "../support/reexports.ts";

declare const baseUrl: URL;

export const extended = request.extend({});
const alias = request;
const fromAlias = alias.create({});
const fromFactory = buildClient(baseUrl);
const fromNamespace = httpClients.createHttpClient(baseUrl);
const fromDefaultNamespace = kyModule.default.create({});
export { fromAlias, fromFactory, fromNamespace, fromDefaultNamespace };

const { create: makeClient } = request;
export const extractedClient = makeClient({});

declare const shared: KyInstance;
export const derived = shared.extend({});
export const recreated = shared.create({});

const make = () => request.create();
export const made = make();
export const bridgedClient = bridgedCreateHttpClient(baseUrl);

function buildWrappedClient() {
  return buildClient(baseUrl);
}
export const fromWrappedFactory = buildWrappedClient();

const withClient = (client = request.create()) => client.get;
export const omittedClient = withClient();
export const undefinedClient = withClient(undefined);
export const voidClient = withClient(void 0);
declare const maybeClient: KyInstance | undefined;
export const unknownClient = withClient(maybeClient);
declare const clientArgs: [client?: KyInstance];
export const spreadClient = withClient(...clientArgs);

const withSecondDefault = (name: string, client = request.create()) => ({
  name,
  client,
});
export const omittedSecondClient = withSecondDefault("sample");
declare const nameArgs: [name: string];
export const spreadBeforeClient = withSecondDefault(...nameArgs, request);

const withTwoDefaults = (
  first = request.create(),
  second = request.extend({}),
) => [first, second];
export const omittedLastClient = withTwoDefaults(request);

const withBodyFactory = (client = request.create()) => client.extend({});
export const suppliedClientWithBodyFactory = withBodyFactory(request);

const withNestedDefault = ({
  client = request.create(),
}: { client?: KyInstance } = {}) => client.get;
export const nestedDefault = withNestedDefault({});

const pickClient = ({
  client = request.create(),
}: {
  client?: KyInstance | undefined;
}) => client;
export const missingProperty = pickClient({});
export const undefinedProperty = pickClient({ client: undefined });
declare const options: { client?: KyInstance };
export const spreadAfterProperty = pickClient({
  client: request,
  ...options,
});
declare const key: string;
export const unknownKeyAfterProperty = pickClient({
  client: request,
  [key]: undefined,
});

function* clientsWithDefault(client = request.create()) {
  yield client;
}
export const iteratorWithDefault = clientsWithDefault();

function* clientsWithNestedDefault({
  client = request.create(),
}: {
  client?: KyInstance;
}) {
  yield client;
}
export const iteratorWithNestedDefault = clientsWithNestedDefault({});

const choose = (clients = new Map([["api", request.create()]])) =>
  clients.get("api");
export const omittedMap = choose();

function build(this: void, client = request.create(), label = "") {
  return { client, label };
}
export const defaultClientWithLabel = build(undefined, "ready");
