/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready in the editor, the pure part: how well an AI agent can find,
 * read, use and pay a website, scored out of 100 by the open-source engine
 * (`agent ready`, the package `datalayer_agent_ready`) on this machine.
 *
 * The engine writes a report for each site it audits, under
 * `agent-ready-reports/<domain>/report.json` of the folder it runs in. This
 * module reads that report as the engine wrote it ({@link auditOf}), builds
 * the view's rows from it ({@link readyNodes}: the score, the score with an
 * agent server, the fixes that count most, the four layers with their
 * checks, the files agents look for), names the workspace files a failed
 * check is about ({@link readyFindings}) and writes the engine's command
 * lines. What a score is and which fix comes first are the engine's, never
 * worked out here.
 *
 * Pure: no `vscode`, no child process, no file system. The commands
 * (`commands/agentReady.ts`) do the I/O.
 *
 * @module products/agentReady
 */

import { noteNode, type ProductNode } from "./productNode";

/** The folder the engine writes its reports under, in the folder it runs in. */
export const READY_REPORTS_DIR = "agent-ready-reports";
/** The folder the engine drafts the missing files under. */
export const READY_FILES_DIR = "agent-ready-files";
/** How the engine is installed beside `agent`. */
export const READY_INSTALL_LINE =
  "uv tool install 'agent-runtimes[shield]' --with datalayer_agent_ready";

/** The four layers of an audit, as the engine names them. */
export type ReadyLayerId =
  "discovery" | "accessibility" | "usability" | "payments";

/** A check's result, as the engine names it. */
export type ReadyCheckStatus = "pass" | "warning" | "fail" | "na" | "error";

/** One check of an audit. */
export interface ReadyCheck {
  id: string;
  name: string;
  layer: ReadyLayerId;
  status: ReadyCheckStatus;
  score: number;
  maxScore: number;
  details: string;
  recommendation: string;
  /** A bonus check adds points when earned and costs nothing when missed. */
  bonus: boolean;
  specUrl: string;
  /** The points fixing it would add to the score. */
  estScoreGain: number;
  /** Serving an agent server on the site closes it; else only the site's owner can. */
  closedByAgentServer: boolean;
}

/** A layer's result. */
export interface ReadyLayer {
  id: ReadyLayerId;
  name: string;
  question: string;
  weight: number;
  /** Null when no check of the layer applies to the site. */
  percent: number | null;
  checks: ReadyCheck[];
}

/** A check worth fixing first, with the points it would add. */
export interface ReadyFix {
  id: string;
  layer: ReadyLayerId;
  name: string;
  estScoreGain: number;
  bonus: boolean;
  recommendation: string;
  closedByAgentServer: boolean;
}

/** A file agents look for: drafted here, served by the site already, or not drafted. */
export interface ReadyFile {
  path: string;
  state: "drafted" | "published" | "not_drafted";
  reason: string;
}

/** The engine's audit of one site. */
export interface ReadyAudit {
  url: string;
  domain: string;
  score: number;
  scoreMax: number;
  grade: string;
  verdict: string;
  summary: string;
  scannedAt: string;
  /** The score once an agent server serves the site; null when it would not raise it. */
  scoreWithAgentServer: number | null;
  layers: ReadyLayer[];
  topFixes: ReadyFix[];
  files: ReadyFile[];
}

/** A report found in the workspace: read, or the sentence why it could not be. */
export type ReadySite =
  { folder: string; audit: ReadyAudit } | { folder: string; problem: string };

const LAYERS: readonly ReadyLayerId[] = [
  "discovery",
  "accessibility",
  "usability",
  "payments",
];
const STATUSES: readonly ReadyCheckStatus[] = [
  "pass",
  "warning",
  "fail",
  "na",
  "error",
];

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
 * A layer's id, as the engine names it.
 *
 * @param value - What the report holds.
 *
 * @returns One of the four layers.
 *
 * @throws Error when the report names a layer the engine does not have.
 */
function layerOf(value: unknown): ReadyLayerId {
  const found = LAYERS.find((layer) => layer === value);
  if (!found) {
    throw new Error(`it names the layer ${JSON.stringify(value)}`);
  }
  return found;
}

/**
 * One check of a report.
 *
 * @param value - What the report holds.
 * @param layer - The layer the check is listed under.
 *
 * @returns The check, typed.
 *
 * @throws Error when the check has no id or a status the engine does not write.
 */
