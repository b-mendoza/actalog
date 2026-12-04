import { writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import { runParityHarness } from "./oxlint-parity/engine.ts";
import { formatParityReport } from "./oxlint-parity/reporter.ts";
import type { PluginAdapterId } from "./oxlint-parity/types.ts";
import { pluginAdapterIdSchema } from "./oxlint-parity/types.ts";

const JSON_INDENT = 2;
const ARGV_START_INDEX = 2;

interface CliArguments {
  readonly jsonOutputPath?: string;
  readonly offline: boolean;
  readonly pluginFilter?: PluginAdapterId;
  readonly ruleFilter?: string;
}

const readOptionValue = (
  argv: readonly string[],
  flag: string,
): string | undefined => {
  const index = argv.indexOf(flag);
  return index === -1 ? undefined : argv[index + 1];
};

const parseCliArguments = (argv: readonly string[]): CliArguments => {
  const isOffline = argv.includes("--offline");
  const rawPlugin = readOptionValue(argv, "--plugin");
  const pluginFilter =
    rawPlugin == null ? undefined : pluginAdapterIdSchema.parse(rawPlugin);
  const ruleFilter = readOptionValue(argv, "--rule");
  const jsonOutputPath = readOptionValue(argv, "--json");

  return {
    ...(jsonOutputPath != null && { jsonOutputPath }),
    offline: isOffline,
    ...(pluginFilter != null && { pluginFilter }),
    ...(ruleFilter != null && { ruleFilter }),
  };
};

export const runParityCli = async (
  argv: readonly string[] = process.argv.slice(ARGV_START_INDEX),
): Promise<number> => {
  const parsedArguments = parseCliArguments(argv);
  const output = await runParityHarness({
    offline: parsedArguments.offline,
    onProgress: (message) => {
      process.stderr.write(`${message}\n`);
    },
    ...(parsedArguments.pluginFilter != null && {
      pluginFilter: parsedArguments.pluginFilter,
    }),
    ...(parsedArguments.ruleFilter != null && {
      ruleFilter: parsedArguments.ruleFilter,
    }),
  });

  if (parsedArguments.jsonOutputPath != null) {
    await writeFile(
      path.resolve(parsedArguments.jsonOutputPath),
      `${JSON.stringify(output, null, JSON_INDENT)}\n`,
      "utf-8",
    );
  }

  process.stdout.write(`${formatParityReport(output)}\n`);
  return output.evaluation.shouldFail ? 1 : 0;
};

const isDirectExecution =
  process.argv[1] != null &&
  path.resolve(process.argv[1]) === import.meta.filename;

if (isDirectExecution) {
  const exitCode = await runParityCli();
  process.exitCode = exitCode;
}
