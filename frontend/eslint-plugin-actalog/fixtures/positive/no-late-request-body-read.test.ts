import { vi as mockApi } from "vitest";
import { vi as bridgedVi } from "../support/reexports.ts";
import * as bridge from "../support/reexports.ts";

const bodies: unknown[] = [];
const handler = mockApi.fn(async ({ request }: { request: Request }) => {
  bodies.push(await request.json());
});
const [[info] = []] = handler.mock.calls;
void info?.request.url;
const request = new Request("https://backend.test/");
void request.clone();
function unrelated(mockApi: {
  fn: () => { mock: { calls: [{ request: Request }][] } };
}) {
  const handler = mockApi.fn();
  const [[info] = []] = handler.mock.calls;
  void info?.request.json();
}
void unrelated;

const jsonMock = mockApi.fn<(value: { json(): string }) => void>();
jsonMock.mock.calls[0]![0].json();
const responseMock = mockApi.fn<(value: Response) => void>();
responseMock.mock.calls[0]![0].clone();
const bridgedHandler = bridgedVi.fn(
  async ({ request }: { request: Request }) => {
    bodies.push(await request.bytes());
  },
);
void bridgedHandler.mock.calls[0]?.[0].request.url;
const bytesMock = bridgedVi.fn<(value: { bytes(): Uint8Array }) => void>();
bytesMock.mock.calls[0]![0].bytes();

const { vi: destructuredVi } = bridge;
destructuredVi.fn(async (request: Request) => {
  bodies.push(await request.json());
});

declare const unrelatedObject: { vi: typeof bridgedVi };
const { vi: unrelatedVi } = unrelatedObject;
const unrelatedHandler = unrelatedVi.fn<(request: Request) => void>();
void unrelatedHandler.mock.calls[0]![0].json();

declare const facade: typeof bridge;
{
  const { vi } = facade;
  const local = vi.fn<(request: Request) => void>();
  void local.mock.calls[0]![0].json();
}

import type * as typeBridge from "../support/reexports.ts";
// @ts-expect-error TS1361: A type-only namespace is not a runtime import.
const { vi }: typeof bridge = typeBridge;
const typed = vi.fn<(request: Request) => void>();
void typed.mock.calls[0]![0].json();
