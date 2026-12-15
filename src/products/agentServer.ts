/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Server in the editor, the pure part: the open-source Agent Server
 * (`agent server`, the package `datalayer_agent_server`) put in front of the
 * website and the API of the open folder, configured by `agent-server.yaml`.
 *
 * Its proxy serves a console for its operator on this machine
 * (`agent server proxy --console-port`): `GET /api/state` (the site, its
 * addresses, its actions and the decision the policy gives each),
 * `GET /api/approvals` (the calls waiting for a person, then the decided
 * ones), `POST /api/approvals/<id>/grant` and `/refuse`, and
 * `GET /api/activity` (the last decisions). This module reads those answers
 * ({@link consolePageOf}), builds the view's rows from them
 * ({@link serverNodes}), writes the command lines, and places the sentence
 * `agent server site check` refuses a configuration with on the line of the
 * key it names ({@link refusalOf}). What is allowed, asked or denied is the
 * Agent Server's decision, never worked out here.
 *
 * Pure: no `vscode`, no child process, no network. The commands
 * (`commands/agentServer.ts`) do the I/O.
 *
 * @module products/agentServer
 */

import { noteNode, placedNodes, type ProductNode } from "./productNode";

/** The configuration file's name. */
export const SERVER_CONFIG_FILE = "agent-server.yaml";
/** How the Agent Server is installed beside `agent`. */
export const SERVER_INSTALL_LINE = "pip install datalayer_agent_server";
/** The sentence when `agent` has no `server` command. */
export const SERVER_MISSING_SENTENCE = `Agent Server is not installed beside agent: install it with \`${SERVER_INSTALL_LINE}\`, then try again.`;

/** What the policy decides for a call. */
export type ServerVerdict = "allow" | "ask" | "deny";

/** An action agents can call: an operation of the site's API, as an MCP tool. */
export interface ServerAction {
  tool: string;
  method: string;
  path: string;
  summary: string;
  /** What kind of action it is: read, write, send, buy, delete or execute. */
  actionClass: string;
  decision: ServerVerdict;
  reason: string;
  rule: string;
}

/** A call in short: never its values. */
export interface ServerCall {
  channel: string;
  method: string;
  path: string;
  tool: string;
  subject: string;
  actionClass: string;
}

/** A call waiting for a person, or one a person decided. */
export interface ServerApproval {
  id: string;
  request: ServerCall;
  reason: string;
  created: string;
  status: "pending" | "granted" | "refused" | "used";
  decided: string;
}

/** One decision of the Gate. */
export interface ServerActivityEntry extends ServerCall {
  time: string;
  verdict: ServerVerdict;
  reason: string;
  rule: string;
}

/** What the console answers, read together. */
export interface ServerPage {
  name: string;
  description: string;
  origin: string;
  /** The site the proxy forwards to; empty for a middleware. */
  upstream: string;
  version: string;
  documents: { path: string; url: string }[];
  addresses: { kind: string; url: string }[];
  actions: ServerAction[];
  counts: { allow: number; ask: number; deny: number; pending: number };
  /** Pages served as Markdown to the agents that ask. */
  markdown: boolean;
  /** Agent enrichment: the agent whose tag is added to the pages served; null when off. */
  enrichment: { agent: string } | null;
  /** Where what agents do is reported; empty when it is not. */
  reportingTo: string;
  pending: ServerApproval[];
  recent: ServerApproval[];
  activity: ServerActivityEntry[];
}

/** What a console answered: its page, or the sentence why there is none. */
export type ServerRead =
  | { page: ServerPage; consoleUrl: string }
  | {
      problem: string;
      consoleUrl: string;
      /** Nothing answers at the address: no Agent Server runs, which is no failure. */
      stopped?: boolean;
    };

const VERDICTS: readonly ServerVerdict[] = ["allow", "ask", "deny"];

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const figure = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/**
 * A verdict, as the Agent Server names it.
 *
 * @param value - What the console answered.
 *
 * @returns One of allow, ask and deny.
 *
 * @throws Error when it is none of allow, ask and deny.
 */
function verdictOf(value: unknown): ServerVerdict {
  const found = VERDICTS.find((verdict) => verdict === value);
  if (!found) {
    throw new Error(
      `The console answered the decision ${JSON.stringify(value)}, which is none of allow, ask and deny.`,
    );
  }
  return found;
}

/**
 * A call's summary.
 *
 * @param value - What the console answered.
 *
 * @returns The channel, the method, the path, the tool and who called.
 */
