import { defineConfig } from "eslint/config";
import { createNodeResolver, importX } from "eslint-plugin-import-x";

export const importXRules = defineConfig(
  // This block replaces rules removed in Love v155.
  // Reconsider it only when published Love provides equivalent rules,
  // supported peers, and the same rule ownership.
  {
    plugins: {
      "import-x": importX,
    },
    settings: {
      // TypeScript modules need both resolution and inspection for cycle checks.
      "import-x/extensions": [".js", ".mjs", ".cjs", ".ts", ".tsx"],
      // The Node resolver reads #/* from package imports without another dependency.
      "import-x/resolver-next": [
        createNodeResolver({
          extensions: [".ts", ".tsx", ".mjs", ".cjs", ".js", ".json", ".node"],
        }),
      ],
    },
    rules: {
      "import-x/consistent-type-specifier-style": ["error", "prefer-top-level"],
      "import-x/newline-after-import": "error",
      // Stable module boundaries prevent cycles and shared mutable exports.
      "import-x/no-mutable-exports": "error",
      "import-x/no-self-import": "error",
      "import-x/no-cycle": [
        "error",
        {
          ignoreExternal: true,
        },
      ],
      "import-x/no-useless-path-segments": "error",
      "import-x/export": "error",
      "import-x/first": "error",
      "import-x/no-absolute-path": [
        "error",
        {
          amd: false,
          commonjs: true,
          esmodule: true,
        },
      ],
      "import-x/no-duplicates": "error",
      "import-x/no-named-default": "error",
      "import-x/no-webpack-loader-syntax": "error",
    },
  },
);
