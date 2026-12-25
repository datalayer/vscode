/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The three kinds of Datalayer files the editor opens with an editor of
 * their own: a deck (`.deck`, the YAML of its specification), a spreadsheet
 * (`.cells`, the workbook's JSON) and a document (`.docs`, JSON holding the
 * Lexical editor state). One table names each kind's extension, its custom
 * editor and the command that creates one (`ui/files/fileStarters` says
 * what a new file holds).
 *
 * Pure: no `vscode`, no React.
 *
 * @module ui/files/fileKinds
 */

/** A kind of Datalayer file. */
export type FileKind = "deck" | "cells" | "docs";

/** What the editor knows of a kind of file. */
export interface FileKindInfo {
  /** The kind. */
  readonly kind: FileKind;
  /** The extension, with its dot. */
  readonly extension: string;
  /** The custom editor's view type (`contributes.customEditors`). */
  readonly viewType: string;
  /** The language id its files are given (`contributes.languages`). */
  readonly languageId: string;
  /** What a person calls one. */
  readonly noun: string;
  /** The command that creates one. */
  readonly newCommand: string;
}

/** A deck file: `<name>.deck`. */
export const DECK_FILE: FileKindInfo = {
  kind: "deck",
  extension: ".deck",
  viewType: "datalayer.deck-editor",
  languageId: "datalayer-deck",
  noun: "deck",
  newCommand: "datalayer.newLocalDeck",
};

/** A spreadsheet file: `<name>.cells`. */
export const CELLS_FILE: FileKindInfo = {
  kind: "cells",
  extension: ".cells",
  viewType: "datalayer.cells-editor",
  languageId: "datalayer-cells",
  noun: "spreadsheet",
  newCommand: "datalayer.newLocalSpreadsheet",
};

/** A document file: `<name>.docs`. */
export const DOCS_FILE: FileKindInfo = {
  kind: "docs",
  extension: ".docs",
  viewType: "datalayer.lexical-editor",
  languageId: "datalayer-docs",
  noun: "document",
  newCommand: "datalayer.newLocalLexicalDocument",
};

/** Every kind, in the order the editor lists them. */
export const FILE_KINDS: readonly FileKindInfo[] = [
  DECK_FILE,
  CELLS_FILE,
  DOCS_FILE,
];

/**
 * The kind of a file, by its name.
 *
 * @param name - A file's name or path.
 *
 * @returns The kind, or undefined when the name is none of the three.
 */
export function fileKindOf(name: string): FileKindInfo | undefined {
  const lower = name.toLowerCase();
  return FILE_KINDS.find((info) => lower.endsWith(info.extension));
}

/**
 * A file's name without its folder and its extension.
 *
 * @param name - A file's name or path.
 *
 * @returns The stem: `q3` for `talks/q3.deck`.
 */
export function stemOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
}

/**
 * The title a new file is given from its name: its stem, dashes and
 * underscores read as spaces, the first letter upper-case.
 *
 * @param name - A file's name or path.
 *
 * @returns The title, `Untitled` when the stem has no letter or digit.
 */
export function titleOf(name: string): string {
  const words = stemOf(name).replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!/[\p{L}\p{N}]/u.test(words)) {
    return "Untitled";
  }
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The name a new, not yet saved file is opened under.
 *
 * @param info - The kind.
 * @param taken - The names open or on disk already.
 *
 * @returns `Untitled-1.deck`, the first number that is free.
 */
export function untitledNameOf(
  info: FileKindInfo,
  taken: readonly string[] = [],
): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  for (let index = 1; ; index += 1) {
    const name = `Untitled-${index}${info.extension}`;
    if (!used.has(name.toLowerCase())) {
      return name;
    }
  }
}

/** A segment of a deck id, as the decks server's store takes it. */
const DECK_ID_SEGMENT = /^[a-z0-9][a-z0-9._-]{0,63}$/;

/**
 * The id the decks server of a folder knows a deck file by: `slug` for
 * `<folder>/slug.deck`, `collection/slug` for `<folder>/collection/slug.deck`.
 *
 * @param folder - The workspace folder's path.
 * @param file - The deck file's path.
 *
 * @returns The id, or undefined when the server does not serve the file: it
 * is not a `.deck` file, lies outside the folder or deeper than one
 * collection, or its name is not one the store takes.
 */
export function deckIdOfFile(folder: string, file: string): string | undefined {
  const root = folder.replace(/\\/g, "/").replace(/\/+$/, "");
  const path = file.replace(/\\/g, "/");
  if (
    !path.startsWith(`${root}/`) ||
    !path.toLowerCase().endsWith(DECK_FILE.extension)
  ) {
    return undefined;
  }
  const parts = path
    .slice(root.length + 1, path.length - DECK_FILE.extension.length)
    .split("/");
  if (parts.length > 2 || !parts.every((part) => DECK_ID_SEGMENT.test(part))) {
    return undefined;
  }
  return parts.join("/");
}
