/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three products at a glance: what the status bar says (the last score,
 * the calls waiting), the steps to get set up, the Home page's overview and
 * the commands its buttons may run, and a view's rows from its places.
 */

import { describe, expect, it } from "vitest";

import { auditOf, type ReadySite } from "../../products/agentReady";
import type { ServerPage, ServerRead } from "../../products/agentServer";
import {
  homeOverview,
  lastAudit,
  overviewCommands,
  type OverviewFacts,
  PRODUCT_VIEWS,
  productsStatus,
  setupSaid,
  setupSteps,
} from "../../products/overview";
import { placedNodes, type ProductNode } from "../../products/productNode";
import { countNodes, type HomeNode } from "../../ui/home/homeSnapshot";

const site = (
  domain: string,
  score: number,
  withServer: number | null,
  scannedAt: string,
): ReadySite => ({
  folder: `/w/agent-ready-reports/${domain}`,
  audit: auditOf({
    url: `https://${domain}`,
    domain,
    reports: [
      {
        score,
        scannedAt,
        scoreWithAgentServer: withServer,
        layers: [],
        topFixes: [
          { id: "mcp-server", layer: "usability", closedByAgentServer: true },
          { id: "llms-txt", layer: "discovery" },
        ],
      },
    ],
  }),
});

const page = (waiting: number): ServerPage => ({
  name: "Acme",
  description: "",
  origin: "https://example.com",
  upstream: "",
  version: "",
  documents: [],
  addresses: [],
  actions: [],
  counts: { allow: 4, ask: 2, deny: 1, pending: waiting },
  markdown: false,
  enrichment: null,
  reportingTo: "",
  pending: Array.from({ length: waiting }, (_, index) => ({
    id: `apr_${index}`,
    request: {
      channel: "mcp",
      method: "POST",
      path: "/api/orders",
      tool: "placeOrder",
      subject: "",
      actionClass: "buy",
    },
    reason: "",
    created: `2026-01-01T10:00:0${index}Z`,
    status: "pending",
    decided: "",
  })),
  recent: [],
  activity: [],
});

const CONSOLE = "http://127.0.0.1:8771";
const running = (waiting: number): ServerRead => ({
  page: page(waiting),
  consoleUrl: CONSOLE,
});
const stopped: ServerRead = {
  problem: "No Agent Server answers.",
  consoleUrl: CONSOLE,
  stopped: true,
};

const facts = (over: Partial<OverviewFacts> = {}): OverviewFacts => ({
  sites: [],
  settingUrl: "",
  server: stopped,
  signedIn: false,
  configured: false,
  ...over,
});

describe("the audit the products speak of", () => {
  const shop = site("shop.example.com", 47, 63, "2026-01-02T10:00:00Z");
  const blog = site("blog.example.com", 80, null, "2026-01-03T10:00:00Z");

  it("is the one the setting names, else the last one run", () => {
    expect(lastAudit([shop, blog], "shop.example.com")?.domain).toBe(
      "shop.example.com",
    );
    expect(lastAudit([shop, blog], "")?.domain).toBe("blog.example.com");
    expect(lastAudit([shop], "")?.domain).toBe("shop.example.com");
  });

  it("is none without a report read", () => {
    expect(lastAudit([], "")).toBeUndefined();
    expect(
      lastAudit([{ folder: "/r", problem: "not a report" }], ""),
    ).toBeUndefined();
  });
});

describe("the status bar", () => {
  const shop = site("shop.example.com", 47, 63, "2026-01-02T10:00:00Z");
  const audit = "audit" in shop ? shop.audit : undefined;

  it("says nothing before an audit and while no Agent Server answers", () => {
    expect(productsStatus(undefined, stopped)).toEqual({});
  });

  it("says the last score, with the one an agent server would give", () => {
    const { score, approvals } = productsStatus(audit, stopped);
    expect(score?.text).toBe(`$(dashboard) 47/${audit?.scoreMax}`);
    expect(score?.tooltip).toContain("shop.example.com");
    expect(score?.tooltip).toContain(
      `With an agent server: 63/${audit?.scoreMax}.`,
    );
    expect(score?.attention).toBe(false);
    expect(approvals).toBeUndefined();
  });

  it("counts the calls waiting, asking for attention only when some wait", () => {
    expect(productsStatus(undefined, running(0)).approvals).toMatchObject({
      text: "$(bell) 0",
      attention: false,
    });
    const two = productsStatus(undefined, running(2)).approvals;
    expect(two).toMatchObject({ text: "$(bell-dot) 2", attention: true });
    expect(two?.tooltip).toContain("2 calls of Acme wait for you");
    expect(productsStatus(undefined, running(1)).approvals?.tooltip).toContain(
      "1 call of Acme waits for you",
    );
  });
});

