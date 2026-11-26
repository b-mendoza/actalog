import { expect, test, vi } from "vitest";

import { requestEarlyAccess } from "#/domains/landing/early-access.mod";
import type { EarlyAccessInput } from "#/domains/landing/early-access-form.mod";

const { submit } = vi.hoisted(() => ({
  submit: vi
    .fn<(options: unknown) => Promise<never>>()
    .mockRejectedValue(new Error("Transport unavailable")),
}));
vi.mock(import("@tanstack/react-start"), async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    createServerFn: (options) => {
      const builder = original.createServerFn(options);
      const validate = builder.validator;
      vi.spyOn(builder, "validator").mockImplementation((validator) => {
        const validated = validate(validator);
        const buildFetcher = validated.handler;
        vi.spyOn(validated, "handler").mockImplementation((handler) =>
          Object.assign(submit, buildFetcher(handler)),
        );
        return validated;
      });
      return builder;
    },
  };
});

test("a rejected submission returns a network result", async () => {
  const input: EarlyAccessInput = {
    email: "reader@example.com",
    form: "waitlist",
    framework: "",
    companyWebsite: "",
  };
  await expect(requestEarlyAccess(input)).resolves.toStrictEqual({
    reason: "network",
    stored: false,
  });
  expect(submit.mock.calls).toStrictEqual([[{ data: input }]]);
});
