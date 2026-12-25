/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Decks with their agent: *Datalayer: Open Decks* shows a folder's decks,
 * *Datalayer: New Deck on the Decks Server…* creates one (the starter deck
 * the interface's New deck makes, a `.deck` file of the folder) and opens
 * it, *Datalayer: Open the Deck with its Agent* shows the `.deck` file of
 * the active editor there, *Datalayer: Stop the Decks Server* stops the
 * folder's server. A `.deck` file is edited without the server in its own
 * editor (`providers/fileEditorProvider`); the server reads and writes the
 * same file. Each command starts the folder's decks server first
 * (`services/decks/decksServerService`), a background process the
 * extension manages; the decks page opens in an editor tab framing the
 * server's own origin (`ui/decks/decksPanelHtml`), where its agent finds
 * its MCP server in `/config` and the deck's editing tools as the page's
 * own. One tab per folder, revealed when open. In a window that reaches the
 * server through a forwarded address that is not loopback (a codespace, a
 * tunnel in a browser), the MCP server refuses the page: the person is told.
 *
 * @module commands/decks
 */

import {
  deckPageUrl,
  DECKS_INSTALL_LINE,
  DECKS_WORDS,
  onLoopback,
} from "@datalayer/agent-runtimes/lib/portable/decksServer";
import * as vscode from "vscode";

import {
  type DecksServer,
  DecksServerRefused,
  type DecksServerService,
} from "../services/decks/decksServerService";
import { decksPanelHtml } from "../ui/decks/decksPanelHtml";
import { DECK_FILE, deckIdOfFile } from "../ui/files/fileKinds";
import {
  DECKS_AGENT_COMMAND,
  DECKS_NEW_COMMAND,
  DECKS_OPEN_COMMAND,
  DECKS_STOP_COMMAND,
} from "./decksIds";

/** The deck view's type. */
export const DECKS_VIEW_TYPE = "datalayer.decks";

/**
 * Shows why the decks server was not started, with the install line to copy
 * and the channel to read.
 *
 * @param decks - The service, whose channel is shown.
 * @param error - What was thrown.
 */
async function showDecksRefusal(
  decks: DecksServerService,
  error: unknown,
): Promise<void> {
  const sentence = error instanceof Error ? error.message : String(error);
  const install =
    error instanceof DecksServerRefused &&
    (error.reason === "absent" ||
      error.reason === "too-old" ||
      error.reason === "unanswered");
  const choices = install ? ["Copy the install line"] : ["Show the output"];
  const picked = await vscode.window.showErrorMessage(sentence, ...choices);
  if (picked === "Copy the install line") {
    await vscode.env.clipboard.writeText(DECKS_INSTALL_LINE);
  } else if (picked === "Show the output") {
    decks.showLog();
  }
}

/**
 * The folder whose decks are opened: the only one, else the one picked.
 *
 * @returns The folder, or undefined when none is open or the person cancelled.
 */
async function pickFolder(): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) {
    void vscode.window.showErrorMessage(DECKS_WORDS.noFolder);
    return undefined;
  }
  if (folders.length === 1) {
    return folders[0];
  }
  return vscode.window.showWorkspaceFolderPick({
    placeHolder: "Whose files does the deck's agent read and write?",
  });
}

/**
 * The `.deck` file a command is about: the one it was given, else the one
 * of the active editor.
 *
 * @param resource - The file the menu passed, if any.
 *
 * @returns The file, or undefined when neither is a `.deck` file.
 */
function deckFileOf(resource?: vscode.Uri): vscode.Uri | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  const uri =
    resource ??
    (input instanceof vscode.TabInputCustom ||
    input instanceof vscode.TabInputText
      ? input.uri
      : undefined);
  return uri?.path.toLowerCase().endsWith(DECK_FILE.extension)
    ? uri
    : undefined;
}

/** The deck views, one per folder. */
class DeckViews implements vscode.Disposable {
  private readonly panels = new Map<string, vscode.WebviewPanel>();

  constructor(private readonly context: vscode.ExtensionContext) {}

  /**
   * Shows a folder's decks, or one deck, from its server's origin.
   *
   * @param server - The folder's running server.
   * @param deckId - A deck to open, or nothing for the list.
   */
  async show(server: DecksServer, deckId?: string): Promise<void> {
    const key = server.folder.uri.fsPath;
    const title = `Decks — ${server.folder.name}`;
    // The server's address as this window reaches it: the same on a local
    // machine, forwarded on a remote one — loopback, its own origin.
    const external = await vscode.env.asExternalUri(
      vscode.Uri.parse(server.origin),
    );
    const address = external.toString(true);
    const src = deckPageUrl(new URL(address).origin, deckId);
    let panel = this.panels.get(key);
    if (panel && !deckId) {
      // The decks, open already: brought forward as they are, not loaded again.
      panel.reveal();
      return;
    }
    if (!panel) {
      if (!onLoopback(address)) {
        // The MCP server answers its own loopback page only: said, not left to fail in the page.
        void vscode.window.showWarningMessage(DECKS_WORDS.forwarded(address));
      }
      panel = vscode.window.createWebviewPanel(
        DECKS_VIEW_TYPE,
        title,
        vscode.ViewColumn.Active,
        {
          // The framed page runs its own scripts: a sandbox without them would stop it.
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [],
        },
      );
      panel.iconPath = vscode.Uri.joinPath(
        this.context.extensionUri,
        "images",
        "datalayer-logo.png",
      );
      this.panels.set(key, panel);
      panel.onDidDispose(() => this.panels.delete(key));
    }
    panel.title = title;
    panel.webview.html = decksPanelHtml(src, title);
    panel.reveal();
  }

