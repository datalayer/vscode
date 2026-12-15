/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A row of a product's view (Agent Ready, Agent Server), as the pure modules
 * build it and the tree provider draws it: its words, its codicon, what its
 * menus match on, the row's command and what the command acts on.
 *
 * Pure: no `vscode`. `providers/productTreeProvider.ts` turns a node into a
 * `vscode.TreeItem`.
 *
 * @module products/productNode
 */

/** A row of a product's view. */
export interface ProductNode {
  /** Unique in the view, stable across reads: the tree keeps its place by it. */
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  /** A codicon id. */
  icon: string;
  /** A theme color id for the icon (`testing.iconPassed`, …), when it says a state. */
  color?: string;
  /** What the view's menus match on (`viewItem`). */
  context?: string;
  /** Whether a row with children is drawn open. */
  expanded?: boolean;
  children?: ProductNode[];
  /** The command a click runs; the node is its argument. */
  command?: { id: string; title: string };
  /** What the row's commands act on: an address, a folder, an approval's id. */
  target?: Record<string, string>;
}

/**
 * One sentence as a row: nothing found, or a place that did not answer.
 *
 * @param id - The row's id.
 * @param sentence - What the row says.
 * @param problem - Whether it says something failed.
 *
 * @returns The row.
 */
export function noteNode(
  id: string,
  sentence: string,
  problem = false,
): ProductNode {
  return {
    id,
    label: sentence,
    tooltip: sentence,
    icon: problem ? "warning" : "info",
    context: problem ? "note-problem" : "note",
  };
}

/**
 * The line an `agent` command prints when a product's engine is not
 * installed beside it, read from its output.
 *
 * @param lines - What the command printed.
 * @param command - The sub-command asked (`ready`, `server`).
 *
 * @returns Whether `agent` said it does not know the sub-command.
 */
export function unknownCommand(
  lines: readonly string[],
  command: string,
): boolean {
  return lines.some((line) =>
    new RegExp(`No such command ['"]?${command}['"]?`, "i").test(line),
  );
}
