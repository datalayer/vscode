/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Whether a notebook the editor sends back is the notebook it was given.
 *
 * Opening a notebook is not an edit, yet the editor rewrites it on the way:
 * its kernel names itself in the notebook's metadata (`kernelspec`,
 * `language_info`), every cell is marked `editable`, a cell's source comes
 * back as one string and the JSON is laid out again. A notebook that differs
 * only by those is the same notebook: it must not show as unsaved.
 *
 * Pure: no `vscode`.
 *
 * @module models/notebookSameness
 */

/** What the editor writes in a notebook's metadata by opening it. */
const WRITTEN_ON_OPEN = ["kernelspec", "language_info"] as const;

/**
 * A value with its object keys in one order, so two values that hold the
 * same things are written the same.
 *
 * @param value - Any JSON value.
 *
 * @returns The value, every object's keys sorted.
 */
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(ordered);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, ordered(record[key])]),
    );
  }
  return value;
}

/**
 * A cell's source as one string, however it is stored.
 *
 * @param source - A string, or the list of its lines.
 *
 * @returns The source as one string.
 */
function sourceOf(source: unknown): unknown {
  return Array.isArray(source) ? source.join("") : source;
}

/**
 * What a notebook holds, without what the editor writes by opening it.
 *
 * @param bytes - The notebook, as the JSON text of its file.
 *
 * @returns The text two same notebooks share, `null` when the bytes are not a notebook.
 */
export function heldBy(bytes: Uint8Array): string | null {
  let notebook: unknown;
  try {
    notebook = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (notebook === null || typeof notebook !== "object") {
    return null;
  }
  const { metadata, cells, ...rest } = notebook as Record<string, unknown>;
  const kept = { ...((metadata as Record<string, unknown>) ?? {}) };
  for (const key of WRITTEN_ON_OPEN) {
    delete kept[key];
  }
  const cellsKept = (Array.isArray(cells) ? cells : []).map((cell) => {
    const {
      metadata: cellMetadata,
      source,
      ...cellRest
    } = cell as Record<string, unknown>;
    const cellKept = { ...((cellMetadata as Record<string, unknown>) ?? {}) };
    if (cellKept.editable === true) {
      delete cellKept.editable;
    }
    return { ...cellRest, metadata: cellKept, source: sourceOf(source) };
  });
  return JSON.stringify(ordered({ ...rest, metadata: kept, cells: cellsKept }));
}

/**
 * Whether two notebooks hold the same, whatever the editor wrote by opening one.
 *
 * @param before - The notebook the editor was given.
 * @param after - The notebook it sends back.
 *
 * @returns True when nothing a person wrote or ran differs; false when either is not a notebook.
 */
export function sameNotebook(before: Uint8Array, after: Uint8Array): boolean {
  const held = heldBy(before);
  return held !== null && held === heldBy(after);
}
