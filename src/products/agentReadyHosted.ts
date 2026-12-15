/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready on Datalayer, beside the audits of this machine, the pure
 * part: the websites the person follows there, each with its newest audit
 * and its past ones, as rows of the Agent Ready view; and the view's rows by
 * place (*This workspace*, *On Datalayer*).
 *
 * What a score is and which audit is the newest are the service's: this
 * module reads them, it never works them out.
 *
 * Pure: no `vscode`, no request. `services/products/hosted.ts` asks the
 * service with `@datalayer/agent-ready/client`.
 *
 * @module products/agentReadyHosted
 */

import type {
  ReadyAuditSummary,
  ReadySite as HostedSite,
} from "@datalayer/agent-ready/client";

import { gainSaid, readyNodes, type ReadySite } from "./agentReady";
import {
  type Hosted,
  noteNode,
  placedNodes,
  type ProductNode,
  readingNode,
  signInNode,
} from "./productNode";

/** What Agent Ready on Datalayer holds for the person. */
export interface HostedReady {
  /** Their websites, their own and those they compare with. */
  sites: HostedSite[];
  /** Their audits, the newest first. */
  audits: ReadyAuditSummary[];
}

/** How many past audits a website's row lists. */
const PAST_AUDITS = 10;

/**
 * An audit's score, as a row says it.
 *
 * @param audit - The audit, as listed.
 *
 * @returns `47/100 · D`, or where the audit stands when it has no score.
 */
export function hostedScoreSaid(audit: ReadyAuditSummary): string {
  if (audit.state === "running") {
    return "auditing…";
  }
  if (audit.state === "failed" || audit.score === null) {
    return "audit failed";
  }
  const score = `${audit.score}/100`;
  return audit.grade ? `${score} · ${audit.grade}` : score;
}

/**
 * A past audit's row.
 *
 * @param audit - The audit, as listed.
 *
 * @returns The row: its day, its score, and whether it was the weekly one.
 */
