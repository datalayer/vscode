/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Server, the pure part: the console's answers read over a fake
 * console, the view's rows built from them, a waiting call granted and
 * refused, the configuration's refusal placed on its key, the command lines.
 */

import { describe, expect, it } from "vitest";

import {
  answerApproval,
  arrivedApprovals,
  callSaid,
  checkArguments,
  type ConsoleAsk,
  consoleUrlOf,
  pendingCount,
  proxyArguments,
  readConsole,
  refusalOf,
  serverNodes,
  type ServerRead,
} from "../../products/agentServer";

const CONSOLE = "http://127.0.0.1:8771";

/** The console's state, as `console_state` answers it. */
const STATE = {
  name: "Acme Shop",
  description: "Tea and coffee, delivered in Belgium.",
  origin: "https://shop.example.com",
  upstream: "http://127.0.0.1:8000",
  channels: { web: true, api: true, mcp: true },
  documents: [
    { path: "/llms.txt", url: "https://shop.example.com/llms.txt" },
    { path: "/robots.txt", url: "https://shop.example.com/robots.txt" },
  ],
  addresses: [
    { kind: "mcp", url: "https://shop.example.com/mcp" },
    { kind: "api", url: "https://shop.example.com/api" },
  ],
  actions: [
    {
      tool: "listProducts",
      method: "GET",
      path: "/api/products",
      summary: "List the products",
      actionClass: "read",
      decision: "allow",
      reason: "reads are allowed",
      rule: "allow-reads",
    },
    {
      tool: "placeOrder",
      method: "POST",
      path: "/api/orders",
      summary: null,
      actionClass: "buy",
      decision: "ask",
      reason: "a purchase needs a person",
      rule: "ask-buy",
    },
    {
      tool: "deleteAccount",
      method: "DELETE",
      path: "/api/account",
      summary: null,
      actionClass: "delete",
      decision: "deny",
      reason: "never from an agent",
      rule: null,
    },
  ],
  counts: { allow: 12, ask: 2, deny: 1, pending: 1 },
  markdown: true,
  enrichment: {
    on: true,
    agent: "Shop assistant",
    include: ["/"],
    exclude: [],
  },
  reporting: { on: false },
  version: "0.0.2",
  now: "2026-12-15T10:00:00+00:00",
};

/** One call, as `Approval.to_dict` and `ActivityEntry.to_dict` shorten it. */
const ORDER = {
  channel: "mcp",
  method: "POST",
  path: "/api/orders",
  tool: "placeOrder",
  input_keys: ["sku", "quantity"],
  subject: "ChatGPT-User",
  action_class: "buy",
};

const APPROVALS = {
  pending: [
    {
      id: "apr_1",
      request: ORDER,
      reason: "a purchase needs a person",
      created: "2026-12-15T09:59:30+00:00",
      status: "pending",
      decided: null,
    },
  ],
  recent: [
    {
      id: "apr_1",
      request: ORDER,
      reason: "a purchase needs a person",
      created: "2026-12-15T09:59:30+00:00",
      status: "pending",
      decided: null,
    },
    {
      id: "apr_0",
      request: { ...ORDER, tool: null },
      reason: "a purchase needs a person",
      created: "2026-12-15T09:40:00+00:00",
      status: "refused",
      decided: "2026-12-15T09:41:07+00:00",
    },
  ],
  now: "2026-12-15T10:00:00+00:00",
};

const ACTIVITY = {
  entries: [
    {
      ...ORDER,
      time: "2026-12-15T09:59:30+00:00",
      verdict: "ask",
      reason: "a purchase needs a person",
      rule: "ask-buy",
      approval: "apr_1",
    },
    {
      channel: "api",
      method: "GET",
      path: "/api/products",
      tool: null,
      input_keys: [],
      subject: null,
      action_class: "read",
      time: "2026-12-15T09:58:00+00:00",
      verdict: "allow",
      reason: "reads are allowed",
      rule: "allow-reads",
      approval: null,
    },
  ],
  now: "2026-12-15T10:00:00+00:00",
};