  /**
   * Closes every view whose folder has no server running: one that exited,
   * was stopped, or whose folder left the workspace.
   *
   * @param live - The folders with a server running.
   */
  closeAllBut(live: ReadonlySet<string>): void {
    for (const [key, panel] of [...this.panels]) {
      if (!live.has(key)) {
        panel.dispose();
      }
    }
  }

  /**
   * Closes a folder's view, or every view.
   *
   * @param folder - The folder, or nothing for all.
   */
  close(folder?: vscode.WorkspaceFolder): void {
    for (const [key, panel] of [...this.panels]) {
      if (!folder || folder.uri.fsPath === key) {
        panel.dispose();
      }
    }
  }

  /** Closes every deck view, with the extension. */
  dispose(): void {
    this.close();
  }
}

/**
 * Registers the decks commands; the service is disposed with the
 * extension, which stops every server it started.
 *
 * @param context - The extension context.
 * @param decks - The decks servers.
 */
export function registerDecksCommands(
  context: vscode.ExtensionContext,
  decks: DecksServerService,
): void {
  const views = new DeckViews(context);

  const serverOf = async (
    folder: vscode.WorkspaceFolder,
  ): Promise<DecksServer | undefined> => {
    try {
      return await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: DECKS_WORDS.starting(folder.name),
        },
        () => decks.ensureRunning(folder),
      );
    } catch (error) {
      await showDecksRefusal(decks, error);
      return undefined;
    }
  };

  context.subscriptions.push(
    decks,
    views,
    vscode.commands.registerCommand(DECKS_OPEN_COMMAND, async () => {
      const folder = await pickFolder();
      const server = folder && (await serverOf(folder));
      if (server) {
        await views.show(server);
      }
    }),
    vscode.commands.registerCommand(DECKS_NEW_COMMAND, async () => {
      const folder = await pickFolder();
      if (!folder) {
        return;
      }
      const title = await vscode.window.showInputBox({
        prompt: DECKS_WORDS.newDeckPrompt,
        placeHolder: "Quarterly review",
        validateInput: (value) =>
          /[a-z0-9]/i.test(value)
            ? undefined
            : "A title needs a letter or a digit to name the deck.",
      });
      if (!title) {
        return;
      }
      const server = await serverOf(folder);
      if (!server) {
        return;
      }
      try {
        const id = await decks.createDeck(server, title.trim());
        await views.show(server, id);
        void vscode.window.showInformationMessage(DECKS_WORDS.created(id));
      } catch (error) {
        await showDecksRefusal(decks, error);
      }
    }),
    vscode.commands.registerCommand(
      DECKS_AGENT_COMMAND,
      async (resource?: vscode.Uri) => {
        const uri = deckFileOf(resource);
        if (!uri) {
          void vscode.window.showErrorMessage(
            "Open a .deck file first: its agent works on the deck of the active editor.",
          );
          return;
        }
        const folder = vscode.workspace.getWorkspaceFolder(uri);
        const id =
          folder && uri.scheme === "file"
            ? deckIdOfFile(folder.uri.fsPath, uri.fsPath)
            : undefined;
        if (!folder || !id) {
          void vscode.window.showErrorMessage(
            "The decks server serves the .deck files of an open folder, at its root or one folder down, named in lower-case letters, digits, '.', '_' or '-': save the deck there to open it with its agent.",
          );
          return;
        }
        // The server reads the file: what the editor holds is saved first.
        const open = vscode.workspace.textDocuments.find(
          (document) => document.uri.toString() === uri.toString(),
        );
        if (open?.isDirty && !(await open.save())) {
          return;
        }
        const server = await serverOf(folder);
        if (server) {
          await views.show(server, id);
        }
      },
    ),
    vscode.commands.registerCommand(DECKS_STOP_COMMAND, async () => {
      const running = decks.list();
      if (running.length === 0) {
        void vscode.window.showInformationMessage(
          "No decks server runs: Datalayer: Open Decks starts one.",
        );
        return;
      }
      const folder =
        running.length === 1
          ? running[0]?.folder
          : await vscode.window.showWorkspaceFolderPick({
              placeHolder: "Stop the decks server of which folder?",
            });
      if (!folder) {
        return;
      }
      views.close(folder);
      await decks.stop(folder);
    }),
    // A server that exits or is stopped closes its view: a command starts it again.
    decks.onDidChange(() => {
      views.closeAllBut(
        new Set(decks.list().map((server) => server.folder.uri.fsPath)),
      );
    }),
  );
}
