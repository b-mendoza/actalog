import request from "ky";
import * as kyModule from "ky";
import { createHttpClient as buildClient } from "#/shared/libs/ky/http-client.mod.server";
import * as telemetry from "#/shared/libs/ky/telemetry-http-client.mod.server";

declare const baseUrl: URL;

export const extended = request.extend({});
const alias = request;
const fromAlias = alias.create({});
const fromFactory = buildClient(baseUrl);
const fromNamespace = telemetry.createTelemetryHttpClient(baseUrl);
const fromDefaultNamespace = kyModule.default.create({});
export { fromAlias, fromFactory, fromNamespace, fromDefaultNamespace };

const { create: makeClient } = request;
export const extractedClient = makeClient({});
