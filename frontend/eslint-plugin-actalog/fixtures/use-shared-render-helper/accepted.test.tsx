import * as testingLibrary from "@testing-library/react";
import { screen } from "@testing-library/react";
import type { render as Render } from "@testing-library/react";
import { type render as RenderType } from "@testing-library/react";

export const callShadowedRender = (testingLibrary: {
  readonly render: (value: unknown) => unknown;
}): unknown => testingLibrary.render("shadowed");

type ImportedTestingLibrary = typeof testingLibrary;
type RenderFunction = typeof Render;
type RenderFunctionFromSpecifier = typeof RenderType;

testingLibrary.cleanup();
export { screen };

import { renderComponent as render } from "../../../src/tests/utils/renderers/renderers.mod.ts";
render(<div />);

export type {
  ImportedTestingLibrary,
  RenderFunction,
  RenderFunctionFromSpecifier,
};
