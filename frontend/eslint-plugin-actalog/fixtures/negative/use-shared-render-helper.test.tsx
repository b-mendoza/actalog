import * as testingLibrary from "@solidjs/testing-library";
import { render as renderAgain } from "@solidjs/testing-library";

export { renderAgain };
testingLibrary.render(() => <div />);

import { render as bridgedRender } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

bridgedRender(() => <div />);
bridge.render(() => <div />);