function checkOf(value: unknown, layer: ReadyLayerId): ReadyCheck {
  const data = record(value);
  const id = text(data?.id);
  const status = STATUSES.find((one) => one === data?.status);
  if (!data || !id || !status) {
    throw new Error("a check has no id or no status");
  }
  return {
    id,
    name: text(data.name) || id,
    layer,
    status,
    score: figure(data.score),
    maxScore: figure(data.maxScore),
    details: text(data.details),
    recommendation: text(data.recommendation),
    bonus: data.bonus === true,
    specUrl: text(data.specUrl),
    estScoreGain: figure(data.estScoreGain),
    closedByAgentServer: data.closedByAgentServer === true,
  };
}

/**
 * The engine's own audit of a site, read from its `report.json`.
 *
 * @param data - The parsed report.
 *
 * @returns The site, its score, its layers, its fixes and its files.
 *
 * @throws Error saying what is missing, when the file is not a report of the engine.
 */
export function auditOf(data: unknown): ReadyAudit {
  const root = record(data);
  // The engine's own reading is the first; an external auditor's follows it.
  const report = record(list(root?.reports)[0]);
  const url = text(root?.url);
  const domain = text(root?.domain);
  if (!root || !report || !url || !domain) {
    throw new Error("it has no site or no audit");
  }
  if (typeof report.score !== "number") {
    throw new Error("its audit has no score");
  }
  return {
    url,
    domain,
    score: report.score,
    scoreMax: figure(report.scoreMax) || 100,
    grade: text(report.grade),
    verdict: text(report.verdict),
    summary: text(report.summary),
    scannedAt: text(report.scannedAt),
    scoreWithAgentServer:
      typeof report.scoreWithAgentServer === "number"
        ? report.scoreWithAgentServer
        : null,
    layers: list(report.layers).map((value) => {
      const layer = record(value);
      const id = layerOf(layer?.id);
      return {
        id,
        name: text(layer?.name) || id,
        question: text(layer?.question),
        weight: figure(layer?.weight),
        percent: typeof layer?.percent === "number" ? layer.percent : null,
        checks: list(layer?.checks).map((check) => checkOf(check, id)),
      };
    }),
    topFixes: list(report.topFixes).map((value) => {
      const fix = record(value);
      const id = text(fix?.id);
      if (!fix || !id) {
        throw new Error("a fix has no id");
      }
      return {
        id,
        layer: layerOf(fix.layer),
        name: text(fix.name) || id,
        estScoreGain: figure(fix.estScoreGain),
        bonus: fix.bonus === true,
        recommendation: text(fix.recommendation),
        closedByAgentServer: fix.closedByAgentServer === true,
      };
    }),
    files: list(root.files).map((value) => {
      const file = record(value);
      const state = file?.state;
      if (
        !file ||
        !text(file.path) ||
        (state !== "drafted" &&
          state !== "published" &&
          state !== "not_drafted")
      ) {
        throw new Error("a file has no path or no state");
      }
      return { path: text(file.path), state, reason: text(file.reason) };
    }),
  };
}

/**
 * A report file's content read as a site of the view.
 *
 * @param folder - The folder the report is in (`agent-ready-reports/<domain>`).
 * @param content - The text of its `report.json`.
 *
 * @returns The audit, or the sentence why the file is not one.
 */
export function readySiteOf(folder: string, content: string): ReadySite {
  try {
    return { folder, audit: auditOf(JSON.parse(content)) };
  } catch (error) {
    const why =
      error instanceof SyntaxError
        ? "it is not JSON"
        : error instanceof Error
          ? error.message
          : String(error);
    return {
      folder,
      problem: `${folder}/report.json is not a report of Agent Ready: ${why}.`,
    };
  }
}

/**
 * The address typed, as the engine takes it.
 *
 * @param typed - What the person typed: an address, or a bare domain.
 *
 * @returns The address, or the sentence why it is not a website's.
 */
export function siteUrlOf(
  typed: string,
): { url: string } | { refused: string } {
  const value = typed.trim();
  if (!value) {
    return { refused: "Type the address of the website to audit." };
  }
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
    ? value
    : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { refused: `${value} is not the address of a website.` };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      refused: `${value} is not the address of a website: it starts with http:// or https://.`,
    };
  }
  if (!parsed.hostname || /\s/.test(value)) {
    return { refused: `${value} is not the address of a website.` };
  }
  return { url: candidate };
}

/**
 * `agent ready audit`, for one site, its report written under a folder.
 *
 * @param url - The site.
 * @param out - The folder the reports go to.
 *
 * @returns The arguments after `agent`.
 */
export function auditArguments(url: string, out: string): string[] {
  return ["ready", "audit", url, "--out", out];
}

