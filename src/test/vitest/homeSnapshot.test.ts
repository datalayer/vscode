/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * *Datalayer: Home*, the pure part: the sidebar's tree items read as the
 * page's nodes — labels, descriptions, tooltips, icons, commands kept on the
 * host by key, nesting as deep as the snapshot goes — and the page's
 * messages checked.
 */

import { describe, expect, it } from "vitest";

import {
  DEFAULT_SNAPSHOT_OPTIONS,
  HOME_ACTIONS,
  type HomeNode,
  iconOf,
  keyedBySection,
  labelOf,
  nodeOf,
  pageMessageOf,
  refreshSection,
  sessionStateOf,
  snapshotTree,
  tooltipOf,
  type TreeItemLike,
  type TreeProviderLike,
} from "../../ui/home/homeSnapshot";

/** A tree element: its item and its children, as a provider answers them. */
interface Element {
  item: TreeItemLike;
  children?: Element[];
}

/** A provider over fixed elements; asynchronous, as the sidebar's are. */
function providerOf(roots: Element[]): TreeProviderLike<Element> & {
  asked: (Element | undefined)[];
} {
  const asked: (Element | undefined)[] = [];
  return {
    asked,
    getChildren: async (element?: Element) => {
      asked.push(element);
      return element ? (element.children ?? []) : roots;
    },
    getTreeItem: (element: Element) => element.item,
  };
}

/**
 * The node at an index, failing the test when there is none.
 *
 * @param nodes - The nodes read.
 * @param index - Where the node is expected.
 *
 * @returns The node.
 *
 * @throws When no node is at the index.
 */
function nodeAt(nodes: readonly HomeNode[], index: number): HomeNode {
  const node = nodes[index];
  if (!node) {
    throw new Error(`No node at ${index} of ${nodes.length}.`);
  }
  return node;
}

/** A ThemeIcon's shape. */
const themeIcon = (id: string) => ({ id });

describe("a tree item's fields", () => {
  it("reads a label given as a string or a TreeItemLabel", () => {
    expect(labelOf("Spaces")).toBe("Spaces");
    expect(labelOf({ label: "My space" })).toBe("My space");
    expect(labelOf(undefined)).toBe("");
  });

  it("reads a tooltip given as a string or a MarkdownString", () => {
    expect(tooltipOf("plain")).toBe("plain");
    expect(tooltipOf({ value: "**bold** — uid" })).toBe("**bold** — uid");
    expect(tooltipOf("")).toBeUndefined();
    expect(tooltipOf(undefined)).toBeUndefined();
  });

  it("keeps a ThemeIcon's id and drops a file icon", () => {
    expect(iconOf(themeIcon("notebook"))).toBe("notebook");
    expect(
      iconOf({ scheme: "file", path: "/icon.svg", id: "not-an-icon" }),
    ).toBeUndefined();
    expect(iconOf({ light: "/a.svg", dark: "/b.svg" })).toBeUndefined();
    expect(iconOf(undefined)).toBeUndefined();
  });

  it("keeps the command's id on the node and its arguments on the host", () => {
    const self = { opaque: true };
    const { node, command } = nodeOf(
      {
        label: "Analysis",
        description: "Open · idle",
        contextValue: "session-open-datalayer",
        iconPath: themeIcon("circle-filled"),
        command: {
          command: "datalayer.sessions.open",
          title: "Open the session",
          arguments: [self],
        },
      },
      "2.0.1",
    );
    expect(node).toEqual({
      key: "2.0.1",
      label: "Analysis",
      description: "Open · idle",
      contextValue: "session-open-datalayer",
      icon: "circle-filled",
      command: { id: "datalayer.sessions.open", title: "Open the session" },
      expanded: false,
      children: [],
      more: false,
    });
    expect(command).toEqual({
      command: "datalayer.sessions.open",
      arguments: [self],
    });
    // The node is what the page is posted: it serializes.
    expect(JSON.parse(JSON.stringify(node))).toEqual(node);
  });

  it("drops a boolean description and keeps no command when there is none", () => {
    const { node, command } = nodeOf({ label: "x", description: true }, "0");
    expect(node.description).toBeUndefined();
    expect(node.command).toBeUndefined();
    expect(command).toBeUndefined();
  });
});

