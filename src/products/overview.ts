/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three products at a glance, the pure part: what the status bar says
 * (the last Agent Ready score, the calls waiting at the Agent Server) and
 * what the Home page's overview shows (the score today beside the score
 * with an agent server, the steps to get set up, then Agent Ready, Agent
 * Studio and Agent Server each as a card with its figures and its actions).
 *
 * Every figure is read from what the views already read: the engine's
 * reports, the Agent Server's console, the sidebar's own rows. Nothing is
 * worked out here but what is counted.
 *
 * Pure: no `vscode`. `services/ui/productsStatusBar.ts` and
 * `commands/home.ts` draw what this builds.
 *
 * @module products/overview
 */

import {
  type ReadyAudit,
  type ReadySite,
  scoreSaid,
  workspaceAudit,
} from "./agentReady";
import type { ServerRead } from "./agentServer";

/** The sidebar's view of each product. */
export const PRODUCT_VIEWS = {
  ready: "datalayerAgentReady",
  studio: "datalayerAgentStudio",
  server: "datalayerAgentServer",
} as const;

/** A product's key. */
export type ProductKey = keyof typeof PRODUCT_VIEWS;

/**
 * The audit the status bar and the Home page speak of: the one of the site
 * the workspace is the source of, else the last one run.
 *
 * @param sites - The reports read in the workspace.
 * @param settingUrl - `datalayer.agentReady.url`, empty when not set.
 *
 * @returns The audit, or nothing when no website was audited.
 */
export function lastAudit(
  sites: readonly ReadySite[],
  settingUrl: string,
): ReadyAudit | undefined {
  const audits = sites.flatMap((site) => ("audit" in site ? [site.audit] : []));
  return (
    workspaceAudit(audits, settingUrl) ??
    [...audits].sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))[0]
  );
}

/** One item of the status bar. */
export interface StatusItem {
  /** The item's text, with its codicon. */
  text: string;
  tooltip: string;
  /** Whether the item asks for attention (a warning background). */
  attention: boolean;
}

/** What the status bar says of the products; an item not said is hidden. */
export interface ProductsStatus {
  /** The last Agent Ready score; a click opens the Agent Ready view. */
  score?: StatusItem;
  /** The calls waiting at the Agent Server; a click opens the Agent Server view. */
  approvals?: StatusItem;
}

/**
 * What the status bar says: the last score while a website was audited, the
 * calls waiting while an Agent Server answers.
 *
 * @param audit - The audit the status bar speaks of, when there is one.
 * @param server - What the Agent Server's console answered.
 * @param onDatalayer - How many calls wait for the person on Datalayer.
 *
 * @returns The items to show.
 */
export function productsStatus(
  audit: ReadyAudit | undefined,
  server: ServerRead,
  onDatalayer = 0,
): ProductsStatus {
  const status: ProductsStatus = {};
  if (audit) {
    const withServer =
      audit.scoreWithAgentServer !== null &&
      audit.scoreWithAgentServer > audit.score
        ? ` With an agent server: ${audit.scoreWithAgentServer}/${audit.scoreMax}.`
        : "";
    status.score = {
      text: `$(dashboard) ${audit.score}/${audit.scoreMax}`,
      tooltip: `Agent Ready: ${audit.domain} scores ${scoreSaid(audit)} for AI agents.${withServer} Click to open Agent Ready.`,
      attention: false,
    };
  }
  if ("page" in server || onDatalayer > 0) {
    const here = "page" in server ? server.page.pending.length : 0;
    const waiting = here + onDatalayer;
    const said = (count: number, where: string): string =>
      `${count} call${count === 1 ? "" : "s"} ${where} wait${count === 1 ? "s" : ""} for you`;
    const parts = [
      "page" in server && here ? said(here, `of ${server.page.name}`) : "",
      onDatalayer ? said(onDatalayer, "on Datalayer") : "",
    ].filter(Boolean);
    status.approvals = {
      text: `$(${waiting ? "bell-dot" : "bell"}) ${waiting}`,
      tooltip: parts.length
        ? `Agent Server: ${parts.join(", ")}. Click to grant or refuse.`
        : `Agent Server: ${"page" in server ? server.page.name : "your site"} is running, no call waits for you. Click to open Agent Server.`,
      attention: waiting > 0,
    };
  }
  return status;
}

/** Where a step stands: done, to do, or not known (signed out). */
export type SetupState = "done" | "todo" | "unknown";

/** One step to get set up, with the command that does it. */
export interface SetupStep {
  key: "measure" | "signin" | "agent" | "serve";
  name: string;
  says: string;
  /** The button's words. */
  act: string;
  /** The command the button runs. */
  command: string;
  state: SetupState;
}

