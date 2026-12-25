/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready and Agent Server on Datalayer beside this machine's, the pure
 * part: the hosted rows, the views by place (signed out, signed in), the
 * calls counted and those that started to wait.
 */

import type {
  ReadyAuditSummary,
  ReadySite as HostedSite,
} from "@datalayer/agent-ready/client";
import type {
  ServerTraffic,
  ShieldHold,
  ShieldTool,
  Site,
} from "@datalayer/agent-server/client";
import { describe, expect, it } from "vitest";

import { auditOf } from "../../products/agentReady";
import {
  hostedAuditRunning,
  type HostedReady,
  hostedReadyNodes,
  hostedScoreSaid,
  readyViewNodes,
} from "../../products/agentReadyHosted";
import type { ServerRead } from "../../products/agentServer";
import {
  arrivedHolds,
  type HostedServer,
  hostedServerNodes,
  hostedWaiting,
  serverViewNodes,
  waitingCount,
} from "../../products/agentServerHosted";
import { productsStatus } from "../../products/overview";
import { type Hosted, SIGNED_OUT } from "../../products/productNode";

const audit = (over: Partial<ReadyAuditSummary> = {}): ReadyAuditSummary => ({
  uid: "a1",
  siteUid: "s1",
  url: "https://shop.example.com",
  domain: "shop.example.com",
  state: "done",
  reason: "",
  score: 47,
  scoreWithAgentServer: 63,
  grade: "D",
  trigger: "person",
  createdAt: "2026-01-02T10:00:00Z",
  finishedAt: "2026-01-02T10:01:00Z",
  ...over,
});

const hostedSite = (over: Partial<HostedSite> = {}): HostedSite => ({
  uid: "s1",
  url: "https://shop.example.com",
  domain: "shop.example.com",
  role: "own",
  target: null,
  createdAt: "2026-01-01T00:00:00Z",
  auditStartedAt: null,
  latest: audit(),
  ...over,
});

const ready = (value: HostedReady): Hosted<HostedReady> => ({
  state: "read",
  value,
});

const local = [
  {
    folder: "/w/agent-ready-reports/here.example",
    audit: auditOf({
      url: "https://here.example",
      domain: "here.example",
      reports: [{ score: 30, layers: [], topFixes: [] }],
    }),
  },
];

