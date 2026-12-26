/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a new deck, spreadsheet or document holds: the text its editor
 * writes into a file opened empty.
 *
 * Pure: no `vscode`, no React.
 *
 * @module ui/files/fileStarters
 */

import { stringify } from "yaml";

import { type FileKindInfo, titleOf } from "./fileKinds";

/**
 * The deck a new `.deck` file holds: a title slide and one slide of points
 * that says how a deck is written, each with speaker notes.
 *
 * @param title - What the title slide and the deck's settings say.
 *
 * @returns The specification, as the object its YAML is written from.
 */
export function starterDeckOf(title: string): Record<string, unknown> {
  return {
    deck: {
      title,
      subtitle: "A presentation described as data",
      template: "datalayer",
      transition: "slide",
      // A deck made here starts in the editor's own theme; one made
      // elsewhere keeps the theme and color mode it says.
      theme: "vscode",
    },
    slides: [
      {
        id: "title",
        type: "title",
        title,
        subtitle: "A presentation described as data",
        notes: `Welcome to ${title}.`,
      },
      {
        id: "start",
        type: "bullets",
        title: "Where to start",
        items: [
          "Replace these slides with your story",
          "Write what you will say in each slide's notes",
          "Press Play to rehearse",
        ],
        notes:
          "Three steps: replace these slides, write the notes, then rehearse.",
      },
    ],
  };
}

/** The workbook a new `.cells` file holds: one empty sheet. */
export const STARTER_WORKBOOK = {
  version: 1,
  sheets: [{ id: "sheet1", name: "Sheet1", rows: {} }],
} as const;

/**
 * The Lexical editor state a new `.docs` file holds: its title as a heading.
 *
 * @param title - The words of the heading the document opens on.
 *
 * @returns The editor state.
 */
export function starterDocumentOf(title: string): Record<string, unknown> {
  return {
    root: {
      children: [
        {
          children: [
            {
              detail: 0,
              format: 0,
              mode: "normal",
              style: "",
              text: title,
              type: "text",
              version: 1,
            },
          ],
          direction: "ltr",
          format: "",
          indent: 0,
          type: "heading",
          tag: "h1",
          version: 1,
        },
      ],
      direction: "ltr",
      format: "",
      indent: 0,
      type: "root",
      version: 1,
    },
  };
}

/**
 * The text a new file of a kind holds.
 *
 * @param info - The kind.
 * @param name - The file's name, which titles it.
 *
 * @returns The file's content: YAML for a deck, JSON for the two others.
 */
export function starterTextOf(info: FileKindInfo, name: string): string {
  const title = titleOf(name);
  switch (info.kind) {
    case "deck":
      return stringify(starterDeckOf(title));
    case "cells":
      return `${JSON.stringify(STARTER_WORKBOOK, null, 2)}\n`;
    case "docs":
      return `${JSON.stringify({ title, content: starterDocumentOf(title) }, null, 2)}\n`;
  }
}
