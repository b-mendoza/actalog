import * as testingLibrary from "@solidjs/testing-library";
import { screen } from "@solidjs/testing-library";
import type * as testingLibraryTypes from "@solidjs/testing-library";
import type { render as Render } from "@solidjs/testing-library";
import { type render as RenderType } from "@solidjs/testing-library";

const localTestingLibrary = {
  render: (value: unknown): unknown => value,
};

const callShadowedRender = (testingLibrary: {
  readonly render: (value: unknown) => unknown;
}): unknown => testingLibrary.render("shadowed");

type ImportedTestingLibrary = typeof testingLibrary;
type TestingLibraryTypes = typeof testingLibraryTypes;
type RenderFunction = typeof Render;
type RenderFunctionFromSpecifier = typeof RenderType;

screen.getByText("value");
localTestingLibrary.render(() => <div />);
callShadowedRender(localTestingLibrary);

import { renderComponent as render } from "../../../src/tests/utils/renderers/renderers.mod.ts";
render(() => <div />);

export type {
  ImportedTestingLibrary,
  RenderFunction,
  RenderFunctionFromSpecifier,
  TestingLibraryTypes,
};
