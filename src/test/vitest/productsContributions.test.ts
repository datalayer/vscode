/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three products as the extension declares them (`package.json`): Agent
 * Ready, Agent Studio and Agent Server each one view of the Datalayer
 * sidebar, every command of theirs declared under its product's category,
 * placed in a menu on a row the views draw, and its settings declared with
 * the defaults the extension reads.
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

import { auditOf, readyNodes } from "../../products/agentReady";
import { hostedReadyNodes } from "../../products/agentReadyHosted";
import { serverNodes } from "../../products/agentServer";
import type { ProductNode } from "../../products/productNode";

interface Menu {
  command: string;
  when?: string;
  group?: string;
}

const manifest = JSON.parse(
  readFileSync(resolve(__dirname, "../../../package.json"), "utf8"),
) as {
  contributes: {
    views: {
      datalayer: {
        id: string;
        name: string;
        contextualTitle: string;
        when?: string;
      }[];
    };
    viewsWelcome: { view: string; contents: string; when?: string }[];
    commands: { command: string; title: string; category: string }[];
    menus: Record<string, Menu[]>;
    configuration: {
      properties: Record<string, { type: string; default: unknown }>;
    };
  };
};
const { contributes } = manifest;

const PRODUCT_COMMANDS = [
  "datalayer.agentReady.audit",
  "datalayer.agentReady.auditOnDatalayer",
  "datalayer.agentReady.refresh",
  "datalayer.agentReady.openReport",
  "datalayer.agentReady.fix",
  "datalayer.agentReady.generateFiles",
  "datalayer.agentReady.openSpec",
  "datalayer.agentServer.check",
  "datalayer.agentServer.start",
  "datalayer.agentServer.refresh",
  "datalayer.agentServer.openConsole",
  "datalayer.agentServer.approvals.grant",
  "datalayer.agentServer.approvals.refuse",
  "datalayer.agentServer.copyAddress",
];

/** Every `viewItem` a tree of rows can have. */
function contextsOf(nodes: readonly ProductNode[]): Set<string> {
  const found = new Set<string>();
  const walk = (rows: readonly ProductNode[]): void => {
    for (const row of rows) {
      if (row.context) {
        found.add(row.context);
      }
      walk(row.children ?? []);
    }
  };
  walk(nodes);
  return found;
}

describe("the three products in the sidebar", () => {
  it("are one view each, between Home and Settings", () => {
    const views = contributes.views.datalayer;
    expect(views.map((view) => [view.id, view.name])).toEqual([
      ["datalayerHome", "Home"],
      ["datalayerAgentReady", "Agent Ready"],
      ["datalayerAgentStudio", "Agent Studio"],
      ["datalayerAgentServer", "Agent Server"],
      ["datalayerOutline", "Outline"],
      ["datalayerSettings", "Settings"],
    ]);
    expect(views.slice(1, 4).map((view) => view.contextualTitle)).toEqual([
      "Datalayer Agent Ready",
      "Datalayer Agent Studio",
      "Datalayer Agent Server",
    ]);
  });

  it("show to everyone: no product view is behind a condition", () => {
    for (const view of contributes.views.datalayer.slice(0, 4)) {
      expect(view.when, view.id).toBeUndefined();
    }
  });

  it("show the Outline only while a document has one", () => {
    expect(
      contributes.views.datalayer.find((view) => view.id === "datalayerOutline")
        ?.when,
    ).toBe("datalayer.outline.available");
  });

  it("name no view that is gone, in any menu or welcome", () => {
    const text = JSON.stringify([contributes.menus, contributes.viewsWelcome]);
    for (const gone of [
      "datalayerSessions",
      "datalayerRuntimes",
      "datalayerSpaces",
    ]) {
      expect(text.includes(gone), gone).toBe(false);
    }
  });

  it("offer the audit when no website was audited yet", () => {
    const welcome = contributes.viewsWelcome.find(
      (one) => one.view === "datalayerAgentReady",
    );
    expect(welcome?.contents).toContain("(command:datalayer.agentReady.audit)");
  });

  it("offer the sign-in while signed out, for what Datalayer adds", () => {
    const welcome = contributes.viewsWelcome.find(
      (one) =>
        one.view === "datalayerAgentReady" &&
        one.when === "!datalayer.authenticated",
    );
    expect(welcome?.contents).toContain("(command:datalayer.login)");
  });

  it("have no welcome for Agent Server, whose view always has rows: the start and the check are in its title", () => {
    expect(
      contributes.viewsWelcome.filter(
        (one) => one.view === "datalayerAgentServer",
      ),
    ).toEqual([]);
    const title = (contributes.menus["view/title"] ?? [])
      .filter((entry) =>
        (entry.when ?? "").startsWith("view == datalayerAgentServer"),
      )
      .map((entry) => entry.command);
    expect(title).toContain("datalayer.agentServer.start");
    expect(title).toContain("datalayer.agentServer.check");
  });
});

