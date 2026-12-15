/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio view's tree: Sessions, Agents and Spaces as three groups
 * of one tree, each read by its own provider; a group that reads Datalayer
 * offers the sign-in while nobody is signed in; a provider's change redraws
 * its group and no other.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => {
  class EventEmitter<T> {
    listeners: Array<(value: T) => void> = [];
    event = (listener: (value: T) => void) => {
      this.listeners.push(listener);
      return { dispose: () => undefined };
    };
    fire(value: T) {
      for (const listener of this.listeners) {
        listener(value);
      }
    }
    dispose() {
      return undefined;
    }
  }
  return {
    EventEmitter,
    TreeItem: class {
      id?: string;
      contextValue?: string;
      description?: string;
      constructor(
        public readonly label: string,
        public readonly collapsibleState?: number,
      ) {}
    },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class {
      constructor(public readonly id: string) {}
    },
  };
});

import { EventEmitter, TreeItem } from "vscode";

import {
  AgentStudioTreeProvider,
  StudioGroupItem,
  type StudioGroupSource,
  StudioSignInItem,
} from "../../src/providers/agentStudioTreeProvider";

/** A row of a stub provider. */
class Row extends TreeItem {
  constructor(
    label: string,
    context: string,
    public readonly rows: Row[] = [],
  ) {
    super(label);
    this.contextValue = context;
  }
}

/** A provider over fixed rows, which says when it changed. */
function stub(roots: Row[]) {
  const changed = new EventEmitter<Row | undefined>();
  return {
    changed,
    provider: {
      onDidChangeTreeData: changed.event,
      getTreeItem: (row: Row) => row,
      getChildren: (row?: Row) => (row ? row.rows : roots),
    },
  };
}

const source = (
  key: StudioGroupSource["key"],
  provider: unknown,
  over: Partial<StudioGroupSource> = {},
): StudioGroupSource => ({
  key,
  label: key[0]!.toUpperCase() + key.slice(1),
  icon: "hubot",
  tooltip: "",
  provider: provider as StudioGroupSource["provider"],
  needsSignIn: false,
  what: `your ${key}`,
  ...over,
});

describe("the Agent Studio tree", () => {
  const session = new Row("A session", "session-open-local");
  const place = new Row("On this machine", "place", [session]);
  const runtime = new Row("My agent", "runtime");
  const space = new Row("Library", "space", [new Row("a.ipynb", "notebook")]);
  const root = new Row("Spaces", "root", [space]);

  const build = (signedIn: boolean) => {
    const sessions = stub([place]);
    const agents = stub([runtime]);
    const spaces = stub([root]);
    let filter = "";
    const tree = new AgentStudioTreeProvider(
      [
        source("sessions", sessions.provider, { description: () => filter }),
        source("agents", agents.provider, { needsSignIn: true }),
        source("spaces", spaces.provider, {
          needsSignIn: true,
          wraps: (item) => item.contextValue === "root",
        }),
      ],
      () => signedIn,
    );
    return {
      tree,
      sessions,
      agents,
      spaces,
      setFilter: (said: string) => {
        filter = said;
      },
    };
  };

  it("is Sessions, Agents and Spaces, each a group with its own menu key", async () => {
    const { tree } = build(true);
    const groups = (await tree.getChildren()) as StudioGroupItem[];
    expect(groups.map((group) => [group.label, group.contextValue])).toEqual([
      ["Sessions", "studio-sessions"],
      ["Agents", "studio-agents"],
      ["Spaces", "studio-spaces"],
    ]);
    expect(groups.map((group) => group.id)).toEqual([
      "studio:sessions",
      "studio:agents",
      "studio:spaces",
    ]);
  });

  it("shows each group's rows as its provider answers them, at any depth", async () => {
    const { tree } = build(true);
    expect(await tree.getChildren(tree.group("sessions"))).toEqual([place]);
    expect(await tree.getChildren(place)).toEqual([session]);
    expect(await tree.getChildren(tree.group("agents"))).toEqual([runtime]);
    expect(tree.getTreeItem(runtime)).toBe(runtime);
  });

  it("shows a provider's only wrapping root through: the spaces under Spaces", async () => {
    const { tree } = build(true);
    expect(await tree.getChildren(tree.group("spaces"))).toEqual([space]);
    expect(
      ((await tree.getChildren(space)) as Row[]).map((row) => row.label),
    ).toEqual(["a.ipynb"]);
  });

  it("offers the sign-in in the groups that read Datalayer, and lists local sessions either way", async () => {
    const { tree } = build(false);
    expect(await tree.getChildren(tree.group("sessions"))).toEqual([place]);
    const [row] = (await tree.getChildren(
      tree.group("agents"),
    )) as StudioSignInItem[];
    expect(row).toBeInstanceOf(StudioSignInItem);
    expect(row?.label).toBe("Sign in to see your agents");
    expect(row?.command?.command).toBe("datalayer.login");
    expect(await tree.getChildren(row)).toEqual([]);
  });

  it("says a group's filter beside its name, read again at each draw", () => {
    const { tree, setFilter } = build(true);
    const group = tree.group("sessions")!;
    expect((tree.getTreeItem(group) as TreeItem).description).toBeUndefined();
    setFilter("state: open");
    expect((tree.getTreeItem(group) as TreeItem).description).toBe(
      "state: open",
    );
  });

  it("redraws a provider's group when it changed, its own row when the tree answered it", async () => {
    const { tree, agents, spaces } = build(true);
    const fired: unknown[] = [];
    tree.onDidChangeTreeData((element) => fired.push(element));
    agents.changed.fire(undefined);
    expect(fired).toEqual([tree.group("agents")]);
    await tree.getChildren(tree.group("agents"));
    agents.changed.fire(runtime);
    expect(fired[1]).toBe(runtime);
    // The root shown through is no row of this tree: its group is redrawn.
    spaces.changed.fire(root);
    expect(fired[2]).toBe(tree.group("spaces"));
    tree.refresh();
    expect(fired[3]).toBeUndefined();
  });
});
