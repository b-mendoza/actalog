import * as z from "zod";

const payloadSchema = z.object({ value: z.string() });
export type Payload = z.output<typeof payloadSchema>;