/** A console that answers the three reads, and records what it was asked. */
function fakeConsole(
  answers: Record<string, { status: number; body: unknown }> = {},
): ConsoleAsk & { asked: string[] } {
  const asked: string[] = [];
  const ask: ConsoleAsk = async (path, method) => {
    asked.push(`${method} ${path}`);
    const known: Record<string, { status: number; body: unknown }> = {
      "GET /api/state": { status: 200, body: STATE },
      "GET /api/approvals": { status: 200, body: APPROVALS },
      "GET /api/activity?limit=50": { status: 200, body: ACTIVITY },
      ...answers,
    };
    return (
      known[`${method} ${path}`] ?? { status: 404, body: { reason: "unknown" } }
    );
  };
  return Object.assign(ask, { asked });
}

describe("the console read", () => {
  it("asks its state, its approvals and its activity, together", async () => {
    const ask = fakeConsole();
    const read = await readConsole(CONSOLE, ask);
    expect(ask.asked.sort()).toEqual([
      "GET /api/activity?limit=50",
      "GET /api/approvals",
      "GET /api/state",
    ]);
    expect("page" in read && read.page).toMatchObject({
      name: "Acme Shop",
      origin: "https://shop.example.com",
      upstream: "http://127.0.0.1:8000",
      counts: { allow: 12, ask: 2, deny: 1, pending: 1 },
      enrichment: { agent: "Shop assistant" },
      reportingTo: "",
    });
    expect(pendingCount(read)).toBe(1);
  });

  it("says how to start one when nothing answers, which is no failure", async () => {
    const read = await readConsole(CONSOLE, async () => {
      throw new TypeError("fetch failed");
    });
    expect(read).toEqual({
      problem:
        "No Agent Server answers on http://127.0.0.1:8771: start one from agent-server.yaml (Datalayer Agent Server: Start the Agent Server), then refresh.",
      consoleUrl: CONSOLE,
      stopped: true,
    });
    expect(pendingCount(read)).toBe(0);
    expect(serverNodes(read)).toEqual([]);
  });

  it("says the console's reason when it refuses", async () => {
    const read = await readConsole(
      CONSOLE,
      fakeConsole({
        "GET /api/approvals": {
          status: 401,
          body: {
            error: "unauthorized",
            reason: "the console's token is required",
          },
        },
      }),
    );
    expect(read).toEqual({
      problem:
        "The Agent Server's console refused: the console's token is required.",
      consoleUrl: CONSOLE,
    });
    expect(serverNodes(read)).toMatchObject([
      { icon: "warning", context: "note-problem" },
    ]);
  });

  it("refuses an address that answers as something else", async () => {
    const read = await readConsole(
      CONSOLE,
      fakeConsole({ "GET /api/state": { status: 200, body: { hello: 1 } } }),
    );
    expect(read).toMatchObject({
      problem:
        "The address answered, but not as an Agent Server's console: its state names no site.",
    });
  });
});