describe("snapshotTree", () => {
  const document = (label: string, uid: string): Element => ({
    item: {
      label,
      iconPath: themeIcon("notebook"),
      collapsibleState: 0,
      command: { command: "datalayer.openDocument", arguments: [{ uid }] },
    },
  });

  const spaces: Element[] = [
    {
      item: { label: "Datalayer (Ada)", collapsibleState: 2 },
      children: [
        {
          item: {
            label: "Library",
            description: "2 items",
            collapsibleState: 1,
          },
          children: [
            document("a.ipynb", "a"),
            {
              item: { label: "nested", collapsibleState: 1 },
              children: [document("deep.ipynb", "deep")],
            },
          ],
        },
      ],
    },
  ];

  const THREE = { depth: 3, maxItems: 100 };

  it("reads a group, a place, an agent and a session unless told otherwise", async () => {
    const { nodes, commands } = await snapshotTree(providerOf(spaces));
    const nested = nodeAt(nodeAt(nodeAt(nodes, 0).children, 0).children, 1);
    expect(nested.children).toHaveLength(1);
    expect(nested.more).toBe(false);
    expect([...commands.keys()]).toEqual(["0.0.0", "0.0.1.0"]);
  });

  it("reads Agent Ready's checks under a place: place, site, checks, layer, check", async () => {
    const group = (label: string, children: Element[]): Element => ({
      item: { label, collapsibleState: 1 },
      children,
    });
    const placed = [
      group("This workspace", [
        group("shop.example.com", [
          group("Checks", [
            group("Discovery", [{ item: { label: "robots.txt" } }]),
          ]),
        ]),
      ]),
    ];
    expect(DEFAULT_SNAPSHOT_OPTIONS.depth).toBe(5);
    const { nodes } = await snapshotTree(providerOf(placed));
    const layer = nodeAt(
      nodeAt(nodeAt(nodeAt(nodes, 0).children, 0).children, 0).children,
      0,
    );
    expect(layer.label).toBe("Discovery");
    expect(layer.more).toBe(false);
    expect(layer.children.map((check) => check.label)).toEqual(["robots.txt"]);
  });

  it("reads labels, descriptions and nesting three levels deep", async () => {
    const { nodes } = await snapshotTree(providerOf(spaces), THREE);
    expect(nodes).toHaveLength(1);
    const root = nodeAt(nodes, 0);
    expect(root.label).toBe("Datalayer (Ada)");
    expect(root.expanded).toBe(true);
    const library = nodeAt(root.children, 0);
    expect(library.key).toBe("0.0");
    expect(library.description).toBe("2 items");
    expect(library.expanded).toBe(false);
    expect(library.children.map((child) => child.label)).toEqual([
      "a.ipynb",
      "nested",
    ]);
    // The third level is not read below: it says there is more.
    const nested = nodeAt(library.children, 1);
    expect(nested.key).toBe("0.0.1");
    expect(nested.children).toEqual([]);
    expect(nested.more).toBe(true);
  });

  it("keeps each clickable item's command and arguments by key", async () => {
    const { commands } = await snapshotTree(providerOf(spaces), THREE);
    expect([...commands.keys()]).toEqual(["0.0.0"]);
    expect(commands.get("0.0.0")).toEqual({
      command: "datalayer.openDocument",
      arguments: [{ uid: "a" }],
    });
  });

  it("asks a leaf for no children and stops at the depth asked", async () => {
    const provider = providerOf(spaces);
    await snapshotTree(provider, { depth: 1, maxItems: 10 });
    expect(provider.asked).toEqual([undefined]);
    const { nodes } = await snapshotTree(providerOf(spaces), {
      depth: 1,
      maxItems: 10,
    });
    expect(nodeAt(nodes, 0).children).toEqual([]);
    expect(nodeAt(nodes, 0).more).toBe(true);
  });

  it("caps each level and says there is more", async () => {
    const many: Element[] = [
      {
        item: { label: "Runtimes", collapsibleState: 2 },
        children: Array.from({ length: 5 }, (_, i) =>
          document(`r${i}`, `r${i}`),
        ),
      },
    ];
    const { nodes } = await snapshotTree(providerOf(many), {
      depth: 3,
      maxItems: 3,
    });
    const runtimes = nodeAt(nodes, 0);
    expect(runtimes.children.map((child) => child.label)).toEqual([
      "r0",
      "r1",
      "r2",
    ]);
    expect(runtimes.more).toBe(true);
  });

  it("reads an empty or undefined answer as no nodes", async () => {
    const empty = await snapshotTree({
      getChildren: () => undefined,
      getTreeItem: () => ({}),
    });
    expect(empty.nodes).toEqual([]);
    expect(empty.commands.size).toBe(0);
  });

  it("keys a section's nodes and commands by its view id", async () => {
    const keyed = keyedBySection(
      "datalayerAgentStudio",
      await snapshotTree(providerOf(spaces), THREE),
    );
    const root = nodeAt(keyed.nodes, 0);
    expect(root.key).toBe("datalayerAgentStudio:0");
    expect(nodeAt(nodeAt(root.children, 0).children, 0).key).toBe(
      "datalayerAgentStudio:0.0.0",
    );
    expect([...keyed.commands.keys()]).toEqual(["datalayerAgentStudio:0.0.0"]);
  });
});

