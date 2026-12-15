/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A session opened in the Datalayer Chat from the Sessions view (its row,
 * *Resume*): which of the picker's choices the chat selects for it — the
 * local runtime of its folder, the deployment of its agent, or the
 * runtime it runs on at Datalayer — and what the chat says of it. Pure: no
 * `vscode`, no React.
 *
 * @module chat/openSession
 */

import type { SessionRow } from "@datalayer/agent-runtimes/lib/portable/activity";
import { sessionsPathOf } from "@datalayer/agent-runtimes/lib/portable/sessions";
import type { ProtocolConfig } from "@datalayer/agent-runtimes/lib/types/protocol";

import type { AppChatChoice } from "./appChat";
import {
  type OpenSessionRequest,
  sessionTargetOf,
  STUDIO_ORIGIN,
} from "./sessionVerbs";

/** The picker's value for a runtime. */
export const RUNTIME_VALUE = "runtime:";

/** The picker's value for a deployed application. */
export const APP_VALUE = "app:";

/** A runtime the picker lists, as the chat knows it. */
export interface PickerRuntime {
  runtimeName: string;
  ingress: string;
  /** A Datalayer runtime's uid (its `DATALAYER_RUNTIME_ID`), when listed with one. */
  uid?: string;
  place?: "datalayer" | "local";
}

/** What the chat says of a session opened from the Sessions view. */
export const OPEN_SESSION_WORDS = {
  /**
   * The session's conversation is open in the chat.
   *
   * @param title - The session's title.
   * @param state - Its state word.
   *
   * @returns The sentence.
   */
  opened: (title: string, state: string): string =>
    `${title || "This session"} (${state}): its conversation is open here.`,
  /**
   * The local runtime of its folder is not listed.
   *
   * @param folderName - The session's folder.
   *
   * @returns The sentence.
   */
  noRuntime: (folderName: string): string =>
    `The local runtime of ${folderName} is not listed: start it from the Sessions view, then open the session again.`,
  /**
   * A team run's seat, read from its record.
   *
   * @param executionId - The team run.
   *
   * @returns The sentence.
   */
  teamSeat: (executionId: string): string =>
    `A seat of team run ${executionId}: its conversation is read here; to act on the run, open it on Datalayer.`,
  /**
   * A session on Datalayer whose row names no agent ULID, read from its record.
   *
   * @param uid - The session's uid.
   *
   * @returns The sentence.
   */
  noAgentUid: (uid: string): string =>
    `Session ${uid} names no agent ULID, so its runtime's session API is not reached: its conversation is read here.`,
  /**
   * A session on Datalayer on no runtime, read from its record.
   *
   * @param state - Its state word (`paused`, `ended`).
   *
   * @returns The sentence.
   */
  onNoRuntime: (state: string): string =>
    `${state ? state[0]!.toUpperCase() + state.slice(1) : "Paused"} on no runtime: resume it on Datalayer to go on here.`,
} as const;

/**
 * A team run's page on Datalayer, where its verbs are.
 *
 * @param executionId - The execution the run is, as ai-agents names it.
 *
 * @returns The page's address.
 */
export function teamRunUrl(executionId: string): string {
  return `${STUDIO_ORIGIN}/executions/${encodeURIComponent(executionId)}`;
}

/** A session read from its record, read-only: why, and where to act on it. */
export interface RecordRead {
  /** The sentence under the transcript, why it is read-only. */
  why: string;
  /** Where it is acted on, when there is a page for it. */
  link?: { label: string; url: string };
}

/**
 * The picker's choice for a session, and the sentence said. A local
 * session: the local runtime whose address is its place. A session on
 * Datalayer: a team run's seat is read from its record; else the talkable
 * deployment of its agent when the picker lists it, else the
 * person's runtime it runs on, else — on no runtime — read from its record.
 * Nothing, said why, when a runtime that is not the person's holds it — a
 * session is never pointed at another runtime.
 *
 * @param request - The session and its place.
 * @param runtimes - The runtimes the picker lists.
 * @param deployments - The deployments the picker lists.
 *
 * @returns The value to select (or null), the sentence, and the record to
 *   read when the session is read from it.
 *
 * @throws When the session's runtime is found by its target, then missing
 *   from the picker's runtimes.
 */
