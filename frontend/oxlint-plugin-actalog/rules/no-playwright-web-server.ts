import { defineRule } from "@oxlint/plugins";

import { getRawPropertyName } from "../utilities.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject Playwright service startup configuration." },
    schema: [],
    messages: {
      policy:
        "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
    },
  },
  create(context) {
    return {
      Property(node) {
        // The selector matches key.name even when the identifier is computed.
        if (getRawPropertyName(node.key, false) === "webServer") {
          context.report({ node, messageId: "policy" });
        }
      },
    };
  },
});
