import type { Payload } from "../support/test-object-schema.ts";

export const payload: Payload = { value: "ready" };
export type Handler = (input: string) => void;
