import { defineConfig } from "eslint/config";

import actalog from "../oxlint-plugin-actalog/index.ts";
import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

export const actalogRules = defineConfig({
  // @ts-expect-error TS2322: The @typescript-eslint/utils rule context has members that the ESLint 10 rule context lacks, such as parserOptions and getAncestors.
  plugins: {
    [PLUGIN_NAMES.Actalog]: actalog,
  },
  rules: {
    [`${PLUGIN_NAMES.Actalog}/no-discarded-result`]: SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/no-late-request-body-read`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/no-module-scope-http-client`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/no-query-client-props`]: SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/no-silent-test-prerequisite`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/prefetch-route-data-without-waiting`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/require-backend-request-signal`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/require-colocated-test`]: SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/require-ky-json-schema`]: SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/require-relative-backend-path`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/require-strict-msw-server`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/use-effect-in-custom-hook`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Actalog}/use-shared-render-helper`]: SEVERITY_LEVELS.Error,
  },
});