describe("the steps to get set up", () => {
  it("are to measure, sign in, run an agent and serve, each with its command", () => {
    const steps = setupSteps(facts());
    expect(steps.map((step) => [step.key, step.command, step.state])).toEqual([
      ["measure", "datalayer.agentReady.audit", "todo"],
      ["signin", "datalayer.login", "todo"],
      ["agent", "datalayer.createAgent", "unknown"],
      ["serve", "datalayer.agentServer.start", "todo"],
    ]);
    expect(setupSaid(steps)).toBe("0 of 4 done; sign in to check the rest.");
  });

  it("are done as the facts say", () => {
    const steps = setupSteps(
      facts({
        sites: [site("shop.example.com", 47, 63, "2026-01-02T10:00:00Z")],
        signedIn: true,
        agents: 0,
        server: running(0),
      }),
    );
    expect(steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "todo",
      "done",
    ]);
    expect(setupSaid(steps)).toBe("3 of 4 done");
    const all = setupSteps(
      facts({
        sites: [site("shop.example.com", 47, 63, "2026-01-02T10:00:00Z")],
        signedIn: true,
        agents: 2,
        server: running(0),
      }),
    );
    expect(setupSaid(all)).toBe("All done.");
  });

  it("say the workspace's agent-server.yaml when there is one", () => {
    const serve = (configured: boolean): string =>
      setupSteps(facts({ configured })).find((step) => step.key === "serve")
        ?.says ?? "";
    expect(serve(true)).toContain("Your agent-server.yaml is here");
    expect(serve(false)).toContain("Write an agent-server.yaml");
  });
});

