import { getAppBindings } from "#/shared/middlewares/app-bindings/app-bindings.mod";

export function getPublicSiteUrl(): string {
  return getAppBindings().siteUrl;
}
