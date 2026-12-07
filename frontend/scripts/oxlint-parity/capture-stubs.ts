import {
  COLLECTOR_SYMBOL_KEY,
  PARSER_MARKER_KEY,
} from "./capture-normalizer.ts";

export const createEsmRuleTesterSource = (): string => `
const collector = globalThis[Symbol.for(${JSON.stringify(COLLECTOR_SYMBOL_KEY)})];
const tsParser = { ${PARSER_MARKER_KEY}: "ts", meta: { name: "typescript-eslint/parser" } };
const customParser = { ${PARSER_MARKER_KEY}: "custom" };
const standardParser = { ${PARSER_MARKER_KEY}: "standard", meta: { name: "espree" } };

export function RuleTester(config) {
  const defaultConfig = RuleTester.getDefaultConfig();
  const testerConfig = config ?? {};
  return {
    defineRule() {},
    run(name, _rule, tests) {
      collector.recordRun([defaultConfig, testerConfig], {
        ruleName: typeof name === "string" ? name : "",
        tests,
      });
    },
  };
}
RuleTester.describe = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.it = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.itOnly = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.afterAll = () => {};
RuleTester.setDefaultConfig = (config) => {
  collector.setDefaultConfig(config);
};
RuleTester.getDefaultConfig = () => collector.getDefaultConfig();
RuleTester.resetDefaultConfig = () => {
  collector.resetDefaultConfig();
};

export const ruleTester = new RuleTester();
export const createRuleTesterWithTypes = (config) => new RuleTester(config);
export const getFixturesRootDir = () => collector.fixturesRootDir ?? "";
export const noFormat = (strings, ...values) => String.raw({ raw: strings }, ...values);
export function ESLint() {
  return { lintText: async () => [], lintFiles: async () => [] };
}
ESLint.version = "10.16.0";
export function SourceCode() {
  return {};
}
export function Linter() {
  return { verify: () => [], verifyAndFix: () => ({ fixed: false, messages: [], output: "" }) };
}
Linter.version = "10.16.0";
export const parsers = {
  espree: standardParser,
  standard: standardParser,
  typescript: tsParser,
  babel: customParser,
  vue: customParser,
  ESPREE: "espree",
  TS: "@typescript-eslint/parser",
  BABEL: "@babel/eslint-parser",
};
export default RuleTester;
`;

export const createCjsRuleTesterSource = (): string => `
const collector = globalThis[Symbol.for(${JSON.stringify(COLLECTOR_SYMBOL_KEY)})];

function RuleTester(config) {
  const defaultConfig = RuleTester.getDefaultConfig();
  const testerConfig = config ?? {};
  return {
    defineRule() {},
    run(name, _rule, tests) {
      collector.recordRun([defaultConfig, testerConfig], {
        ruleName: typeof name === "string" ? name : "",
        tests,
      });
    },
  };
}
RuleTester.describe = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.it = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.itOnly = (_name, fn) => { if (typeof fn === "function") fn(); };
RuleTester.afterAll = () => {};
RuleTester.setDefaultConfig = (config) => {
  collector.setDefaultConfig(config);
};
RuleTester.getDefaultConfig = () => collector.getDefaultConfig();
RuleTester.resetDefaultConfig = () => {
  collector.resetDefaultConfig();
};
function ESLint() {
  return { lintText: async () => [], lintFiles: async () => [] };
}
ESLint.version = "10.16.0";
function SourceCode() {
  return {};
}
function Linter() {
  return { verify: () => [], verifyAndFix: () => ({ fixed: false, messages: [], output: "" }) };
}
Linter.version = "10.16.0";
RuleTester.RuleTester = RuleTester;
RuleTester.ESLint = ESLint;
RuleTester.SourceCode = SourceCode;
RuleTester.Linter = Linter;
RuleTester.default = RuleTester;
module.exports = RuleTester;
`;