/**
 * `agent ready fix`, for a saved report: the prompt for a coding agent.
 *
 * @param reportFolder - The folder of a saved report.
 *
 * @returns The arguments after `agent`.
 */
export function fixArguments(reportFolder: string): string[] {
  return ["ready", "fix", reportFolder];
}

/**
 * `agent ready generate-files`, the drafts written under a folder.
 *
 * @param url - The site.
 * @param out - The folder the drafts go to.
 *
 * @returns The arguments after `agent`.
 */
export function generateFilesArguments(url: string, out: string): string[] {
  return ["ready", "generate-files", url, "--out", out];
}

/** The sentence when `agent` has no `ready` command: the engine is not installed beside it. */
export const READY_MISSING_SENTENCE = `Agent Ready's engine is not installed beside agent: install it with \`${READY_INSTALL_LINE}\`, then audit again.`;

/**
 * A score in the words of a row: `62/100 · C`.
 *
 * @param audit - The site's score, as the engine gave it.
 *
 * @returns The score, with its grade when the engine gave one.
 */
export function scoreSaid(audit: ReadyAudit): string {
  const score = `${audit.score}/${audit.scoreMax}`;
  return audit.grade ? `${score} · ${audit.grade}` : score;
}

const STATUS_ICONS: Record<ReadyCheckStatus, { icon: string; color?: string }> =
  {
    pass: { icon: "pass", color: "testing.iconPassed" },
    warning: { icon: "warning", color: "list.warningForeground" },
    fail: { icon: "error", color: "testing.iconFailed" },
    na: { icon: "circle-slash" },
    error: { icon: "question" },
  };

const STATUS_WORDS: Record<ReadyCheckStatus, string> = {
  pass: "passed",
  warning: "partial",
  fail: "failed",
  na: "does not apply",
  error: "not run",
};

/** A layer's question, as a codicon: find, read, use, pay. */
const LAYER_ICONS: Record<ReadyLayerId, string> = {
  discovery: "search",
  accessibility: "book",
  usability: "tools",
  payments: "credit-card",
};

const FILE_WORDS: Record<ReadyFile["state"], string> = {
  drafted: "drafted",
  published: "published",
  not_drafted: "missing",
};

/**
 * The points a fix adds, in the engine's words: `+8.8 pts`.
 *
 * @param gain - The points.
 *
 * @returns The gain as a row says it.
 */
export function gainSaid(gain: number): string {
  return `+${gain} pts`;
}

/**
 * A check's row under its layer.
 *
 * @param site - The site's folder and audit.
 * @param site.folder - The report's folder.
 * @param site.audit - What the engine found on the site.
 * @param check - One check of a layer, with its result.
 *
 * @returns The row.
 */
function checkNode(
  site: { folder: string; audit: ReadyAudit },
  check: ReadyCheck,
): ProductNode {
  const { icon, color } = STATUS_ICONS[check.status];
  const closes = check.closedByAgentServer && check.status !== "pass";
  return {
    id: `ready:${site.folder}:check:${check.id}`,
    label: check.name,
    description: [
      STATUS_WORDS[check.status],
      check.status === "na" ? "" : `${check.score}/${check.maxScore}`,
      check.bonus ? "bonus" : "",
      closes ? "an agent server closes it" : "",
    ]
      .filter(Boolean)
      .join(" · "),
    tooltip: [check.details, check.recommendation, check.specUrl]
      .filter(Boolean)
      .join("\n\n"),
    icon,
    color,
    context: check.specUrl ? "ready-check-spec" : "ready-check",
    target: { folder: site.folder, specUrl: check.specUrl },
  };
}

/**
 * One audited site, with its score, its fixes, its layers and its files.
 *
 * @param site - The site's folder and audit.
 * @param site.folder - The report's folder.
 * @param site.audit - What the engine found on the site.
 *
 * @returns The site's row.
 */
