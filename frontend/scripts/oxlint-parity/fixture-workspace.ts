type NormalizedGlobalAccess = "writable" | "readonly" | "off";

const WRITABLE_GLOBAL_VALUES = new Set<unknown>([
  true,
  "writable",
  "writeable",
]);
const READONLY_GLOBAL_VALUES = new Set<unknown>([
  false,
  "readonly",
  "readable",
]);

export const normalizeRuleGlobals = (
  globals?: Readonly<Record<string, unknown>>,
): Record<string, NormalizedGlobalAccess> | undefined => {
  if (globals == null) {
    return undefined;
  }
  const normalized: Record<string, NormalizedGlobalAccess> = {};
  for (const [name, value] of Object.entries(globals)) {
    if (WRITABLE_GLOBAL_VALUES.has(value)) {
      normalized[name] = "writable";
    } else if (READONLY_GLOBAL_VALUES.has(value)) {
      normalized[name] = "readonly";
    } else if (value === "off") {
      normalized[name] = "off";
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
};

export const buildErrorRuleEntry = (
  options: readonly unknown[],
): ["error", ...unknown[]] | "error" =>
  options.length > 0 ? ["error", ...options] : "error";
