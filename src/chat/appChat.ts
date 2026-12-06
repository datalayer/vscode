/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Talking to a deployed application's agent from VS Code (STUDIO A-18).
 *
 * The person signed in to Datalayer picks one of their deployments in the
 * Agent Chat sidebar and talks to it as its hosted page does: over the
 * runtime's session API, an AG-UI run on
 * `<runtime>/api/v1/agents/agents/<agent>/ag-ui/` whose thread is the session,
 * one of the agent's sessions under its ULID
 * (LOOP R-04, STUDIO R-02), on the deployment's always-on runtime
 * (`always_on_record.url`, `always_on_record.agent_id`, R-33), with the person's own token. Its
 * approvals (R-05) are the Tool Approvals of ai-agents, answered in the
 * view; its tool calls are said as the transcript's lines (A-06); the
 * editor's open file is what VS Code passes as the host's `page` (D-10),
 * and only when the agent's spec names it under
 * `deployment.embedded.host.context` and a rule lets `host_context` run.
 * An agent that takes only a user its host's server signed (D-21) is opened
 * with a user token ai-agents signs for the person signed in
 * (`fetchUserToken`), sent with each run. The spec read is the deployed
 * version's own `agent/v1` spec
 * (`GET /api/runtimes/v1/agents/{uid}/versions/{n}`), never another's.
 *
 * Pure: no `vscode`, no React, no network. Imported by the extension host
 * (`AgentChatViewProvider`, which lists the deployments and lends the
 * person's token to the requests it may sign) and by the webview
 * (`webview/agentChat/AppChat.tsx`).
 *
 * @module chat/appChat
 */

import {
  AGENT_SCHEMA,
  parseAgentspec,
} from "@datalayer/agent-runtimes/lib/agents/agents/agentspec";
import type { ProtocolConfig } from "@datalayer/agent-runtimes/lib/types/protocol";

import { sessionProtocol } from "./openSession";

/** A deployment of the person's that can be talked to now. */
export interface AppChatHandle {
  /** The deployment's uid. */
  uid: string;
  /** The agent it deploys (`agent_uid`): the Operator's `Agent`. */
  agentspecUid: string;
  /** The application's name, as ai-agents keeps it. */
  name: string;
  /** The version the deployment runs. */
  version: number;
  /** `hosted`, `embedded` or `preview`. */
  target: string;
  /** Its address, for a hosted one. */
  slug: string;
  /** Its always-on runtime (`always_on_record.url`), without a trailing slash. */
  url: string;
  /** The agent the runtime made for it (`always_on_record.agent_id`). */
  agentId: string;
}

/** A deployment as the picker offers it: talked to, or why not. */
export type AppChatChoice =
  | { kind: "talk"; handle: AppChatHandle }
  | { kind: "closed"; uid: string; name: string; why: string };

/** The editor's open file, as VS Code passes it for the host's `page`. */
export interface EditorContext {
  /** The file's path, relative to the workspace when it is in one. */
  path: string;
  /** The editor's language id. */
  language: string;
  /** Its text, cut at {@link EDITOR_TEXT_LIMIT} characters. */
  text: string;
  /** Whether the text was cut. */
  truncated: boolean;
  /** What is selected, when something is. */
  selection?: string;
}

/** The services the view asks: ai-agents, and Runtimes (the Operator's agents). */
export interface AppChatServices {
  /** The ai-agents service's base URL. */
  aiAgentsUrl: string;
  /** The Runtimes service's base URL. */
  runtimesUrl: string;
}

/** What an agent's spec says its host passes and who its user is. */
export interface AppHost {
  /** The agent's name, from its spec. */
  name: string;
  /** The names its agent reads with `host_context`. */
  context: string[];
  /** `signed` when it takes only a user its host's server signed (D-21). */
  user: "claimed" | "signed";
  /** The functions of the host it may call, by name. */
  functions: string[];
  /** Its rules, as `{appliesTo, behaviour}`. */
  rules: { appliesTo: string[]; behaviour: string }[];
  /** Its connections, as `{server, tools}`, for the transcript's lines. */
  connections: { server: string; tools: string[] }[];
}

/** A pending approval, as `<Chat>`'s `pendingApprovals` takes it. */
export interface AppChatApproval {
  /** The approval's id at ai-agents. */
  id: string;
  /** The tool waiting on it. */
  toolName: string;
  /** Its note, when it has one. */
  toolDescription?: string;
  /** The tool's arguments. */
  args: Record<string, unknown>;
  /** The agent waiting on it. */
  agentId: string;
  /** When it was asked. */
  requestedAt: string;
}

/** The most of an open file's text passed to an application. */
export const EDITOR_TEXT_LIMIT = 20_000;

/**
 * The default of `datalayer.agentChat.enabled`: talking to a deployed
 * application's agent is on (since 0.1.1; 0.1.0 held it off until it had
 * had one pass against an always-on deployment). Turned off, the
 * sidebar lists no deployment, asks ai-agents nothing and never mounts
 * `AppChat`; its runtimes are as before.
 */
export const APP_CHAT_ENABLED_DEFAULT = true;

/** The surface, as the sentences and the transcript's lines name it. */
export const SURFACE = "VS Code";

/** The tool an application's agent reads what its host passes with (D-10). */
export const HOST_CONTEXT_TOOL = "host_context";

/** How a value of the host is named (as agent-runtimes' `HOST_NAME`). */
const HOST_NAME = /^[a-z][a-z0-9_]{0,62}$/;

/** The four behaviours a rule may say. */
const BEHAVIOURS = ["do_it", "if_asked", "ask_first", "leave_to_me"];

/** The words the view says, in one place. */
export const APP_CHAT_WORDS = {
  pickerGroup: "Your applications",
  closedGroup: "Not available here",
  listFailed: "Your applications could not be listed",
  runtimesGroup: "Runtimes",
  reading: "Reading the application...",
  transcript: "What it did",
  noLines: "Nothing yet.",
  passesFile:
    "It reads the open file when it asks for it (host_context: page).",
} as const;

/**
 * Trims the trailing slashes of a base URL.
 *
 * @param url - A base URL.
 *
 * @returns The URL without trailing slashes.
 */
const base = (url: string): string => url.replace(/\/+$/, "");

/**
 * The person's deployments at ai-agents (`GET /agents/deployments`).
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 *
 * @returns The listing's URL.
 */
export function deploymentsUrl(aiAgentsUrl: string): string {
  return `${base(aiAgentsUrl)}/api/ai-agents/v1/agents/deployments`;
}

/**
 * One version of an agent's definition, as it was cut: what the deployment
 * running that version was made from.
 *
 * @param runtimesUrl - The Runtimes service's base URL.
 * @param handle - The deployment talked to: its agent and the version it runs.
 * @param handle.agentspecUid - The agent it deploys.
 * @param handle.version - The version it runs.
 *
 * @returns Where the Operator answers that version's definition.
 */
export function agentVersionUrl(
  runtimesUrl: string,
  handle: Pick<AppChatHandle, "agentspecUid" | "version">,
): string {
  return `${base(runtimesUrl)}/api/runtimes/v1/agents/${encodeURIComponent(handle.agentspecUid)}/versions/${handle.version}`;
}

/**
 * The chat's protocol on a deployment's always-on runtime: the agent's AG-UI
 * route, each thread one of its sessions under its ULID (`agentSessions`),
 * its ui channel and its files — and only those: the runtime serves the
 * deployment and answers its agent's own routes alone (`ownRoutesOnly`).
 * Nothing is signed here: the extension host signs what it lets through.
 *
 * @param handle - The deployment talked to.
 * @param agentUid - Its agent's ULID, as the runtime lists it (`GET /api/v1/runtime-agents`).
 *
 * @returns The protocol configuration `<Chat protocol>` takes as given.
 *
 * @throws When `agentUid` is not a ULID.
 */
export function deploymentProtocol(
  handle: Pick<AppChatHandle, "url" | "agentId">,
  agentUid: string,
): ProtocolConfig {
  return {
    ...sessionProtocol(handle.url, handle.agentId, agentUid),
    endpoint: agUiEndpoint(handle),
    ownRoutesOnly: true,
  };
}

/**
 * The session API's AG-UI route of a deployment's agent: each thread a session.
 *
 * @param handle - The deployment talked to.
 *
 * @returns The endpoint `<Chat protocol="ag-ui">` posts its runs to.
 */
export function agUiEndpoint(
  handle: Pick<AppChatHandle, "url" | "agentId">,
): string {
  return `${base(handle.url)}/api/v1/agents/agents/${encodeURIComponent(handle.agentId)}/ag-ui/`;
}

/**
 * The pending Tool Approvals of one agent, at ai-agents.
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 * @param agentId - The deployment's agent.
 *
 * @returns The listing's URL.
 */
export function pendingApprovalsUrl(
  aiAgentsUrl: string,
  agentId: string,
): string {
  return `${base(aiAgentsUrl)}/api/ai-agents/v1/tool-approvals?agent_id=${encodeURIComponent(agentId)}&status=pending`;
}

/**
 * Where an approval is decided: the one way the Tool Approvals page and a
 * Slack thread decide it (`decide_tool_approval`).
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 * @param approvalId - The approval decided, by its id at ai-agents.
 * @param approved - Approve, or decline.
 *
 * @returns The route's URL.
 */
export function decideApprovalUrl(
  aiAgentsUrl: string,
  approvalId: string,
  approved: boolean,
): string {
  return `${base(aiAgentsUrl)}/api/ai-agents/v1/tool-approvals/${encodeURIComponent(approvalId)}/${approved ? "approve" : "reject"}`;
}

/**
 * Where one approval is read again before it is decided from an editor
 * notification: ai-agents' Tool Approvals, by id.
 *
 * @param aiAgentsUrl - Where ai-agents answers.
 * @param approvalId - Which approval to read.
 *
 * @returns Its address at ai-agents' Tool Approvals.
 */
export function approvalUrl(aiAgentsUrl: string, approvalId: string): string {
  return `${base(aiAgentsUrl)}/api/ai-agents/v1/tool-approvals/${encodeURIComponent(approvalId)}`;
}

/**
 * Reads a record field as a string.
 *
 * @param value - Anything.
 *
 * @returns The string, or `""`.
 */
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/**
 * Reads a value as a record.
 *
 * @param value - Anything.
 *
 * @returns The record, or an empty one.
 */
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * A deployment as ai-agents answers it, offered in the picker: one live
 * (`state` exactly `live`), saying the version it runs, always on, on
 * a running runtime is talked to; any other says why not, in a sentence —
 * nothing is guessed, a version least of all (what the deployed version
 * lets its host pass is read from it).
 *
 * @param raw - One of the deployments `GET /agents/deployments` answers.
 *
 * @returns The choice, or `undefined` for what is not a deployment.
 */
export function deploymentChoiceOf(raw: unknown): AppChatChoice | undefined {
  const deployment = record(raw);
  const uid = text(deployment.uid);
  if (!uid) {
    return undefined;
  }
  const name = text(deployment.agentspec_name) || "This agent";
  const alwaysOnRecord = record(deployment.always_on_record);
  const closed = (why: string): AppChatChoice => ({
    kind: "closed",
    uid,
    name,
    why,
  });
  const state = text(deployment.state);
  if (state === "paused") {
    return closed(`${name} is paused.`);
  }
  if (state !== "live") {
    return closed(
      `${name} is not live${state ? ` (${state})` : ""}, so it is not offered here.`,
    );
  }
  const version = deployment.version;
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1
  ) {
    return closed(
      `${name} does not say which version it runs, so what it lets ${SURFACE} do is not known: it is not offered here.`,
    );
  }
  if (deployment.always_on !== true) {
    return closed(
      `${name} is not always on, so no runtime holds its agent: turn on Always on in its Ship tab to talk to it here.`,
    );
  }
  const url = text(alwaysOnRecord.url);
  const agentId = text(alwaysOnRecord.agent_id);
  if (alwaysOnRecord.state !== "running" || !url || !agentId) {
    const why = text(alwaysOnRecord.why);
    return closed(
      `${name} is always on, but its runtime is not running${why ? `: ${why}` : "."}`,
    );
  }
  return {
    kind: "talk",
    handle: {
      uid,
      agentspecUid: text(deployment.agent_uid),
      name,
      version,
      target: text(deployment.target) || "hosted",
      slug: text(deployment.slug),
      url: base(url),
      agentId,
    },
  };
}

