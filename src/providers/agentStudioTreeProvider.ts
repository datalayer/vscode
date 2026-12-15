/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio view: the person's sessions, agents and spaces as three
 * groups of one tree. Each group is drawn by the provider that reads it
 * (`sessionsTreeProvider`, `runtimesTreeProvider`, `spacesTreeProvider`):
 * this tree places their rows under a group, passes each row back to the
 * provider it came from, and redraws a group when its provider says it
 * changed. The rows are the providers' own, so every command and menu of a
 * session, an agent or a space acts on the row it always acted on.
 *
 * A group whose provider needs the sign-in says so in one row while nobody
 * is signed in; Sessions lists this machine's sessions either way.
 *
 * @module providers/agentStudioTreeProvider
 */

import * as vscode from "vscode";

/** The groups, in the order they are shown. */
export type StudioGroupKey = "sessions" | "agents" | "spaces";

/** A provider as this tree asks it. */
interface GroupProvider {
  getChildren(element?: unknown): vscode.ProviderResult<unknown[]>;
  getTreeItem(element: unknown): vscode.TreeItem | Thenable<vscode.TreeItem>;
  onDidChangeTreeData?: vscode.Event<unknown>;
}

/** One group: its words and the provider that reads it. */
export interface StudioGroupSource {
  key: StudioGroupKey;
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
export class StudioGroupItem extends vscode.TreeItem {
  /**
   * @param source - The group's words and provider.
   */
  constructor(public readonly source: StudioGroupSource) {
    super(source.label, vscode.TreeItemCollapsibleState.Expanded);
    this.id = `studio:${source.key}`;
    this.contextValue = `studio-${source.key}`;
    this.iconPath = new vscode.ThemeIcon(source.icon);
    this.tooltip = source.tooltip;
    this.description = source.description?.() || undefined;
  }
}

/** The row of a group that needs the sign-in, while nobody is signed in. */
export class StudioSignInItem extends vscode.TreeItem {
  /**
   * @param source - The group the row stands in.
   */
  constructor(source: StudioGroupSource) {
    super(
      `Sign in to see ${source.what}`,
      vscode.TreeItemCollapsibleState.None,
    );
    this.id = `studio:${source.key}:sign-in`;
    this.contextValue = "studio-sign-in";
    this.iconPath = new vscode.ThemeIcon("sign-in");
    this.tooltip = "Sign in to Datalayer";
    this.command = { command: "datalayer.login", title: "Sign In" };
  }
}

/** The Agent Studio view's tree. */
export class AgentStudioTreeProvider
  implements vscode.TreeDataProvider<unknown>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<unknown>();
  /** Fires with a group when its provider changed, or with the provider's own row. */
  readonly onDidChangeTreeData: vscode.Event<unknown> = this.changed.event;

  private readonly groups: StudioGroupItem[];
  /** The provider each row came from. */
  private readonly owners = new WeakMap<object, GroupProvider>();
  private readonly subscriptions: vscode.Disposable[] = [];

  /**
   * @param sources - The groups, in the order they are shown.
   * @param signedIn - Whether someone is signed in to Datalayer.
   */
  constructor(
    sources: readonly StudioGroupSource[],
    private readonly signedIn: () => boolean,
  ) {
    this.groups = sources.map((source) => new StudioGroupItem(source));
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
  group(key: StudioGroupKey): StudioGroupItem | undefined {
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
    if (element instanceof StudioGroupItem) {
      // Said again at each draw: a filter narrows the group's rows.
      element.description = element.source.description?.() || undefined;
      return element;
    }
    if (element instanceof StudioSignInItem) {
      return element;
    }
    const owner = this.owners.get(element as object);
    return owner ? owner.getTreeItem(element) : (element as vscode.TreeItem);
  }

  /**
   * The rows under a row: the groups, a group's rows from its provider, or
   * a provider's row's own children.
   *
   * @param element - The row whose children are asked; none for the groups.
   *
   * @returns The rows.
   */
  async getChildren(element?: unknown): Promise<unknown[]> {
    if (!element) {
      return this.groups;
    }
    if (element instanceof StudioSignInItem) {
      return [];
    }
    if (element instanceof StudioGroupItem) {
      const { source } = element;
      if (source.needsSignIn && !this.signedIn()) {
        return [new StudioSignInItem(source)];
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
