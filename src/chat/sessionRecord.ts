/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A session's conversation read, read-only, for a session the chat cannot
 * talk to: a team run's seat, or a session on Datalayer on no runtime of the
 * person's picker (paused, ended). A session is one conversation with one
 * agent, addressed `<AGENT_ULID>:<SESSION_ULID>`; its conversation is
 * Pydantic AI's message export, read from the runtime that holds it while it
 * is open there (`GET {runtime}/api/v1/agents/{agent_uid}/sessions/{session_uid}/conversation`),
 * else from what ai-agents keeps of a paused or ended one
 * (`GET /api/ai-agents/v1/agents/sessions/{address}/conversation`). Where it
 * is comes from the Operator's session, through Runtimes
 * (`GET /api/runtimes/v1/sessions/{uid}`: its address, state and runtime);
 * an ended session is no longer the Operator's and is read by the address
 * the Sessions view gave. The export becomes the lines of a transcript: what
 * the person asked, what the agent answered, each tool call in one short
 * line; and, while the runtime says the turn waits, the question asked. No
 * `vscode`, no React: the network is the `fetch` given.
 *
 * @module chat/sessionRecord
 */

import {
  agentSessionsClient,
  type ConversationExport,
  endedSessionsClient,
  parseAddress,
} from "@datalayer/agent-runtimes/lib/portable/sessions";
import { messagesOfExport } from "@datalayer/agent-runtimes/lib/portable/thread";

/** Who a line of the transcript is from. */
export type TranscriptWho = "person" | "agent" | "tool";

/** One line of a session's read-only transcript. */
export interface TranscriptLine {
  who: TranscriptWho;
  text: string;
}

/** Where the conversation was read from: its runtime, or what ai-agents keeps. */
export type ConversationKind = "live" | "paused" | "ended";

/** A session's conversation, as the chat draws it read-only. */
export interface SessionConversation {
  /** Read from the runtime that holds it (`live`), or kept by ai-agents. */
  kind: ConversationKind;
  lines: TranscriptLine[];
  /** The question the agent asked and waits on, in words; `null` when none waits. */
  question: string | null;
}

/** What the view is answered: the transcript and the question waited on. */
export type TranscriptRead = Pick<SessionConversation, "lines" | "question">;

/** Asks the extension host for a session's conversation, by its ULID and its address (`""` when not known). */
export type ReadSessionConversation = (
  uid: string,
  address: string,
) => Promise<TranscriptRead>;

/** The Operator's session, as Runtimes answers it: what says where it is. */
export interface OperatorSession {
  address: string;
  agentUid: string;
  sessionUid: string;
  /** `open` or `paused`: an ended session is no longer the Operator's. */
  state: string;
  /** The Datalayer runtime it runs on now; `""` on none. */
  runtimeUid: string;
  title: string;
}

/** A runtime the chat's picker lists, with what reaching its agents takes. */
export interface ConversationRuntime {
  /** A Datalayer runtime's uid, as a session's placement names it. */
  uid?: string;
  /** Its agent-runtimes address (`…/agent-runtimes/<runtime>`). */
  ingress: string;
  /** Its token. */
  token: string;
  place?: "datalayer" | "local";
}

/** The longest a tool call's line is drawn. */
const TOOL_LINE_LIMIT = 120;

/**
 * Where the Operator's session is read, through Runtimes.
 *
 * @param runtimesUrl - Where Runtimes answers (its base address).
 * @param uid - The session's ULID.
 *
 * @returns `<runtimesUrl>/api/runtimes/v1/sessions/<uid>`.
 */
export function operatorSessionUrl(runtimesUrl: string, uid: string): string {
  return `${runtimesUrl.replace(/\/+$/, "")}/api/runtimes/v1/sessions/${encodeURIComponent(uid)}`;
}

/**
 * A field read as text.
 *
 * @param value - The field, of any shape.
 *
 * @returns The field when it is a string, else the empty string.
 */
function stringOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * The Operator's session from Runtimes' answer (`{success, session}`).
 *
 * @param body - The answer.
 *
 * @returns The session's address, state and runtime.
 *
 * @throws When the answer names no session, or the session no address.
 */