/**
 * The picker's choices, from what ai-agents answers.
 *
 * @param body - The answer of `GET /agents/deployments`.
 *
 * @returns Every deployment, the ones talked to first.
 */
export function deploymentChoicesOf(body: unknown): AppChatChoice[] {
  const listed = record(body).deployments;
  const choices = (Array.isArray(listed) ? listed : [])
    .map(deploymentChoiceOf)
    .filter((choice): choice is AppChatChoice => choice !== undefined);
  return [
    ...choices.filter((choice) => choice.kind === "talk"),
    ...choices.filter((choice) => choice.kind === "closed"),
  ];
}

/**
 * What the picker says when none of the person's applications can be talked
 * to: none deployed, or each closed for its own reason — paused, not live,
 * not always on, its runtime not running — said beside it.
 *
 * @param choices - The picker's choices.
 *
 * @returns The sentence, or `""` when one can be talked to.
 */
export function noneTalkableSentence(
  choices: readonly AppChatChoice[],
): string {
  if (choices.some((choice) => choice.kind === "talk")) {
    return "";
  }
  return choices.length === 0
    ? "You have no deployed applications: ship one from the Studio's Ship tab to talk to it here."
    : "None of your applications can be talked to here now: each one says why — paused, not always on, or its runtime not running.";
}

