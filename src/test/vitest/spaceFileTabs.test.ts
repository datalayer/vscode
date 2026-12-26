/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tabs of a renamed deck or spreadsheet of a space: each is closed and
 * reopened at the path the new name gives, and a tab that does not close is
 * left alone, so one item never has two tabs.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const { close, executeCommand } = vi.hoisted(() => ({
  close: vi.fn(),
  executeCommand: vi.fn(),
}));

vi.mock("vscode", () => {
  class TabInputCustom {
    constructor(
      readonly uri: unknown,
      readonly viewType: string,
    ) {}
  }
  class TabInputText {
    constructor(readonly uri: unknown) {}
  }
  return {
    TabInputCustom,
    TabInputText,
    window: { tabGroups: { all: [], close } },
    workspace: { textDocuments: [] },
    commands: { executeCommand },
  };
});

import type * as vscode from "vscode";

import {
  reopenSpaceFileTabs,
  type SpaceFileTab,
} from "../../commands/spaceFileTabs";
import { spaceFilePathOf } from "../../services/documents/spaceFiles";
import { DECK_FILE } from "../../ui/files/fileKinds";

/** A `datalayer:` URI at a path. */
function uriOf(path: string): vscode.Uri {
  return {
    scheme: "datalayer",
    path,
    with: (change: { path: string }) => uriOf(change.path),
    toString: () => `datalayer:${path}`,
  } as unknown as vscode.Uri;
}

/** A tab open on the deck `01DECK` of the space `Team`, under a name. */
function tabOf(name: string): SpaceFileTab {
  return {
    tab: {
      group: { viewColumn: 2 },
      isActive: true,
      isPreview: false,
    } as unknown as vscode.Tab,
    uri: uriOf(
      spaceFilePathOf({ info: DECK_FILE, uid: "01DECK", name }, "Team"),
    ),
    viewType: DECK_FILE.viewType,
  };
}

describe("the tabs of a renamed space file", () => {
  beforeEach(() => {
    close.mockReset();
    executeCommand.mockReset();
  });

  it("are closed and reopened, in their group, at the path the new name gives", async () => {
    close.mockResolvedValue(true);
    const one = tabOf("Roadmap");
    await reopenSpaceFileTabs([one], "Plan");
    expect(close).toHaveBeenCalledWith(one.tab);
    expect(executeCommand).toHaveBeenCalledTimes(1);
    const [command, uri, viewType, options] = executeCommand.mock.calls[0]!;
    expect(command).toBe("vscode.openWith");
    expect((uri as vscode.Uri).path).toBe(tabOf("Plan").uri.path);
    expect(viewType).toBe(DECK_FILE.viewType);
    expect(options).toEqual({
      viewColumn: 2,
      preserveFocus: false,
      preview: false,
    });
  });

  it("are not reopened when their close is refused: one item keeps one tab", async () => {
    close.mockResolvedValue(false);
    await reopenSpaceFileTabs([tabOf("Roadmap")], "Plan");
    expect(close).toHaveBeenCalledTimes(1);
    expect(executeCommand).not.toHaveBeenCalled();
  });

  it("go on to the next tab after a refused close", async () => {
    close.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await reopenSpaceFileTabs([tabOf("Roadmap"), tabOf("Roadmap")], "Plan");
    expect(close).toHaveBeenCalledTimes(2);
    expect(executeCommand).toHaveBeenCalledTimes(1);
  });

  it("are left alone when the name gives the same path", async () => {
    await reopenSpaceFileTabs([tabOf("Roadmap")], "Roadmap");
    expect(close).not.toHaveBeenCalled();
    expect(executeCommand).not.toHaveBeenCalled();
  });
});
