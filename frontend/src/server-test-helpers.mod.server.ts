import type { ModuleHooks } from "node:module";
import { registerHooks } from "node:module";

import type { AnyRouter } from "@tanstack/react-router";
import {
  createRootRoute,
  createRoute,
  createRouter,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { createServerFn, getGlobalStartContext } from "@tanstack/react-start";
import { createServerRpc } from "@tanstack/react-start/server-rpc";
import { createElement, lazy, Suspense } from "react";
import { expect, vi } from "vitest";

import { getLandingPageData } from "#/domains/landing/landing-page-data.mod.server";
import { getPostHogBrowserConfig } from "#/shared/config/posthog/posthog-browser-config.mod.server";
import { TEST_RAW_ENV } from "#/shared/libs/effect/request-runtime-test-helpers.mod.server";
import { startInstance } from "#/start";

const VIRTUAL_MODULE_SCHEME = "virtual-tanstack-test:///";
const VIRTUAL_BRIDGE_KEY = "actalog.test.tanstackStartBridge";
const VIRTUAL_BRIDGE_SYMBOL = Symbol.for(VIRTUAL_BRIDGE_KEY);
const HTML_ELEMENT_PROPS = { lang: "en" } as const;
const STREAM_DECODE_OPTIONS = { stream: true } as const;
const MISSING_FACTORY_ERROR = "Test router factory was not configured";
const MISSING_ENTRY_ERROR = "Server entry harness was not installed";
const MISSING_SERVER_FN_ERROR = "Test server function was not registered";
const UNCOMPILED_SERVER_FN_ERROR = "Compiled server function was not callable";

export const SERVER_FN_BASE_PATH = "/_serverFn/";
export const BASE_ORIGIN = "https://actalog.invalid";
export const SHELL_HEADING_TEXT = "Actalog SSR Shell";
export const FALLBACK_TEXT = "Loading deferred form";
export const LAZY_FORM_TEXT = "Waitlist form ready";
export const CLIENT_CLOSED_REQUEST_STATUS_CODE = 499;

const APP_ENVIRONMENT_KEYS = [
  "BACKEND_URL",
  "CONTACT_URL",
  "EARLY_ACCESS_ENDPOINT",
  "LOCAL_TRACES",
  "NODE_ENV",
  "POSTHOG_PROJECT_TOKEN",
  "POSTHOG_SERVER_LOGS",
  "PRIVACY_CONTACT_EMAIL",
  "RELEASE_SHA",
  "SITE_URL",
  "VERCEL_ENV",
  "VERCEL_GIT_COMMIT_SHA",
] as const;

const VIRTUAL_MODULE_SOURCES: ReadonlyMap<string, string> = new Map([
  [
    "#tanstack-start-entry",
    `export const startInstance = globalThis[Symbol.for(${JSON.stringify(VIRTUAL_BRIDGE_KEY)})].startInstance;`,
  ],
  [
    "#tanstack-router-entry",
    `export function getRouter() { return globalThis[Symbol.for(${JSON.stringify(VIRTUAL_BRIDGE_KEY)})].getRouter(); }`,
  ],
  [
    "#tanstack-start-plugin-adapters",
    "export const hasPluginAdapters = false; export const pluginSerializationAdapters = [];",
  ],
  [
    "#tanstack-start-server-fn-resolver",
    `export async function getServerFnById(id) { return globalThis[Symbol.for(${JSON.stringify(VIRTUAL_BRIDGE_KEY)})].getServerFnById(id); }`,
  ],
  [
    "tanstack-start-manifest:v",
    "export function tsrStartManifest() { return { routes: { __root__: {} } }; }",
  ],
]);

type RegisteredServerAction = ((
  ...arguments_: unknown[]
) => Promise<unknown>) & {
  method?: "GET" | "POST";
};

interface CompiledServerFunctionCaller {
  (options?: { readonly data?: unknown }): Promise<unknown>;
  __executeServer: (options: unknown) => Promise<unknown>;
}

interface TestServerFunctionDefinition {
  readonly id: string;
  readonly method: "GET" | "POST";
  readonly validator?: (input: unknown) => unknown;
  readonly handler: (options: {
    readonly context: unknown;
    readonly data: unknown;
  }) => unknown;
}

function isCompiledServerFunctionCaller(
  value: unknown,
): value is CompiledServerFunctionCaller {
  return (
    typeof value === "function" &&
    "__executeServer" in value &&
    typeof value.__executeServer === "function"
  );
}

export function stubEnvironment(rawEnvironment: NodeJS.ProcessEnv): void {
  for (const [key, value] of Object.entries(rawEnvironment)) {
    vi.stubEnv(key, value);
  }
}

export function stubTestEnvironment(): void {
  stubEnvironment(TEST_RAW_ENV);
}

export function clearAppEnvironment(): void {
  for (const key of APP_ENVIRONMENT_KEYS) {
    vi.stubEnv(key, undefined);
  }
}

export function DocumentShell() {
  return createElement(
    "html",
    HTML_ELEMENT_PROPS,
    createElement("head", null, createElement(HeadContent)),
    createElement("body", null, createElement(Outlet), createElement(Scripts)),
  );
}

function createVirtualUrl(specifier: string): string {
  return `${VIRTUAL_MODULE_SCHEME}${encodeURIComponent(specifier)}`;
}

const VIRTUAL_SOURCES_BY_URL: ReadonlyMap<string, string> = new Map(
  Array.from(VIRTUAL_MODULE_SOURCES, ([specifier, source]) => [
    createVirtualUrl(specifier),
    source,
  ]),
);

const VIRTUAL_START_HOOKS = {
  load(
    url: string,
    context: Parameters<
      NonNullable<Parameters<typeof registerHooks>[0]["load"]>
    >[1],
    nextLoad: Parameters<
      NonNullable<Parameters<typeof registerHooks>[0]["load"]>
    >[2],
  ) {
    const source = VIRTUAL_SOURCES_BY_URL.get(url);
    return source == null
      ? nextLoad(url, context)
      : {
          format: "module" as const,
          shortCircuit: true,
          source,
        };
  },
  resolve(
    specifier: string,
    context: Parameters<
      NonNullable<Parameters<typeof registerHooks>[0]["resolve"]>
    >[1],
    nextResolve: Parameters<
      NonNullable<Parameters<typeof registerHooks>[0]["resolve"]>
    >[2],
  ) {
    return VIRTUAL_MODULE_SOURCES.has(specifier)
      ? {
          shortCircuit: true,
          url: createVirtualUrl(specifier),
        }
      : nextResolve(specifier, context);
  },
};

const STREAMING_ROOT_ROUTE_OPTIONS = {
  component: DocumentShell,
  async loader() {
    const startContext = getGlobalStartContext();
    expect.assert(startContext != null);
    return getPostHogBrowserConfig(startContext.runtime);
  },
};

const SUSPENSE_FALLBACK_PROPS = {
  fallback: createElement("div", null, FALLBACK_TEXT),
};

export function createStreamingTestRouter(deferredForm: Promise<string>) {
  const LazyForm = lazy(async () => {
    const label = await deferredForm;
    return {
      default: () => createElement("form", null, label),
    };
  });

  const rootRoute = createRootRoute(STREAMING_ROOT_ROUTE_OPTIONS);

  const indexRoute = createRoute({
    component: () => {
      const data = indexRoute.useLoaderData();
      return createElement(
        "main",
        null,
        createElement("h1", null, SHELL_HEADING_TEXT),
        createElement("a", { href: data.contactUrl }, "Contact"),
        createElement(
          Suspense,
          SUSPENSE_FALLBACK_PROPS,
          createElement(LazyForm),
        ),
      );
    },
    getParentRoute: () => rootRoute,
    async loader() {
      const startContext = getGlobalStartContext();
      expect.assert(startContext != null);
      return getLandingPageData(startContext.runtime);
    },
    path: "/",
  });

  const routeTree = rootRoute.addChildren([indexRoute]);
  return createRouter({ routeTree });
}

export async function readUntilText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  expectedText: string,
) {
  const decoder = new TextDecoder();
  const readChunk = async (
    collected: string,
  ): Promise<{ readonly collected: string; readonly done: boolean }> => {
    const chunk = await reader.read();
    if (chunk.done) {
      return { collected: collected + decoder.decode(), done: true };
    }
    const nextCollected =
      collected + decoder.decode(chunk.value, STREAM_DECODE_OPTIONS);
    return nextCollected.includes(expectedText)
      ? { collected: nextCollected, done: false }
      : readChunk(nextCollected);
  };
  return readChunk("");
}