/**
 * A key of the deployments talked to — each one's uid, version, runtime and
 * agent — so that a refresh answering the same ones changes nothing: the
 * view memoizes on it, and the conversation open survives.
 *
 * @param choices - The picker's choices.
 *
 * @returns One line per deployment talked to: uid, version, runtime, agent.
 */
export function talkableKeyOf(choices: readonly AppChatChoice[]): string {
  return choices
    .flatMap((choice) =>
      choice.kind === "talk"
        ? [
            [
              choice.handle.uid,
              choice.handle.version,
              choice.handle.url,
              choice.handle.agentId,
            ].join(" "),
          ]
        : [],
    )
    .join("\n");
}

/**
 * The deployment picked, as the newest listing has it: its runtime, agent
 * or version may have changed since it was picked; `null` when it can no
 * longer be talked to.
 *
 * @param choices - The newest listing.
 * @param pickedUid - The deployment picked.
 *
 * @returns Its newest handle, or `null`.
 */
export function pickedHandleOf(
  choices: readonly AppChatChoice[],
  pickedUid: string | null | undefined,
): AppChatHandle | null {
  if (!pickedUid) {
    return null;
  }
  for (const choice of choices) {
    if (choice.kind === "talk" && choice.handle.uid === pickedUid) {
      return choice.handle;
    }
  }
  return null;
}

