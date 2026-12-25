/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three kinds of Datalayer files: which editor a name opens in, what a
 * new file holds, the id the decks server knows a deck file by, and that
 * `package.json` contributes one custom editor, one language and one icon
 * per kind — and none for the retired `.dlex` and `.lexical`.
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

import {
  CELLS_FILE,
  DECK_FILE,
  deckIdOfFile,
  DOCS_FILE,
  FILE_KINDS,
  fileKindOf,
  stemOf,
  titleOf,
  untitledNameOf,
} from "../../ui/files/fileKinds";
import {
  STARTER_WORKBOOK,
  starterDeckOf,
  starterTextOf,
} from "../../ui/files/fileStarters";

const root = resolve(__dirname, "../../..");
const manifest = JSON.parse(
  readFileSync(resolve(root, "package.json"), "utf8"),
) as {
  dependencies: Record<string, string>;
  contributes: {
    commands: { command: string; title: string }[];
    customEditors: {
      viewType: string;
      selector: { filenamePattern: string }[];
    }[];
    languages: {
      id: string;
      extensions: string[];
      icon: { light: string; dark: string };
    }[];
    grammars: { language: string; path: string }[];
    configuration: unknown;
  };
};

describe("a file's kind", () => {
  it("is read from its extension, whatever its case and folder", () => {
    expect(fileKindOf("talks/q3.deck")).toBe(DECK_FILE);
    expect(fileKindOf("Budget.CELLS")).toBe(CELLS_FILE);
    expect(fileKindOf("C:\\notes\\plan.docs")).toBe(DOCS_FILE);
  });

  it("is none for the retired extensions and for anything else", () => {
    expect(fileKindOf("notes.dlex")).toBeUndefined();
    expect(fileKindOf("notes.lexical")).toBeUndefined();
    expect(fileKindOf("deck.yaml")).toBeUndefined();
    expect(fileKindOf("deck")).toBeUndefined();
  });

  it("names a file's stem and the title a new file takes from it", () => {
    expect(stemOf("talks/q3-review.deck")).toBe("q3-review");
    expect(titleOf("talks/q3-review.deck")).toBe("Q3 review");
    expect(titleOf("team_budget.cells")).toBe("Team budget");
    expect(titleOf("---.docs")).toBe("Untitled");
  });

  it("gives a new file the first free Untitled name", () => {
    expect(untitledNameOf(DECK_FILE)).toBe("Untitled-1.deck");
    expect(
      untitledNameOf(CELLS_FILE, ["Untitled-1.cells", "untitled-2.cells"]),
    ).toBe("Untitled-3.cells");
    expect(untitledNameOf(DOCS_FILE, ["Untitled-1.deck"])).toBe(
      "Untitled-1.docs",
    );
  });
});

describe("a new file", () => {
  it("is a deck's YAML: a title, a template and slides with notes", () => {
    const text = starterTextOf(DECK_FILE, "q3-review.deck");
    const spec = parse(text) as {
      deck: { title: string; template: string };
      slides: { id: string; type: string; notes?: string }[];
    };
    expect(spec.deck.title).toBe("Q3 review");
    expect(spec.deck.template).toBe("datalayer");
    expect(spec.slides.map((slide) => slide.type)).toEqual([
      "title",
      "bullets",
    ]);
    expect(spec.slides.every((slide) => slide.notes)).toBe(true);
    expect(new Set(spec.slides.map((slide) => slide.id)).size).toBe(2);
    expect(spec).toEqual(starterDeckOf("Q3 review"));
  });

  it("is a workbook's JSON: version 1, one empty sheet", () => {
    const text = starterTextOf(CELLS_FILE, "budget.cells");
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text)).toEqual(STARTER_WORKBOOK);
    expect(STARTER_WORKBOOK.version).toBe(1);
    expect(STARTER_WORKBOOK.sheets).toHaveLength(1);
  });

  it("is a document's JSON: its title and a Lexical state that opens on it", () => {
    const file = JSON.parse(starterTextOf(DOCS_FILE, "plan.docs")) as {
      title: string;
      content: { root: { type: string; children: { type: string }[] } };
    };
    expect(file.title).toBe("Plan");
    expect(file.content.root.type).toBe("root");
    expect(file.content.root.children[0]?.type).toBe("heading");
  });
});

