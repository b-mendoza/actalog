export const SEVERITY_LEVELS = Object.freeze({
  Error: 2,
  Off: 0,
});

export const testFiles = [
  "**/*.test.{ts,tsx,mts,mtsx,cts,ctsx,js,jsx,mjs,mjsx,cjs,cjsx}",
];
export const sourceFiles = ["src/**/*.ts", "src/**/*.tsx"];
export const sourceTestFiles = ["src/**/*.test.ts", "src/**/*.test.tsx"];
export const serverFiles = ["src/**/*.server.ts"];