/** What is known of the person's set-up. */
export interface OverviewFacts {
  /** The reports read in the workspace. */
  sites: readonly ReadySite[];
  /** `datalayer.agentReady.url`. */
  settingUrl: string;
  /** What the Agent Server's console answered. */
  server: ServerRead;
  /** Whether the person is signed in to Datalayer. */
  signedIn: boolean;
  /** The person's agents running, as the sidebar lists them; unknown when signed out. */
  agents?: number;
  /** The person's sessions, as the sidebar lists them. */
  sessions?: number;
  /** Whether the workspace holds an `agent-server.yaml`. */
  configured: boolean;
  /** How many calls wait for the person on Datalayer; none when signed out. */
  waitingOnDatalayer?: number;
  /** The person's own agents, once the Agent Studio view read them; unknown before, and when signed out. */
  ownAgents?: number;
}

/** A figure of a card: a value and what it counts. */
export interface OverviewFigure {
  value: string;
  says: string;
}

/** A button of a card. */
export interface OverviewAction {
  label: string;
  command: string;
}

/** One product, as a card. */
export interface ProductCard {
  key: ProductKey;
  name: string;
  /** What the product is for, in one sentence. */
  says: string;
  /** A codicon id. */
  icon: string;
  /** The sidebar view the card opens. */
  view: string;
  figures: OverviewFigure[];
  actions: OverviewAction[];
}

/** The score panel: today, and with an agent server when that is higher. */
export interface OverviewScore {
  domain: string;
  score: number;
  scoreMax: number;
  grade: string;
  /** The engine's verdict, in its words. */
  verdict: string;
  at: string;
  /** Null when an agent server would not raise the score: no second figure. */
  withAgentServer: number | null;
  /** How many of the fixes to do first an agent server closes. */
  closedByAgentServer: number;
}

/** The Home page's overview. */
export interface HomeOverview {
  /** Null until a website was audited. */
  score: OverviewScore | null;
  steps: SetupStep[];
  /** `2 of 4 done`. */
  setupSays: string;
  products: ProductCard[];
}

/**
 * The steps to get set up, in order: measure, sign in, an agent, the Agent
 * Server in front of the website.
 *
 * @param facts - What is known of the person's set-up.
 *
 * @returns The steps, each done, to do, or not known.
 */
export function setupSteps(facts: OverviewFacts): SetupStep[] {
  const measured = facts.sites.some((site) => "audit" in site);
  const serving = "page" in facts.server;
  return [
    {
      key: "measure",
      name: "Measure your website",
      says: "Agent Ready scores how AI agents find, read, use and pay it, and lists what to fix first.",
      act: "Audit a Website",
      command: "datalayer.agentReady.audit",
      state: measured ? "done" : "todo",
    },
    {
      key: "signin",
      name: "Sign in to Datalayer",
      says: "Once you are signed in, your spaces are in Home, your agents, scenes, stages and battles in Agent Studio, your running agents and their sessions in Agent Server.",
      act: "Sign In",
      command: "datalayer.login",
      state: facts.signedIn ? "done" : "todo",
    },
    {
      key: "agent",
      name: "Run an agent",
      says: "Create an agent in Agent Studio and talk to it in the Datalayer Chat.",
      act: "Create an Agent",
      command: "datalayer.createAgent",
      state:
        !facts.signedIn || facts.agents === undefined
          ? "unknown"
          : facts.agents > 0
            ? "done"
            : "todo",
    },
    {
      key: "serve",
      name: "Put Agent Server in front of your website",
      says: facts.configured
        ? "Your agent-server.yaml is here: start the Agent Server, and agents get your files, your pages as Markdown and your actions, each decided by your policy."
        : "Write an agent-server.yaml beside your site, then start the Agent Server: agents get your files, your pages as Markdown and your actions, each decided by your policy.",
      act: "Start the Agent Server",
      command: "datalayer.agentServer.start",
      state: serving ? "done" : "todo",
    },
  ];
}

/**
 * How far the set-up is, in words.
 *
 * @param steps - Each one done, to do, or not known.
 *
 * @returns `All done.`, or how many are, saying when some are not known.
 */
export function setupSaid(steps: readonly SetupStep[]): string {
  const done = steps.filter((step) => step.state === "done").length;
  if (done === steps.length) {
    return "All done.";
  }
  return steps.some((step) => step.state === "unknown")
    ? `${done} of ${steps.length} done; sign in to check the rest.`
    : `${done} of ${steps.length} done`;
}

/**
 * A count with its noun: `1 website`, `3 websites`.
 *
 * @param count - How many.
 * @param one - The noun for one.
 * @param many - The noun for several.
 *
 * @returns The noun that fits.
 */