export function operatorSessionOf(body: unknown): OperatorSession {
  const session =
    body && typeof body === "object"
      ? (body as { session?: unknown }).session
      : undefined;
  if (!session || typeof session !== "object") {
    throw new Error("Runtimes answered no session.");
  }
  const raw = session as Record<string, unknown>;
  const placement =
    raw.placement && typeof raw.placement === "object"
      ? (raw.placement as Record<string, unknown>)
      : {};
  const { agentUid, sessionUid } = parseAddress(
    stringOf(raw.address) ||
      `${stringOf(raw.agent_uid)}:${stringOf(raw.session_uid)}`,
  );
  return {
    address: `${agentUid}:${sessionUid}`,
    agentUid,
    sessionUid,
    state: stringOf(raw.state),
    runtimeUid: stringOf(raw.runtime_uid) || stringOf(placement.runtimeUid),
    title: stringOf(raw.title),
  };
}

/**
 * Text drawn on one line: its whitespace collapsed, cut with an ellipsis
 * past the limit.
 *
 * @param text - The text, on as many lines as it comes.
 * @param limit - The most characters drawn, the ellipsis included.
 *
 * @returns The text, flat and at most `limit` characters.
 */
function oneLine(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

/**
 * A tool call in one line: its name and what it acted on (a path, a URL, a
 * command) when its arguments say it.
 *
 * @param part - A `tool-call` part of the export.
 *
 * @returns The tool's name and what it acted on, at most 120 characters.
 */
function toolLineOf(part: Record<string, unknown>): string {
  let args: Record<string, unknown> = {};
  if (part.args && typeof part.args === "object") {
    args = part.args as Record<string, unknown>;
  } else if (typeof part.args === "string" && part.args.trim()) {
    try {
      const parsed: unknown = JSON.parse(part.args);
      if (parsed && typeof parsed === "object") {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      // Arguments that are not JSON name nothing it acted on.
    }
  }
  const name = stringOf(part.tool_name) || "tool";
  const target =
    stringOf(args.path) ||
    stringOf(args.file_path) ||
    stringOf(args.target) ||
    stringOf(args.url) ||
    stringOf(args.command) ||
    stringOf(args.file);
  return oneLine(target ? `${name} ${target}` : name, TOOL_LINE_LIMIT);
}

/**
 * The read-only transcript of a conversation export: the person's words
 * and the agent's answers as agent-runtimes draws them for every client
 * (`messagesOfExport`), each tool call in one line, in the export's order.
 * Tool returns and the system prompt are not drawn.
 *
 * @param messages - The export's messages, Pydantic AI's.
 *
 * @returns The lines.
 *
 * @throws When the export's messages are not a list.
 */
export function transcriptOfExport(messages: unknown): TranscriptLine[] {
  if (!Array.isArray(messages)) {
    throw new Error("The session's conversation came with no messages.");
  }
  const lines: TranscriptLine[] = [];
  for (const message of messages) {
    if (!message || typeof message !== "object") {
      continue;
    }
    const { parts, ...rest } = message as Record<string, unknown>;
    if (!Array.isArray(parts)) {
      continue;
    }
    for (const part of parts) {
      if (!part || typeof part !== "object") {
        continue;
      }
      if ((part as { part_kind?: unknown }).part_kind === "tool-call") {
        lines.push({
          who: "tool",
          text: toolLineOf(part as Record<string, unknown>),
        });
        continue;
      }
      for (const drawn of messagesOfExport([{ ...rest, parts: [part] }])) {
        const text = (
          typeof drawn.content === "string"
            ? drawn.content
            : drawn.content
                .map((piece) => (piece.type === "text" ? piece.text : ""))
                .join("")
        ).trim();
        if (text) {
          lines.push({ who: drawn.role === "user" ? "person" : "agent", text });
        }
      }
    }
  }
  return lines;
}

/**
 * The question a session waits on: when its runtime says the turn waits
 * (`turn: waiting`), the question is the conversation's last message, the
 * agent's, which says it in words. A paused or ended session waits on none:
 * a pause cancels the question asked.
 *
 * @param lines - The transcript.
 * @param turn - The runtime's turn phase (`idle`, `running`, `waiting`, or `""`).
 *
 * @returns The question's words, or null.
 */
export function pendingQuestionOf(
  lines: readonly TranscriptLine[],
  turn: string,
): string | null {
  if (turn !== "waiting") {
    return null;
  }
  for (let at = lines.length - 1; at >= 0; at -= 1) {
    const line = lines[at]!;
    if (line.who === "tool") {
      continue;
    }
    return line.who === "agent" ? line.text : null;
  }
  return null;
}

/** What reading a session's conversation takes. */
export interface ReadSessionConversationOptions {
  /** The session's ULID, as the Sessions view lists it. */
  uid: string;
  /** Its address, when the Sessions view's row gave it. */
  address?: string;
  /** Where Runtimes answers. */
  runtimesUrl: string;
  /** Where ai-agents answers. */
  aiAgentsUrl: string;
  /** The person's Datalayer token. */
  token: string;
  /** The runtimes the chat's picker lists. */
  runtimes: readonly ConversationRuntime[];
  /** The `fetch` the conversation is read with. */
  fetch: typeof fetch;
}

/**
 * The Operator's session, or `null` when Runtimes keeps none of that uid
 * (an ended session, or one never the Operator's).
 *
 * @param options - Where Runtimes is, the session and the token.
 *
 * @returns The session, or null on a 404.
 *
 * @throws Runtimes' sentence on any other refusal.
 */
async function operatorSession(
  options: ReadSessionConversationOptions,
): Promise<OperatorSession | null> {
  const response = await options.fetch(
    operatorSessionUrl(options.runtimesUrl, options.uid),
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${options.token}`,
      },
    },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { detail?: unknown };
      detail = stringOf(body.detail);
    } catch {
      // The status says it.
    }
    throw new Error(
      detail ||
        `Runtimes answered ${response.status} for session ${options.uid}.`,
    );
  }
  return operatorSessionOf(await response.json());
}

/**
 * A session's conversation, read-only: from the runtime that holds it when
 * the Operator says it is open on a Datalayer runtime the picker lists
 * (with that runtime's token), else what ai-agents keeps of it, paused or
 * ended (with the person's token).
 *
 * @param options - The session, where the services are, the token, the
 *   picker's runtimes and a `fetch`.
 *
 * @returns Its transcript, where it was read, and the question it waits on.
 *
 * @throws A sentence when the session has no address to read it by, or a
 *   service refuses.
 */
export async function readSessionConversation(
  options: ReadSessionConversationOptions,
): Promise<SessionConversation> {
  const session = await operatorSession(options);
  const runtime =
    session && session.state === "open" && session.runtimeUid
      ? options.runtimes.find(
          (candidate) =>
            candidate.place !== "local" &&
            Boolean(candidate.uid) &&
            candidate.uid!.toLowerCase() === session.runtimeUid.toLowerCase(),
        )
      : undefined;
  if (session && runtime) {
    const client = agentSessionsClient({
      baseUrl: runtime.ingress,
      agentUid: session.agentUid,
      getAccessToken: () => runtime.token,
      fetch: options.fetch,
    });
    const [exported, info] = await Promise.all([
      client.exportConversation(session.sessionUid),
      client.info(session.sessionUid),
    ]);
    const lines = transcriptOfExport(exported.messages);
    return {
      kind: "live",
      lines,
      question: pendingQuestionOf(lines, info.turn),
    };
  }
  const address = session?.address || options.address || "";
  if (!address) {
    throw new Error(
      `Session ${options.uid} is neither open nor paused, and names no agent: its conversation cannot be read.`,
    );
  }
  const kept: ConversationExport & { kind: "paused" | "ended" } =
    await endedSessionsClient({
      aiAgentsUrl: options.aiAgentsUrl,
      getAccessToken: () => options.token,
      fetch: options.fetch,
    }).conversation(address);
  return {
    kind: kept.kind,
    lines: transcriptOfExport(kept.messages),
    question: null,
  };
}