describe("Agent Ready on Datalayer", () => {
  it("says an audit's score, or where it stands", () => {
    expect(hostedScoreSaid(audit())).toBe("47/100 · D");
    expect(hostedScoreSaid(audit({ state: "running", score: null }))).toBe(
      "auditing…",
    );
    expect(hostedScoreSaid(audit({ state: "failed", score: null }))).toBe(
      "audit failed",
    );
  });

  it("lists each website with its score, the score with an agent server and its past audits", () => {
    const rows = hostedReadyNodes(
      ready({
        sites: [hostedSite({ target: 80 })],
        audits: [
          audit(),
          audit({
            uid: "a0",
            score: 40,
            grade: "E",
            trigger: "weekly",
            finishedAt: "2025-12-26T10:00:00Z",
          }),
          audit({ uid: "other", siteUid: "s2" }),
        ],
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      label: "shop.example.com",
      description: "47/100 · D",
      context: "ready-hosted-site",
      target: { siteUid: "s1", url: "https://shop.example.com" },
    });
    expect(
      rows[0]?.children?.map((row) => [row.label, row.description]),
    ).toEqual([
      ["With an agent server", "63/100 · +16 pts"],
      ["Target", "80/100"],
      ["Past audits", "2"],
    ]);
    expect(
      rows[0]?.children?.[2]?.children?.map((row) => [
        row.label,
        row.description,
      ]),
    ).toEqual([
      ["2026-01-02", "47/100 · D"],
      ["2025-12-26", "40/100 · E · weekly"],
    ]);
  });

  it("puts the person's own websites first, the lowest score first, and marks a running audit", () => {
    const rows = hostedReadyNodes(
      ready({
        sites: [
          hostedSite({ uid: "p", domain: "peer.example", role: "peer" }),
          hostedSite({
            uid: "b",
            domain: "b.example",
            latest: audit({ score: 90 }),
          }),
          hostedSite({
            uid: "r",
            domain: "r.example",
            latest: audit({ state: "running", score: null }),
          }),
        ],
        audits: [],
      }),
    );
    expect(rows.map((row) => [row.label, row.description])).toEqual([
      ["r.example", "auditing…"],
      ["b.example", "90/100 · D"],
      ["peer.example", "47/100 · D · compared with yours"],
    ]);
    expect(rows[0]?.context).toBe("ready-hosted-site-running");
  });

  it("says so when no website is followed, and the service's sentence when it refuses", () => {
    expect(hostedReadyNodes(ready({ sites: [], audits: [] }))).toMatchObject([
      { context: "note" },
    ]);
    expect(
      hostedReadyNodes({ state: "problem", problem: "Not allowed." }),
    ).toMatchObject([{ label: "Not allowed.", context: "note-problem" }]);
    expect(hostedReadyNodes(SIGNED_OUT)).toEqual([]);
  });

  it("knows an audit runs, to read again until it has finished", () => {
    expect(
      hostedAuditRunning(ready({ sites: [hostedSite()], audits: [] })),
    ).toBe(false);
    expect(
      hostedAuditRunning(
        ready({
          sites: [hostedSite({ latest: audit({ state: "running" }) })],
          audits: [],
        }),
      ),
    ).toBe(true);
    expect(hostedAuditRunning(SIGNED_OUT)).toBe(false);
  });
});

describe("the Agent Ready view, by place", () => {
  it("signed out, is this machine's audits and one row that offers the sign-in", () => {
    const rows = readyViewNodes({ local, hosted: SIGNED_OUT });
    expect(rows.map((row) => row.label)).toEqual([
      "here.example",
      "Sign in to see the websites you follow on Datalayer",
    ]);
    expect(rows[1]).toMatchObject({
      context: "product-sign-in",
      command: { id: "datalayer.login" },
    });
  });

  it("signed out with nothing audited, is empty: the welcome offers the audit and the sign-in", () => {
    expect(readyViewNodes({ local: [], hosted: SIGNED_OUT })).toEqual([]);
  });

  it("signed in, is This workspace and On Datalayer, each with its own", () => {
    const rows = readyViewNodes({
      local,
      hosted: ready({ sites: [hostedSite()], audits: [] }),
    });
    expect(rows.map((row) => [row.label, row.context])).toEqual([
      ["This workspace", "place-local"],
      ["On Datalayer", "place-datalayer"],
    ]);
    expect(rows[0]?.children?.map((row) => row.label)).toEqual([
      "here.example",
    ]);
    expect(rows[1]?.children?.map((row) => row.label)).toEqual([
      "shop.example.com",
    ]);
  });

  it("signed in with nothing audited here, offers the audit in its place", () => {
    const rows = readyViewNodes({
      local: [],
      hosted: ready({ sites: [hostedSite()], audits: [] }),
    });
    expect(rows[0]?.children).toMatchObject([
      { command: { id: "datalayer.agentReady.audit" } },
    ]);
  });
});

const hold = (over: Partial<ShieldHold> = {}): ShieldHold => ({
  id: "h1",
  kind: "step_up",
  status: "pending",
  tool: "odoo_post_invoice",
  title: "Post an invoice",
  reason: "A rule asks a person first.",
  agentName: "Accountant",
  createdAt: "2026-01-02T09:59:30Z",
  ...over,
});

const tool = (
  name: string,
  decision: "allow" | "ask" | "deny",
): ShieldTool => ({
  name,
  title: "",
  server: "gateway",
  origin: "builtin",
  actionClass: "write",
  derivation: "",
  detail: "",
  unclassified: false,
  labels: [],
  fingerprint: "f",
  changedSinceApproved: false,
  decision: { decision, layer: "personal", rule: "r1", detail: "" },
  mayChange: true,
});

const traffic: ServerTraffic = {
  days: 7,
  recentDays: 7,
  detailed: false,
  since: "",
  until: "",
  perDay: [],
  last7: { turns: 12, sessions: 4, stopped: 0, refused: 1 },
  agents: [
    {
      deploymentUid: "d1",
      slug: "desk",
      name: "Support Desk",
      target: "",
      turns: 12,
      sessions: 4,
      stopped: 0,
      refused: 1,
    },
  ],
  latest: [],
  byVia: [{ via: "mcp", turns: 9, perDay: [] }],
  visitors: { turns: 0, conversations: 0, stopped: 0 },
  feedback: { worked: 0, partly: 0, failed: 0 },
  feedbackBy: { agents: [], ways: [] },
  intents: [
    { operation: "track_order", turns: 5, stopped: 0, ways: [], agents: [] },
  ],
};

const website: Site = {
  uid: "w1",
  origin: "https://shop.example.com",
  host: "shop.example.com",
  state: "proven",
  reason: "",
  record: { type: "TXT", name: "", value: "" },
  createdAt: "",
  provenAt: "",
  checkedAt: "",
  lastEventAt: "",
  connected: true,
};

const server = (over: Partial<HostedServer> = {}): Hosted<HostedServer> => ({
  state: "read",
  value: {
    approvals: { value: [hold()] },
    tools: {
      value: [tool("read_orders", "allow"), tool("post_invoice", "ask")],
    },
    traffic: { value: traffic },
    sites: { value: [website] },
    ...over,
  },
});

const stopped: ServerRead = {
  problem: "No Agent Server answers.",
  consoleUrl: "http://127.0.0.1:8771",
  stopped: true,
};

describe("Agent Server on Datalayer", () => {
  it("is the approvals first, then the actions, the traffic and the websites", () => {
    const rows = hostedServerNodes(server());
    expect(rows.map((row) => [row.label, row.description])).toEqual([
      ["Approvals", "1 waiting for you"],
      ["Actions", "2 · 1 asked or refused"],
      ["Traffic", "12 requests · 4 sessions · last 7 days"],
      ["Websites", "1"],
    ]);
  });

  it("gives a waiting call the row that grants or refuses it, by its hold", () => {
    const [approvals] = hostedServerNodes(server());
    expect(approvals?.children).toMatchObject([
      {
        label: "Post an invoice",
        description: "Accountant · 09:59:30",
        context: "server-approval-pending",
        target: { holdId: "h1", call: "Post an invoice" },
      },
    ]);
  });

  it("lists what asks or refuses before what runs without asking", () => {
    const actions = hostedServerNodes(server())[1]?.children ?? [];
    expect(actions.map((row) => [row.label, row.description])).toEqual([
      ["post_invoice", "a person says yes first · write · gateway"],
      ["read_orders", "runs without asking · write · gateway"],
    ]);
  });

  it("says who came, how, and what for, and each website's proof", () => {
    const rows = hostedServerNodes(server());
    expect(
      rows[2]?.children?.map((row) => [row.label, row.description]),
    ).toEqual([
      ["Support Desk", "12 requests · 4 sessions · 1 refused"],
      ["Through mcp", "9 requests"],
      ["track_order", "5 requests · what agents came for"],
    ]);
    expect(rows[3]?.children).toMatchObject([
      {
        label: "shop.example.com",
        description: "proven · connected",
        target: { url: "https://shop.example.com" },
      },
    ]);
  });

  it("says a part the service refuses in that part, and hides no other", () => {
    const rows = hostedServerNodes(
      server({ traffic: { problem: "Traffic is for owners." } }),
    );
    expect(rows[2]).toMatchObject({ description: "not read" });
    expect(rows[2]?.children).toMatchObject([
      { label: "Traffic is for owners.", context: "note-problem" },
    ]);
    expect(rows[0]?.children).toHaveLength(1);
  });

  it("says so when more calls wait than were read", () => {
    const [approvals] = hostedServerNodes(server({ approvalsMore: true }));
    expect(approvals?.description).toBe("1 or more waiting for you");
    expect(approvals?.children).toHaveLength(2);
    expect(approvals?.children?.[1]).toMatchObject({
      id: "server:hosted:approvals:more",
      context: "note-problem",
    });
    const [whole] = hostedServerNodes(server());
    expect(whole?.description).toBe("1 waiting for you");
    expect(whole?.children).toHaveLength(1);
  });

  it("says why the connected sources' tools are not among the actions, and lists the others", () => {
    const actions = hostedServerNodes(
      server({ sourcesProblem: "The source did not answer." }),
    )[1];
    expect(actions?.children?.[0]).toMatchObject({
      id: "server:hosted:actions:sources",
      label:
        "The tools of your connected sources were not read: The source did not answer.",
      context: "note-problem",
    });
    expect(actions?.children).toHaveLength(3);
    expect(hostedServerNodes(server())[1]?.children).toHaveLength(2);
  });

  it("counts the calls waiting there, none when signed out or not read", () => {
    expect(hostedWaiting(server())).toHaveLength(1);
    expect(
      hostedWaiting(
        server({ approvals: { value: [hold({ status: "resolved" })] } }),
      ),
    ).toEqual([]);
    expect(hostedWaiting(server({ approvals: { problem: "no" } }))).toEqual([]);
    expect(hostedWaiting(SIGNED_OUT)).toEqual([]);
    expect(waitingCount({ local: stopped, hosted: server() })).toBe(1);
  });

  it("says a call that starts waiting once, with who asks and what, never its values", () => {
    const first = arrivedHolds(new Set(), server());
    expect(first.arrived).toEqual([
      {
        id: "h1",
        sentence:
          "On Datalayer: Accountant asks to run Post an invoice. A rule asks a person first.",
      },
    ]);
    expect(arrivedHolds(first.seen, server()).arrived).toEqual([]);
    expect(arrivedHolds(new Set(["h1"]), SIGNED_OUT)).toEqual({
      arrived: [],
      seen: new Set(["h1"]),
    });
  });
});

describe("the Agent Server view, by place", () => {
  it("signed out with no Agent Server running, offers the start and the sign-in, each in a row", () => {
    expect(
      serverViewNodes({ local: stopped, hosted: SIGNED_OUT }).map((row) => [
        row.id,
        row.command?.id,
      ]),
    ).toEqual([
      ["server:local:none", "datalayer.agentServer.start"],
      ["server:sign-in", "datalayer.login"],
    ]);
  });

  it("signed in, is This machine and On Datalayer; the start is offered where none runs", () => {
    const rows = serverViewNodes({ local: stopped, hosted: server() });
    expect(rows.map((row) => [row.label, row.description])).toEqual([
      ["This machine", "not running"],
      ["On Datalayer", "your websites, traffic and approvals there"],
    ]);
    expect(rows[0]?.children).toMatchObject([
      { command: { id: "datalayer.agentServer.start" } },
    ]);
    expect(rows[1]?.children?.map((row) => row.label)).toEqual([
      "Approvals",
      "Actions",
      "Traffic",
      "Websites",
    ]);
  });
});

describe("the status bar, with Datalayer", () => {
  it("counts the calls waiting on Datalayer while no Agent Server runs here", () => {
    const { approvals } = productsStatus(undefined, stopped, 2);
    expect(approvals).toMatchObject({ text: "$(bell-dot) 2", attention: true });
    expect(approvals?.tooltip).toContain("2 calls on Datalayer wait for you");
  });

  it("stays hidden when nothing waits there and none runs here", () => {
    expect(productsStatus(undefined, stopped, 0).approvals).toBeUndefined();
  });
});
