import React, {
  useEffect,
  useEffect as declarationEffect,
  useEffect as savedEffect,
  useEffect as wrappedOwnerEffect,
  useEffect as callbackEffect,
} from "react";
import * as ReactNamespace from "react";

import { useEffect as bridgedEffect } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

// eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `useEffect`
useEffect(() => undefined, []);

export function BridgedComponent() {
  // eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `bridgedEffect`
  bridgedEffect(() => undefined, []);
  // eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `bridge.useEffect`
  bridge.useEffect(() => undefined, []);
  return <div />;
}

export function synchronize(): void {
  // eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `declarationEffect`
  declarationEffect(() => undefined, []);
}

// eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `ReactNamespace["useEffect"]`
ReactNamespace["useEffect"](() => undefined, []);

// eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectExtraction `savedEffect`
export const extractedEffect = savedEffect;
extractedEffect(() => undefined, []);

const SavedNamespace = React;
// eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectExtraction `SavedNamespace.useEffect`
export const extractedNamespaceEffect = SavedNamespace.useEffect;

const DestructuredNamespace = ReactNamespace;
// eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectExtraction `DestructuredNamespace.useEffect`
export const { useEffect: destructuredEffect } = DestructuredNamespace;

export const WrappedComponent = function useInnerView(): React.ReactElement {
  // eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `wrappedOwnerEffect`
  wrappedOwnerEffect(() => undefined, []);
  return <div />;
};

export function useCallbackView(): React.ReactElement {
  return (
    <button
      onClick={() => {
        // eslint-disable-next-line actalog/use-effect-in-custom-hook -- effectOutsideCustomHook `callbackEffect`
        callbackEffect(() => undefined, []);
      }}
    >
      Run action
    </button>
  );
}
