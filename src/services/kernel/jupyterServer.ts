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
 * URL answers and that the token is accepted, and which base URL the server
 * has when the URL typed is a page of its front end.
 *
 * Pure: no `vscode`. The kernel bridge posts the messages.
 *
 * @module services/kernel/jupyterServer
 */

/**
 * A Jupyter server's address as it was typed: its URL, ending with `/`, and
 * its token. The URL is the server's base URL or a page of its front end;
 * `ensureJupyterServerKernel` finds which base answers.
 */
export interface JupyterServerAddress {
  /** The URL typed, without query or fragment, ending with `/`. */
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

/** The server that answered and the kernel it runs. */
export interface JupyterServerConnection {
  /** The base URL whose API answered, ending with `/`. */
  serverUrl: string;
  /** The kernel the editor will connect to. */
  kernel: JupyterServerKernel;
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
 * The base paths a Jupyter server may have, from the path of its URL or of
 * a page of its front end, in the order they are asked: the path as given,
 * then each shorter path cut at a page segment, the longest first. For
 * `/user/me/lab/tree/a.ipynb` that is the path itself, `/user/me/lab/` and
 * `/user/me/`, where the API is (`/user/me/api/kernels`).
 *
 * A page segment is `lab` or `tree` anywhere, `notebooks`, `doc` or `edit`
 * when a file's path follows. None is taken for a page for sure, since a
 * server's own base may hold one (`/lab/`, or a named server at
 * `/user/me/lab/`): the path as given comes first, and a longer base before
 * a shorter one. A path that starts with JupyterHub's `user` is never cut
 * inside `user/<name>`, so a person named `lab` keeps `/user/lab/`; `user`
 * further in the path is a folder like another.
 *
 * @param pathname - The path of the URL typed.
 *
 * @returns The candidate base paths, each ending with `/`; the path as given alone when it names no page.
 */
export function jupyterServerBasePaths(pathname: string): string[] {
  const segments = pathname.split("/").filter((segment) => segment !== "");
  const upTo = (count: number): string =>
    `/${segments
      .slice(0, count)
      .map((one) => `${one}/`)
      .join("")}`;
  const first = segments[0] === "user" && segments.length > 1 ? 2 : 0;
  const paths = [upTo(segments.length)];
  for (let index = segments.length - 1; index >= first; index--) {
    const segment = segments[index]!;
    if (
      FRONT_END_PAGES.has(segment) ||
      (FRONT_END_FILE_PAGES.has(segment) && index + 1 < segments.length)
    ) {
      paths.push(upTo(index));
    }
  }
  return paths;
}

/**
 * Reads what was typed for a Jupyter server: `http://localhost:8888/?token=…`,
 * the base URL alone for a server without a token, or the URL of a page of
 * its front end (`…/lab?token=…`), kept as it is: the server it belongs to
 * is found when it is asked for its kernels.
 *
 * @param input - The URL typed.
 *
 * @returns The URL (no query, no fragment, ending with `/`), the token and the host name.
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
  parsed.pathname = jupyterServerBasePaths(parsed.pathname)[0]!;
  return { serverUrl: parsed.toString(), token, hostname: parsed.hostname };
}

/** Why a base URL gave no kernels: what decides whether the next one is asked. */
class NoKernels extends Error {
  constructor(
    message: string,
    /** `unreached`: no answer at all; `refused`: 401 or 403; `other`: not a Jupyter server's answer. */
    readonly why: "unreached" | "refused" | "other",
  ) {
    super(message);
  }
}

/**
 * A kernel running on a Jupyter server: its first running kernel, or the
 * default one it is asked to start when it runs none.
 *
 * The address may be a page of the server's front end: each base path of
 * `jupyterServerBasePaths` is asked for its kernels in turn, and the first
 * that answers a list is the server. A base URL given plainly answers at
 * the first request.
 *
 * @param address - The URL typed and the token.
 * @param request - The request, `fetch` by default.
 *
 * @returns The base URL that answered and the kernel the editor will connect to.
 *
 * @throws Error naming the address when it is not reached, refuses the token, or no base path of it answers its kernels.
 */
export async function ensureJupyterServerKernel(
  address: Pick<JupyterServerAddress, "serverUrl" | "token">,
  request: JupyterServerFetch = fetch,
): Promise<JupyterServerConnection> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  if (address.token) {
    headers.Authorization = `token ${address.token}`;
  }
  const ask = async (
    serverUrl: string,
    method: "GET" | "POST",
  ): Promise<unknown> => {
    let response: JupyterServerResponse;
    try {
      response = await request(`${serverUrl}api/kernels`, {
        method,
        headers,
        ...(method === "POST" ? { body: "{}" } : {}),
      });
    } catch (error) {
      throw new NoKernels(
        `The Jupyter server at ${serverUrl} is not reached: ${error instanceof Error ? error.message : String(error)}`,
        "unreached",
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new NoKernels(
        `The Jupyter server at ${serverUrl} refuses ${address.token ? "this token" : "a connection without a token: add ?token=… to the URL"} (${response.status}).`,
        "refused",
      );
    }
    if (!response.ok) {
      throw new NoKernels(
        `The Jupyter server at ${serverUrl} answered ${response.status} ${response.statusText} for api/kernels.`,
        "other",
      );
    }
    try {
      return await response.json();
    } catch {
      throw new NoKernels(
        `${serverUrl} did not answer as a Jupyter server (api/kernels is not JSON).`,
        "other",
      );
    }
  };
  const runningAt = async (serverUrl: string): Promise<unknown[]> => {
    const running = await ask(serverUrl, "GET");
    if (!Array.isArray(running)) {
      throw new NoKernels(
        `${serverUrl} did not answer as a Jupyter server (api/kernels is not a list).`,
        "other",
      );
    }
    return running;
  };

  const typed = new URL(address.serverUrl);
  const candidates = jupyterServerBasePaths(typed.pathname).map((path) =>
    new URL(path, typed).toString(),
  );
  let serverUrl: string | undefined;
  let running: unknown[] = [];
  let refusal: NoKernels | undefined;
  for (const candidate of candidates) {
    try {
      running = await runningAt(candidate);
      serverUrl = candidate;
      break;
    } catch (error) {
      // One candidate says why itself; a host that is not reached is not
      // reached at a shorter path either.
      if (
        !(error instanceof NoKernels) ||
        candidates.length === 1 ||
        error.why === "unreached"
      ) {
        throw error;
      }
      if (error.why === "refused") {
        refusal ??= error;
      }
    }
  }
  if (serverUrl === undefined) {
    throw (
      refusal ??
      new Error(
        `No Jupyter server answers at ${address.serverUrl} or at a shorter address of it: give the server's base URL, as \`jupyter server list\` prints it.`,
      )
    );
  }

  const first = running.find(isKernel);
  if (first) {
    return { serverUrl, kernel: { id: first.id, name: first.name } };
  }
  const started = await ask(serverUrl, "POST");
  if (!isKernel(started)) {
    throw new Error(
      `The Jupyter server at ${serverUrl} did not start a kernel.`,
    );
  }
  return { serverUrl, kernel: { id: started.id, name: started.name } };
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
 * @param address - The base URL that answered and the token.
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
