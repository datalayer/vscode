/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Sessions view's rows (VS-04, VS-12): the person's sessions on
 * Datalayer (through ai-agents) and on this machine (each local runtime's
 * agents, `GET /api/v1/runtime-agents`, and each agent's sessions under its
 * ULID, `GET /api/v1/agents/<AGENT_ULID>/sessions`) in one tree grouped by
 * place then agent, each row as `agent sessions ls` prints it — title,
 * state with the turn phase, agent and harness, turns, lineage, *not held*
 * for a runtime that is gone — filtered by agent, state and title, the
 * archived hidden; and the person's team runs with their seats.
 *
 * How a list route's rows are read (`listedSessionsOf`, `applicationOf`) and
 * where they are asked (`datalayerSessionsUrl`, `localSessionsPath`) are
 * agent-runtimes' `portable/sessionList`.
 *
 * Pure: no `vscode`, no network. The tree provider
 * (`providers/sessionsTreeProvider.ts`) fetches and draws; the verbs are
 * `chat/sessionVerbs.ts`.
 *
 * @module chat/sessions
 */

import {
  sessionAgentSaid,
  sessionLineageSaid,
  type SessionRow,
  type SessionState,
  sessionStateSaid,
} from "@datalayer/agent-runtimes/lib/portable/activity";
import type {
  ListedSession,
  SessionApplication,
} from "@datalayer/agent-runtimes/lib/portable/sessionList";

import type { SessionAttention } from "./attention";

/** Where a session runs: Datalayer's record, or a local runtime of one workspace folder. */
export type SessionPlace =
  | { kind: "datalayer" }
  | { kind: "local"; folder: string; folderName: string; url: string };

/**
 * One key per place.
 *
 * @param place - Datalayer, or a folder's local runtime.
 *
 * @returns `datalayer`, or `local:<folder>`.
 */
export function placeKey(place: SessionPlace): string {
  return place.kind === "datalayer" ? "datalayer" : `local:${place.folder}`;
}

/**
 * The place as the tree labels it.
 *
 * @param place - Datalayer, or a folder's local runtime.
 *
 * @returns The words: *On Datalayer*, or *On this machine — <folder>*.
 */
export function placeLabel(place: SessionPlace): string {
  return place.kind === "datalayer"
    ? "On Datalayer"
    : `On this machine — ${place.folderName}`;
}

/**
 * Reads a value as a string.
 *
 * @param value - Anything.
 *
 * @returns The string, or `""` for anything else.
 */
