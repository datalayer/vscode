/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The verbs of a session from the Sessions view, their pure parts:
 * which runtime answers for a session on Datalayer, the quick pick's
 * choices for a swap, the export's file name, the refusal shown as the
 * runtime said it, what a fork and an import answered, and where the
 * extension's own two entries go (*Reveal in Explorer*, *Open in the
 * Studio*).
 *
 * A session is one of an agent's, addressed `<AGENT_ULID>:<SESSION_ULID>`:
 * its verbs go to the agent's session API on the runtime that answers for it
 * (`/api/v1/agents/<AGENT_ULID>/sessions`).
 *
 * Pure: no `vscode`, no network. `commands/sessions.ts` calls the runtime
 * through `agentSessionsClient` and draws the dialogs.
 *
 * @module chat/sessionVerbs
 */

import type { SessionRow } from "@datalayer/agent-runtimes/lib/portable/activity";
import {
  agentRuntimesUrlOf,
  type AgentSessionInfo,
  RuntimeRefusal,
} from "@datalayer/agent-runtimes/lib/portable/sessions";

import type { SessionPlace } from "./sessions";

/** The suffix of a session's export file (`<AGENT_ULID>-<SESSION_ULID>.conversation.json`). */
export const SESSION_FILE_SUFFIX = ".conversation.json";

/**
 * The file an export is saved as: its address, as the chat's *Export* names
 * it, the colon a dash (no file name on Windows holds one).
 *
 * @param session - The session's uid, and its address when its row names one.
 * @param session.uid - Its ULID, which names the file when no address does.
 * @param session.address - Its address, `<AGENT_ULID>:<SESSION_ULID>`, or `""`.
 *
 * @returns `<AGENT_ULID>-<SESSION_ULID>.conversation.json`, else `<uid>.conversation.json`.
 */
export function exportFileName(session: {
  uid: string;
  address: string;
}): string {
  return `${(session.address || session.uid).replace(/:/g, "-")}${SESSION_FILE_SUFFIX}`;
}

/** Where a session's verbs are sent: a runtime's address, and the token lent to it. */
export interface SessionTarget {
  baseUrl: string;
  /** Whether the person's token goes with the requests: never to loopback. */
  signed: boolean;
}

/** A runtime of the person's, as the runtimes service lists it. */
export interface KnownRuntime {
  uid: string;
  runtimeName: string;
  ingress: string;
}

/**
 * The runtime that answers for a session: a local place's own address; on
 * Datalayer, the runtime the session runs on, found among the person's by
 * its uid (the runtime's `DATALAYER_RUNTIME_ID`) or its name.
 *
 * @param place - Where the session runs: this machine, or Datalayer.
 * @param row - The session as listed, with where it runs on Datalayer.
 * @param runtimes - The person's runtimes, for a session on Datalayer.
 *
 * @returns The target, or the sentence when no runtime of the person's holds the session.
 */
export function sessionTargetOf(
  place: SessionPlace,
  row: Pick<SessionRow, "uid" | "runsOn" | "state">,
  runtimes: readonly KnownRuntime[],
): SessionTarget | string {
  if (place.kind === "local") {
    return { baseUrl: place.url.replace(/\/$/, ""), signed: false };
  }
  const runsOn = row.runsOn;
  if (!runsOn) {
    return (
      `Session ${row.uid} is on no runtime now (${row.state}): its verbs go through a runtime of its agent — ` +
      "resume it from the agent's Plays in the Studio, or import its export on a runtime here."
    );
  }
  if (runsOn.kind === "team_run") {
    return `Session ${row.uid} is a seat of team run ${runsOn.executionId}: open it to read its conversation; to resume, swap, fork or export the run, open it on Datalayer (${STUDIO_ORIGIN}/executions/${encodeURIComponent(runsOn.executionId)}).`;
  }
  if (runsOn.kind === "agentcore") {
    return `Session ${row.uid} runs on AWS AgentCore (${runsOn.arn}), in its organization's account, where no runtime of yours answers for it: act on it from Datalayer.`;
  }
  const runtime = runtimes.find(
    (candidate) =>
      candidate.uid === runsOn.uid || candidate.runtimeName === runsOn.uid,
  );
  if (!runtime) {
    return `Session ${row.uid} runs on runtime ${runsOn.uid}, which is not one of yours now: resume it from the agent's Plays in the Studio, or import its export here.`;
  }
  return { baseUrl: agentRuntimesUrlOf(runtime.ingress), signed: true };
}

/** Where a runtime lists the agentspecs a session may be swapped to. */
export const LIBRARY_PATH = "/api/v1/runtime-agents/library";

/** One choice of the swap's quick pick. */
export interface AgentChoice {
  /** The agentspec's id, what `POST …/sessions/{session_uid}/agent` takes. */
  agent: string;
  label: string;
  description: string;
}

/**
 * The swap's choices from the runtime's library (`GET /api/v1/runtime-agents/library`): every
 * agentspec but the one bound, a harness agent said with its harness.
 *
 * @param library - The library's answer.
 * @param current - The agent bound now.
 *
 * @returns The choices, in the library's order.
 */
export function swapChoicesOf(
  library: unknown,
  current: string,
): AgentChoice[] {
  if (!Array.isArray(library)) {
    return [];
  }
  const choices: AgentChoice[] = [];
  for (const raw of library) {
    const spec = raw as Record<string, unknown>;
    const id = typeof spec.id === "string" ? spec.id : "";
    if (!id || id === current) {
      continue;
    }
    const harness = typeof spec.harness === "string" ? spec.harness : "";
    const name = typeof spec.name === "string" && spec.name ? spec.name : id;
    choices.push({
      agent: id,
      label: name,
      description: harness ? `${id} · harness ${harness}` : id,
    });
  }
  return choices;
}