export async function readRemainingText(
  reader: ReadableStreamDefaultReader<Uint8Array>,
) {
  const decoder = new TextDecoder();
  const readChunk = async (collected: string): Promise<string> => {
    const chunk = await reader.read();
    return chunk.done
      ? collected + decoder.decode()
      : readChunk(
          collected + decoder.decode(chunk.value, STREAM_DECODE_OPTIONS),
        );
  };
  return readChunk("");
}

function registerVirtualStartHooks(): ModuleHooks {
  return registerHooks(VIRTUAL_START_HOOKS);
}

function buildCompiledServerFunction(definition: TestServerFunctionDefinition) {
  let compiled: CompiledServerFunctionCaller | undefined = undefined;
  const extractedFunction: RegisteredServerAction = createServerRpc(
    {
      filename: "src/server-test-helpers.mod.server.ts",
      id: definition.id,
      name: definition.id,
    },
    async (options: unknown) => {
      if (compiled == null) {
        throw new Error(UNCOMPILED_SERVER_FN_ERROR);
      }
      return compiled.__executeServer(options);
    },
  );
  const baseBuilder = createServerFn({ method: definition.method });
  const builder =
    definition.validator == null
      ? baseBuilder
      : baseBuilder.validator(definition.validator);
  const rawCompiled: unknown = Reflect.apply(builder.handler, builder, [
    extractedFunction,
    definition.handler,
  ]);
  if (!isCompiledServerFunctionCaller(rawCompiled)) {
    throw new Error(UNCOMPILED_SERVER_FN_ERROR);
  }
  compiled = rawCompiled;
  return { call: rawCompiled, extractedFunction };
}

