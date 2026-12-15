/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Server on Datalayer, beside the Agent Server of this machine, the
 * pure part: the calls held for the person (each granted or refused from
 * its row), the actions with the decision the Shield gives each, the traffic
 * that reached their published agents and their websites with their proof,
 * as rows of the Agent Server view; the view's rows by place (*This
 * machine*, *On Datalayer*); and the calls that started to wait.
 *
 * Each part is asked on its own: one the service refuses says so in its row
 * and hides no other.
 *
 * Pure: no `vscode`, no request. `services/products/hosted.ts` asks the
 * service with `@datalayer/agent-server/client`.
 *
 * @module products/agentServerHosted
 */

import type {
  ServerTraffic,
  ShieldHold,
  ShieldTool,
  Site,
} from "@datalayer/agent-server/client";

import {
  type ArrivedApproval,
  pendingCount,
  serverNodes,
  type ServerRead,
  timeSaid,
  VERDICT_ICONS,
  VERDICT_WORDS,
} from "./agentServer";
import {
  type Hosted,
  noteNode,
  placedNodes,
  type ProductNode,
  readingNode,
  signInNode,
} from "./productNode";

/** One part of what the service holds: read, or the sentence why not. */
export type Part<T> = { value: T } | { problem: string };

/** What Agent Server on Datalayer holds for the person. */
export interface HostedServer {
  /** The calls held for a person, still waiting, the newest first. */
  approvals: Part<ShieldHold[]>;
  /** More calls wait than were read: the list stops at those read. */
  approvalsMore?: boolean;
  /** Every tool the person reaches, with what the Shield makes of it. */
  tools: Part<ShieldTool[]>;
  /** Why the tools of the connected sources are not among them, when they could not be read. */
  sourcesProblem?: string;
  /** What reached their published agents over the last days. */
  traffic: Part<ServerTraffic>;
  /** Their websites, each with its proof. */
  sites: Part<Site[]>;
}

/** How many rows a long list shows. */
const LISTED = 50;

/**
 * A held call in a few words: its title, else its tool.
 *
 * @param hold - The hold, as the service answers it.
 *
 * @returns The words.
 */
export function holdSaid(hold: ShieldHold): string {
  return hold.title || hold.tool || hold.id;
}

/**
 * The calls still waiting among those the service answered.
 *
 * @param hosted - What the service answered.
 *
 * @returns The holds waiting for a person; none when nothing was read.
 */
export function hostedWaiting(hosted: Hosted<HostedServer>): ShieldHold[] {
  if (hosted.state !== "read" || !("value" in hosted.value.approvals)) {
    return [];
  }
  return hosted.value.approvals.value.filter(
    (hold) => (hold.status ?? "pending") === "pending",
  );
}

/**
 * A part's rows, or the one row saying why it was not read.
 *
 * @param id - The id of the row that says why.
 * @param part - What was read, or why not.
 * @param rows - Its rows once read.
 *
 * @returns The rows.
 */
function partNodes<T>(
  id: string,
  part: Part<T>,
  rows: (value: T) => ProductNode[],
): ProductNode[] {
  return "value" in part
    ? rows(part.value)
    : [noteNode(id, part.problem, true)];
}

const SITE_WORDS: Record<Site["state"], string> = {
  proven: "proven",
  unproven: "not proven yet",
  lapsed: "proof lapsed",
};

/**
 * The rows of Agent Server on Datalayer: the calls waiting first, then the
 * actions, the traffic and the websites.
 *
 * @param hosted - What the service answered.
 *
 * @returns The rows; one sentence when there is no answer.
 */