export const createUnicornTesterSource = (): string => `
const collector = globalThis[Symbol.for(${JSON.stringify(COLLECTOR_SYMBOL_KEY)})];
const tsParser = { ${PARSER_MARKER_KEY}: "ts" };
const customParser = { ${PARSER_MARKER_KEY}: "custom" };
const standardParser = { ${PARSER_MARKER_KEY}: "standard" };

export const parsers = {
  espree: standardParser,
  typescript: tsParser,
  babel: customParser,
  vue: customParser,
  svelte: customParser,
  html: customParser,
  css: customParser,
  json: customParser,
  typescriptEslint: tsParser,
};

export const languages = new Proxy(
  {},
  {
    get: (_target, prop) => ({
      language: String(prop),
      languageOptions: { parser: customParser },
      name: String(prop),
      plugins: {},
    }),
  },
);

export const avoidTestTitleConflict = (tests, _suffix) => tests;
export const normalizeTestCase = (testCase) =>
  typeof testCase === "string" ? { code: testCase } : testCase;

const normalizeRun = (testerConfig, tests) => {
  if (tests == null) return;
  collector.recordRun(testerConfig, {
    ruleName: collector.getCurrentRuleName(),
    tests,
  });
};

export const getTester = () => {
  const testFn = (tests) => normalizeRun({}, tests);
  testFn.snapshot = (tests) => normalizeRun({}, tests);
  testFn.typescript = (tests) => normalizeRun({ languageOptions: { parser: tsParser } }, tests);
  testFn.babel = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.vue = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.svelte = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.html = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.css = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.json = (tests) => normalizeRun({ languageOptions: { parser: customParser } }, tests);
  testFn.visualize = (tests) => normalizeRun({}, tests);
  testFn.only = (item) => item;
  const stubRule = {
    meta: { docs: {}, hasSuggestions: true, languages: ["js/js"], messages: {}, schema: [] },
    create: () => ({}),
  };
  return { rule: stubRule, ruleId: collector.getCurrentRuleName(), test: testFn };
};
`;

export const createOutdentSource = (): string => `
const outdent = (strings, ...values) => {
  if (!Array.isArray(strings)) return outdent;
  let result = strings[0] ?? "";
  for (let i = 0; i < values.length; i += 1) {
    result += String(values[i]) + (strings[i + 1] ?? "");
  }
  const lines = result.replace(/^\\r?\\n/, "").split(/\\r?\\n/);
  let minIndent = Infinity;
  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const match = /^[ \\t]*/.exec(line);
    if (match && match[0].length < minIndent) minIndent = match[0].length;
  }
  if (!Number.isFinite(minIndent)) return result;
  return lines.map((line) => line.slice(minIndent)).join("\\n").replace(/\\n[ \\t]*$/, "");
};
outdent.string = (text) => outdent([text]);
export { outdent };
export default outdent;
`;

export const createImportXUtilitiesSource = (): string => `
import path from "node:path";

const collector = globalThis[Symbol.for(${JSON.stringify(COLLECTOR_SYMBOL_KEY)})];

export const isESLint9 = false;
export const isESLint10 = true;
export const parsers = {
  ESPREE: "espree",
  TS: "@typescript-eslint/parser",
  BABEL: "@babel/eslint-parser",
  HERMES: "hermes-eslint",
};
export const FIXTURES_PATH = collector.fixturesRootDir || path.resolve("test/fixtures");
export const testFilePath = (relativePath = "foo.js") =>
  path.resolve(FIXTURES_PATH, relativePath);
export const TEST_FILENAME = testFilePath();
export const getNonDefaultParsers = () => [parsers.TS, parsers.BABEL];
export const tsVersionSatisfies = () => true;
export const typescriptEslintParserSatisfies = () => true;
export const hidePackageJsonFiles = () => {};
export const SYNTAX_VALID_CASES = [];
export const testContext = (settings) => ({
  cwd: FIXTURES_PATH,
  physicalFilename: TEST_FILENAME,
  settings: settings || {},
});
export const createRuleTestCaseFunctions = (defaultOptions = {}) => ({
  tValid: (testCase) => ({ ...defaultOptions, ...testCase }),
  tInvalid: (testCase) => ({ ...defaultOptions, ...testCase }),
});
`;

export const createImportXPluginStubSource = (): string => `
const tsParser = { ${PARSER_MARKER_KEY}: "ts", meta: { name: "typescript-eslint/parser" } };
const customParser = { ${PARSER_MARKER_KEY}: "custom" };
const standardParser = { ${PARSER_MARKER_KEY}: "standard", meta: { name: "espree" } };

export const cjsRequire = (specifier) => {
  const id = String(specifier);
  if (id.includes("typescript-eslint")) return tsParser;
  if (id.includes("espree")) return standardParser;
  return customParser;
};
cjsRequire.resolve = (specifier) => String(specifier);

export const languageOptions = { parserOptions: { ecmaFeatures: { jsx: true } } };
export default { cjsRequire, languageOptions };
`;

