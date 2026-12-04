import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";

import type { ESLint } from "eslint";

export const listLintableFiles = async (cwd: string, linter: ESLint) => {
  const ignoredPaths = execFileSync(
    // eslint-disable-next-line sonarjs/no-os-command-from-path -- Use the Git executable from the developer or CI environment.
    "git",
    [
      "ls-files",
      "--others",
      "--ignored",
      "--exclude-standard",
      "--directory",
      "-z",
    ],
    { cwd, encoding: "utf-8" },
  );
  const ignoredDirectories = new Set(ignoredPaths.split("\0"));

  const listFiles = (directory: string): string[] => {
    const files: string[] = [];
    const entries = readdirSync(path.join(cwd, directory), {
      withFileTypes: true,
    });
    for (const entry of entries) {
      const file = path.posix.join(directory, entry.name);
      if (entry.isFile()) {
        files.push(file);
      } else if (
        entry.isDirectory() &&
        entry.name !== "node_modules" &&
        entry.name !== ".git" &&
        !ignoredDirectories.has(`${file}/`)
      ) {
        files.push(...listFiles(file));
      }
    }
    return files;
  };

  const files = await Promise.all(
    listFiles("").map(async (file) => {
      const config = await linter.calculateConfigForFile(file);
      return config == null || (await linter.isPathIgnored(file)) ? [] : [file];
    }),
  );
  return files.flat();
};
