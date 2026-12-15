/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tree behind Agent Ready's and Agent Server's views, in the extension
 * host, over stub reads: the rows drawn as tree items, one read for the
 * whole tree, read again on a refresh, and what was read told to listeners.
 */

import * as assert from "assert";
import * as vscode from "vscode";

import { noteNode, type ProductNode } from "../../products/productNode";
import {
  productTreeItem,
  ProductTreeProvider,
} from "../../providers/productTreeProvider";

const SITE: ProductNode = {
  id: "ready:/w/r/example.com",
  label: "example.com",
  description: "47/100 · D",
  tooltip: "Agents can find the site.",
  icon: "globe",
  context: "ready-site",
  expanded: true,
  command: { id: "datalayer.agentReady.openReport", title: "Open the report" },
  target: { folder: "/w/r/example.com", url: "https://example.com" },
  children: [
    {
      id: "ready:/w/r/example.com:layer:discovery",
      label: "Discovery",
      icon: "layers",
      children: [
        {
          id: "ready:/w/r/example.com:check:robots-txt",
          label: "robots.txt",
          icon: "error",
          color: "testing.iconFailed",
          context: "ready-check",
        },
      ],
    },
  ],
};

suite("Product tree provider", () => {
  test("draws a row as a tree item, its command given the row", () => {
    const item = productTreeItem(SITE);
    assert.strictEqual(item.label, "example.com");
    assert.strictEqual(item.id, SITE.id);
    assert.strictEqual(item.description, "47/100 · D");
    assert.strictEqual(item.contextValue, "ready-site");
    assert.strictEqual(
      item.collapsibleState,
      vscode.TreeItemCollapsibleState.Expanded,
    );
    assert.strictEqual((item.iconPath as vscode.ThemeIcon).id, "globe");
    assert.strictEqual(
      item.command?.command,
      "datalayer.agentReady.openReport",
    );
    assert.deepStrictEqual(item.command?.arguments, [SITE]);
  });

  test("draws a row with children closed unless it says open, and a leaf as none", () => {
    const layer = SITE.children?.[0] as ProductNode;
    assert.strictEqual(
      productTreeItem(layer).collapsibleState,
      vscode.TreeItemCollapsibleState.Collapsed,
    );
    const check = layer.children?.[0] as ProductNode;
    const item = productTreeItem(check);
    assert.strictEqual(
      item.collapsibleState,
      vscode.TreeItemCollapsibleState.None,
    );
    assert.strictEqual(
      ((item.iconPath as vscode.ThemeIcon).color as vscode.ThemeColor).id,
      "testing.iconFailed",
    );
    assert.strictEqual(item.command, undefined);
  });

  test("reads once for the whole tree, and again on a refresh", async () => {
    let reads = 0;
    const provider = new ProductTreeProvider(
      async () => {
        reads += 1;
        return reads;
      },
      (count) => [{ ...SITE, description: `read ${count}` }],
    );
    let fired = 0;
    provider.onDidChangeTreeData(() => {
      fired += 1;
    });
    const roots = await provider.getChildren();
    assert.strictEqual(roots[0]?.description, "read 1");
    assert.strictEqual(
      (await provider.getChildren())[0]?.description,
      "read 1",
    );
    const layers = await provider.getChildren(roots[0]);
    assert.deepStrictEqual(
      layers.map((row) => row.label),
      ["Discovery"],
    );
    assert.deepStrictEqual(
      await provider.getChildren(layers[0]?.children?.[0]),
      [],
    );
    assert.strictEqual(reads, 1);
    provider.refresh();
    assert.strictEqual(fired, 1);
    assert.strictEqual(
      (await provider.getChildren())[0]?.description,
      "read 2",
    );
    provider.dispose();
  });

  test("tells its listeners what each read found", async () => {
    const provider = new ProductTreeProvider(
      async () => ({ waiting: 2 }),
      () => [noteNode("note", "Nothing here.")],
    );
    const told: number[] = [];
    provider.onDidRead((found) => told.push(found.waiting));
    const rows = await provider.getChildren();
    assert.deepStrictEqual(told, [2]);
    assert.strictEqual(
      productTreeItem(rows[0] as ProductNode).contextValue,
      "note",
    );
    provider.dispose();
  });
});
