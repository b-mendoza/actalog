import type { HttpResponseResolver } from "msw";
import { expect, vi as mockApi } from "vitest";
import * as vitest from "vitest";
import { vi as bridgedVi } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

const handler = mockApi.fn<HttpResponseResolver>();
void handler.mock.calls[0]?.[0].request.json();
void handler.mock.lastCall?.[0].request.text();
void handler.mock.calls.at(-1)?.[0].request.formData();
const [[handlerInfo] = []] = handler.mock.calls;
expect.assert(handlerInfo != null);
void handlerInfo.request.arrayBuffer();
expect.assert(handler.mock.lastCall != null);
const { request: saved } = handler.mock.lastCall[0];
void saved.blob();
const last = handler.mock.calls.at(-1);
expect.assert(last != null);
const [info] = last;
const request = info.request;
void request.clone();
const fetchMock = vitest.vi.fn<typeof fetch>();
const [[input] = []] = fetchMock.mock.calls;
expect.assert(input instanceof Request);
void input.json();

export function readAt(index: number) {
  return handler.mock.calls[index]?.[0].request.json();
}

const untypedMock = mockApi.fn();
untypedMock.mock.calls[0]![0].json();
const optionalRequestMock = mockApi.fn<(value: Request | undefined) => void>();
optionalRequestMock.mock.calls[0]![0]?.clone();
void handler.mock.calls[0]?.[0].request.bytes();
const bridgedHandler = bridgedVi.fn<HttpResponseResolver>();
void bridgedHandler.mock.calls[0]?.[0].request.json();
const key = "bytes";
void optionalRequestMock.mock.calls[0]![0]?.[key]();

const { vi: destructuredVi } = bridge;
const destructuredHandler = destructuredVi.fn<(request: Request) => void>();
void destructuredHandler.mock.calls[0]![0].json();

const namespace = bridge;
const { vi } = namespace;
const shorthandHandler = vi.fn<(request: Request) => void>();
void shorthandHandler.mock.calls[0]![0].json();

const { ["vi"]: keyedVi } = vitest;
const namespaceHandler = keyedVi.fn<(request: Request) => void>();
void namespaceHandler.mock.calls[0]![0].json();
