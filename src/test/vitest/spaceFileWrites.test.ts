/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A deck or a spreadsheet of a space written through the `datalayer:` file
 * system: VS Code is told the file changed once Datalayer has saved it, and
 * is told nothing when the save is refused.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => {
  class EventEmitter<T> {
    private listeners: Array<(event: T) => void> = [];
    event = (listener: (event: T) => void) => {
      this.listeners.push(listener);
      return { dispose: () => undefined };
    };
    fire(event: T): void {
      this.listeners.forEach((listener) => listener(event));
    }
  }
  const uriOf = (path: string, query = "") => ({
    scheme: "datalayer",
    path,
    query,
    with: (change: { query?: string }) => uriOf(path, change.query ?? query),
    toString: () => `datalayer:${path}${query ? `?${query}` : ""}`,
  });
  return {
    EventEmitter,
    FileChangeType: { Changed: 1, Created: 2, Deleted: 3 },
    FileSystemError: {
      Unavailable: (message: string) => new Error(message),
      FileNotFound: () => new Error("not found"),
    },
    Uri: { file: (path: string) => uriOf(path) },
  };
});

import * as vscode from "vscode";

import { DatalayerFileSystemProvider } from "../../providers/documentsFileSystemProvider";
import {
  spaceFilePathOf,
  type SpaceFiles,
} from "../../services/documents/spaceFiles";
import { DECK_FILE } from "../../ui/files/fileKinds";

const uri = vscode.Uri.file(
  spaceFilePathOf({ info: DECK_FILE, uid: "01DECK", name: "Plan" }, "Team"),
);
const context = {
  globalState: { get: () => ({}), update: async () => undefined },
} as unknown as vscode.ExtensionContext;

/** The provider over a save that answers as told, and the events it fires. */
function provider(save: () => Promise<void>): {
  files: DatalayerFileSystemProvider;
  events: vscode.FileChangeEvent[][];
} {
  const files = DatalayerFileSystemProvider.getInstance();
  files.initialize(context, { save } as unknown as SpaceFiles);
  const events: vscode.FileChangeEvent[][] = [];
  files.onDidChangeFile((event) => events.push(event));
  return { files, events };
}

describe("a deck of a space written through the file system", () => {
  it("tells VS Code the file changed once Datalayer saved it", async () => {
    let saved = false;
    const { files, events } = provider(async () => {
      saved = true;
    });
    const written = files.writeFile(
      uri,
      new TextEncoder().encode("slides: []"),
      {
        create: false,
        overwrite: true,
      },
    );
    expect(events).toEqual([]);
    await written;
    expect(saved).toBe(true);
    expect(events).toEqual([[{ type: vscode.FileChangeType.Changed, uri }]]);
  });

  it("tells nothing when Datalayer refuses the save", async () => {
    const { files, events } = provider(async () => {
      throw new Error("This deck cannot be read.");
    });
    await expect(
      files.writeFile(uri, new TextEncoder().encode("{"), {
        create: false,
        overwrite: true,
      }),
    ).rejects.toThrow("This deck cannot be read.");
    expect(events).toEqual([]);
  });
});