/**
 * What the person is told before a swap is sent: the runtime words the
 * sentence the new agent reads; this says what is about to happen.
 *
 * @param row - The session's uid, agent and turns so far.
 * @param target - The agent it goes on with.
 *
 * @returns What the person reads before the swap is sent.
 */
export function swapSentence(
  row: Pick<SessionRow, "uid" | "agent" | "turns">,
  target: string,
): string {
  return (
    `Session ${row.uid} was with ${row.agent} for ${row.turns} turn${row.turns === 1 ? "" : "s"}; from here it goes on with ${target}. ` +
    "What was said carries; the new agent is told so in the conversation, and the sentence it reads is shown once the runtime answers."
  );
}

/**
 * A refusal as the notification shows it: the runtime's own sentence,
 * never reworded, never retried or defaulted.
 *
 * @param error - What the client threw.
 *
 * @returns The sentence.
 */
export function refusalShown(error: unknown): string {
  if (error instanceof RuntimeRefusal) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * What a swap answered, in a sentence: the new agent and what it was told.
 *
 * @param answer - The route's answer.
 *
 * @returns The sentence.
 */
export function swappedSaid(answer: Record<string, unknown>): string {
  const agent = typeof answer.agent === "string" ? answer.agent : "";
  const said = typeof answer.said === "string" ? answer.said : "";
  return said ? `Swapped to ${agent}. ${said}` : `Swapped to ${agent}.`;
}

/**
 * What a fork answered, in a sentence.
 *
 * @param forked - The new session, as the runtime describes it.
 *
 * @returns The sentence.
 */
export function forkedSaid(forked: AgentSessionInfo): string {
  return `Forked as ${forked.address}, open: the source goes on as it was.`;
}

/**
 * What an import answered, in a sentence.
 *
 * @param imported - The new session, as the runtime describes it.
 *
 * @returns The sentence.
 */
export function importedSaid(imported: AgentSessionInfo): string {
  return `Imported as ${imported.address} (${imported.state}, ${imported.turns} turn${imported.turns === 1 ? "" : "s"}).`;
}

/** The web application, where the Studio's pages are. */
export const STUDIO_ORIGIN = "https://datalayer.ai";

/**
 * An agent's Plays in the Studio, where what its sessions did is listed.
 *
 * @param agentspecUid - The agentspec's uid at Datalayer.
 *
 * @returns The page's address, narrowed to that agent.
 */
export function studioPlaysUrl(agentspecUid: string): string {
  return `${STUDIO_ORIGIN}/agents/plays?app=${encodeURIComponent(agentspecUid)}`;
}

/**
 * The folder a local session is kept in: its agent's, one folder per agent
 * ULID under the machine's sessions folder
 * (`~/.datalayer/agent-runtimes/sessions/<AGENT_ULID>`), where the agent's
 * conversations are kept together.
 *
 * @param home - The person's home directory.
 * @param agentUid - The session's agent's ULID, which names the folder.
 * @param sessionsPath - `AGENT_RUNTIMES_SESSIONS_PATH`, when set.
 *
 * @returns The absolute path of the agent's folder.
 */
export function localSessionFolder(
  home: string,
  agentUid: string,
  sessionsPath?: string,
): string {
  const root = sessionsPath?.trim()
    ? sessionsPath.trim().replace(/[\\/]+$/, "")
    : `${home.replace(/[\\/]+$/, "")}/.datalayer/agent-runtimes/sessions`;
  return `${root}/${agentUid}`;
}

/** The message the tree sends the chat to open a session (B's `open-session`). */
export interface OpenSessionRequest {
  place: SessionPlace;
  uid: string;
  /** Its address, `<AGENT_ULID>:<SESSION_ULID>`, when its row names its agent. */
  address?: string;
  /** Its agent's ULID, under which its sessions are addressed; `""` when the row names none. */
  agentUid: string;
  agent: string;
  title: string;
  state: SessionRow["state"];
  /** The agentspec's uid at Datalayer, when the session's agent has one. */
  agentspecUid: string;
  /**
   * On Datalayer, the runtime the session runs on (its `runsOn.uid` when
   * `runsOn.kind` is `runtime`); absent when it is on none (paused, ended)
   * or is a team run's seat.
   */
  runtimeUid?: string;
  /** On Datalayer, the team run whose seat the session is, when it is one. */
  teamRun?: string;
}

/**
 * The request that opens a listed session in the chat: its place, its
 * address and agent, and where it runs on Datalayer (its runtime, or the
 * team run whose seat it is). The Sessions view's rows and the Home page's
 * rows open a session through it.
 *
 * @param place - Where the session is.
 * @param row - The session as listed.
 *
 * @returns What the chat is asked to open.
 */
export function openSessionRequestOf(
  place: SessionPlace,
  row: SessionRow,
): OpenSessionRequest {
  return {
    place,
    uid: row.uid,
    ...(row.address ? { address: row.address } : {}),
    agentUid: row.agentUid,
    agent: row.agent,
    title: row.title,
    state: row.state,
    agentspecUid: row.agentspecUid,
    ...(row.runsOn?.kind === "runtime" ? { runtimeUid: row.runsOn.uid } : {}),
    ...(row.runsOn?.kind === "team_run"
      ? { teamRun: row.runsOn.executionId }
      : {}),
  };
}

/** The command the chat's provider registers to open a session; the tree calls it. */
export const OPEN_SESSION_COMMAND = "datalayer.internal.agentChat.openSession";

/** The sentence when the chat cannot open a session in this build. */
export const CHAT_CANNOT_OPEN_SENTENCE =
  "The Datalayer Chat cannot open a session in this build of the extension yet: the session is listed, and its verbs work from here.";