describe("the view's rows", () => {
  const rows = async (): Promise<ReturnType<typeof serverNodes>> =>
    serverNodes(await readConsole(CONSOLE, fakeConsole()));

  it("are the approvals first, then the actions, the activity and the site", async () => {
    expect((await rows()).map((row) => [row.label, row.description])).toEqual([
      ["Approvals", "1 waiting for you"],
      ["Actions", "3"],
      ["Activity", "12 allowed · 2 asked · 1 refused"],
      [
        "Acme Shop",
        "https://shop.example.com in front of http://127.0.0.1:8000",
      ],
    ]);
    expect((await rows())[0]).toMatchObject({
      icon: "bell-dot",
      expanded: true,
    });
  });

  it("are none while no Agent Server runs: the view then offers to start one", () => {
    expect(
      serverNodes({ problem: "nothing", consoleUrl: CONSOLE, stopped: true }),
    ).toEqual([]);
    expect(
      serverNodes({ problem: "The console refused.", consoleUrl: CONSOLE }),
    ).toMatchObject([
      { label: "The console refused.", context: "note-problem" },
    ]);
  });

  it("say what the site serves, agent enrichment included", async () => {
    const serves = (await rows())[3]?.children ?? [];
    expect(serves.map((row) => [row.label, row.description])).toEqual([
      ["MCP endpoint", "https://shop.example.com/mcp"],
      ["API, behind the Gate", "https://shop.example.com/api"],
      ["/llms.txt", "served"],
      ["/robots.txt", "served"],
      ["Pages as Markdown", "for the agents that ask"],
      ["Agent enrichment", "Shop assistant"],
      ["Reporting", "off"],
    ]);
    expect(serves[0]).toMatchObject({
      context: "server-address",
      target: { url: "https://shop.example.com/mcp" },
    });
  });

  it("put the calls waiting first, each with what its row grants or refuses", async () => {
    const approvals = (await rows())[0]?.children ?? [];
    expect(approvals).toHaveLength(2);
    expect(approvals[0]).toMatchObject({
      label: "placeOrder",
      description: "buy · ChatGPT-User · 09:59:30",
      context: "server-approval-pending",
      target: { id: "apr_1", call: "placeOrder" },
    });
    expect(approvals[1]).toMatchObject({
      label: "POST /api/orders",
      description: "refused · 09:41:07",
      context: "server-approval-decided",
      icon: "circle-slash",
    });
    expect(approvals[1]?.target).toBeUndefined();
  });

  it("give each action the decision the policy gives it", async () => {
    const actions = (await rows())[1]?.children ?? [];
    expect(
      actions.map((row) => [row.label, row.description, row.icon]),
    ).toEqual([
      [
        "listProducts",
        "runs without asking · read · GET /api/products",
        "pass",
      ],
      [
        "placeOrder",
        "a person says yes first · buy · POST /api/orders",
        "question",
      ],
      [
        "deleteAccount",
        "refused · delete · DELETE /api/account",
        "circle-slash",
      ],
    ]);
  });

  it("list the last decisions, the last first", async () => {
    const activity = (await rows())[2]?.children ?? [];
    expect(activity.map((row) => [row.label, row.description])).toEqual([
      ["placeOrder", "ask · mcp · ChatGPT-User · 09:59:30"],
      ["GET /api/products", "allow · api · 09:58:00"],
    ]);
  });

  it("refuse a decision the Agent Server does not make", async () => {
    const read = await readConsole(
      CONSOLE,
      fakeConsole({
        "GET /api/state": {
          status: 200,
          body: {
            ...STATE,
            actions: [{ ...STATE.actions[0], decision: "maybe" }],
          },
        },
      }),
    );
    expect(read).toMatchObject({
      problem:
        'The console answered the decision "maybe", which is none of allow, ask and deny.',
    });
  });
});

describe("a call that starts waiting", () => {
  it("is said once, with what is asked, its kind and who asks", async () => {
    const read = await readConsole(CONSOLE, fakeConsole());
    const first = arrivedApprovals(new Set(), read);
    expect(first.arrived).toHaveLength(1);
    expect(first.arrived[0]?.id).toBe("apr_1");
    expect(first.arrived[0]?.sentence).toMatch(
      /^Acme Shop: an agent asks to run placeOrder \(buy\) for ChatGPT-User\./,
    );
    expect(arrivedApprovals(first.seen, read).arrived).toEqual([]);
  });

  it("is none while no console answers, and what was seen stays seen", () => {
    const known = new Set(["apr_1"]);
    const { arrived, seen } = arrivedApprovals(known, {
      problem: "nothing",
      consoleUrl: CONSOLE,
      stopped: true,
    });
    expect(arrived).toEqual([]);
    expect([...seen]).toEqual(["apr_1"]);
  });
});