function auditNode(audit: ReadyAuditSummary): ProductNode {
  const at = (audit.finishedAt ?? audit.createdAt).slice(0, 10);
  return {
    id: `ready:hosted:audit:${audit.uid}`,
    label: at,
    description: [
      hostedScoreSaid(audit),
      audit.trigger === "weekly" ? "weekly" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    tooltip: audit.reason || `Audited ${audit.finishedAt ?? audit.createdAt}`,
    icon:
      audit.state === "done"
        ? "history"
        : audit.state === "running"
          ? "sync"
          : "warning",
    context: "ready-hosted-audit",
  };
}

/**
 * One website followed on Datalayer, with its newest audit and its past ones.
 *
 * @param site - The website, as the service lists it.
 * @param audits - The person's audits, the newest first.
 *
 * @returns The website's row.
 */
function hostedSiteNode(
  site: HostedSite,
  audits: readonly ReadyAuditSummary[],
): ProductNode {
  const { latest } = site;
  const children: ProductNode[] = [];
  if (
    latest?.state === "done" &&
    latest.score !== null &&
    latest.scoreWithAgentServer !== null &&
    latest.scoreWithAgentServer > latest.score
  ) {
    children.push({
      id: `ready:hosted:${site.uid}:with-agent-server`,
      label: "With an agent server",
      description: `${latest.scoreWithAgentServer}/100 · ${gainSaid(Math.round((latest.scoreWithAgentServer - latest.score) * 10) / 10)}`,
      tooltip:
        "The score the site would have with an agent server in front of it.",
      icon: "server",
    });
  }
  if (site.target !== null) {
    children.push({
      id: `ready:hosted:${site.uid}:target`,
      label: "Target",
      description: `${site.target}/100`,
      tooltip: "The score this website aims for, as set on Datalayer.",
      icon: "target",
    });
  }
  const past = audits.filter((audit) => audit.siteUid === site.uid);
  if (past.length) {
    children.push({
      id: `ready:hosted:${site.uid}:audits`,
      label: "Past audits",
      description:
        past.length > PAST_AUDITS
          ? `the last ${PAST_AUDITS} of ${past.length}`
          : `${past.length}`,
      icon: "history",
      children: past.slice(0, PAST_AUDITS).map(auditNode),
    });
  }
  return {
    id: `ready:hosted:${site.uid}`,
    label: site.domain,
    description: [
      latest ? hostedScoreSaid(latest) : "not audited yet",
      site.role === "peer" ? "compared with yours" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    tooltip: [
      site.url,
      latest?.reason ?? "",
      latest?.finishedAt ? `Audited ${latest.finishedAt}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    icon: "globe",
    context:
      latest?.state === "running"
        ? "ready-hosted-site-running"
        : "ready-hosted-site",
    expanded: false,
    children,
    target: { siteUid: site.uid, url: site.url, domain: site.domain },
  };
}

/**
 * The rows of the websites followed on Datalayer: the person's own first,
 * the lowest score first among them, then those they compare with.
 *
 * @param hosted - What the service answered.
 *
 * @returns The rows; one sentence when there is no website or no answer.
 */
export function hostedReadyNodes(hosted: Hosted<HostedReady>): ProductNode[] {
  if (hosted.state === "signed-out") {
    return [];
  }
  if (hosted.state === "reading") {
    return [readingNode("ready")];
  }
  if (hosted.state === "problem") {
    return [noteNode("ready:hosted:problem", hosted.problem, true)];
  }
  const { sites, audits } = hosted.value;
  if (sites.length === 0) {
    return [
      noteNode(
        "ready:hosted:none",
        "No website is followed on Datalayer yet: add one in Agent Ready on Datalayer.",
      ),
    ];
  }
  const score = (site: HostedSite): number => site.latest?.score ?? -1;
  return [...sites]
    .sort(
      (a, b) =>
        Number(a.role === "peer") - Number(b.role === "peer") ||
        score(a) - score(b) ||
        a.domain.localeCompare(b.domain),
    )
    .map((site) => hostedSiteNode(site, audits));
}

/** What the Agent Ready view reads. */
export interface ReadyView {
  /** The reports the engine wrote in the workspace's folders. */
  local: ReadySite[];
  /** The websites followed on Datalayer, for the person signed in. */
  hosted: Hosted<HostedReady>;
}

/**
 * The view's rows. Signed out: the websites audited on this machine, then
 * one row that offers the sign-in; none at all when nothing was audited (the
 * view's welcome then offers both). Signed in: two places, *This workspace*
 * and *On Datalayer*, each with its own.
 *
 * @param view - What each place holds.
 *
 * @returns The rows.
 */
export function readyViewNodes(view: ReadyView): ProductNode[] {
  const local = readyNodes(view.local);
  if (view.hosted.state === "signed-out") {
    return local.length
      ? [...local, signInNode("ready", "the websites you follow on Datalayer")]
      : [];
  }
  return placedNodes("ready", [
    {
      id: "local",
      label: "This workspace",
      description: "audited on this machine",
      icon: "folder",
      nodes: local.length
        ? local
        : [
            {
              ...noteNode(
                "ready:local:none",
                "No website was audited in this workspace yet",
              ),
              command: {
                id: "datalayer.agentReady.audit",
                title: "Audit a Website",
              },
            },
          ],
    },
    {
      id: "datalayer",
      label: "On Datalayer",
      description: "the websites you follow there",
      icon: "cloud",
      nodes: hostedReadyNodes(view.hosted),
    },
  ]);
}

/**
 * Whether an audit runs on Datalayer now: the websites are then read again
 * until it has finished.
 *
 * @param hosted - What the service answered.
 *
 * @returns True while a website's newest audit is running.
 */
export function hostedAuditRunning(hosted: Hosted<HostedReady>): boolean {
  return (
    hosted.state === "read" &&
    hosted.value.sites.some((site) => site.latest?.state === "running")
  );
}
