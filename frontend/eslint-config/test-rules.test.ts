import { beforeAll, describe, expect, it } from "vitest";

import { SEVERITY_LEVELS } from "./constants.ts";
import { CONFIG_LOAD_TIMEOUT_MS, createSyntaxLinter } from "./syntax-linter.ts";

const TESTING_LIBRARY_RULE_IDS = new Set([
  "testing-library/no-render-in-lifecycle",
  "testing-library/render-result-naming-convention",
  "testing-library/no-container",
  "testing-library/no-node-access",
  "testing-library/prefer-screen-queries",
  "testing-library/no-debugging-utils",
  "testing-library/await-async-utils",
  "testing-library/prefer-user-event",
]);

const EXPECTED_REPORTS = [
  { ruleId: "testing-library/no-render-in-lifecycle", line: 5 },
  { ruleId: "testing-library/render-result-naming-convention", line: 8 },
  { ruleId: "testing-library/no-container", line: 10 },
  { ruleId: "testing-library/no-node-access", line: 10 },
  { ruleId: "testing-library/prefer-screen-queries", line: 11 },
  { ruleId: "testing-library/no-debugging-utils", line: 12 },
  { ruleId: "testing-library/await-async-utils", line: 13 },
  { ruleId: "testing-library/prefer-user-event", line: 14 },
].map((report) => ({ ...report, severity: SEVERITY_LEVELS.Error }));

const SAMPLE_SOLID_TEST = [
  'import { fireEvent, screen, waitFor } from "@solidjs/testing-library";',
  'import { beforeEach, test } from "vitest";',
  'import { renderComponent } from "#/tests/utils/renderers/renderers.mod";',
  "beforeEach(() => {",
  "  renderComponent(() => <div />);",
  "});",
  'test("enforces testing-library rules", () => {',
  "  const wrapper = renderComponent(() => <div />);",
  "  const { container, getByText, debug } = renderComponent(() => <div />);",
  '  container.querySelector("a");',
  '  getByText("x");',
  "  debug();",
  "  waitFor(() => {});",
  '  fireEvent.click(screen.getByText("x"));',
  "  void wrapper;",
  "});",
].join("\n");

describe("testing-library rules on Solid test files", () => {
  const linter = createSyntaxLinter(TESTING_LIBRARY_RULE_IDS);

  beforeAll(async () => {
    await linter.calculateConfigForFile("src/components/sample.mod.test.tsx");
  }, CONFIG_LOAD_TIMEOUT_MS);

  it("reports renderComponent and @solidjs/testing-library violations", async () => {
    const [result] = await linter.lintText(SAMPLE_SOLID_TEST, {
      filePath: "src/components/sample.mod.test.tsx",
    });

    expect.assert(result != null);
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages).toMatchObject(EXPECTED_REPORTS);
  });
});