/**
 * What the deployed version's spec says of its host, from that version's
 * definition.
 *
 * @param body - The answer of `GET /api/runtimes/v1/agents/<uid>/versions/<n>`.
 *
 * @returns Its host's terms.
 *
 * @throws When the definition holds no `agent/v1` spec.
 */
export function appHostOf(body: unknown): AppHost {
  const spec = record(record(record(body).definition).spec);
  if (spec.schema !== AGENT_SCHEMA) {
    throw new Error(
      `The deployed version holds no ${AGENT_SCHEMA} spec that can be read: open the agent in the Studio and deploy it again.`,
    );
  }
  return appHostOfSpec(spec);
}

/**
 * What an agent spec says of its host, from the spec itself — the deployed
 * version's (`appHostOf`) or a file of the workspace (a local session,
 * VS-06): the same terms, read by agent-runtimes' `parseAgentspec`.
 *
 * @param spec - The `agent/v1` spec.
 *
 * @returns Its host's terms.
 */
export function appHostOfSpec(spec: Record<string, unknown>): AppHost {
  const { app } = parseAgentspec(spec);
  const host = app.deployment.embedded?.host;
  return {
    name: app.name,
    context: (host?.context ?? []).filter((name) => HOST_NAME.test(name)),
    user: host?.user === "signed" ? "signed" : "claimed",
    functions: (host?.functions ?? [])
      .map((fn) => fn.name)
      .filter((name) => HOST_NAME.test(name)),
    rules: app.rules.map((rule) => ({
      appliesTo: rule.appliesTo,
      behaviour: rule.behaviour,
    })),
    connections: app.mcpServers
      .map((connection) => ({
        server: connection.server,
        tools: connection.only,
      }))
      .filter((connection) => connection.server),
  };
}