export function createServerEntryHarness() {
  const serverFns = new Map<string, RegisteredServerAction>();
  let routerFactory: (() => AnyRouter) | undefined = undefined;
  let hooks: ModuleHooks | undefined = undefined;
  let serverFetch: ((request: Request) => Promise<Response>) | undefined =
    undefined;

  async function install(): Promise<void> {
    Reflect.set(globalThis, VIRTUAL_BRIDGE_SYMBOL, {
      getRouter() {
        if (routerFactory == null) {
          throw new Error(MISSING_FACTORY_ERROR);
        }
        return routerFactory();
      },
      getServerFnById(id: string) {
        const action = serverFns.get(id);
        if (action == null) {
          throw new Error(`${MISSING_SERVER_FN_ERROR}: ${id}`);
        }
        return action;
      },
      startInstance,
    });
    hooks = registerVirtualStartHooks();
    const { default: serverEntry } = await import("#/server.mod.server");
    serverFetch = async (request: Request) => serverEntry.fetch(request);
  }

  function clearRouter(): void {
    routerFactory = undefined;
    serverFns.clear();
  }

  function uninstall(): void {
    routerFactory = undefined;
    serverFns.clear();
    hooks?.deregister();
    hooks = undefined;
    Reflect.deleteProperty(globalThis, VIRTUAL_BRIDGE_SYMBOL);
  }

  function registerServerFunction(definition: TestServerFunctionDefinition) {
    const { call, extractedFunction } = buildCompiledServerFunction(definition);
    serverFns.set(definition.id, extractedFunction);
    return {
      call,
      url: `${BASE_ORIGIN}${SERVER_FN_BASE_PATH}${definition.id}`,
    };
  }

  async function fetchServerFunction(request: Request): Promise<Response> {
    if (serverFetch == null) {
      throw new Error(MISSING_ENTRY_ERROR);
    }
    return serverFetch(request);
  }

  async function fetchWithRouter(
    request: Request,
    createTestRouter: () => AnyRouter,
  ): Promise<Response> {
    if (serverFetch == null) {
      throw new Error(MISSING_ENTRY_ERROR);
    }
    routerFactory = createTestRouter;
    return serverFetch(request);
  }

  return {
    clearRouter,
    fetchServerFunction,
    fetchWithRouter,
    install,
    registerServerFunction,
    uninstall,
  };
}