export function hostedServerNodes(hosted: Hosted<HostedServer>): ProductNode[] {
  if (hosted.state === "signed-out") {
    return [];
  }
  if (hosted.state === "reading") {
    return [readingNode("server")];
  }
  if (hosted.state === "problem") {
    return [noteNode("server:hosted:problem", hosted.problem, true)];
  }
  const { approvals, approvalsMore, tools, sourcesProblem, traffic, sites } =
    hosted.value;
  const waiting = hostedWaiting(hosted);
  const asked =
    "value" in tools
      ? tools.value.filter((tool) => tool.decision.decision !== "allow").length
      : 0;
  return [
    {
      id: "server:hosted:approvals",
      label: "Approvals",
      description:
        "value" in approvals
          ? waiting.length
            ? `${waiting.length}${approvalsMore ? " or more" : ""} waiting for you`
            : "none waiting"
          : "not read",
      icon: waiting.length ? "bell-dot" : "bell",
      color: waiting.length ? "list.warningForeground" : undefined,
      expanded: true,
      children: partNodes("server:hosted:approvals:problem", approvals, () => [
        ...waiting.map((hold) => ({
          id: `server:hosted:approval:${hold.id}`,
          label: holdSaid(hold),
          description: [
            hold.kind === "defer" ? "asked of you" : "",
            hold.agentName ?? "",
            timeSaid(hold.createdAt ?? ""),
          ]
            .filter(Boolean)
            .join(" · "),
          tooltip: [
            hold.reason ?? "",
            hold.expiresAt ? `Waits until ${hold.expiresAt}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
          icon: "question",
          color: "list.warningForeground",
          context: "server-approval-pending",
          target: { holdId: hold.id, call: holdSaid(hold) },
        })),
        ...(approvalsMore
          ? [
              noteNode(
                "server:hosted:approvals:more",
                `More calls wait than the ${waiting.length} listed: settle these, then refresh.`,
                true,
              ),
            ]
          : []),
      ]),
    },
    {
      id: "server:hosted:actions",
      label: "Actions",
      description:
        "value" in tools
          ? `${tools.value.length} · ${asked} asked or refused`
          : "not read",
      tooltip:
        "Each tool your agents reach on Datalayer, with the decision the Shield gives it.",
      icon: "symbol-method",
      children: partNodes("server:hosted:actions:problem", tools, (items) => [
        ...(sourcesProblem
          ? [
              noteNode(
                "server:hosted:actions:sources",
                `The tools of your connected sources were not read: ${sourcesProblem}`,
                true,
              ),
            ]
          : []),
        // What asks or refuses first: it is what a person comes to check.
        ...[...items]
          .sort(
            (a, b) =>
              Number(a.decision.decision === "allow") -
                Number(b.decision.decision === "allow") ||
              a.name.localeCompare(b.name),
          )
          .slice(0, LISTED)
          .map((tool) => ({
            id: `server:hosted:action:${tool.server}:${tool.name}`,
            label: tool.title || tool.name,
            description: [
              VERDICT_WORDS[tool.decision.decision],
              tool.actionClass,
              tool.server,
              tool.changedSinceApproved ? "changed since approved" : "",
            ]
              .filter(Boolean)
              .join(" · "),
            tooltip: [
              tool.description ?? "",
              tool.decision.detail,
              tool.decision.rule ? `Rule: ${tool.decision.rule}` : "",
              `Decided by: ${tool.decision.layer}`,
            ]
              .filter(Boolean)
              .join("\n\n"),
            ...VERDICT_ICONS[tool.decision.decision],
            context: "server-action",
          })),
      ]),
    },
    {
      id: "server:hosted:traffic",
      label: "Traffic",
      description:
        "value" in traffic
          ? `${traffic.value.last7.turns} requests · ${traffic.value.last7.sessions} sessions · last 7 days`
          : "not read",
      tooltip: "What reached your published agents, as Datalayer counts it.",
      icon: "graph",
      children: partNodes("server:hosted:traffic:problem", traffic, (read) => [
        ...read.agents.map((agent) => ({
          id: `server:hosted:traffic:agent:${agent.deploymentUid}`,
          label: agent.name || agent.slug,
          description: [
            `${agent.turns} requests`,
            `${agent.sessions} sessions`,
            agent.refused ? `${agent.refused} refused` : "",
            agent.stopped ? `${agent.stopped} stopped` : "",
          ]
            .filter(Boolean)
            .join(" · "),
          icon: "hubot",
        })),
        ...read.byVia.map((via) => ({
          id: `server:hosted:traffic:via:${via.via}`,
          label: `Through ${via.via}`,
          description: `${via.turns} requests`,
          icon: "plug",
        })),
        ...read.intents.slice(0, 10).map((intent) => ({
          id: `server:hosted:traffic:intent:${intent.operation}`,
          label: intent.operation,
          description: `${intent.turns} requests · what agents came for`,
          icon: "symbol-event",
        })),
      ]),
    },
    {
      id: "server:hosted:sites",
      label: "Websites",
      description: "value" in sites ? `${sites.value.length}` : "not read",
      tooltip: "Your websites connected to Datalayer, each with its proof.",
      icon: "globe",
      children: partNodes("server:hosted:sites:problem", sites, (items) =>
        items.length
          ? items.map((site) => ({
              id: `server:hosted:site:${site.uid}`,
              label: site.host || site.origin,
              description: [
                SITE_WORDS[site.state],
                site.connected ? "connected" : "",
              ]
                .filter(Boolean)
                .join(" · "),
              tooltip: [
                site.origin,
                site.reason,
                site.lastEventAt ? `Last heard of ${site.lastEventAt}` : "",
              ]
                .filter(Boolean)
                .join("\n\n"),
              icon: site.state === "proven" ? "pass" : "circle-large-outline",
              color: site.state === "proven" ? "testing.iconPassed" : undefined,
              context: "server-address",
              target: { url: site.origin },
            }))
          : [
              noteNode(
                "server:hosted:sites:none",
                "No website is connected to Datalayer yet.",
              ),
            ],
      ),
    },
  ];
}

/** What the Agent Server view reads. */
export interface ServerView {
  /** The Agent Server running on this machine. */
  local: ServerRead;
  /** Agent Server on Datalayer, for the person signed in. */
  hosted: Hosted<HostedServer>;
}

/**
 * The view's rows. Signed out: the Agent Server of this machine, then one
 * row that offers the sign-in; none at all when none runs (the view's
 * welcome then offers both). Signed in: two places, *This machine* and *On
 * Datalayer*, each with its own.
 *
 * @param view - What each place holds.
 *
 * @returns The rows.
 */
export function serverViewNodes(view: ServerView): ProductNode[] {
  const local = serverNodes(view.local);
  if (view.hosted.state === "signed-out") {
    return local.length
      ? [
          ...local,
          signInNode(
            "server",
            "your websites, traffic and approvals on Datalayer",
          ),
        ]
      : [];
  }
  return placedNodes("server", [
    {
      id: "local",
      label: "This machine",
      description: "page" in view.local ? view.local.consoleUrl : "not running",
      icon: "device-desktop",
      nodes: local.length
        ? local
        : [
            {
              ...noteNode(
                "server:local:none",
                "No Agent Server runs on this machine",
              ),
              command: {
                id: "datalayer.agentServer.start",
                title: "Start the Agent Server",
              },
            },
          ],
    },
    {
      id: "datalayer",
      label: "On Datalayer",
      description: "your agents and websites there",
      icon: "cloud",
      nodes: hostedServerNodes(view.hosted),
    },
  ]);
}

/**
 * How many calls wait for the person, here and on Datalayer: the view's
 * badge and the status bar.
 *
 * @param view - What each place holds.
 *
 * @returns How many, both places together.
 */
export function waitingCount(view: ServerView): number {
  return pendingCount(view.local) + hostedWaiting(view.hosted).length;
}

/**
 * The calls that wait on Datalayer now and did not at the last read, each
 * with the sentence its notification says: what is asked and who asks,
 * never the values it carries.
 *
 * @param known - The ids of the holds already seen.
 * @param hosted - What the service answers now.
 *
 * @returns The calls that arrived, oldest first, and every id now seen.
 */
export function arrivedHolds(
  known: ReadonlySet<string>,
  hosted: Hosted<HostedServer>,
): { arrived: ArrivedApproval[]; seen: Set<string> } {
  if (hosted.state !== "read" || !("value" in hosted.value.approvals)) {
    return { arrived: [], seen: new Set(known) };
  }
  const waiting = hostedWaiting(hosted);
  const arrived = waiting
    .filter((hold) => !known.has(hold.id))
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""))
    .map((hold) => ({
      id: hold.id,
      sentence:
        `On Datalayer: ${hold.agentName || "an agent"} asks to run ${holdSaid(hold)}. ${hold.reason ?? ""}`.trim(),
    }));
  return { arrived, seen: new Set(waiting.map((hold) => hold.id)) };
}