function noun(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/**
 * The Home page's overview: the score, the steps, the three products.
 *
 * @param facts - What is known of the person's set-up.
 *
 * @returns What the page draws.
 */
export function homeOverview(facts: OverviewFacts): HomeOverview {
  const audit = lastAudit(facts.sites, facts.settingUrl);
  const audited = facts.sites.filter((site) => "audit" in site).length;
  const steps = setupSteps(facts);
  const ready: ProductCard = {
    key: "ready",
    name: "Agent Ready",
    says: "How well an AI agent can find, read, use and pay your website, out of 100, and what to fix first.",
    icon: "dashboard",
    view: PRODUCT_VIEWS.ready,
    figures: audit
      ? [
          {
            value: `${audit.score}`,
            says: `out of ${audit.scoreMax} for ${audit.domain}`,
          },
          {
            value: `${audit.topFixes.length}`,
            says: noun(
              audit.topFixes.length,
              "fix to do first",
              "fixes to do first",
            ),
          },
          {
            value: `${audited}`,
            says: noun(audited, "website audited", "websites audited"),
          },
        ]
      : [],
    actions: [
      { label: "Audit a Website", command: "datalayer.agentReady.audit" },
      ...(audit
        ? [
            {
              label: "Write the Fix Prompt",
              command: "datalayer.agentReady.fix",
            },
          ]
        : []),
    ],
  };
  const studio: ProductCard = {
    key: "studio",
    name: "Agent Studio",
    says: "Build your agents, set the scene, put them on stage: your agents, the scenes, the stages, the battles and their rankings, as the Studio on datalayer.ai shows them.",
    icon: "hubot",
    view: PRODUCT_VIEWS.studio,
    figures:
      facts.signedIn && facts.ownAgents !== undefined
        ? [
            {
              value: `${facts.ownAgents}`,
              says: noun(facts.ownAgents, "agent of yours", "agents of yours"),
            },
          ]
        : [],
    actions: facts.signedIn
      ? [
          { label: "Create an Agent", command: "datalayer.createAgent" },
          { label: "Open the Chat", command: "datalayer.agentChat.focus" },
        ]
      : [
          { label: "Sign In", command: "datalayer.login" },
          {
            label: "Start a Coding Agent Here",
            command: "datalayer.sessions.startHere",
          },
        ],
  };
  const page = "page" in facts.server ? facts.server.page : undefined;
  const onDatalayer = facts.waitingOnDatalayer ?? 0;
  // What runs and what is said to it: the running agents and the sessions.
  const running: OverviewFigure[] = [
    ...(facts.signedIn && facts.agents !== undefined
      ? [
          {
            value: `${facts.agents}`,
            says: noun(facts.agents, "agent running", "agents running"),
          },
        ]
      : []),
    ...(facts.sessions !== undefined
      ? [
          {
            value: `${facts.sessions}`,
            says: noun(facts.sessions, "session", "sessions"),
          },
        ]
      : []),
  ];
  const server: ProductCard = {
    key: "server",
    name: "Agent Server",
    says: "What runs and what is said to it: your running agents and their sessions, and, in front of your website and your API, every call an agent makes, decided by your policy.",
    icon: "server",
    view: PRODUCT_VIEWS.server,
    figures: [
      ...(page
        ? [
            {
              value: `${page.pending.length + onDatalayer}`,
              says: noun(
                page.pending.length + onDatalayer,
                "call waits for you",
                "calls wait for you",
              ),
            },
            {
              value: `${page.actions.length}`,
              says: noun(
                page.actions.length,
                "action agents can call",
                "actions agents can call",
              ),
            },
            {
              value: `${page.counts.allow + page.counts.ask + page.counts.deny}`,
              says: "calls decided since it started",
            },
          ]
        : onDatalayer
          ? [
              {
                value: `${onDatalayer}`,
                says: noun(
                  onDatalayer,
                  "call waits for you on Datalayer",
                  "calls wait for you on Datalayer",
                ),
              },
            ]
          : []),
      ...running,
    ],
    actions: page
      ? [
          {
            label: "Open the Console",
            command: "datalayer.agentServer.openConsole",
          },
        ]
      : [
          {
            label: "Start the Agent Server",
            command: "datalayer.agentServer.start",
          },
          ...(facts.configured
            ? [
                {
                  label: "Check agent-server.yaml",
                  command: "datalayer.agentServer.check",
                },
              ]
            : []),
        ],
  };
  return {
    score: audit
      ? {
          domain: audit.domain,
          score: audit.score,
          scoreMax: audit.scoreMax,
          grade: audit.grade,
          verdict: audit.verdict,
          at: audit.scannedAt,
          withAgentServer:
            audit.scoreWithAgentServer !== null &&
            audit.scoreWithAgentServer > audit.score
              ? audit.scoreWithAgentServer
              : null,
          closedByAgentServer: audit.topFixes.filter(
            (fix) => fix.closedByAgentServer,
          ).length,
        }
      : null,
    steps,
    setupSays: setupSaid(steps),
    products: [ready, studio, server],
  };
}

/**
 * Every command the overview's buttons may run: the page asks the host for
 * one of these, never for a command of its own choosing.
 *
 * @param overview - The overview as sent to the page.
 *
 * @returns The command ids.
 */
export function overviewCommands(overview: HomeOverview): Set<string> {
  return new Set([
    ...overview.steps.map((step) => step.command),
    ...overview.products.flatMap((product) =>
      product.actions.map((action) => action.command),
    ),
    ...overview.products.map((product) => `${product.view}.focus`),
  ]);
}
