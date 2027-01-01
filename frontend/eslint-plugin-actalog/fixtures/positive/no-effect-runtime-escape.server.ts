import * as Effect from "effect/Effect";

const runtime = {
  run: <A>(_operation: string, program: Effect.Effect<A>) =>
    Promise.resolve(program),
};

export const runnerDeclarationOnly = Effect.runPromise;

const Fake = {
  runPromise: (value: unknown) => Promise.resolve(value),
  runPromiseExit: (value: unknown) => Promise.resolve(value),
  runSync: (value: unknown) => value,
  runSyncExit: (value: unknown) => value,
  runFork: (value: unknown) => value,
  runCallback: (value: unknown) => value,
  forkDetach: (value: unknown) => value,
  runForkWith: (value: unknown) => value,
  runCallbackWith: (value: unknown) => value,
  runPromiseWith: (value: unknown) => value,
  runPromiseExitWith: (value: unknown) => value,
  runSyncWith: (value: unknown) => value,
  runSyncExitWith: (value: unknown) => value,
};

const runPromise = (value: unknown) => Promise.resolve(value);

export const composed = Effect.gen(function* () {
  const value = yield* Effect.succeed(1);
  return value + 1;
});

export const boundary = () => runtime.run("health", composed);

export const childFork = Effect.forkChild(composed);

export const unrelated = () => [
  Fake.runPromise(1),
  Fake.runPromiseExit(1),
  Fake.runSync(1),
  Fake.runSyncExit(1),
  Fake.runFork(1),
  Fake.runCallback(1),
  Fake.forkDetach(1),
  Fake.runForkWith(1),
  Fake.runCallbackWith(1),
  Fake.runPromiseWith(1),
  Fake.runPromiseExitWith(1),
  Fake.runSyncWith(1),
  Fake.runSyncExitWith(1),
  [1].map(Fake.runPromise),
  [1].map(Fake.runPromiseWith),
  runPromise(1),
];
