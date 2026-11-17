import * as testingLibrary from "@testing-library/react";
import { render as renderAgain } from "@testing-library/react";
import { render as pureRender } from "@testing-library/react/pure";

export { renderAgain, pureRender };
testingLibrary.render(<div />);

import { render as bridgedRender } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

bridgedRender(<div />);
bridge.render(<div />);
