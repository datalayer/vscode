/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A `.docs` file between the disk and the document editor: the editor
 * state taken out, the title kept and written back, a file that is not a
 * document refused, and what a change on disk asks of an open document.
 */

import { describe, expect, it } from "vitest";

import {
  diskChangeOf,
  readDocsFileData,
  writeDocsFileData,
} from "../../ui/files/docsFileData";
import { DOCS_FILE } from "../../ui/files/fileKinds";
import { starterTextOf } from "../../ui/files/fileStarters";

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (data: Uint8Array): string => new TextDecoder().decode(data);
const state = { root: { type: "root", children: [], version: 1 } };

describe("a .docs file, read", () => {
  it("gives the editor state and the title of a stored document", () => {
    const read = readDocsFileData(
      bytes(JSON.stringify({ title: "Plan", content: state })),
    );
    expect(read.title).toBe("Plan");
    expect(JSON.parse(text(read.state))).toEqual(state);
  });

  it("gives the editor state of a file that holds it alone, without a title", () => {
    const read = readDocsFileData(bytes(JSON.stringify(state)));
    expect("title" in read).toBe(false);
    expect(JSON.parse(text(read.state))).toEqual(state);
  });

  it("refuses a file that is not a document, saying why", () => {
    expect(() => readDocsFileData(bytes("deck:\n  title: x\n"))).toThrow(
      /not a document file: its text is not JSON/,
    );
    expect(() => readDocsFileData(bytes('{"version":1,"sheets":[]}'))).toThrow(
      /needs `content`/,
    );
  });

  it("reads the file a new document is created with", () => {
    const read = readDocsFileData(bytes(starterTextOf(DOCS_FILE, "plan.docs")));
    expect(read.title).toBe("Plan");
  });
});

describe("a .docs file, written", () => {
  it("puts the title back around the edited state", () => {
    const edited = { root: { ...state.root, direction: "ltr" } };
    const written = text(
      writeDocsFileData("Plan", bytes(JSON.stringify(edited))),
    );
    expect(JSON.parse(written)).toEqual({ title: "Plan", content: edited });
    expect(written.endsWith("\n")).toBe(true);
  });

  it("writes the state alone when the file had no title", () => {
    const written = text(
      writeDocsFileData(undefined, bytes(JSON.stringify(state))),
    );
    expect(JSON.parse(written)).toEqual(state);
  });

  it("reads back what it wrote", () => {
    const read = readDocsFileData(
      writeDocsFileData("Plan", bytes(JSON.stringify(state))),
    );
    expect(read.title).toBe("Plan");
    expect(JSON.parse(text(read.state))).toEqual(state);
  });

  it("refuses what is not an editor state: a file is never overwritten with it", () => {
    expect(() => writeDocsFileData("Plan", bytes(""))).toThrow();
    expect(() => writeDocsFileData("Plan", bytes("{}"))).toThrow(
      /needs `content`/,
    );
  });
});

describe("a change of the file on disk", () => {
  it("is none when the file is the one the editor read or wrote", () => {
    expect(diskChangeOf(bytes("a"), bytes("a"), false)).toBe("none");
    expect(diskChangeOf(bytes("a"), bytes("a"), true)).toBe("none");
  });

  it("reloads a document with nothing unsaved", () => {
    expect(diskChangeOf(bytes("b"), bytes("a"), false)).toBe("reload");
    expect(diskChangeOf(bytes("ab"), bytes("a"), false)).toBe("reload");
  });

  it("is a conflict when the document has unsaved changes too", () => {
    expect(diskChangeOf(bytes("b"), bytes("a"), true)).toBe("conflict");
  });
});
