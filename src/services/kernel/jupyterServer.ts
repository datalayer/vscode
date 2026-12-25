/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A Jupyter server named by its URL and token, as a kernel of a notebook or
 * of a document's code cells.
 *
 * The editor connects to a kernel that already runs on its server (it lists
 * the running kernels and takes the first), so the server is asked for its
 * kernels before the editor is told: a server with none is asked to start
 * its default one. The same request says, before anything is shown, that the
 * URL answers and that the token is accepted.
 *
 * Pure: no `vscode`. The kernel bridge posts the messages.
 *
 * @module services/kernel/jupyterServer
 */

/** A Jupyter server's address: its base URL, ending with `/`, and its token. */
export interface JupyterServerAddress {
  /** The base URL, without query, ending with `/`. */
  serverUrl: string;
  /** The token, or `""` for a server that asks for none. */
  token: string;
  /** The host name, for the name shown. */
  hostname: string;
}

/** A kernel of a Jupyter server, as `/api/kernels` describes it. */
export interface JupyterServerKernel {
  id: string;
  name: string;
}

/** What a Jupyter server answered: the part of `fetch`'s response that is read. */
export interface JupyterServerResponse {
  /** Whether the status is a success. */
  ok: boolean;
  /** The HTTP status. */
  status: number;
  /** The status' text. */
  statusText: string;
  /**
   * The body, parsed as JSON.
   *
   * @returns The value the server answered.
   */
  json(): Promise<unknown>;
}

/** The request a Jupyter server is asked with: `fetch`'s shape. */
export type JupyterServerFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<JupyterServerResponse>;

/**
 * Reads what was typed for a Jupyter server: `http://localhost:8888/?token=…`,
 * or the base URL alone for a server without a token.
 *
 * @param input - The URL typed.
 *
 * @returns The base URL (no query, no fragment, ending with `/`), the token and the host name.
 *
 * @throws Error when the input is not an http or https URL.
 */
export function jupyterServerAddressOf(input: string): JupyterServerAddress {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    throw new Error(`"${input}" is not a URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `A Jupyter server's URL starts with http:// or https://, not ${parsed.protocol}//.`,
    );
  }
  const token = parsed.searchParams.get("token") ?? "";
  parsed.search = "";
  parsed.hash = "";
  if (!parsed.pathname.endsWith("/")) {
    parsed.pathname += "/";
  }
  return { serverUrl: parsed.toString(), token, hostname: parsed.hostname };
}

/**
 * A kernel running on a Jupyter server: its first running kernel, or the
 * default one it is asked to start when it runs none.
 *
 * @param address - The server's base URL and token.
 * @param request - The request, `fetch` by default.
 *
 * @returns The kernel the editor will connect to.
 *
 * @throws Error naming the server when it is not reached, refuses the token, or answers anything else than its kernels.
 */
export async function ensureJupyterServerKernel(
  address: Pick<JupyterServerAddress, "serverUrl" | "token">,
  request: JupyterServerFetch = fetch,
): Promise<JupyterServerKernel> {
  const url = `${address.serverUrl}api/kernels`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (address.token) {
    headers.Authorization = `token ${address.token}`;
  }
  const ask = async (method: "GET" | "POST"): Promise<unknown> => {
    let response: JupyterServerResponse;
    try {
      response = await request(url, {
        method,
        headers,
        ...(method === "POST" ? { body: "{}" } : {}),
      });
    } catch (error) {
      throw new Error(
        `The Jupyter server at ${address.serverUrl} is not reached: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `The Jupyter server at ${address.serverUrl} refuses ${address.token ? "this token" : "a connection without a token: add ?token=… to the URL"} (${response.status}).`,
      );
    }
    if (!response.ok) {
      throw new Error(
        `The Jupyter server at ${address.serverUrl} answered ${response.status} ${response.statusText} for api/kernels.`,
      );
    }
    try {
      return await response.json();
    } catch {
      throw new Error(
        `${address.serverUrl} did not answer as a Jupyter server (api/kernels is not JSON).`,
      );
    }
  };

  const running = await ask("GET");
  if (!Array.isArray(running)) {
    throw new Error(
      `${address.serverUrl} did not answer as a Jupyter server (api/kernels is not a list).`,
    );
  }
  const first = running.find(isKernel);
  if (first) {
    return { id: first.id, name: first.name };
  }
  const started = await ask("POST");
  if (!isKernel(started)) {
    throw new Error(
      `The Jupyter server at ${address.serverUrl} did not start a kernel.`,
    );
  }
  return { id: started.id, name: started.name };
}

/**
 * Whether a value is a kernel as `/api/kernels` describes one.
 *
 * @param value - An entry of the answer.
 *
 * @returns True when it names its id and its kernelspec.
 */
function isKernel(value: unknown): value is JupyterServerKernel {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as JupyterServerKernel).id === "string" &&
    typeof (value as JupyterServerKernel).name === "string"
  );
}

/** A Jupyter server as the runtime the editor is told to connect to. */
export interface JupyterServerRuntime {
  uid: string;
  runtimeName: string;
  givenName: string;
  environmentName: string;
  environmentTitle: string;
  type: "notebook";
  burningRate: 0;
  ingress: string;
  token: string;
  kind: "";
  backend: "";
  provider: "jupyter-server";
  agentSpecId: "";
}

/**
 * The runtime the editor is told: its ingress is the server's base URL,
 * which is neither Pyodide's marker nor a local kernel's, so the editor
 * reaches it as it reaches a cloud runtime, through the extension.
 *
 * @param id - The identifier the picker gave the server.
 * @param displayName - The name shown.
 * @param address - The server's base URL and token.
 *
 * @returns The runtime, not one of the Operator's: no kind, backend, agentspec or expiry.
 */
export function jupyterServerRuntime(
  id: string,
  displayName: string,
  address: Pick<JupyterServerAddress, "serverUrl" | "token">,
): JupyterServerRuntime {
  return {
    uid: id,
    runtimeName: id,
    givenName: displayName,
    environmentName: "jupyter-server",
    environmentTitle: displayName,
    type: "notebook",
    burningRate: 0,
    ingress: address.serverUrl,
    token: address.token,
    kind: "",
    backend: "",
    provider: "jupyter-server",
    agentSpecId: "",
  };
}

/**
 * Whether a runtime the editor is connected to is a Jupyter server named by
 * its URL: leaving it disconnects, and nothing on Datalayer is terminated.
 *
 * @param runtime - The runtime a document is connected to.
 *
 * @returns True for a runtime made by `jupyterServerRuntime`.
 */
export function isJupyterServerRuntime(runtime: unknown): boolean {
  return (
    typeof runtime === "object" &&
    runtime !== null &&
    (runtime as { provider?: unknown }).provider === "jupyter-server"
  );
}
