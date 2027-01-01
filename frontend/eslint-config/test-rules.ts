import vitest from "@vitest/eslint-plugin";
import type { Rule } from "eslint";
import { defineConfig } from "eslint/config";
import testingLibrary from "eslint-plugin-testing-library";

import { sourceTestFiles, testFiles } from "./constants.ts";
import toolingTestFiles from "./tooling-test-files.json" with { type: "json" };

const SOLID_TESTING_LIBRARY_MODULE = "@solidjs/testing-library";

// Setting testing-library/utils-module globally makes the plugin ignore renderComponent from our
// shared helper, disabling no-container, no-render-in-lifecycle, render-result-naming-convention,
// prefer-screen-queries, and no-debugging-utils. Wrap only no-node-access because it requires a
// strict import match and the plugin does not list @solidjs/testing-library as an official package.
const createSolidNoNodeAccessRule = (
  rule: Rule.RuleModule,
): Rule.RuleModule => ({
  ...rule,
  create(context) {
    const settings: Rule.RuleContext["settings"] = {
      ...context.settings,
      "testing-library/utils-module": SOLID_TESTING_LIBRARY_MODULE,
    };
    const contextWithSolidSettings = new Proxy(context, {
      get(target, property) {
        if (property === "settings") {
          return settings;
        }
        const value: unknown = Reflect.get(target, property, target);
        return value;
      },
    });
    return rule.create(contextWithSolidSettings);
  },
});

const noNodeAccessRule = testingLibrary.rules["no-node-access"];
if (noNodeAccessRule == null) {
  throw new Error(
    'eslint-plugin-testing-library is missing the "no-node-access" rule',
  );
}

const testingLibraryWithSolidNodeAccess = {
  ...testingLibrary,
  rules: {
    ...testingLibrary.rules,
    "no-node-access": createSolidNoNodeAccessRule(noNodeAccessRule),
  },
};

export const testRules = defineConfig(
  {
    files: testFiles,
    rules: {
      "actalog/no-test-object-type": "error",
      // actalog/no-test-object-type rejects object type aliases and interfaces in tests.
      // The consistent-type-definitions repair changes one form to the other, so it cannot pass.
      "@typescript-eslint/consistent-type-definitions": "off",
    },
  },
  {
    files: sourceTestFiles,
    ...testingLibrary.configs["flat/dom"],
    plugins: {
      ...testingLibrary.configs["flat/dom"].plugins,
      "testing-library": testingLibraryWithSolidNodeAccess,
    },
    rules: {
      ...testingLibrary.configs["flat/dom"].rules,
      "testing-library/no-container": "error",
      "testing-library/no-render-in-lifecycle": "error",
      "testing-library/render-result-naming-convention": "error",
      "testing-library/prefer-user-event": "error",
      "testing-library/prefer-user-event-setup": "error",
      // The type-aware await rule already checks the real return type.
      "testing-library/no-await-sync-queries": "off",
      "testing-library/no-await-sync-events": "off",
      "testing-library/no-debugging-utils": "error",
    },
  },
  {
    files: [...sourceTestFiles, ...toolingTestFiles],
    ...vitest.configs.recommended,
    rules: {
      ...vitest.configs.recommended.rules,

      "actalog/no-test-instanceof-assertion": "error",
      "vitest/no-conditional-tests": "error",
      "vitest/prefer-each": "error",
      "vitest/warn-todo": "error",
      "vitest/hoisted-apis-on-top": "error",
      "vitest/prefer-mock-promise-shorthand": "error",
      "vitest/prefer-spy-on": "error",
      "vitest/require-hook": "error",
      "vitest/prefer-expect-type-of": "error",
      "vitest/prefer-to-have-been-called-times": "error",
      "vitest/require-to-throw-message": "error",

      // A Testing Library getBy query can throw on a missing match even without an explicit expect.
      "vitest/expect-expect": "off",
      "vitest/no-disabled-tests": "error",

      // Error, and no autofix: we want a leftover `.only` visible in review,
      // and a fix would delete it while someone debugs.
      "vitest/no-focused-tests": [
        "error",
        {
          fixable: false,
        },
      ],

      "vitest/prefer-comparison-matcher": "error",
      "vitest/prefer-equality-matcher": "error",

      // Pass import() as the first vi.mock argument so TypeScript checks the module path and the factory type.
      "vitest/prefer-import-in-mock": "error",
      "vitest/prefer-to-be": "error",
      "vitest/prefer-to-contain": "error",
      "vitest/prefer-to-have-length": "error",

      // These rules conflict with query-only assertions and the test skip ban.
      "sonarjs/assertions-in-tests": "off",
      "sonarjs/explicit-test-skip": "off",

      // The enabled Vitest rules already check these test errors.
      "sonarjs/no-exclusive-tests": "off",
      "sonarjs/no-skipped-tests": "off",
      "sonarjs/no-duplicate-test-title": "off",
      "sonarjs/no-empty-test-title": "off",
      "sonarjs/no-incomplete-assertions": "off",
      "sonarjs/assertions-in-test-cases": "off",
      "sonarjs/async-test-assertions": "off",
      "sonarjs/prefer-specific-assertions": "off",
    },
  },
);
