import { PLUGIN_NAMES } from "./constants.ts";

export const addOxlintAliasDisables = (
  rules: Readonly<Partial<Record<string, "off">>>,
) => {
  const disables = { ...rules };
  for (const [rule, severity] of Object.entries(rules)) {
    if (severity !== "off") {
      continue;
    }
    if (rule.startsWith("import/")) {
      disables[`${PLUGIN_NAMES.ImportX}/${rule.slice("import/".length)}`] =
        severity;
    } else if (rule.startsWith("jsx-a11y/")) {
      disables[`${PLUGIN_NAMES.JSXA11yX}/${rule.slice("jsx-a11y/".length)}`] =
        severity;
    } else if (rule === "no-unused-private-class-members") {
      disables[`${PLUGIN_NAMES.TypescriptESLint}/${rule}`] = severity;
    }
  }
  return disables;
};
