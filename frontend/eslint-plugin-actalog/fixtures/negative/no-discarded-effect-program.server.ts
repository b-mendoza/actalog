import * as E from "effect/Effect";
import * as Effect from "effect/Effect";

const load = () => Effect.succeed("ok");
const program = Effect.succeed(1);
const api: { run?: () => Effect.Effect<void> } = {};

Effect.succeed(1);
E.fail("err");
load();
program;
void Effect.succeed(1);

export const asyncDiscards = async () => {
  await Effect.succeed(1);
  await (Effect.succeed(1) as unknown);
  (await Effect.succeed(1)) as unknown;
  void (await (Effect.succeed(1) as unknown));
};

Effect.succeed(1) satisfies unknown;
Effect.succeed(1)!;
Effect.succeed(1) as unknown;
api.run?.();
Effect.succeed(1).pipe(Effect.map((value) => value + 1));

export const maybeProgram = (candidate: Effect.Effect<number> | null) => {
  candidate;
};
