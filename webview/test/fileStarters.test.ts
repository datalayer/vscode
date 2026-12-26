/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a new file holds, read by the engine that edits it: the starter
 * deck is a deck without an issue, the starter workbook a workbook; and a
 * `.deck` file's text read and written by the deck editor's page.
 */

import { parseCellsFile, serializeCellsFile } from "@datalayer/cells/core";
import { validateDeckSpec } from "@datalayer/decks";
import { describe, expect, it } from "vitest";

import { CELLS_FILE, DECK_FILE } from "../../src/ui/files/fileKinds";
import { starterTextOf } from "../../src/ui/files/fileStarters";
import { deckOfText, textOfDeck } from "../deck/deckText";

describe("a new deck", () => {
  it("is a deck the engine finds nothing wrong with", () => {
    const read = deckOfText(starterTextOf(DECK_FILE, "q3-review.deck"));
    if (!("spec" in read)) {
      throw new Error(read.reasons.join("; "));
    }
    expect(read.spec.deck.title).toBe("Q3 review");
    // Its first theme is the editor's; its color mode is left to follow it.
    expect(read.spec.deck.theme).toBe("vscode");
    expect(read.spec.deck.colorMode).toBeUndefined();
    expect(read.spec.slides).toHaveLength(2);
    expect(validateDeckSpec(read.spec).issues).toEqual([]);
  });

  it("is written back as the YAML it was read from, key for key", () => {
    const read = deckOfText(starterTextOf(DECK_FILE, "talk.deck"));
    if (!("spec" in read)) {
      throw new Error(read.reasons.join("; "));
    }
    const again = deckOfText(textOfDeck(read.spec));
    expect(again).toEqual({ spec: read.spec });
    expect(textOfDeck(read.spec).startsWith("deck:")).toBe(true);
  });
});

describe("a .deck file's text", () => {
  it("is refused with the reason when it is not YAML, empty or not a deck", () => {
    expect(deckOfText("")).toEqual({
      reasons: ["The specification is empty."],
    });
    const broken = deckOfText("deck: [unclosed");
    expect("reasons" in broken && broken.reasons[0]).toMatch(/Not valid YAML/);
    const other = deckOfText("version: 1\nsheets: []\n");
    expect("reasons" in other && other.reasons.length).toBeGreaterThan(0);
  });
});

describe("a new spreadsheet", () => {
  it("is a workbook the engine reads, and writes back as it was", () => {
    const text = starterTextOf(CELLS_FILE, "budget.cells");
    const workbook = parseCellsFile(text);
    expect(workbook.sheets.map((sheet) => sheet.name)).toEqual(["Sheet1"]);
    expect(serializeCellsFile(workbook)).toBe(text);
  });
});
