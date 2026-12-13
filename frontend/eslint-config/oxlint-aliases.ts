export const addOxlintAliasDisables = (
  rules: Readonly<Partial<Record<string, "off">>>,
) => {
  const disables = { ...rules };
  for (const [rule, severity] of Object.entries(rules)) {
    if (severity !== "off") {
      continue;
    }
    if (rule.startsWith("jsx-a11y/")) {
      disables[`jsx-a11y-x/${rule.slice("jsx-a11y/".length)}`] = severity;
    } else if (rule === "no-unused-private-class-members") {
      disables[`@typescript-eslint/${rule}`] = severity;
    }
  }
  return disables;
};
