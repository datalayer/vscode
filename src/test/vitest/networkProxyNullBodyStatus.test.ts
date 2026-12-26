/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What the extension relays to an editor for an HTTP answer: no body for a
 * status that has none (204 for a kernel's interrupt or a delete) nor for
 * HEAD, and the body of every other answer, a failed delete's included.
 */

import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/logging/loggers", () => ({
  ServiceLoggers: {
    runtime: {
      debug: () => {},
      info: () => {},
      warn: () => {},
      error: () => {},
    },
  },
}));

import { NotebookNetworkService } from "../../services/network/networkProxy";

interface Relayed {
  type: string;
  requestId: string;
  body: {
    status: number;
    statusText: string;
    body?: ArrayBuffer;
    headers: Record<string, string>;
  };
}

/**
 * Forwards one request to a server that answers `answer`.
 *
 * @param method - The request's method.
 * @param answer - The server's answer.
 *
 * @returns The message relayed to the editor.
 */
async function relayed(method: string, answer: Response): Promise<Relayed> {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => answer),
  );
  const postMessage = vi.fn(() => Promise.resolve(true));
  const service = new NotebookNetworkService() as unknown as {
    forwardRequest: (message: unknown, panel: unknown) => void;
  };
  service.forwardRequest(
    {
      type: "http-request",
      requestId: "r1",
      body: { url: "http://localhost:8888/api/kernels/k1/interrupt", method },
    },
    { webview: { postMessage } },
  );
  await vi.waitFor(() => expect(postMessage).toHaveBeenCalledTimes(1));
  return (postMessage.mock.calls[0] as unknown as [Relayed])[0];
}

describe("NotebookNetworkService and an answer without a body", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("relays a 204 to a POST (a kernel's interrupt) without a body", async () => {
    const message = await relayed(
      "POST",
      new Response(null, { status: 204, statusText: "No Content" }),
    );
    expect(message.requestId).toBe("r1");
    expect(message.body.status).toBe(204);
    expect(message.body.body).toBeUndefined();
  });

  it("relays a 204 to a DELETE and a 304 to a GET without a body", async () => {
    const deleted = await relayed(
      "DELETE",
      new Response(null, { status: 204 }),
    );
    expect(deleted.body.status).toBe(204);
    expect(deleted.body.body).toBeUndefined();

    const same = await relayed("GET", new Response(null, { status: 304 }));
    expect(same.body.status).toBe(304);
    expect(same.body.body).toBeUndefined();
  });

  it("relays the answer to HEAD without a body", async () => {
    const message = await relayed("HEAD", new Response(null, { status: 200 }));
    expect(message.body.status).toBe(200);
    expect(message.body.body).toBeUndefined();
  });

  it("relays the body of an answer that has one, a refused delete's included", async () => {
    const listed = await relayed("GET", new Response("[]", { status: 200 }));
    expect(new TextDecoder().decode(listed.body.body)).toBe("[]");

    const refused = await relayed(
      "DELETE",
      new Response('{"message":"Kernel does not exist"}', { status: 404 }),
    );
    expect(refused.body.status).toBe(404);
    expect(new TextDecoder().decode(refused.body.body)).toBe(
      '{"message":"Kernel does not exist"}',
    );
  });
});