/**
 * Whether the deployed application takes only a signed user (D-21): then
 * Datalayer signs the person signed in for it (`fetchUserToken`), and the
 * token goes with each run as `forwardedProps.loop.user_token`.
 *
 * @param host - What its spec says of its host.
 *
 * @returns Whether a user token is fetched.
 */
export function takesSignedUser(host: Pick<AppHost, "user">): boolean {
  return host.user === "signed";
}

/**
 * Why a signed application is not opened: Datalayer did not sign the
 * person for it, with ai-agents' sentence.
 *
 * @param name - The application's name.
 * @param why - What ai-agents said.
 *
 * @returns The sentence said in the chat's place.
 */
export function userTokenRefusal(name: string, why: string): string {
  return `${name} takes only a signed user (deployment.embedded.host.user: signed), and Datalayer did not sign you for it: ${why}`;
}

/**
 * Where ai-agents signs the person signed in for a deployment that takes
 * only a signed user (`POST …/deployments/{uid}/user-token`, D-21).
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 * @param deploymentUid - The uid of the deployment talked to.
 *
 * @returns The route's URL.
 */
export function userTokenUrl(
  aiAgentsUrl: string,
  deploymentUid: string,
): string {
  return `${base(aiAgentsUrl)}/api/ai-agents/v1/agents/deployments/${encodeURIComponent(deploymentUid)}/user-token`;
}

/** A user token ai-agents signed, and when it ends (seconds since the epoch). */
export type SignedUser = { token: string; exp: number };

/**
 * The user token of ai-agents' answer.
 *
 * @param body - The answer of `POST …/user-token`.
 *
 * @returns The token and when it ends.
 *
 * @throws When the answer holds none.
 */
export function signedUserOf(body: unknown): SignedUser {
  const answered = record(body);
  const token = text(answered.user_token);
  const exp = Number(answered.exp);
  if (!token || !Number.isFinite(exp)) {
    throw new Error("ai-agents answered no user token.");
  }
  return { token, exp };
}

/**
 * Whether a user token still has a minute to live: the runtime reads it as
 * a session opens, and a new conversation after it ends asks for another.
 *
 * @param signed - The token, or none.
 * @param nowSeconds - Now, in seconds since the epoch.
 *
 * @returns Whether it is sent as it is.
 */
export function signedUserFresh(
  signed: SignedUser | null | undefined,
  nowSeconds: number,
): boolean {
  return Boolean(signed && signed.exp - 60 > nowSeconds);
}

/**
 * Asks ai-agents to sign the person signed in for a deployment (D-21),
 * with their own token: the same in the VS Code extension, Jupyter AI
 * Agents and Datalayer Desktop (agent-runtimes' `fetchUserToken`).
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 * @param deploymentUid - The uid of the deployment talked to.
 * @param token - The person's Datalayer token.
 * @param fetcher - What asks; `fetch` unless given.
 *
 * @returns The user token and when it ends.
 *
 * @throws With ai-agents' sentence when it refuses.
 */
