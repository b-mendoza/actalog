import { render } from "@solidjs/testing-library";
import type { JSX } from "@solidjs/web";
import userEvent from "@testing-library/user-event";

export const renderComponent = (ui: () => JSX.Element) => {
  const user = userEvent.setup();

  return {
    ...render(ui),
    user,
  };
};
