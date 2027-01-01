import * as E from "effect/Effect";
import * as Effect from "effect/Effect";
import { pipe } from "effect/Function";

import { EffectModule } from "../support/reexports.ts";

const program = Effect.fail("boom");
const swallow = E.orElseSucceed;
const drop = Effect.ignore;
const note = (_value: unknown) => {};

export const badCalls = [
  Effect.ignore(program),
  program.pipe(Effect.ignore()),
  program.pipe(Effect.ignore),
  program.pipe(Effect.orDie),
  pipe(program, Effect.ignoreCause),
  program.pipe(drop),
  Effect.ignoreCause(program),
  Effect.orDie(program),
  Effect.orElseSucceed(program, () => "fallback"),
  program.pipe(Effect.orElseSucceed(() => "fallback")),
  Effect.option(program),
  program.pipe(Effect.option),
  Effect.eventually(program),
  program.pipe(Effect.eventually),
  Effect.catch(program, () => Effect.void),
  program.pipe(Effect.catch(() => Effect.void)),
  Effect.catch(program, () => Effect.succeed("fallback")),
  program.pipe(Effect.catch(() => Effect.succeed("fallback"))),
  Effect.catchCause(program, () => Effect.void),
  program.pipe(Effect.catchCause(() => Effect.void)),
  Effect.catchCause(program, () => Effect.succeed("fallback")),
  program.pipe(Effect.catchCause(() => Effect.succeed("fallback"))),
  Effect.catchEager(program, () => Effect.void),
  program.pipe(Effect.catchEager(() => Effect.succeed("fallback"))),
  Effect.catch(program, () => {
    return Effect.void;
  }),
  Effect.catch(program, (error) => {
    note(error);
    return Effect.void;
  }),
  Effect.catchCause(program, (cause) => {
    if (cause != null) {
      return Effect.void;
    }
    return Effect.succeed("fallback");
  }),
  Effect.catch(program, (error) => {
    const nested = () => {
      return Effect.fail(error);
    };
    note(nested);
    return Effect.void;
  }),
  Effect.catch(program, function (error) {
    note(error);
    return Effect.void;
  }),
  program.pipe(
    Effect.catchCause(function () {
      return Effect.succeed("fallback");
    }),
  ),
  E.ignore(program),
  E.orDie(program),
  E.catch(program, () => E.void),
  E.catchCause(program, () => E.succeed(null)),
  swallow(program, () => "fallback"),
  EffectModule.orDie(program),
  EffectModule.catch(program, () => EffectModule.void),
];
