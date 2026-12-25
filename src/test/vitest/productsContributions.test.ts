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
import {
  STUDIO_GROUP_KEYS,
  STUDIO_OPEN_COMMAND,
  studioGroupNode,
  studioGroupNodes,
} from "../../products/agentStudio";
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

/** The commands of a space's rows, whose ids key bindings may name. */
const SPACES_COMMANDS = [
  "datalayer.newRemoteDatalayerNotebookPrompt",
  "datalayer.newRemoteLexicalDocumentPrompt",
  "datalayer.newRemoteDeckPrompt",
  "datalayer.newRemoteSpreadsheetPrompt",
  "datalayer.refreshSpaces",
  "datalayer.openDocument",
  "datalayer.renameItem",
  "datalayer.deleteItem",
  "datalayer.downloadDocument",
  "datalayer.copyLocalFileToSpace",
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
      "datalayer.agentStudio.open",
      "datalayer.createAgent",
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
      if (/^datalayer\.(apps|agentStudio)\./.test(one.command)) {
        expect(one.category, one.command).toBe("Datalayer Agent Studio");
      }
    }
    // The spaces are Home's: their commands are Datalayer's own.
    for (const one of contributes.commands) {
      if (
        /^datalayer\.(spaces|projects)\./.test(one.command) ||
        SPACES_COMMANDS.includes(one.command)
      ) {
        expect(one.category, one.command).toBe("Datalayer");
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

  it("place each group's actions on its row: Spaces in Home, Agents and Sessions in Agent Server", () => {
    const rows = contributes.menus["view/item/context"] ?? [];
    for (const [view, group] of [
      ["datalayerHome", "home-spaces"],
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

describe("the spaces, moved from Agent Studio to Home", () => {
  const rows = contributes.menus["view/item/context"] ?? [];
  const title = contributes.menus["view/title"] ?? [];
  const inHome = (item: string): string[] =>
    rows
      .filter((entry) =>
        (entry.when ?? "").startsWith(`view == datalayerHome && ${item}`),
      )
      .map((entry) => entry.command)
      .sort();

  it("keep every action of a notebook, a document, a space and a project, in the Home view, a deck and a spreadsheet with them", () => {
    expect(
      inHome(
        "(viewItem == notebook || viewItem == document || viewItem == deck || viewItem == spreadsheet)",
      ),
    ).toEqual([
      "datalayer.deleteItem",
      "datalayer.downloadDocument",
      "datalayer.newRemoteDatalayerNotebookPrompt",
      "datalayer.newRemoteDeckPrompt",
      "datalayer.newRemoteLexicalDocumentPrompt",
      "datalayer.newRemoteSpreadsheetPrompt",
      "datalayer.openDocument",
      "datalayer.renameItem",
    ]);
    // No row of a space's file is left with the menu of two kinds only.
    expect(
      rows.filter((entry) =>
        /viewItem == (notebook|document)\b/.test(entry.when ?? ""),
      ),
    ).toHaveLength(8);
    expect([...new Set(inHome("viewItem == space"))]).toEqual([
      "datalayer.newRemoteDatalayerNotebookPrompt",
      "datalayer.newRemoteDeckPrompt",
      "datalayer.newRemoteLexicalDocumentPrompt",
      "datalayer.newRemoteSpreadsheetPrompt",
    ]);
    // Each of the four, in line on the row and in its menu.
    expect(inHome("viewItem == space")).toHaveLength(8);
    expect(
      rows
        .filter((entry) =>
          /^view == datalayerHome && viewItem =~ \/.*project-/.test(
            entry.when ?? "",
          ),
        )
        .map((entry) => entry.command)
        .sort(),
    ).toEqual([
      "datalayer.projects.assignAgent",
      "datalayer.projects.rename",
      "datalayer.projects.unassignAgent",
      "datalayer.projects.viewDetails",
    ]);
  });

  it("keep every action of the Spaces row: create, new notebook, new document, new deck, new spreadsheet, refresh", () => {
    const group = rows.filter((entry) =>
      (entry.when ?? "").startsWith(
        "view == datalayerHome && viewItem == home-spaces",
      ),
    );
    expect(group.map((entry) => [entry.command, entry.group])).toEqual([
      ["datalayer.spaces.create", "inline@1"],
      ["datalayer.spaces.create", "1_create@1"],
      ["datalayer.newRemoteDatalayerNotebookPrompt", "1_create@2"],
      ["datalayer.newRemoteLexicalDocumentPrompt", "1_create@3"],
      ["datalayer.newRemoteDeckPrompt", "1_create@4"],
      ["datalayer.newRemoteSpreadsheetPrompt", "1_create@5"],
      ["datalayer.refreshSpaces", "2_list@1"],
    ]);
  });

  it("offer a new deck and a new spreadsheet wherever a new notebook and a new document are", () => {
    const placesOf = (command: string): string[] =>
      rows
        .filter((entry) => entry.command === command)
        .map((entry) => `${entry.when} ${(entry.group ?? "").split("@")[0]}`)
        .sort();
    const places = placesOf("datalayer.newRemoteLexicalDocumentPrompt");
    expect(places).toHaveLength(4);
    expect(placesOf("datalayer.newRemoteDatalayerNotebookPrompt")).toEqual(
      places,
    );
    expect(placesOf("datalayer.newRemoteDeckPrompt")).toEqual(places);
    expect(placesOf("datalayer.newRemoteSpreadsheetPrompt")).toEqual(places);
    const titles = new Map(
      contributes.commands.map((one) => [one.command, one.title]),
    );
    expect(titles.get("datalayer.newRemoteDeckPrompt")).toBe(
      "New Deck in a Space…",
    );
    expect(titles.get("datalayer.newRemoteSpreadsheetPrompt")).toBe(
      "New Spreadsheet in a Space…",
    );
  });

  it("refresh and create from the Home view's title too", () => {
    expect(
      title
        .filter((entry) =>
          (entry.when ?? "").startsWith("view == datalayerHome"),
        )
        .map((entry) => [entry.command, entry.when]),
    ).toEqual([
      [
        "datalayer.spaces.create",
        "view == datalayerHome && datalayer.authenticated",
      ],
      ["datalayer.refreshSpaces", "view == datalayerHome"],
    ]);
  });

  it("keep their command ids, so key bindings still run them", () => {
    const declared = new Set(contributes.commands.map((one) => one.command));
    for (const command of [...SPACES_COMMANDS, "datalayer.spaces.create"]) {
      expect(declared.has(command), command).toBe(true);
    }
  });

  it("leave nothing of a space in Agent Studio, and no name of the group it was", () => {
    const studio = JSON.stringify(
      [...rows, ...title].filter((entry) =>
        (entry.when ?? "").includes("datalayerAgentStudio"),
      ),
    );
    for (const gone of [
      "viewItem == space",
      "viewItem == notebook",
      "viewItem == document",
      "project-",
      "datalayer.spaces.",
      "datalayer.projects.",
      "datalayer.refreshSpaces",
      "datalayer.openDocument",
      "datalayer.renameItem",
      "datalayer.deleteItem",
      "datalayer.downloadDocument",
      "RemoteDatalayerNotebook",
      "RemoteLexicalDocument",
      "RemoteDeck",
      "RemoteSpreadsheet",
      "viewItem == deck",
      "viewItem == spreadsheet",
    ]) {
      expect(studio.includes(gone), gone).toBe(false);
    }
    // No alias: the group's old menu key is gone from the whole manifest.
    expect(JSON.stringify(manifest).includes("studio-spaces")).toBe(false);
  });

  it("point the walkthrough's spaces at the Home view", () => {
    const text = JSON.stringify(manifest);
    expect(text.includes("onView:datalayerHome")).toBe(true);
    expect(text.includes("Explorer sidebar")).toBe(false);
  });
});

describe("the Agent Studio view's contributions", () => {
  const rows = (contributes.menus["view/item/context"] ?? []).filter((entry) =>
    (entry.when ?? "").startsWith("view == datalayerAgentStudio"),
  );
  const drawn = new Set([
    ...STUDIO_GROUP_KEYS.map((key) => studioGroupNode(key).context ?? ""),
    ...contextsOf(
      STUDIO_GROUP_KEYS.flatMap((key) =>
        studioGroupNodes(key, { state: "signed-out" }),
      ),
    ),
    // The rows of an answer, each kind of them.
    "studio-agent",
    "studio-scene",
    "studio-battle",
    "studio-stage",
    "studio-stage-live",
    "studio-stage-public",
    "studio-ranking",
    "studio-ranking-row",
  ]);

  it("are placed on rows the view draws", () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const entry of rows) {
      const when = entry.when ?? "";
      const exact = /viewItem == ([\w-]+)/.exec(when)?.[1];
      const pattern = /viewItem =~ \/(.+)\/(?: |$)/.exec(when)?.[1];
      const matches = exact
        ? drawn.has(exact)
        : pattern
          ? [...drawn].some((context) => new RegExp(pattern).test(context))
          : false;
      expect(matches, `${entry.command}: ${when}`).toBe(true);
    }
  });

  it("open a row's page on Datalayer, and create an agent from the Agents row", () => {
    const opened = rows.filter(
      (entry) => entry.command === STUDIO_OPEN_COMMAND,
    );
    const opens = (context: string): boolean =>
      opened.some((entry) => {
        const pattern = /viewItem =~ \/(.+)\/(?: |$)/.exec(
          entry.when ?? "",
        )?.[1];
        return pattern ? new RegExp(pattern).test(context) : false;
      });
    for (const context of [...drawn].filter((one) =>
      one.startsWith("studio-"),
    )) {
      if (context === "studio-part") {
        continue;
      }
      expect(opens(context), context).toBe(true);
    }
    expect(
      rows
        .filter((entry) => entry.command === "datalayer.createAgent")
        .map((entry) => entry.when),
    ).toEqual([
      "view == datalayerAgentStudio && viewItem == studio-group-agents && datalayer.authenticated",
    ]);
  });

  it("open the chat on a live stage with the command that selects its deployment, never the one that only shows the chat", () => {
    const onLive = rows.filter((entry) =>
      (entry.when ?? "").includes("viewItem == studio-stage-live"),
    );
    expect(onLive.map((entry) => [entry.command, entry.group])).toEqual([
      ["datalayer.agentStudio.talkToStage", "inline@1"],
      ["datalayer.agentStudio.talkToStage", "1_open@0"],
    ]);
    expect(
      rows.some((entry) => entry.command === "datalayer.agentChat.focus"),
    ).toBe(false);
    // It needs a row: not offered in the palette.
    expect(
      (contributes.menus.commandPalette ?? []).find(
        (entry) => entry.command === "datalayer.agentStudio.talkToStage",
      )?.when,
    ).toBe("false");
  });

  it("refresh and open the Studio from the view's title", () => {
    const title = (contributes.menus["view/title"] ?? [])
      .filter((entry) => entry.when === "view == datalayerAgentStudio")
      .map((entry) => entry.command);
    expect(title).toEqual([
      "datalayer.sessions.startHere",
      "datalayer.agentStudio.open",
      "datalayer.agentStudio.refresh",
    ]);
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
