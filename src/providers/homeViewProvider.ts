/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tree of the sidebar's Home view: the view's own rows (*Open
 * Datalayer*, *Profile* or the sign-in), then the person's spaces, a group
 * drawn by its own provider (`groupedTreeProvider.ts` over
 * `spacesTreeProvider.ts`), so every command and menu of a space, a
 * notebook or a document acts on the row it always acted on.
 *
 * @module providers/homeViewProvider
 */

import * as vscode from "vscode";

/**
 * The sidebar's Home view: its own rows, then the rows of the group under
 * them (the person's spaces), each drawn and opened by the group's provider.
 *
 * @param rows - The view's own rows, read at each draw.
 * @param group - The provider of what is under them.
 * @param rowsChanged - Fires when the view's own rows change.
 *
 * @returns The view's tree; disposed, it stops listening.
 */
export function homeViewProvider(
  rows: () => vscode.TreeItem[],
  group: vscode.TreeDataProvider<unknown>,
  rowsChanged: vscode.Event<void>,
): vscode.TreeDataProvider<unknown> & vscode.Disposable {
  // The view's own rows, every one drawn so far: any other row is the group's.
  const own = new WeakSet<object>();
  const isOwn = (element: unknown): boolean =>
    typeof element === "object" && element !== null && own.has(element);
  const changed = new vscode.EventEmitter<unknown>();
  const listening = [
    rowsChanged(() => changed.fire(undefined)),
    group.onDidChangeTreeData?.((element) =>
      changed.fire(element ?? undefined),
    ),
  ];
  return {
    dispose: () => {
      for (const one of listening) {
        one?.dispose();
      }
      changed.dispose();
    },
    onDidChangeTreeData: changed.event,
    getTreeItem: (element) =>
      isOwn(element)
        ? (element as vscode.TreeItem)
        : group.getTreeItem(element),
    getChildren: async (element) => {
      if (element) {
        return isOwn(element) ? [] : ((await group.getChildren(element)) ?? []);
      }
      const first = rows();
      for (const row of first) {
        own.add(row);
      }
      return [...first, ...((await group.getChildren()) ?? [])];
    },
  };
}
