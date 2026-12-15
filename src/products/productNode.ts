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
 * Where a product's rows come from: this machine (the open-source engine's
 * reports, the Agent Server's console) or Datalayer (the hosted product,
 * for the person signed in).
 */
export interface ProductPlace {
  /** Unique in the view (`local`, `datalayer`). */
  id: string;
  label: string;
  description?: string;
  tooltip?: string;
  /** A codicon id. */
  icon: string;
  /** What the place holds, as rows. */
  nodes: ProductNode[];
}

/**
 * A view's rows from its places: one place shows its rows at the top; with
 * several, each is a row with its own under it, so a site audited here and
 * one followed on Datalayer are never mixed up.
 *
 * @param view - The view's prefix for the places' ids (`ready`, `server`).
 * @param places - The places read, in the order they are shown.
 *
 * @returns The rows.
 */
export function placedNodes(
  view: string,
  places: readonly ProductPlace[],
): ProductNode[] {
  if (places.length === 1) {
    return places[0]?.nodes ?? [];
  }
  return places.map((place) => ({
    id: `${view}:place:${place.id}`,
    label: place.label,
    description: place.description,
    tooltip: place.tooltip,
    icon: place.icon,
    context: `place-${place.id}`,
    expanded: true,
    children: place.nodes,
  }));
}

/**
 * What Datalayer answered for the person signed in: nothing is asked while
 * nobody is, nothing is known while the person who just signed in is being
 * asked for, and a refusal is the service's own sentence.
 */
export type Hosted<T> =
  | { state: "signed-out" }
  | { state: "reading" }
  | { state: "read"; value: T }
  | { state: "problem"; problem: string };

/** Nobody is signed in: Datalayer is not asked. */
export const SIGNED_OUT: Hosted<never> = { state: "signed-out" };

/**
 * Someone just signed in and Datalayer has not answered for them yet:
 * nothing of the person before is shown or counted meanwhile.
 */
export const READING: Hosted<never> = { state: "reading" };

/**
 * The row shown while Datalayer is asked for the person who just signed in.
 *
 * @param view - The view's prefix for the row's id (`ready`, `server`).
 *
 * @returns The row.
 */
export function readingNode(view: string): ProductNode {
  return noteNode(`${view}:hosted:reading`, "Asking Datalayer…");
}

/**
 * The row that offers the sign-in, in a view that also reads Datalayer.
 *
 * @param view - The view's prefix for the row's id (`ready`, `server`).
 * @param what - What signing in adds (`the websites you follow on Datalayer`).
 *
 * @returns The row; a click signs in.
 */
export function signInNode(view: string, what: string): ProductNode {
  return {
    id: `${view}:sign-in`,
    label: `Sign in to see ${what}`,
    tooltip: "Sign in to Datalayer",
    icon: "sign-in",
    context: "product-sign-in",
    command: { id: "datalayer.login", title: "Sign In" },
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
