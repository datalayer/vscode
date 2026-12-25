/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The custom editors of a deck (`.deck`) and of a spreadsheet (`.cells`).
 *
 * Both files are text (a deck's YAML, a workbook's JSON), so each editor is
 * a custom *text* editor: VS Code holds the file as a text document, and
 * the dirty mark, save, save as, revert, hot exit, undo and redo are the
 * text document's own. The page (`webview/deck`, `webview/cells`) is sent
 * the text whenever it changes under it — an undo, a revert, the file
 * rewritten on disk by an agent or by `git` — and sends the whole text back
 * at each edit (`ui/files/fileEditorProtocol`).
 *
 * A file opened empty (a new, untitled one) is given the kind's starter
 * content, as an edit: the new file is marked unsaved, and saving it asks
 * where.
 *
 * @module providers/fileEditorProvider
 */

import * as vscode from "vscode";

import { fileEditorHtml } from "../ui/files/fileEditorHtml";
import {
  CELLS_EDITOR_PAGE,
  DECK_EDITOR_PAGE,
  type FileEditorHostMessage,
  type FileEditorPage,
  fileEditorPageMessageOf,
  TextFileSync,
} from "../ui/files/fileEditorProtocol";
import {
  CELLS_FILE,
  DECK_FILE,
  type FileKindInfo,
} from "../ui/files/fileKinds";
import { starterTextOf } from "../ui/files/fileStarters";

/**
 * A text document's name, with its extension.
 *
 * @param document - The file open in the editor, whose path ends with the name.
 *
 * @returns The last segment of its path.
 */
function fileNameOf(document: vscode.TextDocument): string {
  return document.uri.path.split("/").pop() ?? document.uri.path;
}

/**
 * VS Code's color mode, as the pages take it.
 *
 * @returns `dark` for a dark or a high-contrast dark theme.
 */
function colorModeOf(): "light" | "dark" {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Dark ||
    kind === vscode.ColorThemeKind.HighContrast
    ? "dark"
    : "light";
}

/** The custom text editor of one kind of file. */
export class FileEditorProvider implements vscode.CustomTextEditorProvider {
  /**
   * Registers the deck's and the spreadsheet's editors.
   *
   * @param context - The extension context.
   *
   * @returns What unregisters them.
   */
  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    const options = {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: true,
    };
    return vscode.Disposable.from(
      vscode.window.registerCustomEditorProvider(
        DECK_FILE.viewType,
        new FileEditorProvider(context, DECK_FILE, DECK_EDITOR_PAGE),
        options,
      ),
      vscode.window.registerCustomEditorProvider(
        CELLS_FILE.viewType,
        new FileEditorProvider(context, CELLS_FILE, CELLS_EDITOR_PAGE),
        options,
      ),
    );
  }

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly info: FileKindInfo,
    private readonly page: FileEditorPage,
  ) {}

  /**
   * Shows a file in its editor and keeps the two in step.
   *
   * @param document - The text document VS Code holds for the file: its text is the deck's YAML or the workbook's JSON.
   * @param webviewPanel - Where VS Code shows the editor: its webview is given the kind's page.
   */
  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    const dist = vscode.Uri.joinPath(this.context.extensionUri, "dist");
    const { webview } = webviewPanel;
    webview.options = { enableScripts: true, localResourceRoots: [dist] };
    webview.html = fileEditorHtml({
      page: this.page,
      scriptUri: webview
        .asWebviewUri(vscode.Uri.joinPath(dist, this.page.script))
        .toString(),
      cspSource: webview.cspSource,
    });

    const sync = new TextFileSync();
    const post = (message: FileEditorHostMessage): void => {
      void webview.postMessage(message);
    };

    // The page's edits enter the document one at a time, in the order made.
    let applying: Promise<void> = Promise.resolve();
    const apply = (text: string): void => {
      applying = applying.then(async () => {
        if (document.getText() === text) {
          sync.editDropped(text);
          return;
        }
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          document.uri,
          new vscode.Range(0, 0, document.lineCount, 0),
          text,
        );
        if (!(await vscode.workspace.applyEdit(edit))) {
          sync.editDropped(text);
          void vscode.window.showErrorMessage(
            `The ${this.info.noun} was not changed: ${fileNameOf(document)} refused the edit.`,
          );
        }
      });
    };

    const subscriptions: vscode.Disposable[] = [
      vscode.workspace.onDidChangeTextDocument((event) => {
        if (
          event.document.uri.toString() !== document.uri.toString() ||
          event.contentChanges.length === 0
        ) {
          return;
        }
        const load = sync.documentChanged(
          document.getText(),
          fileNameOf(document),
        );
        if (load) {
          post(load);
        }
      }),
      vscode.window.onDidChangeActiveColorTheme(() => {
        post({ type: "theme-changed", theme: colorModeOf() });
      }),
      webview.onDidReceiveMessage(async (raw: unknown) => {
        const message = fileEditorPageMessageOf(raw);
        switch (message?.type) {
          case "ready":
            post({ type: "theme-changed", theme: colorModeOf() });
            if (document.getText() === "") {
              // A new file: the starter, as an edit the person may undo or
              // save. The document's change sends it to the page.
              apply(starterTextOf(this.info, fileNameOf(document)));
              await applying;
              if (document.getText() !== "") {
                break;
              }
            }
            post(sync.load(document.getText(), fileNameOf(document)));
            break;
          case "edit": {
            const decision = sync.pageEdited(message.text, document.getText());
            if (decision.apply) {
              apply(decision.text);
            }
            break;
          }
          case "save":
            await applying;
            await document.save();
            break;
          case "open-as-text":
            await vscode.commands.executeCommand(
              "vscode.openWith",
              document.uri,
              "default",
            );
            break;
          case "notice":
            if (message.variant === "error") {
              void vscode.window.showErrorMessage(message.message);
            } else {
              void vscode.window.showInformationMessage(message.message);
            }
            break;
          default:
            break;
        }
      }),
    ];
    webviewPanel.onDidDispose(() => {
      for (const subscription of subscriptions) {
        subscription.dispose();
      }
    });
  }
}
