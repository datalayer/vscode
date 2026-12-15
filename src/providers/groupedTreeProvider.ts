/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A view made of groups, each drawn by the provider that reads it: this
 * tree places a provider's rows under its group, passes each row back to
 * the provider it came from, and redraws a group when its provider says it
 * changed. The rows are the providers' own, so every command and menu of a
 * session, an agent or a space acts on the row it always acted on.
 *
 * Home holds the person's spaces: the Spaces group
 * (`spacesTreeProvider`), under the view's own rows. Agent Server is what
 * runs and what is said to
 * it: the Agent Server's own rows first (approvals, actions, traffic,
 * websites), shown as they are, then the Agents and the Sessions groups
 * (`runtimesTreeProvider`, `sessionsTreeProvider`).
 *
 * A group whose provider needs the sign-in says so in one row while nobody
 * is signed in; Sessions lists this machine's sessions either way.
 *
 * @module providers/groupedTreeProvider
 */

import * as vscode from "vscode";

/** The groups a view can hold. */
export type GroupKey = "sessions" | "agents" | "spaces";

/** The view a group is in: the prefix of its row's id and context (`server-sessions`, `home-spaces`). */
export type GroupView = "home" | "server";

/** A provider as this tree asks it. */
interface GroupProvider {
  getChildren(element?: unknown): vscode.ProviderResult<unknown[]>;
  getTreeItem(element: unknown): vscode.TreeItem | Thenable<vscode.TreeItem>;
  onDidChangeTreeData?: vscode.Event<unknown>;
}

/** One group: its words and the provider that reads it. */
export interface GroupSource {
  key: GroupKey;
  label: string;
  /** A codicon id. */
  icon: string;
  tooltip: string;
  /** The tree data provider whose rows the group shows. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  provider: vscode.TreeDataProvider<any>;
  /** What the group's row says beside its name now (a filter in force). */
  description?: () => string;
  /** Whether the group reads Datalayer, and so needs the sign-in. */
  needsSignIn: boolean;
  /** What the group lists, for the row shown while signed out (`your agents`). */
  what: string;
  /**
   * Whether a root row of the provider only wraps its rows, which are then
   * shown directly under the group.
   */
  wraps?: (item: vscode.TreeItem) => boolean;
}

/** A group's row. */
export class GroupItem extends vscode.TreeItem {
  /**
   * @param view - The view the group is in.
   * @param source - The group's words and provider.
   */
  constructor(
    view: GroupView,
    public readonly source: GroupSource,
  ) {
    super(source.label, vscode.TreeItemCollapsibleState.Expanded);
    this.id = `${view}:${source.key}`;
    this.contextValue = `${view}-${source.key}`;
    this.iconPath = new vscode.ThemeIcon(source.icon);
    this.tooltip = source.tooltip;
    this.description = source.description?.() || undefined;
  }
}

/** The row of a group that needs the sign-in, while nobody is signed in. */
export class GroupSignInItem extends vscode.TreeItem {
  /**
   * @param view - The view the group is in.
   * @param source - The group the row stands in.
   */
  constructor(view: GroupView, source: GroupSource) {
    super(
      `Sign in to see ${source.what}`,
      vscode.TreeItemCollapsibleState.None,
    );
    this.id = `${view}:${source.key}:sign-in`;
    this.contextValue = `${view}-sign-in`;
    this.iconPath = new vscode.ThemeIcon("sign-in");
    this.tooltip = "Sign in to Datalayer";
    this.command = { command: "datalayer.login", title: "Sign In" };
  }
}

/** What a grouped view shows. */
export interface GroupedTreeOptions {
  /** The view: the prefix of its groups' ids and contexts. */
  view: GroupView;
  /** The groups, in the order they are shown. */
  sources: readonly GroupSource[];
  /** Whether someone is signed in to Datalayer. */
  signedIn: () => boolean;
  /**
   * A provider whose own rows are shown first, as they are, above the
   * groups: the Agent Server's.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lead?: vscode.TreeDataProvider<any>;
}

/** The tree of a view made of groups. */
export class GroupedTreeProvider
  implements vscode.TreeDataProvider<unknown>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<unknown>();
  /** Fires with a group when its provider changed, or with the provider's own row. */
  readonly onDidChangeTreeData: vscode.Event<unknown> = this.changed.event;