describe("a deck file's id on its folder's decks server", () => {
  it("is its name at the folder's root, collection/name one folder down", () => {
    expect(deckIdOfFile("/work", "/work/q3.deck")).toBe("q3");
    expect(deckIdOfFile("/work/", "/work/talks/q3-review.deck")).toBe(
      "talks/q3-review",
    );
    expect(deckIdOfFile("C:\\work", "C:\\work\\talks\\q3.deck")).toBe(
      "talks/q3",
    );
  });

  it("is none for a file the server does not serve", () => {
    expect(deckIdOfFile("/work", "/elsewhere/q3.deck")).toBeUndefined();
    expect(deckIdOfFile("/work", "/work/a/b/q3.deck")).toBeUndefined();
    expect(deckIdOfFile("/work", "/work/Q3 Review.deck")).toBeUndefined();
    expect(deckIdOfFile("/work", "/work/q3.yaml")).toBeUndefined();
    expect(deckIdOfFile("/work", "/workshop/q3.deck")).toBeUndefined();
  });
});

describe("the extension's manifest", () => {
  it("opens each kind in a custom editor of its own, by its extension", () => {
    for (const info of FILE_KINDS) {
      const editor = manifest.contributes.customEditors.find(
        (entry) => entry.viewType === info.viewType,
      );
      expect(editor?.selector).toEqual([
        { filenamePattern: `*${info.extension}` },
      ]);
    }
  });

  it("gives each kind a language, a grammar and an icon that are shipped", () => {
    for (const info of FILE_KINDS) {
      const language = manifest.contributes.languages.find(
        (entry) => entry.id === info.languageId,
      );
      expect(language?.extensions).toEqual([info.extension]);
      for (const icon of [language!.icon.light, language!.icon.dark]) {
        expect(readFileSync(resolve(root, icon), "utf8")).toContain("<svg");
      }
      const grammar = manifest.contributes.grammars.find(
        (entry) => entry.language === info.languageId,
      );
      const patterns = (
        JSON.parse(readFileSync(resolve(root, grammar!.path), "utf8")) as {
          patterns: { include: string }[];
        }
      ).patterns;
      expect(patterns).toEqual([
        { include: info.kind === "deck" ? "source.yaml" : "source.json" },
      ]);
    }
  });

  it("contributes the command that creates each kind", () => {
    const titles = new Map(
      manifest.contributes.commands.map((entry) => [
        entry.command,
        entry.title,
      ]),
    );
    expect(titles.get(DECK_FILE.newCommand)).toBe("New Deck");
    expect(titles.get(CELLS_FILE.newCommand)).toBe("New Spreadsheet");
    expect(titles.get(DOCS_FILE.newCommand)).toBe("New Document");
    expect(titles.has("datalayer.decks.openWithAgent")).toBe(true);
  });

  it("offers Copy to a Datalayer Space on a notebook, a document, a deck and a spreadsheet", () => {
    const text = JSON.stringify(manifest.contributes);
    const when =
      /"command":"datalayer\.copyLocalFileToSpace","when":"(resourceExtname[^"]*)"/.exec(
        text,
      )?.[1];
    for (const extension of [".ipynb", ".docs", ".deck", ".cells"]) {
      expect(when, extension).toContain(`resourceExtname == ${extension}`);
    }
  });

  it("does not say Pyodide works offline: it is downloaded when it starts", () => {
    const text = JSON.stringify(manifest.contributes.configuration);
    expect(text).not.toMatch(/offline/i);
    expect(text).toContain("cdn.jsdelivr.net");
  });

  it("names the retired extensions nowhere", () => {
    const text = JSON.stringify(manifest.contributes);
    expect(text).not.toMatch(/\.dlex\b/);
    expect(text).not.toContain("*.lexical");
    expect(text).not.toContain("resourceExtname == .lexical");
    expect(text).not.toMatch(/\.lexical (file|\))/);
  });

  it("depends on releases that carry the three editors, or later ones", () => {
    // The first release of each with what its editor here uses.
    const floors = {
      "@datalayer/decks": 40,
      "@datalayer/cells": 13,
      "@datalayer/docs": 8,
    };
    for (const [name, floor] of Object.entries(floors)) {
      const patch = /^\^1\.0\.(\d+)$/.exec(manifest.dependencies[name] ?? "");
      expect(patch, name).not.toBeNull();
      expect(Number(patch![1]), name).toBeGreaterThanOrEqual(floor);
    }
  });
});