export async function fetchUserToken(
  aiAgentsUrl: string,
  deploymentUid: string,
  token: string,
  fetcher: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<SignedUser> {
  const response = await fetcher(userTokenUrl(aiAgentsUrl, deploymentUid), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let detail = "";
    try {
      detail = text(record(await response.json()).detail);
    } catch {
      // The status says it.
    }
    throw new Error(
      detail || `ai-agents refused to sign you (${response.status}).`,
    );
  }
  return signedUserOf(await response.json());
}

/**
 * A run's body with the user token in it, as `forwardedProps.loop.user_token`
 * — what the runtime verifies as the session opens. A body that is not a
 * JSON object goes as it was.
 *
 * @param body - The run's body, as `<Chat>` sent it.
 * @param token - What ai-agents signed for the person.
 *
 * @returns The body to send.
 */
export function withUserToken(body: string, token: string): string {
  let run: unknown;
  try {
    run = JSON.parse(body);
  } catch {
    return body;
  }
  if (run === null || typeof run !== "object" || Array.isArray(run)) {
    return body;
  }
  const given = record((run as Record<string, unknown>).forwardedProps);
  return JSON.stringify({
    ...(run as Record<string, unknown>),
    forwardedProps: {
      ...given,
      loop: { ...record(given.loop), user_token: token },
    },
  });
}

/**
 * Whether a request is a run of the deployment's agent — a `POST` to its
 * session API's AG-UI route — which the user token goes with.
 *
 * @param url - Where the request goes.
 * @param method - Its method.
 * @param handle - The deployment talked to.
 *
 * @returns Whether the token goes in its body.
 */
export function isRunOf(
  url: string,
  method: string | undefined,
  handle: Pick<AppChatHandle, "url" | "agentId">,
): boolean {
  if ((method ?? "GET").toUpperCase() !== "POST") {
    return false;
  }
  try {
    const target = new URL(url);
    const endpoint = new URL(agUiEndpoint(handle));
    return (
      target.origin === endpoint.origin &&
      target.pathname.replace(/\/+$/, "/") === endpoint.pathname
    );
  } catch {
    return false;
  }
}

/**
 * A fetch that puts the user token in each run of the deployment's agent
 * (D-21) and leaves every other request as it was: the token asked for
 * when the run goes, so that a conversation begun after the last one ended
 * is sent a new one.
 *
 * @param fetcher - The fetch it wraps.
 * @param handle - The deployment talked to.
 * @param userToken - The user token now.
 *
 * @returns A fetch with the same signature.
 */
export function signedRunFetch(
  fetcher: typeof fetch,
  handle: Pick<AppChatHandle, "url" | "agentId">,
  userToken: () => Promise<string>,
): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    const method =
      init?.method ??
      (typeof input === "object" && "method" in input ? input.method : "GET");
    const body = init?.body;
    if (!isRunOf(url, method, handle) || typeof body !== "string") {
      return fetcher(input, init);
    }
    return fetcher(input, {
      ...init,
      body: withUserToken(body, await userToken()),
    });
  };
}

/**
 * Whether the editor's open file is passed, and why not (D-10): only when
 * the deployed version's spec names `page` among what its host passes.
 *
 * @param handle - The deployment talked to.
 * @param host - What its spec says of its host.
 *
 * @returns `""` when the open file is passed, else the sentence why not.
 */
export function editorContextRefusal(
  handle: Pick<AppChatHandle, "name">,
  host: AppHost,
): string {
  return host.context.includes("page")
    ? ""
    : `${handle.name} does not let its host pass the page (deployment.embedded.host.context), so your editor is not read.`;
}

/**
 * The behaviour of the rule that applies to a tool: the rule naming it,
 * else the rule of the class `read` (what `host_context` does).
 *
 * @param host - What its spec says.
 * @param tool - The name of the tool called.
 *
 * @returns The behaviour, or `undefined` when no rule applies.
 */
export function behaviourOf(host: AppHost, tool: string): string | undefined {
  const named = host.rules.find((rule) => rule.appliesTo.includes(tool));
  const read = host.rules.find((rule) => rule.appliesTo.includes("read"));
  const behaviour = (named ?? read)?.behaviour;
  return behaviour && BEHAVIOURS.includes(behaviour) ? behaviour : undefined;
}