function callOf(value: unknown): ServerCall {
  const data = record(value) ?? {};
  return {
    channel: text(data.channel),
    method: text(data.method),
    path: text(data.path),
    tool: text(data.tool),
    subject: text(data.subject),
    actionClass: text(data.action_class),
  };
}

/**
 * A call that waits for a person, or that a person decided, read from the console's answer.
 *
 * @param value - What the console answered.
 *
 * @returns The call waiting or decided, typed.
 *
 * @throws Error when it has no id or a status the Agent Server does not write.
 */
export function approvalOf(value: unknown): ServerApproval {
  const data = record(value);
  const id = text(data?.id);
  const status = (["pending", "granted", "refused", "used"] as const).find(
    (one) => one === data?.status,
  );
  if (!data || !id || !status) {
    throw new Error(
      "The console answered an approval with no id or no status.",
    );
  }
  return {
    id,
    request: callOf(data.request),
    reason: text(data.reason),
    created: text(data.created),
    status,
    decided: text(data.decided),
  };
}

/**
 * The console's three answers, read as the view's page.
 *
 * @param state - The answer of `GET /api/state`.
 * @param approvals - The answer of `GET /api/approvals`.
 * @param activity - The answer of `GET /api/activity`.
 *
 * @returns The site, its actions, its approvals and its activity.
 *
 * @throws Error when the state names no site: the address is not an Agent Server's console.
 */
export function consolePageOf(
  state: unknown,
  approvals: unknown,
  activity: unknown,
): ServerPage {
  const site = record(state);
  const origin = text(site?.origin);
  if (!site || !origin) {
    throw new Error(
      "The address answered, but not as an Agent Server's console: its state names no site.",
    );
  }
  const counts = record(site.counts) ?? {};
  const enrichment = record(site.enrichment);
  const reporting = record(site.reporting);
  return {
    name: text(site.name) || origin,
    description: text(site.description),
    origin,
    upstream: text(site.upstream),
    version: text(site.version),
    documents: list(site.documents).map((value) => {
      const document = record(value) ?? {};
      return { path: text(document.path), url: text(document.url) };
    }),
    addresses: list(site.addresses).map((value) => {
      const address = record(value) ?? {};
      return { kind: text(address.kind), url: text(address.url) };
    }),
    actions: list(site.actions).map((value) => {
      const action = record(value) ?? {};
      return {
        tool: text(action.tool),
        method: text(action.method),
        path: text(action.path),
        summary: text(action.summary),
        actionClass: text(action.actionClass),
        decision: verdictOf(action.decision),
        reason: text(action.reason),
        rule: text(action.rule),
      };
    }),
    counts: {
      allow: figure(counts.allow),
      ask: figure(counts.ask),
      deny: figure(counts.deny),
      pending: figure(counts.pending),
    },
    markdown: site.markdown === true,
    enrichment:
      enrichment?.on === true ? { agent: text(enrichment.agent) } : null,
    reportingTo: reporting?.on === true ? text(reporting.target) : "",
    pending: list(record(approvals)?.pending).map(approvalOf),
    recent: list(record(approvals)?.recent).map(approvalOf),
    activity: list(record(activity)?.entries).map((value) => {
      const entry = record(value) ?? {};
      return {
        ...callOf(entry),
        time: text(entry.time),
        verdict: verdictOf(entry.verdict),
        reason: text(entry.reason),
        rule: text(entry.rule),
      };
    }),
  };
}

/**
 * The console's address on this machine.
 *
 * @param port - `datalayer.agentServer.consolePort`.
 *
 * @returns `http://127.0.0.1:<port>`.
 */
export function consoleUrlOf(port: number): string {
  return `http://127.0.0.1:${port}`;
}

/** The console's routes. */
export const CONSOLE_PATHS = {
  state: "/api/state",
  approvals: "/api/approvals",
  activity: "/api/activity?limit=50",
  /**
   * The route that grants or refuses an approval.
   *
   * @param id - The approval's id.
   * @param verb - What the person decided.
   *
   * @returns The path to `POST`.
   */
  answer: (id: string, verb: "grant" | "refuse"): string =>
    `/api/approvals/${encodeURIComponent(id)}/${verb}`,
} as const;

/**
 * The sentence an answer of the console that is not a success says.
 *
 * @param status - The HTTP status.
 * @param body - The answer's body, parsed, when it was JSON.
 *
 * @returns The console's `reason`, else its status.
 */
