import * as Context from "effect/Context";
import * as E from "effect/Effect";
import * as Effect from "effect/Effect";

import { EffectModule } from "../support/reexports.ts";

const program = Effect.succeed(1);
const programs = [program];
const services = Context.empty();
const alias = E;
const execute = E.runFork;
const runWith = (runner: (effect: Effect.Effect<number>) => unknown) =>
  runner(program);

export const badRuns = () => [
  Effect.runPromise(program),
  Effect.runPromiseExit(program),
  Effect.runSync(program),
  Effect.runSyncExit(program),
  Effect.runFork(program),
  Effect.runCallback(program),
  Effect.forkDetach(program),
  Effect.runForkWith(services)(program),
  Effect.runCallbackWith(services)(program),
  Effect.runPromiseWith(services)(program),
  Effect.runPromiseExitWith(services)(program),
  Effect.runSyncWith(services)(program),
  Effect.runSyncExitWith(services)(program),
  programs.map(Effect.runSync),
  runWith(Effect.runPromise),
  Promise.resolve(program).then(Effect.runPromise),
  runWith(execute),
  [services].map(Effect.runPromiseWith),
  E.runPromise(program),
  alias.runSync(program),
  execute(program),
  E["runPromiseExit"](program),
  EffectModule.runPromise(program),
];