export const createRuleStubSource = (
  ruleName: string,
  isCjs: boolean,
): string => {
  const body = `{ name: ${JSON.stringify(ruleName)}, meta: { docs: {}, hasSuggestions: true, languages: ["js/js"], messages: {}, schema: [] }, create: () => ({}) }`;
  const extra = `const phrases = new Proxy({}, { get: () => "" });`;
  return isCjs
    ? `const rule = ${body};\n${extra}\nrule.default = rule;\nrule.phrases = phrases;\nmodule.exports = rule;\n`
    : `const rule = ${body};\n${extra}\nexport const name = rule.name;\nexport const meta = rule.meta;\nexport const create = rule.create;\nexport { phrases };\nexport default rule;\n`;
};

export const createCustomParserStubSource = (isCjs: boolean): string => {
  const body = `{ ${PARSER_MARKER_KEY}: "custom", parse: () => ({}), parseForESLint: () => ({ ast: {} }) }`;
  return isCjs
    ? `module.exports = ${body};\n`
    : `const parser = ${body};\nexport default parser;\nexport const parse = parser.parse;\nexport const parseForESLint = parser.parseForESLint;\n`;
};

export const createTsParserStubSource = (isCjs: boolean): string => {
  const body = `{ ${PARSER_MARKER_KEY}: "ts", meta: { name: "typescript-eslint/parser" }, parse: () => ({}), parseForESLint: () => ({ ast: {} }) }`;
  if (isCjs) {
    return `const parser = ${body};\nmodule.exports = parser;\nmodule.exports.typescriptEslintParser = parser;\n`;
  }
  const custom = `{ ${PARSER_MARKER_KEY}: "custom", parse: () => ({}), parseForESLint: () => ({ ast: {} }) }`;
  return `const parser = ${body};\nconst custom = ${custom};\nexport const typescriptEslintParser = parser;\nexport const babelEslintParser = custom;\nexport const htmlEslintParser = custom;\nexport const vueEslintParser = custom;\nexport const svelteEslintParser = custom;\nexport const parse = parser.parse;\nexport const parseForESLint = parser.parseForESLint;\nexport default parser;\n`;
};

export const createNodeTestStubSource = (): string => `
const noop = () => {};
noop.skip = noop;
noop.only = noop;
noop.todo = noop;
export const test = noop;
export const it = noop;
export const describe = (_name, fn) => {
  if (typeof fn === "function") {
    try { fn(); } catch {}
  }
};
export const before = noop;
export const after = noop;
export const beforeEach = noop;
export const afterEach = noop;
export const snapshot = {
  setDefaultSnapshotSerializers: noop,
  setResolveSnapshotPath: noop,
};
export default noop;
`;

export const createTestRunnerStubSource = (isCjs: boolean): string => {
  const shim = [
    "const noop = () => {};",
    "const runNow = (_name, fn) => { if (typeof fn === 'function') { try { fn(); } catch {} } };",
    "runNow.skip = noop;",
    "runNow.only = runNow;",
    "runNow.todo = noop;",
    "runNow.each = (items) => (_name, fn) => { if (!Array.isArray(items) || typeof fn !== 'function') return; for (const item of items) { try { Array.isArray(item) ? fn(...item) : fn(item); } catch {} } };",
    "runNow.for = (items) => (_name, fn) => { if (!Array.isArray(items) || typeof fn !== 'function') return; for (const item of items) { try { fn(item); } catch {} } };",
    "const jestObj = { fn: () => noop, spyOn: () => ({ mockImplementation: () => ({}), mockReturnValue: () => ({}), mockRestore: noop }), restoreAllMocks: noop, mock: noop };",
  ].join("\n");
  return isCjs
    ? `${shim}\nmodule.exports = { describe: runNow, it: runNow, test: runNow, beforeAll: noop, afterAll: noop, beforeEach: noop, afterEach: noop, jest: jestObj, vi: jestObj, expect: () => ({}) };\n`
    : `${shim}\nexport const describe = runNow;\nexport const it = runNow;\nexport const test = runNow;\nexport const beforeAll = noop;\nexport const afterAll = noop;\nexport const beforeEach = noop;\nexport const afterEach = noop;\nexport const jest = jestObj;\nexport const vi = jestObj;\nexport const expect = () => ({});\nexport default runNow;\n`;
};

export const createReactPluginStubSource = (isCjs: boolean): string => {
  const code = `const rules = new Proxy({}, { get: (_t, prop) => ({ name: String(prop), rule: { name: String(prop), meta: { messages: {}, schema: [] }, create: () => ({}) }, meta: { messages: {}, schema: [] }, create: () => ({}) }) });\nconst plugin = { rules, configs: {} };\n`;
  return isCjs
    ? `${code}module.exports = { default: plugin, rules, allRules: rules };\n`
    : `${code}export { rules };\nexport const allRules = rules;\nexport default plugin;\n`;
};
