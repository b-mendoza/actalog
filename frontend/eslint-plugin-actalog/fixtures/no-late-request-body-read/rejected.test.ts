import type { HttpResponseResolver } from "msw";
import { expect, vi as mockApi } from "vitest";
import * as vitest from "vitest";

const handler = mockApi.fn<HttpResponseResolver>();
const spy = mockApi.spyOn({ handler }, "handler");
const mocked = mockApi.mocked(handler);
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `mocked.mock.lastCall?.[0].request.text()`
void mocked.mock.lastCall?.[0].request.text();
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `spy.mock.calls.at(-1)?.[0].request.formData()`
void spy.mock.calls.at(-1)?.[0].request.formData();
const [[handlerInfo] = []] = handler.mock.calls;
expect.assert(handlerInfo != null);
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `handlerInfo.request.arrayBuffer()`
void handlerInfo.request.arrayBuffer();
expect.assert(handler.mock.lastCall != null);
const { request: saved } = handler.mock.lastCall[0];
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `saved.blob()`
void saved.blob();
const last = handler.mock.calls.at(-1);
expect.assert(last != null);
const [info] = last;
const request = info.request;
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `request.clone()`
void request.clone();
const fetchMock = vitest.vi.fn<typeof fetch>();
const [[input] = []] = fetchMock.mock.calls;
expect.assert(input instanceof Request);
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `input.json()`
void input.json();

export function readAt(index: number) {
  // eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `handler.mock.calls[index]?.[0].request.json()`
  return handler.mock.calls[index]?.[0].request.json();
}

const untypedMock = mockApi.fn();
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `untypedMock.mock.calls[0]![0].json()`
untypedMock.mock.calls[0]![0].json();
const optionalRequestMock = mockApi.fn<(value: Request | undefined) => void>();
// eslint-disable-next-line actalog/no-late-request-body-read -- lateBodyRead `optionalRequestMock.mock.calls[0]![0]?.clone()`
optionalRequestMock.mock.calls[0]![0]?.clone();