export function consoleRefusalOf(status: number, body: unknown): string {
  const reason = text(record(body)?.reason);
  return reason
    ? `The Agent Server's console refused: ${reason}.`
    : `The Agent Server's console answered ${status}.`;
}

/**
 * The sentence when no console answers at the address.
 *
 * @param consoleUrl - Where the console was asked.
 *
 * @returns What to do to have one.
 */
export function noConsoleSentence(consoleUrl: string): string {
  return `No Agent Server answers on ${consoleUrl}: start one from ${SERVER_CONFIG_FILE} (Datalayer Agent Server: Start the Agent Server), then refresh.`;
}

/** How the console is asked: a path and a method, answered with a status and a parsed body. */
export type ConsoleAsk = (
  path: string,
  method: "GET" | "POST",
) => Promise<{ status: number; body: unknown }>;

/**
 * Reads the console: its state, its approvals and its activity, together.
 *
 * @param consoleUrl - Where the console is, for the sentences.
 * @param ask - Asks the console; rejects when nothing answers at the address.
 *
 * @returns The page, or the sentence why there is none.
 */
export async function readConsole(
  consoleUrl: string,
  ask: ConsoleAsk,
): Promise<ServerRead> {
  let answers: { status: number; body: unknown }[];
  try {
    answers = await Promise.all([
      ask(CONSOLE_PATHS.state, "GET"),
      ask(CONSOLE_PATHS.approvals, "GET"),
      ask(CONSOLE_PATHS.activity, "GET"),
    ]);
  } catch {
    return {
      problem: noConsoleSentence(consoleUrl),
      consoleUrl,
      stopped: true,
    };
  }
  const refused = answers.find((answer) => answer.status !== 200);
  if (refused) {
    return {
      problem: consoleRefusalOf(refused.status, refused.body),
      consoleUrl,
    };
  }
  try {
    return {
      page: consolePageOf(answers[0]?.body, answers[1]?.body, answers[2]?.body),
      consoleUrl,
    };
  } catch (error) {
    return {
      problem: error instanceof Error ? error.message : String(error),
      consoleUrl,
    };
  }
}

/**
 * Grants or refuses a call waiting for a person.
 *
 * @param ask - Asks the console.
 * @param id - Which waiting call is decided.
 * @param verb - What the person decided.
 *
 * @returns The approval as the console now holds it.
 *
 * @throws Error with the console's sentence when it refuses (decided already, not found).
 */
export async function answerApproval(
  ask: ConsoleAsk,
  id: string,
  verb: "grant" | "refuse",
): Promise<ServerApproval> {
  const answer = await ask(CONSOLE_PATHS.answer(id, verb), "POST");
  if (answer.status !== 200) {
    throw new Error(consoleRefusalOf(answer.status, answer.body));
  }
  return approvalOf(record(answer.body)?.approval);
}

/**
 * `agent server site check`: what a configuration yields, or why it is refused.
 *
 * @param config - The path of `agent-server.yaml`.
 *
 * @returns The arguments after `agent`.
 */
export function checkArguments(config: string): string[] {
  return ["server", "site", "check", "--config", config];
}

/**
 * `agent server proxy`, with its console on this machine.
 *
 * @param config - The path of `agent-server.yaml`.
 * @param port - The port the proxy listens on.
 * @param consolePort - The port its console listens on, on 127.0.0.1.
 *
 * @returns The arguments after `agent`.
 */
export function proxyArguments(
  config: string,
  port: number,
  consolePort: number,
): string[] {
  return [
    "server",
    "proxy",
    "--config",
    config,
    "--port",
    String(port),
    "--console-port",
    String(consolePort),
  ];
}

/** Where a refusal is placed in `agent-server.yaml`. */
export interface ServerRefusal {
  /** The sentence, without the file's path. */
  message: string;
  /** The line of the key it names, counted from 0; the first line when it names none. */
  line: number;
}

/**
 * The sentence `agent server site check` refuses a configuration with
 * (`<path>: <where>: <what>`), placed on the line of the key it names.
 *
 * @param lines - What the command printed.
 * @param configPath - The path the command was given.
 * @param content - The configuration's text.
 *
 * @returns The refusal, or nothing when the command printed none.
 */
