import React, { useEffect, useEffect as effect, useLayoutEffect } from "react";
import * as ReactNamespace from "react";

import { extractedEffect as useFx } from "./rejected.tsx";

export function WrapperComponent() {
  useFx(() => undefined, []);
  return null;
}

export type Effect = typeof useEffect;

export function use2Channels(): void {
  React.useEffect(() => undefined, []);
}

export const useArrow = (): void => {
  ReactNamespace["useEffect"](() => undefined, []);
};

export const useBoundName = function Ordinary(): void {
  effect(() => undefined, []);
};

export function makeHook(): () => void {
  return function useDeclaredName(): void {
    useEffect(() => undefined, []);
  };
}

export function callShadowedAlias(effect: () => void): void {
  effect();
}

export function callShadowedNamespace(ReactNamespace: {
  readonly useEffect: () => void;
}): void {
  ReactNamespace.useEffect();
}

export function otherReactApis(): void {
  useLayoutEffect(() => undefined, []);
  ReactNamespace.useLayoutEffect(() => undefined, []);
}

export function replaceEffectTargets(): void {
  React.useEffect = () => undefined;
}
