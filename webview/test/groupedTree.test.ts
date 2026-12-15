/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A view made of groups, each read by its own provider: Agent Studio is
 * Spaces (what is built); Agent Server is its own rows, then Agents and
 * Sessions (what runs and what is said to it). A group that reads
 * Datalayer offers the sign-in while nobody is signed in; a provider's
 * change redraws its group and no other.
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
  GroupedTreeProvider,
  GroupItem,
  GroupSignInItem,
  type GroupSource,
} from "../../src/providers/groupedTreeProvider";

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
  key: GroupSource["key"],
  provider: unknown,
  over: Partial<GroupSource> = {},
): GroupSource => ({
  key,
  label: key[0]!.toUpperCase() + key.slice(1),
  icon: "hubot",
  tooltip: "",
  provider: provider as GroupSource["provider"],
  needsSignIn: false,
  what: `your ${key}`,
  ...over,
});

describe("the Agent Studio and Agent Server trees", () => {
  const session = new Row("A session", "session-open-local");
  const place = new Row("On this machine", "place", [session]);
  const runtime = new Row("My agent", "runtime");
  const space = new Row("Library", "space", [new Row("a.ipynb", "notebook")]);
  const root = new Row("Spaces", "root", [space]);
  const hold = new Row("post_invoice", "server-approval-pending");
  const approvals = new Row("Approvals", "", [hold]);
  const actions = new Row("Actions", "");

  const build = (signedIn: boolean) => {
    const sessions = stub([place]);
    const agents = stub([runtime]);
    const spaces = stub([root]);
    let filter = "";
    const own = stub([approvals, actions]);
    // Agent Server: its own rows, then what runs and what is said to it.
    const tree = new GroupedTreeProvider({
      view: "server",
      lead: own.provider as GroupSource["provider"],
      sources: [
        source("agents", agents.provider, { needsSignIn: true }),
        source("sessions", sessions.provider, { description: () => filter }),
      ],
      signedIn: () => signedIn,
    });
    // Agent Studio: what is built.
    const studio = new GroupedTreeProvider({
      view: "studio",
      sources: [
        source("spaces", spaces.provider, {
          needsSignIn: true,
          wraps: (item) => item.contextValue === "root",
        }),
      ],
      signedIn: () => signedIn,
    });
    return {
      tree,
      studio,
      own,
      sessions,
      agents,
      spaces,
      setFilter: (said: string) => {
        filter = said;
      },
    };
  };

  it("Agent Server is its own rows, then Agents and Sessions, each a group with its own menu key", async () => {
    const { tree } = build(true);
    const roots = (await tree.getChildren()) as TreeItem[];
    expect(roots.map((row) => [row.label, row.contextValue])).toEqual([
      ["Approvals", ""],
      ["Actions", ""],
      ["Agents", "server-agents"],
      ["Sessions", "server-sessions"],
    ]);
    expect(roots.slice(2).map((group) => group.id)).toEqual([
      "server:agents",
      "server:sessions",
    ]);
    // The Agent Server's rows are its provider's own, at any depth.
    expect(await tree.getChildren(approvals)).toEqual([hold]);
    expect(tree.getTreeItem(hold)).toBe(hold);
  });

  it("Agent Studio is Spaces: no session and no running agent is in it", async () => {
    const { studio } = build(true);
    const groups = (await studio.getChildren()) as GroupItem[];
    expect(groups.map((group) => [group.id, group.contextValue])).toEqual([
      ["studio:spaces", "studio-spaces"],
    ]);
    expect(studio.group("sessions")).toBeUndefined();
    expect(studio.group("agents")).toBeUndefined();
  });

  it("shows each group's rows as its provider answers them, at any depth", async () => {
    const { tree } = build(true);
    expect(await tree.getChildren(tree.group("sessions"))).toEqual([place]);
    expect(await tree.getChildren(place)).toEqual([session]);
    expect(await tree.getChildren(tree.group("agents"))).toEqual([runtime]);
    expect(tree.getTreeItem(runtime)).toBe(runtime);
  });

  it("shows a provider's only wrapping root through: the spaces under Spaces", async () => {
    const { studio } = build(true);
    expect(await studio.getChildren(studio.group("spaces"))).toEqual([space]);
    expect(
      ((await studio.getChildren(space)) as Row[]).map((row) => row.label),
    ).toEqual(["a.ipynb"]);
  });

  it("offers the sign-in in the groups that read Datalayer, and lists local sessions either way", async () => {
    const { tree } = build(false);
    expect(await tree.getChildren(tree.group("sessions"))).toEqual([place]);
    const [row] = (await tree.getChildren(
      tree.group("agents"),
    )) as GroupSignInItem[];
    expect(row).toBeInstanceOf(GroupSignInItem);
    expect(row?.contextValue).toBe("server-sign-in");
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
    const { tree, studio, agents, spaces } = build(true);
    const fired: unknown[] = [];
    tree.onDidChangeTreeData((element) => fired.push(element));
    agents.changed.fire(undefined);
    expect(fired).toEqual([tree.group("agents")]);
    await tree.getChildren(tree.group("agents"));
    agents.changed.fire(runtime);
    expect(fired[1]).toBe(runtime);
    tree.refresh();
    expect(fired[2]).toBeUndefined();
    // The root shown through is no row of this tree: its group is redrawn.
    const drawn: unknown[] = [];
    studio.onDidChangeTreeData((element) => drawn.push(element));
    spaces.changed.fire(root);
    expect(drawn).toEqual([studio.group("spaces")]);
  });

  it("reads the whole Agent Server tree again when its own rows changed, one row when it names it", async () => {
    const { tree, own } = build(true);
    const fired: unknown[] = [];
    tree.onDidChangeTreeData((element) => fired.push(element));
    own.changed.fire(undefined);
    expect(fired).toEqual([undefined]);
    await tree.getChildren();
    own.changed.fire(approvals);
    expect(fired[1]).toBe(approvals);
  });
});