export function refusalOf(
  lines: readonly string[],
  configPath: string,
  content: string,
): ServerRefusal | undefined {
  const said = lines.map((line) => line.trim()).filter(Boolean);
  const last = said[said.length - 1];
  if (!last) {
    return undefined;
  }
  const message = last.startsWith(`${configPath}: `)
    ? last.slice(configPath.length + 2)
    : last;
  // `where` is a dotted path of keys (`proxy.timeouts.total`): its first key is at the left margin.
  const key = /^([A-Za-z_][\w-]*)(?:\.[\w.-]+)?: /.exec(message)?.[1];
  const rows = content.split(/\r?\n/);
  const line = key
    ? rows.findIndex((row) => new RegExp(`^${key}\\s*:`).test(row))
    : -1;
  return { message, line: Math.max(line, 0) };
}

const VERDICT_ICONS: Record<ServerVerdict, { icon: string; color: string }> = {
  allow: { icon: "pass", color: "testing.iconPassed" },
  ask: { icon: "question", color: "list.warningForeground" },
  deny: { icon: "circle-slash", color: "testing.iconFailed" },
};

const VERDICT_WORDS: Record<ServerVerdict, string> = {
  allow: "runs without asking",
  ask: "a person says yes first",
  deny: "refused",
};

/**
 * A call in a few words: its tool, else its method and path.
 *
 * @param call - The call's summary.
 *
 * @returns The words.
 */
export function callSaid(call: ServerCall): string {
  return call.tool || `${call.method} ${call.path}`.trim() || "a call";
}

/**
 * A moment, as a row says it: the time of day, to the second, in UTC.
 *
 * @param iso - The moment.
 *
 * @returns `14:02:09`, or nothing when the moment is not one.
 */
function timeSaid(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : at.toISOString().slice(11, 19);
}

/**
 * A console's rows: the calls waiting for a person first (each granted or
 * refused from its row), then the actions with the decision the policy gives
 * each, the last decisions, and the site with what it serves. No console is
 * no row (the view's welcome says how to start one); a console that refuses
 * says why in one row.
 *
 * @param read - What the console answered, or why it did not.
 *
 * @returns The rows.
 */
