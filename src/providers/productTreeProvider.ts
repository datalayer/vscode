/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tree behind a product's view (Agent Ready, Agent Server): it draws the
 * rows a pure module built (`products/productNode.ts`) and reads them again
 * when asked. One read serves the whole tree; what the read found is told to
 * whoever listens ({@link ProductTreeProvider.onDidRead}), which is how
 * Agent Server's view shows the calls waiting as its badge.
 *
 * @module providers/productTreeProvider
 */

import * as vscode from "vscode";

import type { ProductNode } from "../products/productNode";

/**
 * A row as VS Code draws it.
 *
 * @param node - The row.
 *
 * @returns The tree item, its command given the row as argument.
 */
export function productTreeItem(node: ProductNode): vscode.TreeItem {
  const item = new vscode.TreeItem(
    node.label,
    node.children?.length
      ? node.expanded
        ? vscode.TreeItemCollapsibleState.Expanded
        : vscode.TreeItemCollapsibleState.Collapsed
      : vscode.TreeItemCollapsibleState.None,
  );
  item.id = node.id;
  item.description = node.description;
  item.tooltip = node.tooltip;
  item.contextValue = node.context;
  item.iconPath = new vscode.ThemeIcon(
    node.icon,
    node.color ? new vscode.ThemeColor(node.color) : undefined,
  );
  if (node.command) {
    item.command = {
      command: node.command.id,
      title: node.command.title,
      arguments: [node],
    };
  }
  return item;
}

/** The tree of a product's view, over rows read by a function. */
export class ProductTreeProvider<R>
  implements vscode.TreeDataProvider<ProductNode>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<
    ProductNode | undefined | void
  >();
  /** Fires when the rows are to be read again. */
  readonly onDidChangeTreeData: vscode.Event<ProductNode | undefined | void> =
    this.changed.event;

  private readonly wasRead = new vscode.EventEmitter<R>();
  /** Fires with what a read found, each time the roots are read. */
  readonly onDidRead: vscode.Event<R> = this.wasRead.event;

  private roots: Promise<ProductNode[]> | undefined;

  /**
   * @param read - Reads what the view shows.
   * @param nodes - Builds the rows from what was read.
   */
  constructor(
    private readonly read: () => Promise<R>,
    private readonly nodes: (found: R) => ProductNode[],
  ) {}

  /** Reads the rows again. */
  refresh(): void {
    this.roots = undefined;
    this.changed.fire();
  }

  /**
   * The row as VS Code draws it.
   *
   * @param node - A row the provider answered.
   *
   * @returns What VS Code draws for the row.
   */
  getTreeItem(node: ProductNode): vscode.TreeItem {
    return productTreeItem(node);
  }

  /**
   * The rows under a row, or the roots, read once until the next refresh.
   *
   * @param node - The row whose children are asked; none for the roots.
   *
   * @returns The rows.
   */
  getChildren(node?: ProductNode): Promise<ProductNode[]> {
    if (node) {
      return Promise.resolve(node.children ?? []);
    }
    this.roots ??= this.read().then((found) => {
      this.wasRead.fire(found);
      return this.nodes(found);
    });
    return this.roots;
  }

  /** Releases the provider's emitters. */
  dispose(): void {
    this.changed.dispose();
    this.wasRead.dispose();
  }
}
