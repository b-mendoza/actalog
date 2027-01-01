import * as Effect from "effect/Effect";

const program = Effect.fail({ _tag: "TransientError" as const });
const recover = (_error: unknown) => Effect.succeed("recovered");
const log = (_cause: unknown) => {};
const apply = <A>(fn: (value: unknown) => A) => fn(1);

export const aliasDeclarationOnly = Effect.ignore;

export const propagated = Effect.gen(function* () {
  return yield* program;
});

export const mapped = program.pipe(
  Effect.mapError((cause) => ({ _tag: "MappedError" as const, cause })),
);

export const selectiveCatchTag = program.pipe(
  Effect.catchTag("TransientError", () => Effect.succeed("retry")),
);

export const mappedCatch = Effect.catch(program, (error) =>
  Effect.fail({ _tag: "TranslatedError" as const, error }),
);

export const mappedCatchEager = Effect.catchEager(program, (error) =>
  Effect.fail({ _tag: "TranslatedError" as const, error }),
);

export const namedCallbackCatch = Effect.catch(program, recover);

export const branchingBlockCatch = Effect.catch(program, (error) => {
  if (error._tag === "TransientError") {
    return Effect.fail(error);
  }
  return Effect.void;
});

export const branchingFunctionCatch = Effect.catch(program, function (error) {
  if (error._tag === "TransientError") {
    return Effect.fail(error);
  }
  return Effect.succeed("recovered");
});

export const nestedReturnIgnoredInValidHandler = Effect.catch(
  program,
  (error) => {
    const nested = () => {
      return Effect.void;
    };
    log(nested);
    return recover(error);
  },
);

export const noOwnReturnHandler = Effect.catch(program, (error) => {
  const nested = () => {
    return Effect.void;
  };
  log(nested);
  throw error;
});

export const curriedNamedCatch = program.pipe(
  Effect.catch((error) => recover(error)),
);

export const preservedOutcomes = [
  Effect.result(program),
  program.pipe(Effect.result),
  Effect.exit(program),
  program.pipe(Effect.exit),
];

const Fake = {
  ignore: (value: unknown) => value,
  ignoreCause: (value: unknown) => value,
  orDie: (value: unknown) => value,
  orElseSucceed: (value: unknown, _fallback: () => unknown) => value,
  option: (value: unknown) => value,
  eventually: (value: unknown) => value,
  catch: (value: unknown, _handler: () => unknown) => value,
  catchCause: (value: unknown, _handler: () => unknown) => value,
  catchEager: (value: unknown, _handler: () => unknown) => value,
  void: {},
  succeed: (value: unknown) => value,
};

export const unrelatedCalls = () => {
  Fake.ignore(1);
  Fake.ignoreCause(1);
  Fake.orDie(1);
  Fake.orElseSucceed(1, () => 2);
  Fake.option(1);
  Fake.eventually(1);
  Fake.catch(1, () => Fake.void);
  Fake.catchCause(1, () => Fake.succeed(1));
  Fake.catchEager(1, () => Fake.void);
  apply(Fake.ignore);
  apply(Fake.option);
  apply(Fake.eventually);
  Effect.catch(program, () => Fake.void as unknown as Effect.Effect<void>);
  Effect.catch(
    program,
    () => Fake.succeed(1) as unknown as Effect.Effect<number>,
  );
};