export function serverNodes(read: ServerRead): ProductNode[] {
  if ("problem" in read) {
    // No Agent Server runs: the view's welcome says how to start one.
    return read.stopped ? [] : [noteNode("server:problem", read.problem, true)];
  }
  const { page, consoleUrl } = read;
  const serves: ProductNode[] = [
    ...page.addresses.map((address) => ({
      id: `server:address:${address.kind}`,
      label: address.kind === "mcp" ? "MCP endpoint" : "API, behind the Gate",
      description: address.url,
      tooltip: address.url,
      icon: address.kind === "mcp" ? "plug" : "shield",
      context: "server-address",
      target: { url: address.url },
    })),
    ...page.documents.map((document) => ({
      id: `server:document:${document.path}`,
      label: document.path,
      description: "served",
      tooltip: document.url,
      icon: "file",
      context: "server-address",
      target: { url: document.url },
    })),
    {
      id: "server:markdown",
      label: "Pages as Markdown",
      description: page.markdown ? "for the agents that ask" : "off",
      icon: "markdown",
    },
    {
      id: "server:enrichment",
      label: "Agent enrichment",
      description: page.enrichment ? page.enrichment.agent || "on" : "off",
      tooltip:
        "The Agent Server adds your agent's tag to the pages it serves to people.",
      icon: "sparkle",
    },
    {
      id: "server:reporting",
      label: "Reporting",
      description: page.reportingTo ? `to ${page.reportingTo}` : "off",
      tooltip:
        "What AI agents read and call on the site, sent as small events to the address the configuration names.",
      icon: "graph",
    },
  ];
  return [
    {
      id: "server:approvals",
      label: "Approvals",
      description: page.pending.length
        ? `${page.pending.length} waiting for you`
        : "none waiting",
      icon: page.pending.length ? "bell-dot" : "bell",
      color: page.pending.length ? "list.warningForeground" : undefined,
      expanded: true,
      children: [
        ...page.pending.map((approval) => ({
          id: `server:approval:${approval.id}`,
          label: callSaid(approval.request),
          description: [
            approval.request.actionClass,
            approval.request.subject,
            timeSaid(approval.created),
          ]
            .filter(Boolean)
            .join(" · "),
          tooltip: approval.reason,
          icon: "question",
          color: "list.warningForeground",
          context: "server-approval-pending",
          target: { id: approval.id, call: callSaid(approval.request) },
        })),
        ...page.recent
          .filter((approval) => approval.status !== "pending")
          .map((approval) => ({
            id: `server:approval:${approval.id}`,
            label: callSaid(approval.request),
            description: [approval.status, timeSaid(approval.decided)]
              .filter(Boolean)
              .join(" · "),
            tooltip: approval.reason,
            icon: approval.status === "refused" ? "circle-slash" : "pass",
            context: "server-approval-decided",
          })),
      ],
    },
    {
      id: "server:actions",
      label: "Actions",
      description: `${page.actions.length}`,
      tooltip:
        "Each operation of the API agents can call, with the decision the policy gives it.",
      icon: "symbol-method",
      children: page.actions.map((action) => ({
        id: `server:action:${action.tool}`,
        label: action.tool,
        description: [
          VERDICT_WORDS[action.decision],
          action.actionClass,
          `${action.method} ${action.path}`.trim(),
        ]
          .filter(Boolean)
          .join(" · "),
        tooltip: [action.summary, action.reason, action.rule]
          .filter(Boolean)
          .join("\n\n"),
        ...VERDICT_ICONS[action.decision],
        context: "server-action",
      })),
    },
    {
      id: "server:activity",
      label: "Activity",
      description: `${page.counts.allow} allowed · ${page.counts.ask} asked · ${page.counts.deny} refused`,
      tooltip: "The decisions since the Agent Server started, the last first.",
      icon: "pulse",
      children: page.activity.map((entry, index) => ({
        id: `server:activity:${index}:${entry.time}`,
        label: callSaid(entry),
        description: [
          entry.verdict,
          entry.channel,
          entry.subject,
          timeSaid(entry.time),
        ]
          .filter(Boolean)
          .join(" · "),
        tooltip: [entry.reason, entry.rule].filter(Boolean).join("\n\n"),
        ...VERDICT_ICONS[entry.verdict],
        context: "server-activity",
      })),
    },
    {
      id: "server:site",
      label: page.name,
      description: page.upstream
        ? `${page.origin} in front of ${page.upstream}`
        : page.origin,
      tooltip: [
        page.description,
        `Agent Server ${page.version}`.trim(),
        `Console: ${consoleUrl}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      icon: "globe",
      context: "server-site",
      children: serves,
    },
  ];
}

/**
 * How many calls wait for a person: the view's badge.
 *
 * @param read - What the console answered, or why it did not.
 *
 * @returns The count; zero when no console answered.
 */
export function pendingCount(read: ServerRead): number {
  return "page" in read ? read.page.pending.length : 0;
}

/** What the Agent Server view reads: the console of this machine. */
export interface ServerView {
  /** The Agent Server running on this machine. */
  local: ServerRead;
}

/**
 * The view's rows, by place: the Agent Server of this machine.
 *
 * @param view - What each place answered.
 *
 * @returns The rows.
 */
export function serverViewNodes(view: ServerView): ProductNode[] {
  return placedNodes("server", [
    {
      id: "local",
      label: "This machine",
      description: view.local.consoleUrl,
      icon: "device-desktop",
      nodes: serverNodes(view.local),
    },
  ]);
}

/** A call that started to wait since the view was last read. */
export interface ArrivedApproval {
  id: string;
  /** What the notification says. */
  sentence: string;
}

/**
 * The calls that wait now and did not at the last read, each with the
 * sentence its notification says: what is asked, its kind and who asks,
 * never the values it carries.
 *
 * @param known - The ids of the approvals already seen, waiting or decided.
 * @param read - What the console answers now.
 *
 * @returns The calls that arrived, oldest first, and every id now seen.
 */
export function arrivedApprovals(
  known: ReadonlySet<string>,
  read: ServerRead,
): { arrived: ArrivedApproval[]; seen: Set<string> } {
  if (!("page" in read)) {
    return { arrived: [], seen: new Set(known) };
  }
  const { page } = read;
  const seen = new Set([
    ...page.pending.map((approval) => approval.id),
    ...page.recent.map((approval) => approval.id),
  ]);
  const arrived = page.pending
    .filter((approval) => !known.has(approval.id))
    .sort((a, b) => a.created.localeCompare(b.created))
    .map((approval) => {
      const { request } = approval;
      const who = request.subject ? ` for ${request.subject}` : "";
      const kind = request.actionClass ? ` (${request.actionClass})` : "";
      return {
        id: approval.id,
        sentence:
          `${page.name}: an agent asks to run ${callSaid(request)}${kind}${who}. ${approval.reason}`.trim(),
      };
    });
  return { arrived, seen };
}
