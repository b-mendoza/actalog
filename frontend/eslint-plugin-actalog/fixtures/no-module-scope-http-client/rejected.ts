import type { KyInstance } from "ky";
import request from "ky";
import * as kyModule from "ky";
import { createHttpClient as buildClient } from "#/shared/libs/ky/http-client.mod.server";
import * as httpClients from "#/shared/libs/ky/http-client.mod.server";

declare const baseUrl: URL;

const { extend } = request;
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `extend`
export const extended = extend({});
const alias = request;
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `alias.create`
const fromAlias = alias.create({});
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `buildClient`
const fromFactory = buildClient(baseUrl);
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `httpClients.createHttpClient`
const fromNamespace = httpClients.createHttpClient(baseUrl);
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `kyModule.default.create`
const fromDefaultNamespace = kyModule.default.create({});
export { fromAlias, fromFactory, fromNamespace, fromDefaultNamespace };

const { create: makeClient } = request;
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `makeClient`
export const extractedClient = makeClient({});

declare const shared: KyInstance;
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `shared.extend`
export const derived = shared.extend({});
// eslint-disable-next-line actalog/no-module-scope-http-client -- moduleClient `shared.create`
export const recreated = shared.create({});