  private readonly view: GroupView;
  private readonly signedIn: () => boolean;
  private readonly lead: GroupProvider | undefined;
  private readonly groups: GroupItem[];
  /** The provider each row came from. */
  private readonly owners = new WeakMap<object, GroupProvider>();
  private readonly subscriptions: vscode.Disposable[] = [];

  /**
   * @param options - The view, its groups and the rows shown above them.
   */
  constructor(options: GroupedTreeOptions) {
    this.view = options.view;
    this.signedIn = options.signedIn;
    this.lead = options.lead as GroupProvider | undefined;
    this.groups = options.sources.map(
      (source) => new GroupItem(options.view, source),
    );
    const leadChanged = this.lead?.onDidChangeTreeData;
    if (leadChanged) {
      this.subscriptions.push(
        // The lead's roots are this tree's: when it says "everything", the
        // whole tree is read again.
        leadChanged((element) =>
          this.changed.fire(
            element && typeof element === "object" && this.owners.has(element)
              ? element
              : undefined,
          ),
        ),
      );
    }
    for (const group of this.groups) {
      const provider = group.source.provider as GroupProvider;
      if (provider.onDidChangeTreeData) {
        this.subscriptions.push(
          // A provider that says "everything" changed its group, no more;
          // so does a row this tree never answered (a root it shows through).
          provider.onDidChangeTreeData((element) =>
            this.changed.fire(
              element && typeof element === "object" && this.owners.has(element)
                ? element
                : group,
            ),
          ),
        );
      }
    }
  }

  /**
   * The group of a key.
   *
   * @param key - Which group.
   *
   * @returns Its row, or nothing when the tree has no such group.
   */
  group(key: GroupKey): GroupItem | undefined {
    return this.groups.find((group) => group.source.key === key);
  }

  /** Redraws every group, each read again by its provider. */
  refresh(): void {
    this.changed.fire(undefined);
  }

  /**
   * A row as VS Code draws it: a group's own, else its provider's.
   *
   * @param element - A row this tree answered.
   *
   * @returns What the group or its provider draws for the row.
   */
  getTreeItem(element: unknown): vscode.TreeItem | Thenable<vscode.TreeItem> {
    if (element instanceof GroupItem) {
      // Said again at each draw: a filter narrows the group's rows.
      element.description = element.source.description?.() || undefined;
      return element;
    }
    if (element instanceof GroupSignInItem) {
      return element;
    }
    const owner = this.owners.get(element as object);
    return owner ? owner.getTreeItem(element) : (element as vscode.TreeItem);
  }

  /**
   * The rows under a row: the lead's rows then the groups, a group's rows
   * from its provider, or a provider's row's own children.
   *
   * @param element - The row whose children are asked; none for the roots.
   *
   * @returns The rows.
   */
  async getChildren(element?: unknown): Promise<unknown[]> {
    if (!element) {
      const first = this.lead
        ? this.owned(this.lead, (await this.lead.getChildren()) ?? [])
        : [];
      return [...first, ...this.groups];
    }
    if (element instanceof GroupSignInItem) {
      return [];
    }
    if (element instanceof GroupItem) {
      const { source } = element;
      if (source.needsSignIn && !this.signedIn()) {
        return [new GroupSignInItem(this.view, source)];
      }
      const provider = source.provider as GroupProvider;
      const roots = (await provider.getChildren()) ?? [];
      const only = roots.length === 1 ? roots[0] : undefined;
      if (only && source.wraps) {
        const item = await provider.getTreeItem(only);
        if (source.wraps(item)) {
          return this.owned(provider, (await provider.getChildren(only)) ?? []);
        }
      }
      return this.owned(provider, roots);
    }
    const owner = this.owners.get(element as object);
    return owner
      ? this.owned(owner, (await owner.getChildren(element)) ?? [])
      : [];
  }

  /**
   * Remembers which provider rows came from.
   *
   * @param provider - The provider that answered the rows.
   * @param rows - Its rows.
   *
   * @returns The same rows.
   */
  private owned(provider: GroupProvider, rows: unknown[]): unknown[] {
    for (const row of rows) {
      if (row && typeof row === "object") {
        this.owners.set(row, provider);
      }
    }
    return rows;
  }

  /** Stops listening to the groups' providers. */
  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    this.changed.dispose();
  }
}