export function openSessionChoice(
  request: OpenSessionRequest,
  runtimes: readonly PickerRuntime[],
  deployments: readonly AppChatChoice[],
): { value: string | null; said: string; record?: RecordRead } {
  const said = OPEN_SESSION_WORDS.opened(request.title, request.state);
  if (request.place.kind === "datalayer" && request.teamRun) {
    const why = OPEN_SESSION_WORDS.teamSeat(request.teamRun);
    return {
      value: null,
      said: why,
      record: {
        why,
        link: { label: "Open the run", url: teamRunUrl(request.teamRun) },
      },
    };
  }
  if (request.place.kind === "local") {
    const wanted = request.place.url.replace(/\/+$/, "");
    const runtime = runtimes.find(
      (candidate) =>
        candidate.place === "local" &&
        candidate.ingress.replace(/\/+$/, "") === wanted,
    );
    return runtime
      ? { value: RUNTIME_VALUE + runtime.runtimeName, said }
      : {
          value: null,
          said: OPEN_SESSION_WORDS.noRuntime(request.place.folderName),
        };
  }
  const deployment = deployments.find(
    (choice) =>
      choice.kind === "talk" &&
      Boolean(request.agentspecUid) &&
      choice.handle.agentspecUid === request.agentspecUid,
  );
  if (deployment && deployment.kind === "talk") {
    return { value: APP_VALUE + deployment.handle.uid, said };
  }
  if (!request.runtimeUid) {
    const why = OPEN_SESSION_WORDS.onNoRuntime(request.state);
    return { value: null, said: why, record: { why } };
  }
  if (!request.agentUid) {
    const why = OPEN_SESSION_WORDS.noAgentUid(request.uid);
    return { value: null, said: why, record: { why } };
  }
  const datalayerRuntimes = runtimes.filter(
    (candidate) => candidate.place !== "local",
  );
  const target = sessionTargetOf(
    request.place,
    {
      uid: request.uid,
      state: request.state,
      runsOn: { kind: "runtime", uid: request.runtimeUid },
    } as Pick<SessionRow, "uid" | "runsOn" | "state">,
    datalayerRuntimes.map((candidate) => ({
      uid: candidate.uid ?? candidate.runtimeName,
      runtimeName: candidate.runtimeName,
      ingress: candidate.ingress,
    })),
  );
  if (typeof target === "string") {
    return { value: null, said: target };
  }
  const runtime = datalayerRuntimes.find(
    (candidate) =>
      candidate.runtimeName === request.runtimeUid ||
      candidate.uid === request.runtimeUid,
  );
  if (!runtime) {
    throw new Error(
      `Session ${request.uid}: runtime ${request.runtimeUid ?? ""} was found, then lost.`,
    );
  }
  return { value: RUNTIME_VALUE + runtime.runtimeName, said };
}

/**
 * The chat's protocol on a session's runtime: the AG-UI route of the
 * session's agent, each thread one of its sessions — as the Studio's chat
 * view speaks to a runtime — with its ui channel, its files and its sessions
 * under its ULID (`/api/v1/agents/<AGENT_ULID>/sessions`), so a session
 * opened by uid is the conversation, and its menu's entries act on it. A
 * local runtime is this machine's own: nothing is signed. A Datalayer
 * runtime is reached at its agent-runtimes address (`agentRuntimesUrlOf`),
 * the runtime's token carried for the run and the ui channel, as the
 * runtime pick signs.
 *
 * @param runtimeUrl - The runtime's address: a local runtime's
 *   (`http://127.0.0.1:<port>`), or a Datalayer runtime's agent-runtimes base.
 * @param agentId - The agent the session runs on, its name on the runtime.
 * @param agentUid - The agent's ULID, under which its sessions are addressed.
 * @param authToken - The runtime's token, for a Datalayer runtime.
 *
 * @returns The protocol configuration `<Chat protocol>` takes as given.
 *
 * @throws When `agentUid` is not a ULID.
 */
export function sessionProtocol(
  runtimeUrl: string,
  agentId: string,
  agentUid: string,
  authToken?: string,
): ProtocolConfig {
  const base = runtimeUrl.replace(/\/+$/, "");
  const agent = encodeURIComponent(agentId);
  return {
    type: "ag-ui",
    endpoint: `${base}/api/v1/agents/agents/${agent}/ag-ui/`,
    agentId,
    ...(authToken ? { authToken } : {}),
    configEndpoint: `${base}/api/v1/configure`,
    enableConfigQuery: true,
    uiSocket: `${base.replace(/^http/, "ws")}/api/v1/agents/ui`,
    uiFiles: `${base}/api/v1/agents/agents/${agent}/files`,
    agentSessions: `${base}${sessionsPathOf(agentUid)}`,
  };
}

/**
 * An agent opened in the Datalayer Chat from the Agents view (a click on
 * its runtime, on the sidebar or the Home page): the runtime the chat's
 * picker selects.
 */
export interface OpenAgentRequest {
  /** The runtime's uid. */
  uid: string;
  /** The runtime's name, as the picker keys it. */
  runtimeName: string;
  /** The name the person gave it, said when it is not listed. */
  givenName: string;
}

/** The command the chat's provider registers to open an agent; the Agents view's click runs it. */
export const OPEN_AGENT_COMMAND = "datalayer.internal.agentChat.openAgent";

