/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

import { describe, expect, it } from "vitest";

import { sameNotebook } from "../../models/notebookSameness";

const bytes = (value: unknown, indent = 1): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(value, null, indent));

const onDisk = {
  cells: [
    {
      cell_type: "markdown",
      id: "a",
      metadata: {},
      source: ["# Title\n", "text"],
    },
    {
      cell_type: "code",
      id: "b",
      metadata: {},
      execution_count: null,
      outputs: [],
      source: ["print(40 + 2)"],
    },
  ],
  metadata: {
    kernelspec: {
      display_name: "Python 3",
      language: "python",
      name: "python3",
    },
  },
  nbformat: 4,
  nbformat_minor: 5,
};

/** The notebook as the editor sends it back after opening it. */
const opened = {
  nbformat_minor: 5,
  nbformat: 4,
  metadata: {
    kernelspec: {
      display_name: "Pyodide (Python)",
      language: "python",
      name: "pyodide",
    },
    language_info: { name: "python", version: "3.11.0" },
  },
  cells: [
    {
      cell_type: "markdown",
      id: "a",
      metadata: { editable: true },
      source: "# Title\ntext",
    },
    {
      cell_type: "code",
      execution_count: null,
      id: "b",
      metadata: { editable: true },
      outputs: [],
      source: "print(40 + 2)",
    },
  ],
};

describe("sameNotebook", () => {
  it("a notebook only opened is the same notebook", () => {
    expect(sameNotebook(bytes(onDisk), bytes(opened, 2))).toBe(true);
  });

  it("a source typed in is a change", () => {
    const typed = structuredClone(opened);
    typed.cells[1]!.source = "print(40 + 2) # more";
    expect(sameNotebook(bytes(onDisk), bytes(typed))).toBe(false);
  });

  it("a cell run is a change: its output and its count", () => {
    const ran = structuredClone(opened) as unknown as {
      cells: Array<Record<string, unknown>>;
    };
    ran.cells[1]!.execution_count = 1;
    ran.cells[1]!.outputs = [
      { output_type: "stream", name: "stdout", text: "42\n" },
    ];
    expect(sameNotebook(bytes(onDisk), bytes(ran))).toBe(false);
  });

  it("saved outputs written as lines or as one string are the same", () => {
    const saved = structuredClone(onDisk) as unknown as {
      cells: Array<Record<string, unknown>>;
    };
    saved.cells[1]!.execution_count = 1;
    saved.cells[1]!.outputs = [
      { output_type: "stream", name: "stdout", text: ["one\n", "two\n"] },
      {
        output_type: "execute_result",
        execution_count: 1,
        metadata: {},
        data: {
          "text/html": ["<table>\n", "</table>"],
          "text/plain": ["a\n", "b"],
          "application/json": ["a", "b"],
        },
      },
    ];
    const back = structuredClone(opened) as unknown as {
      cells: Array<Record<string, unknown>>;
    };
    back.cells[1]!.execution_count = 1;
    back.cells[1]!.outputs = [
      { output_type: "stream", name: "stdout", text: "one\ntwo\n" },
      {
        output_type: "execute_result",
        execution_count: 1,
        metadata: {},
        data: {
          "text/html": "<table>\n</table>",
          "text/plain": "a\nb",
          "application/json": ["a", "b"],
        },
      },
    ];
    expect(sameNotebook(bytes(saved), bytes(back, 2))).toBe(true);

    const other = structuredClone(back);
    (other.cells[1]!.outputs as Array<Record<string, unknown>>)[0]!.text =
      "one\ntwo\nthree\n";
    expect(sameNotebook(bytes(saved), bytes(other))).toBe(false);

    const otherHtml = structuredClone(back);
    (
      (otherHtml.cells[1]!.outputs as Array<Record<string, unknown>>)[1]!
        .data as Record<string, unknown>
    )["text/html"] = "<p>changed</p>";
    expect(sameNotebook(bytes(saved), bytes(otherHtml))).toBe(false);

    const otherJson = structuredClone(back);
    (
      (otherJson.cells[1]!.outputs as Array<Record<string, unknown>>)[1]!
        .data as Record<string, unknown>
    )["application/json"] = "ab";
    expect(sameNotebook(bytes(saved), bytes(otherJson))).toBe(false);
  });

  it("a cell added, a cell made read-only and other metadata are changes", () => {
    const added = structuredClone(opened);
    added.cells.push({ ...added.cells[1]!, id: "c" });
    expect(sameNotebook(bytes(onDisk), bytes(added))).toBe(false);
    const locked = structuredClone(opened) as unknown as {
      cells: Array<{ metadata: Record<string, unknown> }>;
    };
    locked.cells[0]!.metadata.editable = false;
    expect(sameNotebook(bytes(onDisk), bytes(locked))).toBe(false);
    const titled = structuredClone(opened) as unknown as {
      metadata: Record<string, unknown>;
    };
    titled.metadata.title = "Mine";
    expect(sameNotebook(bytes(onDisk), bytes(titled))).toBe(false);
  });

  it("bytes that are not a notebook are never the same", () => {
    const broken = new TextEncoder().encode("{not json");
    expect(sameNotebook(broken, broken)).toBe(false);
    expect(sameNotebook(bytes(onDisk), broken)).toBe(false);
  });
});
