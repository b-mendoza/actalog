import * as testingLibrary from "@testing-library/react";
// eslint-disable-next-line actalog/use-shared-render-helper -- directTestingLibraryRender `@testing-library/react`
import { render as renderAgain } from "@testing-library/react";
// eslint-disable-next-line actalog/use-shared-render-helper -- directTestingLibraryRender `@testing-library/react/pure`
import { render as pureRender } from "@testing-library/react/pure";

export { renderAgain, pureRender };
// eslint-disable-next-line actalog/use-shared-render-helper -- directTestingLibraryRender `@testing-library/react`
testingLibrary.render(<div />);

// eslint-disable-next-line actalog/use-shared-render-helper -- directTestingLibraryRender `@testing-library/react`
import { render as bridgedRender } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

bridgedRender(<div />);
// eslint-disable-next-line actalog/use-shared-render-helper -- directTestingLibraryRender `@testing-library/react`
bridge.render(<div />);