/**
 * The editor's open file as an application is passed it.
 *
 * @param file - The document: its path, language and text.
 * @param file.path - Its path, relative to the workspace when it is in one.
 * @param file.language - The editor's language id.
 * @param file.text - Its whole text, cut here.
 * @param selection - What is selected, if anything.
 * @param limit - The most characters passed.
 *
 * @returns The value passed as the host's `page`.
 */
export function editorContextOf(
  file: { path: string; language: string; text: string },
  selection?: string,
  limit: number = EDITOR_TEXT_LIMIT,
): EditorContext {
  const truncated = file.text.length > limit;
  return {
    path: file.path,
    language: file.language,
    text: truncated ? file.text.slice(0, limit) : file.text,
    truncated,
    ...(selection && selection.trim()
      ? { selection: selection.slice(0, limit) }
      : {}),
  };
}

/** A frontend tool, as `<Chat frontendTools>` takes it. */
export interface AppChatFrontendTool {
  /** Its name. */
  name: string;
  /** What it is, for the model. */
  description: string;
  /** Its arguments, as a JSON Schema object. */
  parameters: Record<string, unknown>;
  /** Run in the view. */
  location: "frontend";
  /** What answers it. */
  handler: (args: Record<string, unknown>) => Promise<unknown>;
  /** What its card says of a call once it returned (the file it ran on). */
  summaryOf?: (
    args: Record<string, unknown>,
    result: unknown,
  ) => string | undefined;
}

/**
 * The `host_context` tool VS Code answers (D-10): `page` the open file,
 * `user` the person signed in (a claim, as a page's is), any other name
 * unsaid. Refused, in a sentence, when no rule lets it run or one leaves it
 * to the person.
 *
 * @param host - What the spec says of its host.
 * @param read - Reads the editor's open file now; `undefined` when none is open.
 * @param user - The person signed in.
 *
 * @returns The tool, or `undefined` when the spec names nothing passed.
 */
export function hostContextTool(
  host: AppHost,
  read: () => Promise<EditorContext | undefined>,
  user: { handle: string } | null,
): AppChatFrontendTool | undefined {
  if (host.context.length === 0) {
    return undefined;
  }
  return {
    name: HOST_CONTEXT_TOOL,
    description: `What VS Code, where you are talked to, says of the person and of the file open in their editor: ${host.context.join(", ")}. Read it before answering what depends on them.`,
    parameters: { type: "object", properties: {} },
    location: "frontend",
    handler: async () => {
      const behaviour = behaviourOf(host, HOST_CONTEXT_TOOL);
      if (!behaviour || behaviour === "leave_to_me") {
        return {
          error: `No rule of this application lets ${HOST_CONTEXT_TOOL} run: it is left to the person, and VS Code passed nothing.`,
        };
      }
      const values: Record<string, unknown> = {};
      const unsaid: string[] = [];
      for (const name of host.context) {
        if (name === "page") {
          const page = await read();
          if (page) {
            values.page = page;
          } else {
            unsaid.push(name);
          }
        } else if (name === "user" && user) {
          values.user = { handle: user.handle, signed: false };
        } else {
          unsaid.push(name);
        }
      }
      return { values, ...(unsaid.length > 0 ? { unsaid } : {}) };
    },
  };
}

/**
 * The transcript's line of a tool call (A-06): *Desk → Odoo: tool*, the
 * server of the connection the tool is of, *its runtime* for a tool of
 * none, *VS Code* for `host_context` and the editor's tools — as
 * ai-agents' Slack thread says it.
 *
 * @param appName - The application's name.
 * @param tool - The tool called.
 * @param host - What its spec says, for its connections.
 * @param editorTools - The tools VS Code runs on its editors
 *   (`chat/documentTools`): said as *VS Code*'s too.
 * @param editorName - The file an editor's tool runs on, once located:
 *   *Desk → VS Code: tool on analysis.ipynb*.
 *
 * @returns The line, as the transcript says it.
 */