describe("a call waiting for a person", () => {
  it("is granted with a POST, and answered as the console now holds it", async () => {
    const ask = fakeConsole({
      "POST /api/approvals/apr_1/grant": {
        status: 200,
        body: {
          approval: {
            ...APPROVALS.pending[0],
            status: "granted",
            decided: "2026-12-15T10:00:05+00:00",
          },
        },
      },
    });
    const approval = await answerApproval(ask, "apr_1", "grant");
    expect(ask.asked).toEqual(["POST /api/approvals/apr_1/grant"]);
    expect(approval).toMatchObject({ id: "apr_1", status: "granted" });
  });

  it("is refused at its own route, its id encoded", async () => {
    const ask = fakeConsole({
      "POST /api/approvals/a%2Fb/refuse": {
        status: 200,
        body: {
          approval: { ...APPROVALS.pending[0], id: "a/b", status: "refused" },
        },
      },
    });
    expect(await answerApproval(ask, "a/b", "refuse")).toMatchObject({
      status: "refused",
    });
  });

  it("says the console's sentence when it was decided already", async () => {
    const ask = fakeConsole({
      "POST /api/approvals/apr_0/grant": {
        status: 409,
        body: { error: "conflict", reason: "approval apr_0 was refused" },
      },
    });
    await expect(answerApproval(ask, "apr_0", "grant")).rejects.toThrow(
      "The Agent Server's console refused: approval apr_0 was refused.",
    );
  });
});

describe("agent-server.yaml", () => {
  const YAML = [
    "name: Acme Shop",
    "origin: https://shop.example.com",
    "upstream: http://127.0.0.1:8000",
    "proxy:",
    "  timeouts: {total: -1}",
    "shade: blue",
  ].join("\n");

  it("has its refusal placed on the key it names", () => {
    expect(
      refusalOf(
        ["/w/agent-server.yaml: shade: Extra inputs are not permitted"],
        "/w/agent-server.yaml",
        YAML,
      ),
    ).toEqual({ message: "shade: Extra inputs are not permitted", line: 5 });
    expect(
      refusalOf(
        [
          "/w/agent-server.yaml: proxy.timeouts.total: Input should be greater than 0",
          "",
        ],
        "/w/agent-server.yaml",
        YAML,
      ),
    ).toEqual({
      message: "proxy.timeouts.total: Input should be greater than 0",
      line: 3,
    });
  });

  it("has a refusal that names no key of the file on its first line", () => {
    expect(
      refusalOf(
        ["/w/agent-server.yaml: policy: Field required"],
        "/w/agent-server.yaml",
        YAML,
      ),
    ).toEqual({ message: "policy: Field required", line: 0 });
    expect(
      refusalOf(
        ["/w/agent-server.yaml: not YAML (ScannerError)"],
        "/w/agent-server.yaml",
        YAML,
      ),
    ).toEqual({ message: "not YAML (ScannerError)", line: 0 });
    expect(refusalOf([], "/w/agent-server.yaml", YAML)).toBeUndefined();
  });

  it("is checked and served by the Agent Server's own commands", () => {
    expect(checkArguments("/w/agent-server.yaml")).toEqual([
      "server",
      "site",
      "check",
      "--config",
      "/w/agent-server.yaml",
    ]);
    expect(proxyArguments("/w/agent-server.yaml", 8770, 8771)).toEqual([
      "server",
      "proxy",
      "--config",
      "/w/agent-server.yaml",
      "--port",
      "8770",
      "--console-port",
      "8771",
    ]);
    expect(consoleUrlOf(8771)).toBe(CONSOLE);
  });
});

describe("a call in words", () => {
  it("is its tool, else its method and path", () => {
    expect(
      callSaid({
        channel: "mcp",
        method: "POST",
        path: "/api/orders",
        tool: "placeOrder",
        subject: "",
        actionClass: "buy",
      }),
    ).toBe("placeOrder");
    const read: ServerRead = { problem: "x", consoleUrl: CONSOLE };
    expect(pendingCount(read)).toBe(0);
  });
});