describe("the Home page's overview", () => {
  it("is the three products, in order, each with its view", () => {
    const overview = homeOverview(facts());
    expect(
      overview.products.map((product) => [product.name, product.view]),
    ).toEqual([
      ["Agent Ready", PRODUCT_VIEWS.ready],
      ["Agent Studio", PRODUCT_VIEWS.studio],
      ["Agent Server", PRODUCT_VIEWS.server],
    ]);
    expect(overview.score).toBeNull();
    expect(overview.products.every((product) => product.actions.length)).toBe(
      true,
    );
  });

  it("says the score today beside the score with an agent server", () => {
    const overview = homeOverview(
      facts({
        sites: [site("shop.example.com", 47, 63, "2026-01-02T10:00:00Z")],
      }),
    );
    expect(overview.score).toMatchObject({
      domain: "shop.example.com",
      score: 47,
      withAgentServer: 63,
      closedByAgentServer: 1,
    });
    expect(overview.products[0]?.figures.map((figure) => figure.value)).toEqual(
      ["47", "2", "1"],
    );
  });

  it("shows no second score when an agent server would not raise it", () => {
    const overview = homeOverview(
      facts({
        sites: [site("blog.example.com", 80, null, "2026-01-03T10:00:00Z")],
      }),
    );
    expect(overview.score?.withAgentServer).toBeNull();
  });

  it("counts the running agents and the sessions under Agent Server, the agents only when signed in", () => {
    const [, studioOut, serverOut] = homeOverview(
      facts({ agents: 3, sessions: 2 }),
    ).products;
    expect(serverOut?.figures.map((figure) => figure.says)).toEqual([
      "sessions",
    ]);
    expect(studioOut?.figures).toEqual([]);
    expect(studioOut?.actions[0]?.command).toBe("datalayer.login");
    const [, studio, server] = homeOverview(
      facts({ signedIn: true, agents: 1, sessions: 2 }),
    ).products;
    expect(
      server?.figures.map((figure) => `${figure.value} ${figure.says}`),
    ).toEqual(["1 agent running", "2 sessions"]);
    // Agent Studio is what is built: it counts nothing that runs.
    expect(studio?.figures).toEqual([]);
    expect(studio?.actions[0]?.command).toBe("datalayer.createAgent");
  });

  it("counts the person's own agents under Agent Studio once its view read them, signed in only", () => {
    const said = (overrides: Parameters<typeof facts>[0]): string[] =>
      (homeOverview(facts(overrides)).products[1]?.figures ?? []).map(
        (figure) => `${figure.value} ${figure.says}`,
      );
    expect(said({ signedIn: true })).toEqual([]);
    expect(said({ signedIn: true, ownAgents: 0 })).toEqual([
      "0 agents of yours",
    ]);
    expect(said({ signedIn: true, ownAgents: 1 })).toEqual([
      "1 agent of yours",
    ]);
    expect(said({ signedIn: false, ownAgents: 4 })).toEqual([]);
  });

  it("says where the spaces are: in Home, no longer in Agent Studio", () => {
    const overview = homeOverview(facts({ signedIn: true }));
    const signin = overview.steps.find((step) => step.key === "signin");
    expect(signin?.says).toContain("your spaces are in Home");
    expect(overview.products[1]?.says).not.toMatch(/spaces/i);
  });

  it("counts them after the Agent Server's own figures while one runs here", () => {
    const server = homeOverview(
      facts({ signedIn: true, agents: 1, sessions: 2, server: running(2) }),
    ).products[2];
    expect(server?.figures.map((figure) => figure.value)).toEqual([
      "2",
      "0",
      "7",
      "1",
      "2",
    ]);
  });

  it("counts what the Agent Server decided while one runs, else offers to start it", () => {
    const on = homeOverview(facts({ server: running(2) })).products[2];
    expect(on?.figures.map((figure) => figure.value)).toEqual(["2", "0", "7"]);
    expect(on?.actions.map((action) => action.command)).toEqual([
      "datalayer.agentServer.openConsole",
    ]);
    const off = homeOverview(facts({ configured: true })).products[2];
    expect(off?.figures).toEqual([]);
    expect(off?.actions.map((action) => action.command)).toEqual([
      "datalayer.agentServer.start",
      "datalayer.agentServer.check",
    ]);
  });

  it("lets its buttons run the commands it names and no other", () => {
    const allowed = overviewCommands(homeOverview(facts()));
    expect(allowed.has("datalayer.agentReady.audit")).toBe(true);
    expect(allowed.has("datalayerAgentStudio.focus")).toBe(true);
    expect(allowed.has("datalayer.logout")).toBe(false);
    expect(allowed.has("workbench.action.terminal.new")).toBe(false);
  });
});

describe("a view's rows from its places", () => {
  const row = (id: string): ProductNode => ({ id, label: id, icon: "globe" });

  it("are the place's own rows when there is one place", () => {
    expect(
      placedNodes("ready", [
        {
          id: "local",
          label: "This workspace",
          icon: "folder",
          nodes: [row("a")],
        },
      ]).map((node) => node.id),
    ).toEqual(["a"]);
  });

  it("are a row per place when there are several", () => {
    const rows = placedNodes("ready", [
      {
        id: "local",
        label: "This workspace",
        icon: "folder",
        nodes: [row("a")],
      },
      {
        id: "datalayer",
        label: "On Datalayer",
        icon: "cloud",
        nodes: [row("b")],
      },
    ]);
    expect(
      rows.map((node) => [node.id, node.label, node.context, node.expanded]),
    ).toEqual([
      ["ready:place:local", "This workspace", "place-local", true],
      ["ready:place:datalayer", "On Datalayer", "place-datalayer", true],
    ]);
    expect(rows[1]?.children?.map((node) => node.id)).toEqual(["b"]);
  });
});

describe("the rows counted for the overview", () => {
  const node = (contextValue: string, children: HomeNode[] = []): HomeNode => ({
    key: contextValue,
    label: contextValue,
    contextValue,
    expanded: true,
    children,
    more: false,
  });

  it("are counted at any depth", () => {
    const nodes = [
      node("server-agents", [node("runtime"), node("runtime")]),
      node("server-sessions", [
        node("place", [node("session-open-local"), node("note")]),
      ]),
    ];
    expect(countNodes(nodes, (context) => context === "runtime")).toBe(2);
    expect(countNodes(nodes, (context) => context.startsWith("session-"))).toBe(
      1,
    );
  });
});
