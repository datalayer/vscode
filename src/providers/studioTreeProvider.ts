/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tree of the Agent Studio view: the Studio's five groups (Agents,
 * Scenes, Stages, Battles, Rankings), each read from Datalayer when it is
 * first opened, not before. While a group is being asked for it says so in
 * one row, then the tree draws it again from the answer; a refusal is one
 * row with the service's sentence.
 *
 * A sign-in, a sign-out or one person in place of another forgets every
 * answer at once, one still under way included: the groups open are asked
 * again for the person now signed in.
 *
 * @module providers/studioTreeProvider
 */

import * as vscode from "vscode";

import {
  STUDIO_GROUP_KEYS,
  type StudioGroupKey,
  studioGroupNode,
  studioGroupNodes,
  type StudioReads,
} from "../products/agentStudio";
import {
  type Hosted,
  type ProductNode,
  READING,
} from "../products/productNode";
import { Reading } from "../services/products/reading";
import { productTreeItem } from "./productTreeProvider";

/** Reads one group from Datalayer. */
export type StudioGroupReader = <K extends StudioGroupKey>(
  key: K,
) => Promise<Hosted<StudioReads[K]>>;

/** The tree of the Agent Studio view. */
export class StudioTreeProvider
  implements vscode.TreeDataProvider<ProductNode>, vscode.Disposable
{
  private readonly changed = new vscode.EventEmitter<
    ProductNode | undefined | void
  >();
  /** Fires when the rows are to be drawn again. */
  readonly onDidChangeTreeData: vscode.Event<ProductNode | undefined | void> =
    this.changed.event;

  private readonly groups: ProductNode[] = STUDIO_GROUP_KEYS.map((key) =>
    studioGroupNode(key),
  );
  private readonly readings: {
    [K in StudioGroupKey]: Reading<Hosted<StudioReads[K]>>;
  };
  private readonly subscriptions: vscode.Disposable[] = [];

  /**
   * @param read - Reads one group from Datalayer.
   */
  constructor(read: StudioGroupReader) {
    const reading = <K extends StudioGroupKey>(
      key: K,
    ): Reading<Hosted<StudioReads[K]>> => new Reading(() => read(key));
    this.readings = {
      agents: reading("agents"),
      scenes: reading("scenes"),
      stages: reading("stages"),
      battles: reading("battles"),
      rankings: reading("rankings"),
    };
    for (const key of STUDIO_GROUP_KEYS) {
      this.subscriptions.push(
        this.readings[key],
        // Each answer draws its group again, the same as the one before or not.
        this.readings[key].onDidRead(() => this.changed.fire()),
      );
    }
  }

  /**
   * What a group was last answered.
   *
   * @param key - The group.
   *
   * @returns The answer, or nothing while the group was not asked for.
   */
  last<K extends StudioGroupKey>(key: K): Hosted<StudioReads[K]> | undefined {
    return this.readings[key].last;
  }

  /**
   * Fires when the person's agents were read: Home counts them.
   *
   * @returns The event.
   */
  get onDidReadAgents(): vscode.Event<unknown> {
    return this.readings.agents.onDidRead;
  }

  /**
   * Forgets every answer, one under way included, and draws the tree
   * again: the groups open are asked again.
   */
  refresh(): void {
    for (const key of STUDIO_GROUP_KEYS) {
      this.readings[key].reset();
    }
    this.changed.fire();
  }

  /**
   * The row as VS Code draws it; a group is closed until it is opened, but
   * the first, the person's agents.
   *
   * @param node - A row the provider answered.
   *
   * @returns What VS Code draws for the row.
   */
  getTreeItem(node: ProductNode): vscode.TreeItem {
    const item = productTreeItem(node);
    if (this.groups.includes(node)) {
      item.collapsibleState =
        node === this.groups[0]
          ? vscode.TreeItemCollapsibleState.Expanded
          : vscode.TreeItemCollapsibleState.Collapsed;
    }
    return item;
  }

  /**
   * The rows under a row: the groups at the root; a group's rows from what
   * Datalayer answered, asked for when the group is first opened.
   *
   * @param node - The row whose children are asked; none for the roots.
   *
   * @returns The rows.
   */
  getChildren(node?: ProductNode): ProductNode[] {
    if (!node) {
      return this.groups;
    }
    const at = this.groups.indexOf(node);
    const key = STUDIO_GROUP_KEYS[at];
    if (!key) {
      return node.children ?? [];
    }
    return this.rowsOf(key);
  }

  /**
   * A group's rows: from its answer, else that Datalayer is being asked,
   * which it then is.
   *
   * @param key - The group.
   *
   * @returns What the answer says, or one row that says the asking.
   */
  private rowsOf(key: StudioGroupKey): ProductNode[] {
    const reading = this.readings[key];
    const held = reading.last;
    if (held === undefined) {
      // Asked once: a read under way is the one answered.
      reading.read().catch(() => undefined);
    }
    return studioGroupNodes(key, held ?? READING);
  }

  /** Releases the readings and the provider's emitter. */
  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    this.changed.dispose();
  }
}