function said(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** One agent a runtime lists: its name there and its ULID. */
export interface ListedAgent {
  id: string;
  agentUid: string;
}

/**
 * The agents a runtime lists (`GET /api/v1/runtime-agents`) that keep
 * sessions: those with a ULID, under which their sessions are addressed.
 * Agent-runtimes' `runtimeAgentsOf` reads the same answer in a module that
 * loads React, which the extension host does not.
 *
 * @param body - The route's answer.
 *
 * @returns The agents with a ULID, in the runtime's order.
 *
 * @throws Error when the answer lists no agents.
 */
export function listedAgentsOf(body: unknown): ListedAgent[] {
  const agents =
    body && typeof body === "object"
      ? (body as Record<string, unknown>).agents
      : undefined;
  if (!Array.isArray(agents)) {
    throw new Error("The runtime's answer for its agents names no agents.");
  }
  return agents.flatMap((raw) => {
    const entry =
      raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const id = said(entry.id) || said(entry.agent_id);
    const agentUid = said(entry.agent_uid).trim().toUpperCase();
    return id && agentUid ? [{ id, agentUid }] : [];
  });
}

/** Where a runtime lists its agents, each with its ULID. */
export const RUNTIME_AGENTS_PATH = "/api/v1/runtime-agents";

/** What the tree is narrowed to; empty strings narrow nothing. */
export interface SessionFilter {
  /** An application's key or name, matched case-insensitively. */
  app: string;
  /** One state, or any. */
  state: SessionState | "";
  /** A piece of the title, matched case-insensitively. */
  title: string;
}

/** Nothing narrowed. */
export const NO_FILTER: SessionFilter = { app: "", state: "", title: "" };

/**
 * The sessions the filter keeps: the archived never, then by application,
 * state and title.
 *
 * @param sessions - The sessions listed.
 * @param filter - What to keep.
 *
 * @returns The sessions kept, in order.
 */
export function filterSessions(
  sessions: readonly ListedSession[],
  filter: SessionFilter,
): ListedSession[] {
  const app = filter.app.trim().toLowerCase();
  const title = filter.title.trim().toLowerCase();
  return sessions.filter(({ row, application }) => {
    if (row.archived) {
      return false;
    }
    if (filter.state && row.state !== filter.state) {
      return false;
    }
    if (
      app &&
      !application.key.toLowerCase().includes(app) &&
      !application.name.toLowerCase().includes(app)
    ) {
      return false;
    }
    if (title && !row.title.toLowerCase().includes(title)) {
      return false;
    }
    return true;
  });
}

/**
 * The filter in words, for the view's description.
 *
 * @param filter - What narrows the tree.
 *
 * @returns The filter's words, *agent: x · state: open · title: y*, or empty when nothing is narrowed.
 */
export function filterSaid(filter: SessionFilter): string {
  return [
    filter.app.trim() ? `agent: ${filter.app.trim()}` : "",
    filter.state ? `state: ${filter.state}` : "",
    filter.title.trim() ? `title: ${filter.title.trim()}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/** One application's sessions under a place. */
export interface SessionGroup {
  application: SessionApplication;
  sessions: ListedSession[];
}

/**
 * The sessions grouped by application, in the order the applications first appear.
 *
 * @param sessions - The sessions kept.
 *
 * @returns The groups.
 */
export function groupByApplication(
  sessions: readonly ListedSession[],
): SessionGroup[] {
  const groups = new Map<string, SessionGroup>();
  for (const session of sessions) {
    const key = session.application.key || session.application.name;
    let group = groups.get(key);
    if (!group) {
      group = { application: session.application, sessions: [] };
      groups.set(key, group);
    }
    group.sessions.push(session);
  }
  return [...groups.values()];
}

/**
 * A row's label: its title, else its uid.
 *
 * @param row - The session as listed.
 *
 * @returns The words the tree shows on the row.
 */
export function rowLabel(row: SessionRow): string {
  return row.title || row.uid;
}

/**
 * A row's description, as `loop sessions list` prints it: the state with the
 * turn phase, the agent with its harness, the turns, the lineage, *not held*
 * for an open session whose runtime is gone.
 *
 * @param row - The session.
 *
 * @returns The parts joined with ` · `.
 */
export function rowDescription(row: SessionRow): string {
  const turns = `${row.turns} turn${row.turns === 1 ? "" : "s"}`;
  const lineage = sessionLineageSaid(row);
  return [
    sessionStateSaid(row),
    sessionAgentSaid(row),
    turns,
    lineage ? lineage.charAt(0).toLowerCase() + lineage.slice(1) : "",
    row.state === "open" && row.held === false ? "not held" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The codicon of a row's state: the turn phase as its icon when open.
 *
 * @param row - The session.
 *
 * @returns A codicon id.
 */
export function stateIconOf(row: Pick<SessionRow, "state" | "turn">): string {
  if (row.state === "ended") {
    return "circle-slash";
  }
  if (row.state === "paused") {
    return "debug-pause";
  }
  if (row.turn === "running") {
    return "sync~spin";
  }
  if (row.turn === "waiting") {
    return "question";
  }
  return "circle-filled";
}

/**
 * The context value the menus match: `session-<state>-<place kind>`.
 *
 * @param row - The session.
 * @param place - Its place.
 *
 * @returns E.g. `session-paused-local`.
 */
export function contextValueOf(
  row: Pick<SessionRow, "state">,
  place: SessionPlace,
): string {
  return `session-${row.state}-${place.kind}`;
}

/**
 * The one row a place that did not answer shows.
 *
 * @param place - Datalayer, or a folder's local runtime.
 * @param message - What went wrong, the server's words.
 *
 * @returns One sentence naming the place and what went wrong.
 */
export function placeProblemSentence(
  place: SessionPlace,
  message: string,
): string {
  return place.kind === "datalayer"
    ? `Datalayer did not answer for your sessions: ${message}`
    : `The local runtime of ${place.folderName} did not answer: ${message}`;
}

/** The sentence under a place with no session. */
export const NOTHING_LISTED = "No session yet.";

/** The sentence under *On Datalayer* while signed out. */
export const SIGNED_OUT_SENTENCE =
  "Sign in to Datalayer to see your sessions there.";

/** The sentence under *On this machine* while no local runtime runs. */
export const NO_LOCAL_RUNTIME_SENTENCE =
  "No local runtime is running: start a coding agent in a folder, or Datalayer Agent Studio: Start the Local Runtime.";

// ---------------------------------------------------------------------------
// Teams (VS-12)
// ---------------------------------------------------------------------------

/** A seat of a team run: its execution, its session when it has one. */
export interface TeamSeat {
  executionId: string;
  /** The seat's id, from `team:<team>/<seat>`. */
  seat: string;
  /** The execution's state word. */
  status: string;
  /** The seat's session on Datalayer, when the control plane bound one. */
  sessionUid: string;
  /** The execution's status message, when it has one. */
  statusMessage: string;
}

/** A team run: the root execution and its seats. */
export interface TeamRun {
  executionId: string;
  team: string;
  /** The run's state as a session's (MH-22). */
  state: SessionState;
  /** The execution's own state word. */
  status: string;
  goal: string;
  createdAt: string;
  updatedAt: string;
  /** The supervisor's last line, when the execution carries one. */
  steering: string;
  seats: TeamSeat[];
}

/** A seat's agent id names its team: `team:<team>/<seat>`. */
export const TEAM_PREFIX = "team:";

const OPEN_WORDS = new Set([
  "created",
  "assigned",
  "running",
  "waiting",
  "retrying",
]);
const ENDED_WORDS = new Set(["completed", "failed", "cancelled", "terminated"]);

/**
 * A team run's state as a session's (MH-22): `created|assigned|running|waiting|retrying`
 * → `open`, `paused` → `paused`, `completed|failed|cancelled|terminated` → `ended`.
 *
 * @param status - The execution's state word.
 *
 * @returns The session state.
 *
 * @throws Error for any other word.
 */
export function teamStateOf(status: string): SessionState {
  if (OPEN_WORDS.has(status)) {
    return "open";
  }
  if (status === "paused") {
    return "paused";
  }
  if (ENDED_WORDS.has(status)) {
    return "ended";
  }
  throw new Error(
    `There is no execution state ${JSON.stringify(status)}: one of ${[...OPEN_WORDS, "paused", ...ENDED_WORDS].join(", ")}.`,
  );
}

/**
 * The team of an execution, from its seat's agent id; empty for none.
 *
 * @param agentId - The execution's agent id.
 *
 * @returns The team's id.
 */
export function teamOf(agentId: string): string {
  return agentId.startsWith(TEAM_PREFIX)
    ? (agentId.slice(TEAM_PREFIX.length).split("/")[0] ?? "")
    : "";
}

/**
 * The seat of an execution, from its agent id; the id itself when it names no seat.
 *
 * @param agentId - The execution's agent id (`team:<team>:<seat>`).
 *
 * @returns The seat's name, or the id itself.
 */
export function seatOf(agentId: string): string {
  if (!agentId.startsWith(TEAM_PREFIX)) {
    return agentId;
  }
  const after = agentId.slice(TEAM_PREFIX.length);
  const slash = after.indexOf("/");
  return slash >= 0 ? after.slice(slash + 1) : after;
}

/**
 * The person's team runs from the control plane's executions
 * (`GET /api/ai-agents/v1/orchestration/executions`): each root execution of
 * a team, newest first, with its seats (the executions below it, by parent),
 * each seat's session uid when the binding carries one.
 *
 * @param executions - The executions answered.
 *
 * @returns One run per root execution, newest first, with its seats.
 *
 * @throws Error for an execution without an id, or a state word that is none.
 */
export function teamRunsOf(executions: readonly unknown[]): TeamRun[] {
  const records = executions.map((raw) => {
    const record = raw as Record<string, unknown>;
    const agent =
      record.agent && typeof record.agent === "object"
        ? (record.agent as Record<string, unknown>)
        : {};
    const objective =
      record.objective && typeof record.objective === "object"
        ? (record.objective as Record<string, unknown>)
        : {};
    const executionId = said(record.executionId);
    if (!executionId) {
      throw new Error(
        "An execution of the control plane names no executionId.",
      );
    }
    return {
      executionId,
      parentExecutionId: said(record.parentExecutionId),
      rootExecutionId: said(record.rootExecutionId),
      depth: typeof record.depth === "number" ? record.depth : 0,
      status: said(record.status),
      statusMessage: said(record.statusMessage),
      agentId: said(agent.agentId),
      sessionId: said(agent.sessionId),
      goal: said(objective.goal),
      createdAt: said(record.createdAt),
      updatedAt: said(record.updatedAt),
    };
  });
  const roots = records.filter(
    (record) => record.depth === 0 && teamOf(record.agentId) !== "",
  );
  roots.sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
  return roots.map((root) => ({
    executionId: root.executionId,
    team: teamOf(root.agentId),
    state: teamStateOf(root.status),
    status: root.status,
    goal: root.goal,
    createdAt: root.createdAt,
    updatedAt: root.updatedAt,
    steering: root.statusMessage,
    seats: records
      .filter(
        (record) =>
          record.parentExecutionId === root.executionId ||
          (record.rootExecutionId === root.executionId &&
            record.executionId !== root.executionId &&
            record.depth === 1),
      )
      .filter(
        (record, index, all) =>
          all.findIndex((other) => other.executionId === record.executionId) ===
          index,
      )
      .map((record) => ({
        executionId: record.executionId,
        seat: seatOf(record.agentId),
        status: record.status,
        sessionUid: record.sessionId,
        statusMessage: record.statusMessage,
      })),
  }));
}

/**
 * Where the control plane lists the person's executions.
 *
 * @param aiAgentsUrl - Where ai-agents answers (its base address).
 *
 * @returns The route's address.
 */
export function executionsUrl(aiAgentsUrl: string): string {
  return `${aiAgentsUrl.replace(/\/$/, "")}/api/ai-agents/v1/orchestration/executions`;
}

/**
 * A team run's label: its team and its goal's first line.
 *
 * @param run - The team run as listed.
 *
 * @returns The label, *<team> — <goal>*, else the team, else the execution id.
 */
export function teamRunLabel(run: TeamRun): string {
  const goal = run.goal.split("\n")[0]?.trim() ?? "";
  return goal ? `${run.team} — ${goal}` : run.team || run.executionId;
}

/**
 * A team run's description: its state, its seats, its supervisor's last line.
 *
 * @param run - The team run as listed.
 *
 * @returns The parts joined with ` · `.
 */
export function teamRunDescription(run: TeamRun): string {
  const state = sessionStateSaid({ state: run.state, turn: "" });
  const seats = `${run.seats.length} seat${run.seats.length === 1 ? "" : "s"}`;
  return [
    run.status === run.state ? state : `${state} (${run.status})`,
    seats,
    run.steering,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * A seat's description: its state and whether its session can be opened.
 *
 * @param seat - The seat as listed under its run.
 *
 * @returns The parts joined with ` · `.
 */
export function teamSeatDescription(seat: TeamSeat): string {
  return [
    seat.status,
    seat.sessionUid ? `session ${seat.sessionUid}` : "no session yet",
    seat.statusMessage,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** The sentence under *Teams* when the person has no run. */
export const NO_TEAM_RUN = "No team run yet.";

/**
 * The sentence under *Teams* when the control plane did not answer.
 *
 * @param message - What went wrong, the server's words.
 *
 * @returns One sentence naming what went wrong.
 */
export function teamsProblemSentence(message: string): string {
  return `Datalayer did not answer for your team runs: ${message}`;
}

/**
 * The sessions of a place as the status bar watches them (VS-10): one row
 * per session listed, by its uid, none in front — the chat says which is.
 *
 * @param listed - The place's sessions as read.
 *
 * @returns The rows for `datalayer.internal.sessions.attention`.
 */
export function attentionRowsOf(
  listed: readonly ListedSession[],
): SessionAttention[] {
  return listed.map(({ row }) => ({
    key: row.uid,
    title: row.title || row.uid,
    agent: row.agent,
    state: row.state,
    turn: row.turn,
    held: row.held,
    inFront: false,
  }));
}
