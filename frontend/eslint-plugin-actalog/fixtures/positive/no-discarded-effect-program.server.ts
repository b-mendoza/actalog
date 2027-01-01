import * as Effect from "effect/Effect";

export const returned = () => Effect.succeed(1);

export const returnedWrapped = () => Effect.succeed(1) as Effect.Effect<number>;

export const assignedConst = () => {
  const program = Effect.succeed(1);
  return program;
};

export const assignedVar = () => {
  let program: Effect.Effect<number>;
  program = Effect.succeed(1);
  return program;
};

export const yielded = Effect.gen(function* () {
  yield* Effect.succeed(1);
  const value = yield* Effect.succeed(2);
  return value;
});

export const passed = (run: (program: Effect.Effect<number>) => void) => {
  run(Effect.succeed(1));
};

export const unrelatedPromise = async () => {
  await Promise.resolve(1);
  void Promise.resolve(2);
};

const fakeEffect = () => ({ "~effect/Effect": {} });
fakeEffect();

const read = () => "value";
read() as unknown as Effect.Effect<number>;

export const inconclusive = (value: unknown, anyValue: any) => {
  value;
  anyValue;
};

export const plain = () => {
  Math.max(1, 2);
};