describe("the page's messages", () => {
  it("accepts the four the host answers", () => {
    expect(pageMessageOf({ type: "ready" })).toEqual({ type: "ready" });
    expect(pageMessageOf({ type: "login" })).toEqual({ type: "login" });
    expect(
      pageMessageOf({ type: "run", key: "datalayerAgentStudio:0" }),
    ).toEqual({
      type: "run",
      key: "datalayerAgentStudio:0",
    });
    expect(
      pageMessageOf({ type: "refresh", section: "datalayerAgentStudio" }),
    ).toEqual({ type: "refresh", section: "datalayerAgentStudio" });
  });

  it("refuses anything else", () => {
    expect(pageMessageOf(null)).toBeUndefined();
    expect(pageMessageOf("ready")).toBeUndefined();
    expect(pageMessageOf({ type: "run" })).toBeUndefined();
    expect(pageMessageOf({ type: "refresh", section: 3 })).toBeUndefined();
    expect(pageMessageOf({ type: "execute", command: "rm" })).toBeUndefined();
    expect(
      pageMessageOf({ type: "act", command: "datalayer.agentReady.audit" }),
    ).toEqual({ type: "act", command: "datalayer.agentReady.audit" });
    expect(pageMessageOf({ type: "act" })).toBeUndefined();
    expect(pageMessageOf({ type: "act", command: 3 })).toBeUndefined();
  });
});

describe("sessionStateOf", () => {
  it("reads a session's and a team run's state from the contextValue", () => {
    expect(sessionStateOf("session-open-datalayer")).toBe("open");
    expect(sessionStateOf("session-paused-local")).toBe("paused");
    expect(sessionStateOf("team-ended")).toBe("ended");
  });

  it("reads nothing from other rows", () => {
    expect(sessionStateOf("place-datalayer")).toBeUndefined();
    expect(sessionStateOf("application")).toBeUndefined();
    expect(sessionStateOf("session-unknown-local")).toBeUndefined();
    expect(sessionStateOf(undefined)).toBeUndefined();
  });
});

describe("a section's refresh, asked by the page", () => {
  it("waits for the refresh, then draws the section again though nothing changed", async () => {
    const order: string[] = [];
    const sections = [
      {
        id: "datalayerAgentReady",
        refresh: async () => {
          await Promise.resolve();
          order.push("refreshed");
        },
      },
      { id: "datalayerSettings", refresh: () => order.push("other") },
    ];
    expect(
      await refreshSection(sections, "datalayerAgentReady", (id) =>
        order.push(`drawn ${id}`),
      ),
    ).toBe(true);
    expect(order).toEqual(["refreshed", "drawn datalayerAgentReady"]);
  });

  it("draws the section again when its refresh failed: the page is always answered", async () => {
    const drawn: string[] = [];
    const sections = [
      {
        id: "datalayerAgentServer",
        refresh: () => Promise.reject(new Error("Datalayer did not answer")),
      },
    ];
    expect(
      await refreshSection(sections, "datalayerAgentServer", (id) =>
        drawn.push(id),
      ),
    ).toBe(true);
    expect(drawn).toEqual(["datalayerAgentServer"]);
  });

  it("does nothing for a section the page does not have", async () => {
    const drawn: string[] = [];
    expect(await refreshSection([], "unknown", (id) => drawn.push(id))).toBe(
      false,
    );
    expect(drawn).toEqual([]);
  });
});

describe("the agents and sessions' messages", () => {
  it("takes a row's action, an agent's by its uid, a session's by its key", () => {
    expect(
      pageMessageOf({
        type: "agents-act",
        target: "agent",
        uid: "01KRUNNING",
        action: "pause",
      }),
    ).toEqual({
      type: "agents-act",
      target: "agent",
      uid: "01KRUNNING",
      action: "pause",
    });
    expect(
      pageMessageOf({
        type: "agents-act",
        target: "session",
        key: "datalayer:S1",
        action: "new-session",
      }),
    ).toEqual({
      type: "agents-act",
      target: "session",
      key: "datalayer:S1",
      action: "new-session",
    });
    expect(HOME_ACTIONS).toEqual([
      "open",
      "new-session",
      "pause",
      "resume",
      "remove",
    ]);
  });

  it("refuses an unknown action, target or a row named by nothing", () => {
    expect(
      pageMessageOf({
        type: "agents-act",
        target: "agent",
        uid: "u",
        action: "delete",
      }),
    ).toBeUndefined();
    expect(
      pageMessageOf({
        type: "agents-act",
        target: "runtime",
        uid: "u",
        action: "pause",
      }),
    ).toBeUndefined();
    expect(
      pageMessageOf({
        type: "agents-act",
        target: "session",
        key: "",
        action: "pause",
      }),
    ).toBeUndefined();
  });

  it("takes a refresh and the decks' two buttons", () => {
    expect(pageMessageOf({ type: "agents-refresh" })).toEqual({
      type: "agents-refresh",
    });
    expect(pageMessageOf({ type: "decks", action: "new" })).toEqual({
      type: "decks",
      action: "new",
    });
    expect(pageMessageOf({ type: "decks", action: "rm" })).toBeUndefined();
  });

  it("takes a new file of one of the three kinds, and no other", () => {
    for (const kind of ["deck", "cells", "docs"]) {
      expect(pageMessageOf({ type: "new-file", kind })).toEqual({
        type: "new-file",
        kind,
      });
    }
    expect(pageMessageOf({ type: "new-file", kind: "ipynb" })).toBeUndefined();
    expect(pageMessageOf({ type: "new-file" })).toBeUndefined();
  });
});
