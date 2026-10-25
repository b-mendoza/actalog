import { defineConfig } from "eslint/config";

import bedrock from "../oxlint-plugin-bedrock/index.ts";
import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

export const bedrockRules = defineConfig({
  // @ts-expect-error TS2322: @oxlint/plugins allows meta.fixable: null and uses an Oxlint rule context. https://github.com/oxc-project/oxc/pull/20008
  plugins: {
    [PLUGIN_NAMES.Bedrock]: bedrock,
  },
  rules: {
    [`${PLUGIN_NAMES.Bedrock}/no-classes`]: SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/no-expect-type-of`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/no-hardcoded-backend-host`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/no-mutable-module-state-in-server-code`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/no-silent-test-prerequisite`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/separate-type-imports`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/use-effect-in-custom-hook`]:
      SEVERITY_LEVELS.Error,
    [`${PLUGIN_NAMES.Bedrock}/use-shared-render-helper`]:
      SEVERITY_LEVELS.Error,
  },
});
