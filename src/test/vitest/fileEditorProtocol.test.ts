/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A deck's or a spreadsheet's page and its text document: the page's
 * messages checked, its own edits never sent back to it, every other
 * change of the document sent, and the page's policy.
 */

import { describe, expect, it } from "vitest";

import {
  fileEditorHtml,
  fileEditorPolicy,
} from "../../ui/files/fileEditorHtml";
import {
  CELLS_EDITOR_PAGE,
  DECK_EDITOR_PAGE,
  fileEditorPageMessageOf,
  TextFileSync,
} from "../../ui/files/fileEditorProtocol";

describe("a page's message", () => {
  it("is taken when it is one of the page's", () => {
    expect(fileEditorPageMessageOf({ type: "ready" })).toEqual({
      type: "ready",
    });
    expect(fileEditorPageMessageOf({ type: "save", extra: 1 })).toEqual({
      type: "save",
    });
    expect(fileEditorPageMessageOf({ type: "open-as-text" })).toEqual({
      type: "open-as-text",
    });
    expect(fileEditorPageMessageOf({ type: "edit", text: "a: 1\n" })).toEqual({
      type: "edit",
      text: "a: 1\n",
    });
    expect(
      fileEditorPageMessageOf({
        type: "notice",
        message: "Refused.",
        variant: "error",
      }),
    ).toEqual({ type: "notice", message: "Refused.", variant: "error" });
  });

  it("is dropped otherwise", () => {
    expect(fileEditorPageMessageOf(undefined)).toBeUndefined();
    expect(fileEditorPageMessageOf("edit")).toBeUndefined();
    expect(fileEditorPageMessageOf({ type: "edit" })).toBeUndefined();
    expect(fileEditorPageMessageOf({ type: "edit", text: 3 })).toBeUndefined();
    expect(
      fileEditorPageMessageOf({
        type: "notice",
        message: "x",
        variant: "loud",
      }),
    ).toBeUndefined();
    expect(
      fileEditorPageMessageOf({ type: "run", command: "rm" }),
    ).toBeUndefined();
  });
});

describe("a text document and its page", () => {
  it("sends the file to a page that starts listening, counting the loads", () => {
    const sync = new TextFileSync();
    expect(sync.load("one", "a.deck")).toEqual({
      type: "load",
      text: "one",
      fileName: "a.deck",
      revision: 1,
    });
    expect(sync.load("one", "a.deck").revision).toBe(2);
  });

  it("applies the page's edit and does not send it back", () => {
    const sync = new TextFileSync();
    expect(sync.pageEdited("two", "one")).toEqual({ apply: true, text: "two" });
    expect(sync.documentChanged("two", "a.deck")).toBeUndefined();
  });

  it("does not apply a text the document holds already", () => {
    const sync = new TextFileSync();
    expect(sync.pageEdited("one", "one")).toEqual({ apply: false });
  });

  it("sends an undo back to the page, even to a text the page once wrote", () => {
    const sync = new TextFileSync();
    sync.pageEdited("two", "one");
    sync.documentChanged("two", "a.deck");
    sync.pageEdited("three", "two");
    sync.documentChanged("three", "a.deck");
    // VS Code's undo: the document is "two" again.
    expect(sync.documentChanged("two", "a.deck")).toMatchObject({
      type: "load",
      text: "two",
    });
  });

  it("sends what another program wrote", () => {
    const sync = new TextFileSync();
    expect(sync.documentChanged("from disk", "a.cells")).toMatchObject({
      type: "load",
      text: "from disk",
      fileName: "a.cells",
    });
  });

  it("keeps quiet while edits made in a row enter the document one by one", () => {
    const sync = new TextFileSync();
    sync.pageEdited("two", "one");
    sync.pageEdited("three", "one");
    expect(sync.documentChanged("two", "a.deck")).toBeUndefined();
    expect(sync.documentChanged("three", "a.deck")).toBeUndefined();
    expect(sync.documentChanged("two", "a.deck")).toBeDefined();
  });

  it("applies an edit back to the document's text while another edit is on its way", () => {
    const sync = new TextFileSync();
    sync.pageEdited("two", "one");
    expect(sync.pageEdited("one", "one")).toEqual({ apply: true, text: "one" });
  });

  it("forgets an edit the document refused", () => {
    const sync = new TextFileSync();
    sync.pageEdited("two", "one");
    sync.editDropped("two");
    expect(sync.documentChanged("two", "a.deck")).toBeDefined();
  });
});

describe("the editor's page", () => {
  const input = {
    scriptUri: "https://file+.vscode-resource.vscode-cdn.net/ext/dist/x.js",
    cspSource: "https://*.vscode-cdn.net",
  };

  it("loads the kind's script from the extension, and nothing else by default", () => {
    const html = fileEditorHtml({ ...input, page: CELLS_EDITOR_PAGE });
    expect(html).toContain(`<script src="${input.scriptUri}"></script>`);
    expect(html).toContain('data-kind="cells"');
    expect(html).toContain("<title>Datalayer Spreadsheet</title>");
    expect(html).toContain("default-src &#39;none&#39;");
  });

  it("admits a spreadsheet's own scripts only", () => {
    const policy = fileEditorPolicy({ ...input, page: CELLS_EDITOR_PAGE });
    expect(policy).toContain("script-src https://*.vscode-cdn.net");
    expect(policy.join(";")).not.toContain("unsafe-eval");
    expect(policy.join(";")).not.toContain(
      "script-src https://*.vscode-cdn.net '",
    );
  });

  it("admits a deck's inline scripts, which its sandboxed component frames inherit", () => {
    const policy = fileEditorPolicy({ ...input, page: DECK_EDITOR_PAGE });
    expect(policy).toContain(
      "script-src https://*.vscode-cdn.net 'unsafe-inline'",
    );
    expect(policy).toContain("worker-src blob:");
    expect(policy.join(";")).not.toContain("unsafe-eval");
    expect(policy.some((line) => line.startsWith("connect-src"))).toBe(false);
  });

  it("escapes what it writes", () => {
    const html = fileEditorHtml({
      page: { ...DECK_EDITOR_PAGE, title: '<b>"x"</b>' },
      scriptUri: 'a"b',
      cspSource: "self",
    });
    expect(html).toContain("&lt;b&gt;&quot;x&quot;&lt;/b&gt;");
    expect(html).toContain('src="a&quot;b"');
  });
});
