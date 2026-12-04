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
