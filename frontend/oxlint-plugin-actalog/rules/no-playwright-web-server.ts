import { defineRule } from "../define-rule.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reject Playwright service startup configuration." },
    messages: {
      policy:
        "A webServer property makes Playwright start services. Remove webServer from defineConfig and start the frontend and backend before running the suite.",
    },
  },
  create(context) {
    return {
      "Property:matches([key.name='webServer'], [key.value='webServer'])"(
        node,
      ) {
        context.report({ node, messageId: "policy" });
      },
    };
  },
});
