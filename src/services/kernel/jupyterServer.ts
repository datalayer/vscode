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

/** The pages of a Jupyter front end that open with or without a file after them. */
const FRONT_END_PAGES: ReadonlySet<string> = new Set(["lab", "tree"]);

/** The pages of a Jupyter front end that open a file: its path follows them. */
const FRONT_END_FILE_PAGES: ReadonlySet<string> = new Set([
  "notebooks",
  "doc",
  "edit",
]);

/**
 * The base path of a Jupyter server, from the path of its URL or of a page
 * of its front end: `/user/me/lab/tree/a.ipynb`, `/user/me/tree` and
 * `/user/me/notebooks/a.ipynb` are pages of the server at `/user/me/`, where
 * its API is (`/user/me/api/kernels`).
 *
 * The path is cut at its first page segment: `lab` or `tree` anywhere,
 * `notebooks`, `doc` or `edit` when a file's path follows. The name after
 * JupyterHub's `user` segment is never read as a page, so a person named
 * `lab` keeps `/user/lab/`.
 *
 * @param pathname - The path of the URL typed.
 *
 * @returns The server's base path, ending with `/`; the path itself, ending with `/`, when it names no page.
 */
export function jupyterServerBasePath(pathname: string): string {
  const segments = pathname.split("/").filter((segment) => segment !== "");
  const hub = segments.indexOf("user");
  const first = hub >= 0 && hub + 1 < segments.length ? hub + 2 : 0;
  for (let index = first; index < segments.length; index++) {
    const segment = segments[index]!;
    if (
      FRONT_END_PAGES.has(segment) ||
      (FRONT_END_FILE_PAGES.has(segment) && index + 1 < segments.length)
    ) {
      return `/${segments
        .slice(0, index)
        .map((one) => `${one}/`)
        .join("")}`;
    }
  }
  return pathname.endsWith("/") ? pathname : `${pathname}/`;
}

/**
 * Reads what was typed for a Jupyter server: `http://localhost:8888/?token=…`,
 * the base URL alone for a server without a token, or the URL of a page of
 * its front end (`…/lab?token=…`), which is read as the server it belongs to.
 *
 * @param input - The URL typed.
 *
 * @returns The base URL (no query, no fragment, no front-end page, ending with `/`), the token and the host name.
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
  parsed.pathname = jupyterServerBasePath(parsed.pathname);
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
 * The runtime the editor is told: its ingress is the server's base URL and
 * its provider is the marker `isJupyterServerRuntime` reads, so the editor
 * reaches it through the extension, whatever its scheme, and never counts
 * it down as a runtime of Datalayer's.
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
 * its URL. Every place that treats such a server apart asks here: leaving
 * it disconnects and terminates nothing on Datalayer, the editor reaches it
 * through the extension, and it has no expiry to count down.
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
