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
 * back as one string, so does the text of its saved outputs (a stream's
 * text, an HTML result), and the JSON is laid out again. A notebook that differs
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
 * Text as one string, however it is stored: the notebook format allows a
 * string or the list of its lines, and the editor writes one string.
 *
 * @param text - A string, a list of strings, or anything else.
 *
 * @returns The joined string for a list of strings, the value otherwise.
 */
function textOf(text: unknown): unknown {
  return Array.isArray(text) && text.every((line) => typeof line === "string")
    ? text.join("")
    : text;
}

/**
 * A cell output with its text in one form: a stream's `text` and every
 * textual entry of `data` (`text/html`, `text/plain`…) as one string. JSON
 * entries are left as they are: a list there is a value, not lines.
 *
 * @param output - One output of a code cell.
 *
 * @returns The output, its text joined.
 */
function outputOf(output: unknown): unknown {
  if (output === null || typeof output !== "object" || Array.isArray(output)) {
    return output;
  }
  const kept = { ...(output as Record<string, unknown>) };
  if ("text" in kept) {
    kept.text = textOf(kept.text);
  }
  const data = kept.data;
  if (data !== null && typeof data === "object" && !Array.isArray(data)) {
    kept.data = Object.fromEntries(
      Object.entries(data as Record<string, unknown>).map(([mime, value]) => [
        mime,
        /json$/i.test(mime) ? value : textOf(value),
      ]),
    );
  }
  return kept;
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
    const kept: Record<string, unknown> = {
      ...cellRest,
      metadata: cellKept,
      source: sourceOf(source),
    };
    if (Array.isArray(kept.outputs)) {
      kept.outputs = kept.outputs.map(outputOf);
    }
    return kept;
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
