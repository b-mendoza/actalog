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
