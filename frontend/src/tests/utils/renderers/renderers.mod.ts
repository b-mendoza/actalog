import type { RenderResult } from "@testing-library/react";
import { render } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import userEvent from "@testing-library/user-event";

export const renderComponent = (
  jsx: React.ReactNode,
): RenderResult & {
  user: UserEvent;
} => {
  const user = userEvent.setup();

  return {
    ...render(jsx),
    user,
  };
};
