import { setSourceMapsSupport } from "node:module";

import { defineHandlerCallback } from "@tanstack/react-router/ssr/server";
import { getGlobalStartContext } from "@tanstack/react-start";
import {
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { createServerEntry } from "@tanstack/react-start/server-entry";

import { INTERNAL_SERVER_ERROR_STATUS_CODE } from "#/shared/constants/http/status-codes/status-codes.mod";

const SAFE_ERROR_MESSAGE = "The request could not be completed.";
const INTERNAL_SERVER_ERROR_INIT = {
  status: INTERNAL_SERVER_ERROR_STATUS_CODE,
} as const;

setSourceMapsSupport(true);

const render = defineHandlerCallback(async (options) => {
  // The router marks one match as failed, also when several loaders fail.
  const failed = options.router.state.matches.find(
    (match) => match.status === "error",
  );
  if (failed == null) {
    return defaultStreamHandler(options);
  }
  getGlobalStartContext()?.runtime.report("ssr.loader", failed.error);
  return new Response(SAFE_ERROR_MESSAGE, INTERNAL_SERVER_ERROR_INIT);
});

const serverEntry = createServerEntry({ fetch: createStartHandler(render) });

export default serverEntry;