export function toolLineOf(
  appName: string,
  tool: string,
  host: Pick<AppHost, "connections"> | undefined,
  editorTools: readonly string[] = [],
  editorName = "",
): string {
  if (tool === HOST_CONTEXT_TOOL || editorTools.includes(tool)) {
    return `${appName} → VS Code: ${tool}${editorName && editorTools.includes(tool) ? ` on ${editorName}` : ""}`;
  }
  const connection = (host?.connections ?? []).find(
    ({ server, tools }) =>
      tools.includes(tool) || tool.startsWith(`${server.replace(/-/g, "_")}_`),
  );
  return `${appName} → ${connection?.server || "its runtime"}: ${tool}`;
}

/**
 * The approvals one agent waits on, from ai-agents' listing.
 *
 * @param body - The answer of `GET /tool-approvals`.
 * @param agentId - The deployment's agent.
 *
 * @returns Its pending approvals, oldest first.
 */
export function pendingApprovalsOf(
  body: unknown,
  agentId: string,
): AppChatApproval[] {
  const listed = record(body).approvals;
  return (Array.isArray(listed) ? listed : [])
    .map(record)
    .filter(
      (approval) =>
        approval.status === "pending" &&
        text(approval.agent_id) === agentId &&
        text(approval.id),
    )
    .map((approval) => ({
      id: text(approval.id),
      toolName: text(approval.tool_name),
      ...(text(approval.note) ? { toolDescription: text(approval.note) } : {}),
      args: record(approval.tool_args),
      agentId,
      requestedAt: text(approval.created_at),
    }))
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
}

/**
 * The URL prefixes the extension host signs with the person's token for
 * the view: the always-on runtimes of the person's deployments, ai-agents'
 * Tool Approvals, and the Operator's agents (each deployed version's
 * definition). Nothing else is given the token.
 *
 * @param handles - The deployments talked to.
 * @param services - The ai-agents and Runtimes base URLs.
 *
 * @returns The prefixes, each ending with `/` (or `?` for a listing).
 */
export function signedPrefixesOf(
  handles: readonly Pick<AppChatHandle, "url">[],
  services: AppChatServices,
): string[] {
  return [
    ...handles.map((handle) => `${base(handle.url)}/`),
    `${base(services.aiAgentsUrl)}/api/ai-agents/v1/tool-approvals/`,
    `${base(services.aiAgentsUrl)}/api/ai-agents/v1/tool-approvals?`,
    `${base(services.runtimesUrl)}/api/runtimes/v1/agents/`,
  ];
}

/**
 * A request of the view to a local runtime (VSCODE VS-02): plain `http:`
 * or `ws:` to the loopback address of a runtime running on this machine —
 * the one case the bridge lets through without TLS, since the runtime is
 * this extension's own process. Anything else over `http:`/`ws:` is not.
 *
 * @param raw - Where the request goes.
 * @param runtimeUrls - The local runtimes running (`http://127.0.0.1:<port>`).
 *
 * @returns The URL when it is one of theirs; otherwise `undefined`.
 */
export function loopbackRuntimeUrl(
  raw: string,
  runtimeUrls: readonly string[],
): URL | undefined {
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return undefined;
  }
  if (
    (target.protocol !== "http:" && target.protocol !== "ws:") ||
    target.username ||
    target.password ||
    (target.hostname !== "127.0.0.1" && target.hostname !== "localhost")
  ) {
    return undefined;
  }
  const runs = runtimeUrls.some((runtime) => {
    try {
      const local = new URL(runtime);
      return (
        local.protocol === "http:" &&
        local.hostname === target.hostname &&
        local.port === target.port
      );
    } catch {
      return false;
    }
  });
  return runs ? target : undefined;
}

/**
 * Whether a request of the view is signed with the person's token: an
 * HTTPS URL under one of the prefixes, its origin the prefix's own.
 *
 * @param url - Where the request goes.
 * @param prefixes - What {@link signedPrefixesOf} gave.
 *
 * @returns Whether the token goes with it.
 */
export function signsRequest(
  url: string,
  prefixes: readonly string[],
): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (target.protocol !== "https:" || target.username || target.password) {
    return false;
  }
  const href = target.href;
  return prefixes.some((prefix) => {
    try {
      return (
        new URL(prefix).origin === target.origin &&
        href.startsWith(new URL(prefix).href)
      );
    } catch {
      return false;
    }
  });
}
