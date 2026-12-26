/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The tabs open on a deck or a spreadsheet of a space, while the item is
 * renamed: they are found by the item's uid, saved before the rename, and
 * reopened at the path the new name gives.
 *
 * @module commands/spaceFileTabs
 */

import * as vscode from "vscode";

import {
  renamedSpaceFilePath,
  spaceFileOfPath,
} from "../services/documents/spaceFiles";

/** A tab open on a deck or a spreadsheet of a space. */
export interface SpaceFileTab {
  tab: vscode.Tab;
  /** The `datalayer:` URI it is open at, whose path carries the item's name. */
  uri: vscode.Uri;
  /** The editor it is open in: the kind's custom editor, or `default` for text. */
  viewType: string;
}

/**
 * The tabs open on a deck or a spreadsheet of a space, under whatever name
 * their path carries.
 *
 * @param uid - The item's uid.
 *
 * @returns Its tabs, in every editor group.
 */
export function tabsOfSpaceFile(uid: string): SpaceFileTab[] {
  const found: SpaceFileTab[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      const input = tab.input;
      let uri: vscode.Uri;
      let viewType: string;
      if (input instanceof vscode.TabInputCustom) {
        uri = input.uri;
        viewType = input.viewType;
      } else if (input instanceof vscode.TabInputText) {
        uri = input.uri;
        viewType = "default";
      } else {
        continue;
      }
      if (
        uri.scheme === "datalayer" &&
        spaceFileOfPath(uri.path)?.uid === uid
      ) {
        found.push({ tab, uri, viewType });
      }
    }
  }
  return found;
}

/**
 * Saves what the open tabs of a space file hold, before the item is renamed:
 * its tab is reopened under the new name, on what Datalayer holds.
 *
 * @param tabs - The item's open tabs.
 * @param name - The item's name, said in the refusal.
 *
 * @throws When a change is not saved: the item is then not renamed.
 */
export async function saveSpaceFileTabs(
  tabs: readonly SpaceFileTab[],
  name: string,
): Promise<void> {
  for (const { uri } of tabs) {
    const text = vscode.workspace.textDocuments.find(
      (one) => one.uri.toString() === uri.toString(),
    );
    if (text?.isDirty && !(await text.save())) {
      throw new Error(
        `"${name}" is open with changes that were not saved to Datalayer.`,
      );
    }
  }
}

/**
 * Makes the open tabs of a renamed space file follow its new name: each is
 * closed and reopened, in its group, at the path the new name gives. A tab
 * that does not close is left open at its former path.
 *
 * @param tabs - The tabs open on the item before it was renamed.
 * @param name - The item's new name.
 */
export async function reopenSpaceFileTabs(
  tabs: readonly SpaceFileTab[],
  name: string,
): Promise<void> {
  for (const { tab, uri, viewType } of tabs) {
    const path = renamedSpaceFilePath(uri.path, name);
    if (!path || path === uri.path) {
      continue;
    }
    const options = {
      viewColumn: tab.group.viewColumn,
      preserveFocus: !tab.isActive,
      preview: tab.isPreview,
    };
    // A tab whose close is refused (its changes are neither saved nor
    // dropped) stays as it is: opening the new path beside it would leave
    // two tabs on one item.
    if (!(await vscode.window.tabGroups.close(tab))) {
      continue;
    }
    await vscode.commands.executeCommand(
      "vscode.openWith",
      uri.with({ path }),
      viewType,
      options,
    );
  }
}
