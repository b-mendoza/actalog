import type { KyInstance } from "ky";
import request from "ky";
import { createHttpClient as buildClient } from "#/shared/libs/ky/http-client.mod.server";

export function appBindingsMiddleware(baseUrl: URL) {
  const client = buildClient(baseUrl);
  return client;
}
export function deriveClient(shared: KyInstance) {
  return shared.extend({});
}
export const response = request.get("/api/health");

{
  const request = { create: () => ({}) };
  const buildClient = () => ({});
  request.create();
  buildClient();
}
