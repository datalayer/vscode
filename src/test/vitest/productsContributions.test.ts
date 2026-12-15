/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three products as the extension declares them (`package.json`): Agent
 * Ready and Agent Server each a view of the Datalayer sidebar beside Agent
 * Studio's two, every command of theirs declared, placed in a menu on a row
 * the views draw, and its settings declared with the defaults the extension
 * reads.
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

import { auditOf, readyNodes } from "../../products/agentReady";
import { serverNodes } from "../../products/agentServer";
import type { ProductNode } from "../../products/productNode";

interface Menu {
  command: string;
  when?: string;
}

const manifest = JSON.parse(
  readFileSync(resolve(__dirname, "../../../package.json"), "utf8"),
) as {
  contributes: {
    views: {
      datalayer: { id: string; name: string; contextualTitle: string }[];
    };
    viewsWelcome: { view: string; contents: string }[];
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
  it("are Agent Ready, Agent Server, then Agent Studio's Sessions and Agents", () => {
    const views = contributes.views.datalayer;
    expect(views.map((view) => view.id).slice(0, 5)).toEqual([
      "datalayerHome",
      "datalayerAgentReady",
      "datalayerAgentServer",
      "datalayerSessions",
      "datalayerRuntimes",
    ]);
    expect(
      views.slice(1, 5).map((view) => [view.name, view.contextualTitle]),
    ).toEqual([
      ["Agent Ready", "Datalayer Agent Ready"],
      ["Agent Server", "Datalayer Agent Server"],
      ["Sessions", "Datalayer Agent Studio: Sessions"],
      ["Agents", "Datalayer Agent Studio: Agents"],
    ]);
  });

  it("offer the audit when no website was audited yet", () => {
    const welcome = contributes.viewsWelcome.find(
      (one) => one.view === "datalayerAgentReady",
    );
    expect(welcome?.contents).toContain("(command:datalayer.agentReady.audit)");
  });
});

describe("the products' commands", () => {
  const declared = new Set(contributes.commands.map((one) => one.command));

  it("are each declared, under the Datalayer category", () => {
    for (const command of PRODUCT_COMMANDS) {
      expect(declared.has(command), command).toBe(true);
    }
    const ours = contributes.commands.filter((one) =>
      /^datalayer\.agent(Ready|Server)\./.test(one.command),
    );
    expect(ours.map((one) => one.command).sort()).toEqual(
      [...PRODUCT_COMMANDS].sort(),
    );
    expect(ours.every((one) => one.category === "Datalayer")).toBe(true);
  });

  it("are placed in menus that name declared commands only", () => {
    for (const [menu, entries] of Object.entries(contributes.menus)) {
      for (const entry of entries) {
        if (/agent(Ready|Server)/.test(entry.command)) {
          expect(declared.has(entry.command), `${menu}: ${entry.command}`).toBe(
            true,
          );
        }
      }
    }
  });

  it("are placed on rows the views draw", () => {
    const drawn = new Set([
      ...contextsOf(
        readyNodes([
          {
            folder: "/w/agent-ready-reports/example.com",
            audit: auditOf({
              url: "https://example.com",
              domain: "example.com",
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
    for (const entry of rows) {
      const item = /viewItem == ([\w-]+)/.exec(entry.when ?? "")?.[1];
      expect(item && drawn.has(item), `${entry.command}: ${entry.when}`).toBe(
        true,
      );
    }
  });

  it("keep the commands that need a row out of the palette", () => {
    const hidden = new Set(
      (contributes.menus.commandPalette ?? [])
        .filter((entry) => entry.when === "false")
        .map((entry) => entry.command),
    );
    for (const command of [
      "datalayer.agentReady.openSpec",
      "datalayer.agentServer.approvals.grant",
      "datalayer.agentServer.approvals.refuse",
      "datalayer.agentServer.copyAddress",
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
  });
});