describe("the products' commands", () => {
  const declared = new Set(contributes.commands.map((one) => one.command));

  it("are each declared, under their product's category", () => {
    for (const command of PRODUCT_COMMANDS) {
      expect(declared.has(command), command).toBe(true);
    }
    const ours = contributes.commands.filter((one) =>
      /^datalayer\.agent(Ready|Server)\./.test(one.command),
    );
    expect(ours.map((one) => one.command).sort()).toEqual(
      [...PRODUCT_COMMANDS].sort(),
    );
    for (const one of ours) {
      expect(one.category, one.command).toBe(
        one.command.startsWith("datalayer.agentReady.")
          ? "Datalayer Agent Ready"
          : "Datalayer Agent Server",
      );
    }
  });

  it("are under Datalayer Agent Studio for what is built, under Datalayer Agent Server for what runs", () => {
    const of = (category: string): Set<string> =>
      new Set(
        contributes.commands
          .filter((one) => one.category === category)
          .map((one) => one.command),
      );
    const studio = of("Datalayer Agent Studio");
    for (const command of [
      "datalayer.agentStudio.refresh",
      "datalayer.createAgent",
      "datalayer.spaces.create",
      "datalayer.apps.tryHere",
      "datalayer.agentChat.focus",
    ]) {
      expect(studio.has(command), command).toBe(true);
    }
    const server = of("Datalayer Agent Server");
    for (const command of [
      "datalayer.sessions.startHere",
      "datalayer.sessions.filter",
      "datalayer.sessions.resume",
      "datalayer.runtimes.create",
      "datalayer.runtimes.terminate",
      "datalayer.snapshots.restore",
      "datalayer.local.start",
    ]) {
      expect(server.has(command), command).toBe(true);
    }
    for (const one of contributes.commands) {
      if (
        /^datalayer\.(sessions|runtimes|snapshots|local)\./.test(one.command)
      ) {
        expect(one.category, one.command).toBe("Datalayer Agent Server");
      }
    }
    for (const one of contributes.commands) {
      if (
        /^datalayer\.(spaces|projects|apps|agentStudio)\./.test(one.command)
      ) {
        expect(one.category, one.command).toBe("Datalayer Agent Studio");
      }
    }
  });

  it("have a category each, one of the four", () => {
    for (const one of contributes.commands) {
      expect(
        [
          "Datalayer",
          "Datalayer Agent Ready",
          "Datalayer Agent Studio",
          "Datalayer Agent Server",
        ],
        one.command,
      ).toContain(one.category);
    }
  });

  it("are titled as an agent's, never an application's, and never repeat the category", () => {
    for (const one of contributes.commands) {
      expect(/application/i.test(one.title), one.title).toBe(false);
      expect(one.title.startsWith("Datalayer:"), one.title).toBe(false);
      expect(one.title.endsWith("..."), one.title).toBe(false);
    }
  });

  it("are placed in menus that name declared commands only", () => {
    for (const [menu, entries] of Object.entries(contributes.menus)) {
      for (const entry of entries) {
        expect(declared.has(entry.command), `${menu}: ${entry.command}`).toBe(
          true,
        );
      }
    }
  });

  it("are placed on rows the views draw", () => {
    const drawn = new Set([
      ...contextsOf(
        hostedReadyNodes({
          state: "read",
          value: {
            sites: [
              {
                uid: "s1",
                url: "https://example.com",
                domain: "example.com",
                role: "own",
                target: null,
                createdAt: "",
                auditStartedAt: null,
                latest: null,
              },
            ],
            audits: [],
          },
        }),
      ),
      ...contextsOf(
        readyNodes([
          {
            folder: "/w/agent-ready-reports/example.com",
            audit: auditOf({
              url: "https://example.com",
              domain: "example.com",
              files: [{ path: "/llms.txt", state: "not_drafted" }],
              reports: [
                {
                  score: 10,
                  layers: [
                    {
                      id: "discovery",
                      checks: [
                        {
                          id: "robots-txt",
                          status: "fail",
                          specUrl: "https://x",
                        },
                        { id: "sitemap", status: "pass" },
                      ],
                    },
                  ],
                  topFixes: [{ id: "robots-txt", layer: "discovery" }],
                },
              ],
            }),
          },
        ]),
      ),
      ...contextsOf(
        serverNodes({
          consoleUrl: "http://127.0.0.1:8771",
          page: {
            name: "Acme",
            description: "",
            origin: "https://example.com",
            upstream: "",
            version: "",
            documents: [],
            addresses: [{ kind: "mcp", url: "https://example.com/mcp" }],
            actions: [],
            counts: { allow: 0, ask: 0, deny: 0, pending: 1 },
            markdown: false,
            enrichment: null,
            reportingTo: "",
            pending: [
              {
                id: "a",
                request: {
                  channel: "mcp",
                  method: "POST",
                  path: "/api/x",
                  tool: "x",
                  subject: "",
                  actionClass: "write",
                },
                reason: "",
                created: "",
                status: "pending",
                decided: "",
              },
            ],
            recent: [],
            activity: [],
          },
        }),
      ),
    ]);
    const rows = (contributes.menus["view/item/context"] ?? []).filter(
      (entry) => /view == datalayerAgent(Ready|Server)/.test(entry.when ?? ""),
    );
    expect(rows.length).toBeGreaterThan(0);
    // The rows of the running agents and of the sessions are their own
    // providers', under the two groups of the Agent Server view.
    const provided = new Set([
      "server-agents",
      "server-sessions",
      "runtime",
      "snapshot",
      "seat-session",
    ]);
    for (const entry of rows) {
      const when = entry.when ?? "";
      if (when.includes("viewItem =~ /^session-")) {
        continue;
      }
      const item = /viewItem == ([\w-]+)/.exec(when)?.[1];
      expect(
        item && (drawn.has(item) || provided.has(item)),
        `${entry.command}: ${entry.when}`,
      ).toBe(true);
    }
  });

  it("place each group's actions on its row: Spaces in Agent Studio, Agents and Sessions in Agent Server", () => {
    const rows = contributes.menus["view/item/context"] ?? [];
    for (const [view, group] of [
      ["datalayerAgentStudio", "studio-spaces"],
      ["datalayerAgentServer", "server-agents"],
      ["datalayerAgentServer", "server-sessions"],
    ] as const) {
      const inline = rows.filter(
        (entry) =>
          (entry.when ?? "").startsWith(
            `view == ${view} && viewItem == ${group}`,
          ) && (entry.group ?? "").startsWith("inline"),
      );
      expect(inline.length, group).toBeGreaterThan(0);
    }
  });

  it("keep every action of a session and of a running agent, in the Agent Server view", () => {
    const rows = contributes.menus["view/item/context"] ?? [];
    const inServer = (item: string): string[] =>
      rows
        .filter((entry) =>
          (entry.when ?? "").startsWith(
            `view == datalayerAgentServer && viewItem ${item}`,
          ),
        )
        .map((entry) => entry.command)
        .sort();
    expect(inServer("== runtime")).toEqual([
      "datalayer.runtimes.createSnapshot",
      "datalayer.runtimes.delete",
      "datalayer.runtimes.terminate",
    ]);
    expect(inServer("== snapshot")).toEqual([
      "datalayer.snapshots.delete",
      "datalayer.snapshots.restore",
    ]);
    expect(inServer("=~ /^session-")).toEqual([
      "datalayer.sessions.end",
      "datalayer.sessions.export",
      "datalayer.sessions.fork",
      "datalayer.sessions.openInStudio",
      "datalayer.sessions.rename",
      "datalayer.sessions.resume",
      "datalayer.sessions.revealFolder",
      "datalayer.sessions.swap",
    ]);
    expect(inServer("== seat-session")).toEqual(["datalayer.sessions.open"]);
    expect([...new Set(inServer("== server-sessions"))]).toEqual([
      "datalayer.sessions.checkHarness",
      "datalayer.sessions.filter",
      "datalayer.sessions.import",
      "datalayer.sessions.refresh",
      "datalayer.sessions.setCredential",
      "datalayer.sessions.startHere",
    ]);
    expect([...new Set(inServer("== server-agents"))]).toEqual([
      "datalayer.createAgent",
      "datalayer.runtimes.create",
      "datalayer.runtimes.refresh",
      "datalayer.runtimes.terminateAll",
      "datalayer.snapshots.refresh",
    ]);
    const title = (contributes.menus["view/title"] ?? [])
      .filter((entry) => entry.when === "view == datalayerAgentServer")
      .map((entry) => entry.command);
    for (const command of [
      "datalayer.sessions.filter",
      "datalayer.sessions.import",
      "datalayer.sessions.checkHarness",
      "datalayer.sessions.setCredential",
      "datalayer.local.start",
      "datalayer.local.stop",
    ]) {
      expect(title, command).toContain(command);
    }
    // Nothing of a session or of a running agent is left in Agent Studio.
    const studio = JSON.stringify(
      [...rows, ...(contributes.menus["view/title"] ?? [])].filter((entry) =>
        (entry.when ?? "").includes("datalayerAgentStudio"),
      ),
    );
    for (const gone of [
      "session-",
      "studio-sessions",
      "studio-agents",
      "viewItem == runtime",
      "viewItem == snapshot",
    ]) {
      expect(studio.includes(gone), gone).toBe(false);
    }
  });

  it("offer Start while no Agent Server runs, and its console once one does", () => {
    const title = (contributes.menus["view/title"] ?? []).filter(
      (entry) =>
        (entry.when ?? "").startsWith("view == datalayerAgentServer") &&
        entry.group === "navigation@0",
    );
    expect(title.map((entry) => [entry.command, entry.when])).toEqual([
      [
        "datalayer.agentServer.start",
        "view == datalayerAgentServer && !datalayer.agentServer.running",
      ],
      [
        "datalayer.agentServer.openConsole",
        "view == datalayerAgentServer && datalayer.agentServer.running",
      ],
    ]);
  });

  it("grant and refuse from the palette while an Agent Server runs or someone is signed in", () => {
    const palette = new Map(
      (contributes.menus.commandPalette ?? []).map((entry) => [
        entry.command,
        entry.when,
      ]),
    );
    expect(palette.get("datalayer.agentServer.approvals.grant")).toBe(
      "datalayer.agentServer.running || datalayer.authenticated",
    );
    expect(palette.get("datalayer.agentServer.approvals.refuse")).toBe(
      "datalayer.agentServer.running || datalayer.authenticated",
    );
    expect(palette.get("datalayer.agentReady.auditOnDatalayer")).toBe(
      "datalayer.authenticated",
    );
  });

  it("keep the commands that need a row out of the palette", () => {
    const hidden = new Set(
      (contributes.menus.commandPalette ?? [])
        .filter((entry) => entry.when === "false")
        .map((entry) => entry.command),
    );
    for (const command of [
      "datalayer.agentReady.openSpec",
      "datalayer.agentServer.copyAddress",
      "datalayer.sessions.resume",
      "datalayer.runtimes.terminate",
    ]) {
      expect(hidden.has(command), command).toBe(true);
    }
  });
});

describe("the products' settings", () => {
  it("are declared with the defaults the extension reads", () => {
    const properties = contributes.configuration.properties;
    expect(properties["datalayer.agentReady.url"]).toMatchObject({
      type: "string",
      default: "",
    });
    expect(properties["datalayer.agentServer.port"]).toMatchObject({
      type: "number",
      default: 8770,
    });
    expect(properties["datalayer.agentServer.consolePort"]).toMatchObject({
      type: "number",
      default: 8771,
    });
    expect(properties["datalayer.agentServer.notifyApprovals"]).toMatchObject({
      type: "boolean",
      default: true,
    });
  });
});
