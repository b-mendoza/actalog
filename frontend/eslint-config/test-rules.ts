import vitest from "@vitest/eslint-plugin";
import { defineConfig } from "eslint/config";
import testingLibrary from "eslint-plugin-testing-library";

import { PLUGIN_NAMES, SEVERITY_LEVELS, testFiles } from "./constants.ts";
import toolingTestFiles from "./tooling-test-files.json" with { type: "json" };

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
    files: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    ...testingLibrary.configs["flat/react"],
    rules: {
      ...testingLibrary.configs["flat/react"].rules,
      // User-event sessions model real interactions and retain device state.
      "testing-library/prefer-user-event": "error",
      "testing-library/prefer-user-event-setup": "error",
      // The type-aware await rule already checks the real return type.
      "testing-library/no-await-sync-queries": "off",
      "testing-library/no-await-sync-events": "off",
      "testing-library/no-debugging-utils": "error",
    },
  },
  {
    files: ["src/**/*.test.ts", "src/**/*.test.tsx", ...toolingTestFiles],
    ...vitest.configs.recommended,
    rules: {
      ...vitest.configs.recommended.rules,

      "actalog/no-test-instanceof-assertion": "error",
      // Explicit registration keeps test coverage independent of runtime branches.
      "vitest/no-conditional-tests": "error",
      "vitest/prefer-each": "error",
      "vitest/warn-todo": "error",
      // Isolated setup and restorable mocks prevent test order dependencies.
      "vitest/hoisted-apis-on-top": "error",
      "vitest/prefer-mock-promise-shorthand": "error",
      "vitest/prefer-spy-on": "error",
      "vitest/require-hook": "error",
      // Specific matchers make failed assertions explain the wrong behavior.
      "vitest/prefer-expect-type-of": "error",
      "vitest/prefer-to-have-been-called-times": "error",
      "vitest/require-to-throw-message": "error",

      // Upstream turned this off because a testing-library query throws when
      // it matches nothing, so a test with no literal `expect` can still
      // assert something.
      "vitest/expect-expect": "off",
      [`${PLUGIN_NAMES.Vitest}/no-disabled-tests`]: SEVERITY_LEVELS.Error,

      // Error, and no autofix: we want a leftover `.only` visible in review,
      // and a fix would delete it while someone debugs.
      [`${PLUGIN_NAMES.Vitest}/no-focused-tests`]: [
        SEVERITY_LEVELS.Error,
        {
          fixable: false,
        },
      ],

      // Use the matcher that names the assertion, so the failure message says
      // which comparison broke.
      "vitest/prefer-comparison-matcher": "error",
      "vitest/prefer-equality-matcher": "error",

      // Our addition: pass `import()` as the first `vi.mock` argument so TypeScript checks the module path and the factory type.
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
