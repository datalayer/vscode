/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A Jupyter server named by its URL and token as a kernel: what is read
 * from the URL typed, the kernel the server is asked for before the editor
 * is told, and the runtime the editor is told, over a stubbed request.
 */

import { describe, expect, it } from "vitest";

import { isLocalKernelUrl } from "../../constants/kernelConstants";
import {
  ensureJupyterServerKernel,
  isJupyterServerRuntime,
  jupyterServerAddressOf,
  jupyterServerBasePath,
  type JupyterServerFetch,
  jupyterServerRuntime,
} from "../../services/kernel/jupyterServer";

const ADDRESS = { serverUrl: "http://localhost:8888/", token: "secret" };

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/** A request that records what it is sent and answers in turn. */
function stubbed(
  answers: ({ status: number; body?: unknown; statusText?: string } | Error)[],
): { request: JupyterServerFetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const request: JupyterServerFetch = async (url, init) => {
    sent.push({ url, ...init });
    const answer = answers.shift();
    if (!answer) {
      throw new Error("no answer left");
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return {
      ok: answer.status >= 200 && answer.status < 300,
      status: answer.status,
      statusText: answer.statusText ?? "",
      json: async () => {
        if (answer.body === undefined) {
          throw new SyntaxError("not JSON");
        }
        return answer.body;
      },
    };
  };
  return { request, sent };
}

describe("the URL typed for a Jupyter server", () => {
  it("gives the base URL, ending with /, and the token", () => {
    expect(jupyterServerAddressOf("http://localhost:8888/?token=abc")).toEqual({
      serverUrl: "http://localhost:8888/",
      token: "abc",
      hostname: "localhost",
    });
    expect(
      jupyterServerAddressOf(" https://hub.example/user/me/?token=t#x "),
    ).toEqual({
      serverUrl: "https://hub.example/user/me/",
      token: "t",
      hostname: "hub.example",
    });
  });

  it("reads a page of the front end as the server it belongs to", () => {
    expect(
      jupyterServerAddressOf(" https://hub.example/user/me/lab?token=t#x "),
    ).toEqual({
      serverUrl: "https://hub.example/user/me/",
      token: "t",
      hostname: "hub.example",
    });
    for (const page of [
      "lab",
      "lab/",
      "lab/tree/work/a.ipynb",
      "lab/workspaces/auto-x/tree/a.ipynb",
      "tree",
      "tree/work",
      "notebooks/work/a.ipynb",
      "doc/tree/work/a.ipynb",
      "edit/notes.md",
    ]) {
      expect(
        jupyterServerAddressOf(`http://host:8888/user/me/${page}?token=t`)
          .serverUrl,
      ).toBe("http://host:8888/user/me/");
      expect(
        jupyterServerAddressOf(`http://localhost:8888/${page}`).serverUrl,
      ).toBe("http://localhost:8888/");
    }
  });

  it("leaves a base URL as it is", () => {
    for (const base of [
      "/",
      "/jupyter/",
      "/user/me/",
      // The name after JupyterHub's `user` is a person's, never a page.
      "/user/lab/",
      "/user/tree/",
      // A page that opens a file, with no file after it, is a base path.
      "/notebooks/",
      "/proxy/doc/",
    ]) {
      expect(jupyterServerBasePath(base)).toBe(base);
      expect(jupyterServerBasePath(base.replace(/\/$/, "") || "/")).toBe(base);
    }
    expect(jupyterServerBasePath("/user/lab/lab/tree/a.ipynb")).toBe(
      "/user/lab/",
    );
  });

  it("asks the server's API beside its front end, not under it", async () => {
    const { request, sent } = stubbed([
      { status: 200, body: [{ id: "k1", name: "python3" }] },
    ]);
    await ensureJupyterServerKernel(
      jupyterServerAddressOf("http://host/user/me/lab?token=t"),
      request,
    );
    expect(sent[0]?.url).toBe("http://host/user/me/api/kernels");
  });

  it("has an empty token for a server that asks for none", () => {
    expect(jupyterServerAddressOf("http://127.0.0.1:8888").token).toBe("");
    expect(jupyterServerAddressOf("http://127.0.0.1:8888").serverUrl).toBe(
      "http://127.0.0.1:8888/",
    );
  });

  it("refuses what is not an http or https URL", () => {
    expect(() => jupyterServerAddressOf("localhost 8888")).toThrow(
      "is not a URL",
    );
    expect(() => jupyterServerAddressOf("ws://localhost:8888")).toThrow(
      "http:// or https://",
    );
  });
});

describe("the kernel a Jupyter server is asked for", () => {
  it("is its first running kernel, asked with the token", async () => {
    const { request, sent } = stubbed([
      {
        status: 200,
        body: [
          { id: "k1", name: "python3" },
          { id: "k2", name: "ir" },
        ],
      },
    ]);
    expect(await ensureJupyterServerKernel(ADDRESS, request)).toEqual({
      id: "k1",
      name: "python3",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.method).toBe("GET");
    expect(sent[0]?.url).toBe("http://localhost:8888/api/kernels");
    expect(sent[0]?.headers.Authorization).toBe("token secret");
  });

  it("is started when the server runs none: the editor connects to a running kernel only", async () => {
    const { request, sent } = stubbed([
      { status: 200, body: [] },
      { status: 201, body: { id: "new", name: "python3" } },
    ]);
    expect(await ensureJupyterServerKernel(ADDRESS, request)).toEqual({
      id: "new",
      name: "python3",
    });
    expect(sent.map((one) => one.method)).toEqual(["GET", "POST"]);
    expect(sent[1]?.url).toBe("http://localhost:8888/api/kernels");
    expect(sent[1]?.body).toBe("{}");
  });

  it("sends no Authorization to a server without a token", async () => {
    const { request, sent } = stubbed([
      { status: 200, body: [{ id: "k", name: "python3" }] },
    ]);
    await ensureJupyterServerKernel(
      { serverUrl: "http://localhost:8888/", token: "" },
      request,
    );
    expect(sent[0]?.headers.Authorization).toBeUndefined();
  });

  it("says the token is refused, and never repeats it", async () => {
    const { request } = stubbed([{ status: 403 }]);
    const refusal = ensureJupyterServerKernel(ADDRESS, request);
    await expect(refusal).rejects.toThrow("refuses this token (403)");
    await expect(refusal).rejects.not.toThrow("secret");

    const { request: second } = stubbed([{ status: 401 }]);
    await expect(
      ensureJupyterServerKernel(
        { serverUrl: "http://localhost:8888/", token: "" },
        second,
      ),
    ).rejects.toThrow("add ?token=");
  });

  it("says the server is not reached", async () => {
    const { request } = stubbed([new Error("connect ECONNREFUSED")]);
    await expect(ensureJupyterServerKernel(ADDRESS, request)).rejects.toThrow(
      "The Jupyter server at http://localhost:8888/ is not reached: connect ECONNREFUSED",
    );
  });

  it("refuses an address that is not a Jupyter server", async () => {
    const page = stubbed([{ status: 200 }]);
    await expect(
      ensureJupyterServerKernel(ADDRESS, page.request),
    ).rejects.toThrow("did not answer as a Jupyter server");

    const object = stubbed([{ status: 200, body: { message: "hello" } }]);
    await expect(
      ensureJupyterServerKernel(ADDRESS, object.request),
    ).rejects.toThrow("is not a list");

    const missing = stubbed([{ status: 404, statusText: "Not Found" }]);
    await expect(
      ensureJupyterServerKernel(ADDRESS, missing.request),
    ).rejects.toThrow("answered 404 Not Found");
  });

  it("fails when the server starts no kernel", async () => {
    const { request } = stubbed([
      { status: 200, body: [] },
      { status: 201, body: {} },
    ]);
    await expect(ensureJupyterServerKernel(ADDRESS, request)).rejects.toThrow(
      "did not start a kernel",
    );
  });
});

describe("the runtime the editor is told for a Jupyter server", () => {
  const runtime = jupyterServerRuntime(
    "jupyter-server-1",
    "Jupyter Server (localhost)",
    ADDRESS,
  );

  it("has the server's URL as its ingress and its token", () => {
    expect(runtime.ingress).toBe("http://localhost:8888/");
    expect(runtime.token).toBe("secret");
    expect(runtime.givenName).toBe("Jupyter Server (localhost)");
  });

  it("is reached as a remote runtime: neither Pyodide's marker nor a local kernel's", () => {
    expect(runtime.ingress).not.toBe("http://pyodide-local");
    expect(isLocalKernelUrl(runtime.ingress)).toBe(false);
  });

  it("is told apart from a runtime of Datalayer, which leaving would terminate", () => {
    expect(isJupyterServerRuntime(runtime)).toBe(true);
    expect(
      isJupyterServerRuntime({ runtimeName: "runtime-1", provider: "aws" }),
    ).toBe(false);
    expect(isJupyterServerRuntime(undefined)).toBe(false);
  });
});