/** What the chat says of an agent opened from the Agents view. */
export const OPEN_AGENT_WORDS = {
  /**
   * The agent is not in the chat's picker (still starting, or a deployed
   * agent's runtime, talked to as its deployment).
   *
   * @param name - The agent's name.
   *
   * @returns The sentence.
   */
  notListed: (name: string): string =>
    `${name || "This agent"} is not listed in the chat: it may still be starting (refresh), or it is a deployed agent, listed under its own name.`,
} as const;

/**
 * The picker's choice for an agent opened from the Agents view: the
 * Datalayer runtime of the same uid (or name), never a local one.
 *
 * @param request - The agent clicked.
 * @param runtimes - The runtimes the picker lists.
 *
 * @returns The value to select and nothing said, or null and why.
 */
export function openAgentChoice(
  request: OpenAgentRequest,
  runtimes: readonly PickerRuntime[],
): { value: string | null; said: string } {
  const runtime = runtimes.find(
    (candidate) =>
      candidate.place !== "local" &&
      ((Boolean(request.uid) && candidate.uid === request.uid) ||
        candidate.runtimeName === request.runtimeName),
  );
  return runtime
    ? { value: RUNTIME_VALUE + runtime.runtimeName, said: "" }
    : {
        value: null,
        said: OPEN_AGENT_WORDS.notListed(
          request.givenName || request.runtimeName,
        ),
      };
}

/**
 * Whether a message names an agent to open: what the host's command and the
 * chat's page accept, and nothing else.
 *
 * @param raw - The message's request, before it is read.
 *
 * @returns The request, or undefined when it is not one.
 */
export function openAgentRequestOf(raw: unknown): OpenAgentRequest | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }
  const { uid, runtimeName, givenName } = raw as Record<string, unknown>;
  if (typeof runtimeName !== "string" || runtimeName.length === 0) {
    return undefined;
  }
  return {
    uid: typeof uid === "string" ? uid : "",
    runtimeName,
    givenName: typeof givenName === "string" ? givenName : "",
  };
}

/**
 * A deployed agent opened in the Datalayer Chat from the Agent Studio
 * view (a live stage's row): the deployment the chat's picker selects.
 */
export interface OpenDeploymentRequest {
  /** The deployment's uid, as ai-agents lists it. */
  uid: string;
  /** The agent's name, said when the deployment cannot be talked to. */
  name: string;
}

/** The command that opens a deployment in the chat; a live stage's row runs it. */
export const OPEN_DEPLOYMENT_COMMAND = "datalayer.agentStudio.talkToStage";

/** What the chat says of a deployment opened from the Agent Studio view. */
export const OPEN_DEPLOYMENT_WORDS = {
  /**
   * The deployment is no longer listed (taken down since the view read it).
   *
   * @param name - The agent's name.
   *
   * @returns The sentence.
   */
  notListed: (name: string): string =>
    `${name || "This agent"} is not among your deployments any more: refresh Agent Studio.`,
  /** The chat lists no deployed agent while its setting is off. */
  off: "The Datalayer Chat does not list deployed agents while datalayer.agentChat.enabled is off.",
} as const;

/**
 * The picker's choice for a deployment opened from the Agent Studio view:
 * that deployment, by its uid, never the one picked before; when it cannot
 * be talked to, nothing is selected and why is said.
 *
 * @param request - The stage clicked.
 * @param deployments - The deployments the picker lists; null while the chat lists none (its setting is off).
 *
 * @returns The value to select and nothing said, or null and why.
 */
export function openDeploymentChoice(
  request: OpenDeploymentRequest,
  deployments: readonly AppChatChoice[] | null,
): { value: string | null; said: string } {
  if (deployments === null) {
    return { value: null, said: OPEN_DEPLOYMENT_WORDS.off };
  }
  for (const choice of deployments) {
    if (choice.kind === "talk" && choice.handle.uid === request.uid) {
      return { value: APP_VALUE + choice.handle.uid, said: "" };
    }
    if (choice.kind === "closed" && choice.uid === request.uid) {
      return { value: null, said: choice.why };
    }
  }
  return { value: null, said: OPEN_DEPLOYMENT_WORDS.notListed(request.name) };
}

/**
 * Whether a message names a deployment to open: what the host's command
 * and the chat's page accept, and nothing else.
 *
 * @param raw - The message's request, or a row of the Agent Studio view, before it is read.
 *
 * @returns The request, or undefined when it is not one.
 */
export function openDeploymentRequestOf(
  raw: unknown,
): OpenDeploymentRequest | undefined {
  if (raw === null || typeof raw !== "object") {
    return undefined;
  }
  const said = raw as Record<string, unknown>;
  // A row of the view carries the deployment on its target.
  const from =
    said.target !== null && typeof said.target === "object"
      ? (said.target as Record<string, unknown>)
      : said;
  const uid = "deployment" in from ? from.deployment : from.uid;
  if (typeof uid !== "string" || uid.length === 0) {
    return undefined;
  }
  return { uid, name: typeof from.name === "string" ? from.name : "" };
}