function siteNode(site: { folder: string; audit: ReadyAudit }): ProductNode {
  const { folder, audit } = site;
  const target = { folder, url: audit.url, domain: audit.domain };
  const children: ProductNode[] = [];
  if (audit.scoreWithAgentServer !== null) {
    children.push({
      id: `ready:${folder}:with-agent-server`,
      label: "With an agent server",
      description: `${audit.scoreWithAgentServer}/${audit.scoreMax} · ${gainSaid(audit.scoreWithAgentServer - audit.score)}`,
      tooltip:
        "The score the site would have with an agent server in front of it: every open fix an agent server closes, passing.",
      icon: "server",
    });
  }
  if (audit.topFixes.length) {
    children.push({
      id: `ready:${folder}:fixes`,
      label: "Fix first",
      description: `${audit.topFixes.length} · ${gainSaid(Math.round(audit.topFixes.reduce((sum, fix) => sum + fix.estScoreGain, 0) * 10) / 10)}`,
      icon: "lightbulb",
      expanded: true,
      context: "ready-fixes",
      target: { folder },
      children: audit.topFixes.map((fix) => ({
        id: `ready:${folder}:fix:${fix.id}`,
        label: fix.name,
        description: [
          gainSaid(fix.estScoreGain),
          fix.bonus ? "bonus" : "",
          fix.closedByAgentServer ? "an agent server closes it" : "",
        ]
          .filter(Boolean)
          .join(" · "),
        tooltip: fix.recommendation,
        icon: "wrench",
        context: "ready-fix",
        target: { folder },
      })),
    });
  }
  if (audit.files.length) {
    const missing = audit.files.filter((file) => file.state !== "published");
    children.push({
      id: `ready:${folder}:files`,
      label: "Files agents look for",
      description: missing.length
        ? `${missing.length} of ${audit.files.length} to publish`
        : `${audit.files.length} published`,
      icon: "files",
      context: "ready-files",
      target: { folder },
      children: audit.files.map((file) => ({
        id: `ready:${folder}:file:${file.path}`,
        label: file.path,
        description: FILE_WORDS[file.state],
        tooltip: file.reason,
        icon:
          file.state === "published"
            ? "pass"
            : file.state === "drafted"
              ? "edit"
              : "circle-large-outline",
        color: file.state === "published" ? "testing.iconPassed" : undefined,
      })),
    });
  }
  const applying = audit.layers.flatMap((layer) =>
    layer.checks.filter((check) => check.status !== "na"),
  );
  if (audit.layers.length) {
    children.push({
      id: `ready:${folder}:checks`,
      label: "Checks",
      description: `${applying.filter((check) => check.status === "pass").length} of ${applying.length} passed`,
      tooltip:
        "Every check of the audit, by layer: can an agent find you, read you, use you, pay you.",
      icon: "checklist",
      children: audit.layers.map((layer) => ({
        id: `ready:${folder}:layer:${layer.id}`,
        label: layer.name,
        description:
          layer.percent === null
            ? "does not apply"
            : `${layer.percent}% · weight ${layer.weight}`,
        tooltip: layer.question,
        icon: LAYER_ICONS[layer.id],
        children: layer.checks
          .filter((check) => check.status !== "na")
          .map((check) => checkNode(site, check)),
      })),
    });
  }
  return {
    id: `ready:${folder}`,
    label: audit.domain,
    description: scoreSaid(audit),
    tooltip: [
      audit.verdict,
      audit.summary,
      audit.scannedAt ? `Audited ${audit.scannedAt}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    icon: "globe",
    context: "ready-site",
    expanded: true,
    children,
    command: {
      id: "datalayer.agentReady.openReport",
      title: "Open the report",
    },
    target,
  };
}

/**
 * A place's rows: each audited site, best score last so the one to work on
 * comes first; a report that could not be read says so in one row. No report
 * is no row: the view then shows its welcome, which offers the audit.
 *
 * @param sites - The reports found in the workspace.
 *
 * @returns The rows.
 */
export function readyNodes(sites: readonly ReadySite[]): ProductNode[] {
  const read = sites
    .filter(
      (site): site is { folder: string; audit: ReadyAudit } => "audit" in site,
    )
    .sort(
      (a, b) =>
        a.audit.score - b.audit.score ||
        a.audit.domain.localeCompare(b.audit.domain),
    );
  const problems = sites.filter(
    (site): site is { folder: string; problem: string } => "problem" in site,
  );
  return [
    ...read.map(siteNode),
    ...problems.map((site) =>
      noteNode(`ready:${site.folder}:problem`, site.problem, true),
    ),
  ];
}

/**
 * The site the workspace is the source of: the one the setting names, else
 * the only one audited.
 *
 * @param audits - The audits read in the workspace.
 * @param settingUrl - `datalayer.agentReady.url`, empty when not set.
 *
 * @returns The audit, or nothing when the setting names none and several were audited.
 */
export function workspaceAudit(
  audits: readonly ReadyAudit[],
  settingUrl: string,
): ReadyAudit | undefined {
  const named = siteUrlOf(settingUrl);
  if ("url" in named) {
    const host = new URL(named.url).hostname;
    return audits.find(
      (audit) => audit.domain === host || audit.url === named.url,
    );
  }
  return audits.length === 1 ? audits[0] : undefined;
}

/**
 * A path as it is compared: forward slashes, no slash at its end.
 *
 * @param fsPath - A folder's path, as the editor gives it.
 *
 * @returns The path, comparable.
 */
function comparable(fsPath: string): string {
  return fsPath.replace(/\\/g, "/").replace(/\/+$/, "");
}

/**
 * The audit whose failed checks are said on the files of one workspace
 * folder: picked among the reports written in that folder only
 * (`<folder>/agent-ready-reports/<domain>`), with that folder's own
 * setting. A report of another folder of the workspace is another site's:
 * it neither says its checks here nor hides this folder's.
 *
 * @param sites - Every report read in the workspace.
 * @param root - The workspace folder's path.
 * @param settingUrl - `datalayer.agentReady.url`, as that folder reads it.
 *
 * @returns The audit, or nothing when the folder holds none that is its site's.
 */
export function folderAudit(
  sites: readonly ReadySite[],
  root: string,
  settingUrl: string,
): ReadyAudit | undefined {
  const reports = `${comparable(root)}/${READY_REPORTS_DIR}/`;
  const audits = sites.flatMap((site) => {
    const folder = comparable(site.folder);
    return "audit" in site &&
      folder.startsWith(reports) &&
      !folder.slice(reports.length).includes("/")
      ? [site.audit]
      : [];
  });
  return workspaceAudit(audits, settingUrl);
}

/**
 * The files of a site's source the checks are about, by the path each is
 * served at.
 */
export const READY_CHECK_FILES: Readonly<Record<string, string>> = {
  "robots-txt": "robots.txt",
  "robots-ai-policy": "robots.txt",
  "search-bots-allowed": "robots.txt",
  "user-agents-allowed": "robots.txt",
  "llms-txt": "llms.txt",
  "llms-txt-format": "llms.txt",
  "llms-txt-links": "llms.txt",
  "llms-txt-linked": "llms.txt",
  "llms-full-txt": "llms-full.txt",
  sitemap: "sitemap.xml",
  "sitemap-lastmod": "sitemap.xml",
  "pricing-md": "pricing.md",
  "api-catalog": ".well-known/api-catalog",
  "mcp-server-card": ".well-known/mcp/server-card.json",
  "ai-catalog": ".well-known/ai-catalog.json",
  ard: ".well-known/ard.json",
};

/** What a check found about a file of the site's source. */
export interface ReadyFinding {
  /** The path the file is served at (`robots.txt`, `.well-known/api-catalog`). */
  file: string;
  checkId: string;
  /** A failed check is an error, a partial one a warning. */
  severity: "error" | "warning";
  message: string;
  specUrl: string;
}

/**
 * What an audit found about the files a site's source holds: each failed or
 * partial check that is about one file, with what the engine says to do.
 *
 * @param audit - The audit of the site the workspace is the source of.
 *
 * @returns The findings, in the report's order.
 */
export function readyFindings(audit: ReadyAudit): ReadyFinding[] {
  const findings: ReadyFinding[] = [];
  for (const layer of audit.layers) {
    for (const check of layer.checks) {
      const file = READY_CHECK_FILES[check.id];
      if (!file || (check.status !== "fail" && check.status !== "warning")) {
        continue;
      }
      findings.push({
        file,
        checkId: check.id,
        severity: check.status === "fail" ? "error" : "warning",
        message: [
          `${check.name} (${audit.domain}, ${gainSaid(check.estScoreGain)}): ${check.details}`,
          check.recommendation,
        ]
          .filter(Boolean)
          .join(" "),
        specUrl: check.specUrl,
      });
    }
  }
  return findings;
}

/**
 * Whether a workspace file is the one a finding is about: it ends with the
 * path the file is served at (`public/robots.txt` is `robots.txt`).
 *
 * @param relativePath - The file's path in the workspace, with forward slashes.
 * @param served - The path the file is served at.
 *
 * @returns Whether they are the same file.
 */
export function servesAt(relativePath: string, served: string): boolean {
  return relativePath === served || relativePath.endsWith(`/${served}`);
}

/**
 * The sentence an audit ends with, for the notification.
 *
 * @param audit - The audit just read.
 *
 * @returns The score, and the score with an agent server when it is higher.
 */
export function auditedSentence(audit: ReadyAudit): string {
  const withServer =
    audit.scoreWithAgentServer === null
      ? ""
      : ` With an agent server on the site: ${audit.scoreWithAgentServer}/${audit.scoreMax}.`;
  return `${audit.domain} scores ${scoreSaid(audit)} for AI agents.${withServer}`;
}
