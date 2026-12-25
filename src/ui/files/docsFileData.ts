/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A `.docs` file between the disk and the document editor. The file holds
 * a document as `datalayer docs` keeps it (`{"title": …, "content": …}`, the
 * content being the Lexical editor state) or the editor state alone; the
 * editor's page exchanges the editor state only. Reading takes the state
 * out and remembers the title, writing puts the title back around it, so a
 * file saved from the editor is the file `datalayer docs` wrote, edited.
 *
 * Pure: no `vscode`.
 *
 * @module ui/files/docsFileData
 */

import {
  parseDocsFile,
  serializeDocsFile,
} from "@datalayer/docs/lib/embed/docsFile";

/** A `.docs` file, as the document editor holds it. */
export interface DocsFileData {
  /** The document's title, when the file says it. */
  readonly title?: string;
  /** The Lexical editor state, as the JSON text the editor's page reads. */
  readonly state: Uint8Array;
}

/**
 * Reads a `.docs` file.
 *
 * @param bytes - The file's content.
 *
 * @returns Its title and its editor state.
 *
 * @throws Error saying why when the file is not a document.
 */
export function readDocsFileData(bytes: Uint8Array): DocsFileData {
  const file = parseDocsFile(new TextDecoder().decode(bytes));
  const state = new TextEncoder().encode(JSON.stringify(file.content));
  return file.title === undefined ? { state } : { title: file.title, state };
}

/**
 * Writes a `.docs` file.
 *
 * @param title - The title the file was read with, if it had one.
 * @param state - The editor state, as the JSON text the editor's page gives.
 *
 * @returns The file's content.
 *
 * @throws Error when the state is not a Lexical editor state.
 */
export function writeDocsFileData(
  title: string | undefined,
  state: Uint8Array,
): Uint8Array {
  const file = parseDocsFile(new TextDecoder().decode(state));
  return new TextEncoder().encode(
    serializeDocsFile(
      title === undefined
        ? { content: file.content }
        : { title, content: file.content },
    ),
  );
}

/** What a change of the file on disk asks of an open document. */
export type DiskChange = "none" | "reload" | "conflict";

/**
 * What to do when a document's file changed on disk.
 *
 * @param disk - The file's content now.
 * @param known - Its content as the editor last read or wrote it.
 * @param dirty - Whether the editor holds changes that are not saved.
 *
 * @returns `none` when the file is the one the editor knows (its own save),
 * `reload` when it changed and the editor has nothing to lose, `conflict`
 * when both changed.
 */
export function diskChangeOf(
  disk: Uint8Array,
  known: Uint8Array,
  dirty: boolean,
): DiskChange {
  if (
    disk.length === known.length &&
    disk.every((byte, index) => byte === known[index])
  ) {
    return "none";
  }
  return dirty ? "conflict" : "reload";
}
