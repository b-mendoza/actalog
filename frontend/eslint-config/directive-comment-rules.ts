import type { Linter } from "eslint";

import { PLUGIN_NAMES, SEVERITY_LEVELS } from "./constants.ts";

export const directiveCommentRules = {
  // Line-level exceptions need a rule name and a reason for review.
  [`${PLUGIN_NAMES.ESLintCommunityComments}/no-use`]: [
    SEVERITY_LEVELS.Error,
    {
      allow: ["eslint-disable-next-line", "oxlint-disable-next-line"],
      additionalDirectives: [
        "eslint-disable",
        "oxlint-disable",
        "oxlint-disable-line",
        "oxlint-disable-next-line",
        "oxlint-enable",
      ],
    },
  ],
  [`${PLUGIN_NAMES.ESLintCommunityComments}/require-description`]: [
    SEVERITY_LEVELS.Error,
    {
      ignore: ["eslint-enable", "eslint-env"],
      additionalDirectives: ["oxlint-disable-next-line"],
    },
  ],
  // Fix React Doctor findings in the code instead of adding a disable comment.
  "no-warning-comments": [
    SEVERITY_LEVELS.Error,
    {
      terms: ["react-doctor-disable"],
      location: "anywhere",
    },
  ],
} satisfies Linter.RulesRecord;
