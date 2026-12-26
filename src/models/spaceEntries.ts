/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What a space lists, read by two requests that fail apart.
 *
 * Notebooks and documents come from one request, decks and spreadsheets
 * from another. One failing must not hide what the other returned.
 *
 * Pure: no `vscode`.
 *
 * @module models/spaceEntries
 */

/** What could be read of a space, and what could not. */
export interface SpaceEntriesRead<Item, File> {
  /** The notebooks and documents, then the decks and spreadsheets, that were read. */
  entries: Array<Item | File>;
  /** One sentence per request that failed. */
  failed: string[];
}

/**
 * The reason a request failed, as a sentence.
 *
 * @param reason - What the request rejected with.
 *
 * @returns Its message.
 */
function reasonOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

/**
 * Joins the two reads of a space, keeping whichever succeeded.
 *
 * @param items - The settled request for notebooks and documents.
 * @param files - The settled request for decks and spreadsheets.
 *
 * @returns The entries that were read, and a sentence per request that failed.
 *
 * @throws The first failure, when both requests failed.
 */
export function readSpaceEntries<Item, File>(
  items: PromiseSettledResult<Item[]>,
  files: PromiseSettledResult<File[]>,
): SpaceEntriesRead<Item, File> {
  if (items.status === "rejected" && files.status === "rejected") {
    throw items.reason;
  }
  const entries: Array<Item | File> = [];
  const failed: string[] = [];
  if (items.status === "fulfilled") {
    entries.push(...items.value);
  } else {
    failed.push(
      `Notebooks and documents could not be loaded: ${reasonOf(items.reason)}`,
    );
  }
  if (files.status === "fulfilled") {
    entries.push(...files.value);
  } else {
    failed.push(
      `Decks and spreadsheets could not be loaded: ${reasonOf(files.reason)}`,
    );
  }
  return { entries, failed };
}
