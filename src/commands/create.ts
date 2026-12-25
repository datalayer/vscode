/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Simple creation commands for local notebooks, documents, decks and spreadsheets.
 * These commands just create local untitled files in the workspace.
 *
 * @module commands/create
 *
 * @see https://code.visualstudio.com/api/extension-guides/command
 *
 * @remarks
 * For creating documents in Datalayer Spaces, use the existing commands:
 * - datalayer.createNotebookInSpace (already exists in documents.ts)
 * - datalayer.createLexicalInSpace (already exists in documents.ts)
 */

import * as vscode from "vscode";

import {
  CELLS_FILE,
  DECK_FILE,
  type FileKindInfo,
  untitledNameOf,
} from "../ui/files/fileKinds";

/**
 * Opens a new, not yet saved file of a kind in its editor: in the first
 * workspace folder when there is one, nowhere otherwise. Saving it asks
 * where.
 *
 * @param info - The kind.
 */
async function openNewFile(info: FileKindInfo): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  const taken = vscode.workspace.textDocuments.map(
    (document) => document.uri.path.split("/").pop() ?? "",
  );
  if (folder) {
    const entries = await vscode.workspace.fs.readDirectory(folder.uri);
    taken.push(...entries.map(([name]) => name));
  }
  const name = untitledNameOf(info, taken);
  const uri = folder
    ? vscode.Uri.joinPath(folder.uri, name).with({ scheme: "untitled" })
    : vscode.Uri.from({ scheme: "untitled", path: name });
  await vscode.commands.executeCommand("vscode.openWith", uri, info.viewType);
}

/**
 * Registers the create commands: a local notebook, document, deck or spreadsheet.
 *
 * @param context - Extension context for command subscriptions.
 *
 */
export function registerCreateCommands(context: vscode.ExtensionContext): void {
  /**
   * Command: datalayer.newLocalDatalayerNotebook
   * Creates a new local notebook file.
   */
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "datalayer.newLocalDatalayerNotebook",
      async (): Promise<void> => {
        try {
          await vscode.commands.executeCommand(
            "datalayer.jupyter-notebook-new",
          );
        } catch (error) {
          vscode.window.showErrorMessage(
            `Failed to create notebook: ${
              error instanceof Error ? error.message : "Unknown error"
            }`,
          );
        }
      },
    ),
  );

  /**
   * Command: datalayer.newLocalLexicalDocument
   * Creates a new local lexical document file.
   */
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "datalayer.newLocalLexicalDocument",
      async (): Promise<void> => {
        try {
          await vscode.commands.executeCommand("datalayer.lexical-editor-new");
        } catch (error) {
          vscode.window.showErrorMessage(
            `Failed to create lexical document: ${
              error instanceof Error ? error.message : "Unknown error"
            }`,
          );
        }
      },
    ),
  );

  for (const info of [DECK_FILE, CELLS_FILE]) {
    context.subscriptions.push(
      vscode.commands.registerCommand(
        info.newCommand,
        async (): Promise<void> => {
          try {
            await openNewFile(info);
          } catch (error) {
            vscode.window.showErrorMessage(
              `Failed to create the ${info.noun}: ${
                error instanceof Error ? error.message : "Unknown error"
              }`,
            );
          }
        },
      ),
    );
  }
}
