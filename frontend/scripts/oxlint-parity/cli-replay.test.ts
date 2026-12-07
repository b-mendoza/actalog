import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import {
  createParityWorkspace,
  offlineRuleArguments,
  runParityProcess,
  writeCachedUpstreamArchive,
} from "./cli-test-workspace.ts";

// These tests start the parity CLI and linters as child processes.
const CLI_PROCESS_TIMEOUT_MS = 30_000;
vi.setConfig({ testTimeout: CLI_PROCESS_TIMEOUT_MS });

const VALID_NO_VAR_ARCHIVE = {
  "tests/lib/rules/no-var.js":
    'const { RuleTester } = require("eslint"); new RuleTester().run("no-var", {}, { valid: ["const ok = 1;"], invalid: [] });',
};
const NO_VAR_CONFIG = { "no-var": "error" };
const FAILED_OXLINT_PROCESSES = [
  {
    command: "exit 2",
    detail: "exit code 2",
  },
  {
    command: "kill -TERM $$",
    detail: "SIGTERM",
  },
];

describe("oxlint-parity CLI replay", () => {
  it.each(FAILED_OXLINT_PROCESSES)(
    "aborts without a JSON report when Oxlint returns diagnostics followed by $detail",
    async ({ command, detail }) => {
      const workspace = await createParityWorkspace(NO_VAR_CONFIG, {
        onCleanup: onTestFinished,
        oxlintLauncherScript: `#!/bin/sh\necho '{"diagnostics":[]}'\necho 'fatal: simulated oxlint runner failure' >&2\n${command}\n`,
      });
      await writeCachedUpstreamArchive(
        workspace,
        "eslint",
        VALID_NO_VAR_ARCHIVE,
      );

      const reportPath = path.join(workspace, "aborted.json");
      const result = await runParityProcess(
        workspace,
        offlineRuleArguments("no-var", reportPath),
      );

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain("Oxlint runner failed for no-var");
      expect(result.stderr).toContain(detail);
      expect(result.stderr).toContain("fatal: simulated oxlint runner failure");
      expect(existsSync(reportPath)).toBe(false);
    },
  );
});
