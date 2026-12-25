/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Lexical document model for VS Code custom editor.
 * Handles document lifecycle, content state, and persistence.
 *
 * @module lexicalDocument
 *
 * @see https://code.visualstudio.com/api/extension-guides/custom-editors
 */

import * as fs from "fs";
import * as vscode from "vscode";

import { DocumentBridge } from "../services/bridges/documentBridge";
import {
  type DiskChange,
  diskChangeOf,
  readDocsFileData,
  writeDocsFileData,
} from "../ui/files/docsFileData";
import { Disposable } from "../utils/dispose";

/**
 * Delegate interface that provides document persistence capabilities.
 * Allows the document model to interact with the webview for content retrieval.
 *
 */
export interface LexicalDocumentDelegate {
  /**
   * Retrieves current document content from the webview in binary format.
   * Used during save operations to get the latest editor state.
   *
   * @returns Binary representation of the current lexical editor state
   */
  getFileData(): Promise<Uint8Array>;
}

/** A document as it is read: its editor state, its title, the file's own bytes. */
interface ReadDocument {
  readonly state: Uint8Array;
  readonly title?: string;
  readonly disk?: Uint8Array;
}

/**
 * Represents a lexical document in VS Code custom editor.
 * Manages document lifecycle, content state, and collaboration features.
 *
 * This class implements the VS Code CustomDocument interface to provide
 * document management for Datalayer's lexical editor integration.
 *
 */
export class LexicalDocument
  extends Disposable
  implements vscode.CustomDocument
{
  /**
   * Creates a new LexicalDocument instance from a URI.
   *
   * Handles both regular files and backup scenarios. For backup restoration,
   * the backupId parameter should contain the backup file URI.
   *
   * @param uri - The document URI to open.
   * @param backupId - Optional backup ID for document restoration.
   * @param delegate - Delegate providing webview content retrieval capabilities.
   *
   * @returns Promise resolving to the created document instance.
   */
  static async create(
    uri: vscode.Uri,
    backupId: string | undefined,
    delegate: LexicalDocumentDelegate,
  ): Promise<LexicalDocument> {
    const dataFile =
      typeof backupId === "string" ? vscode.Uri.parse(backupId) : uri;
    const read = await LexicalDocument.readFile(dataFile);
    // A backup holds what was not saved yet: the file itself was not read,
    // and the document is unsaved from the start, so a change of the file
    // on disk asks instead of replacing what was recovered.
    const restored = typeof backupId === "string";
    return new LexicalDocument(
      uri,
      read,
      restored ? undefined : read.disk,
      delegate,
      restored,
    );
  }

  /**
   * Reads file content from disk or remote storage based on URI scheme.
   *
   * Handles three URI schemes:
   * - "untitled": Returns default content for new documents.
   * - "datalayer": Attempts to read from Datalayer platform with fallback.
   * - Other: Reads from local file system via VS Code workspace API.
   *
   * @param uri - The file URI to read content from.
   *
   * @returns Promise resolving to binary file content.
   *
   * @private
   */
  private static async readFile(uri: vscode.Uri): Promise<ReadDocument> {
    if (uri.scheme === "untitled") {
      return { state: LexicalDocument.getDefaultContent() };
    }

    if (uri.scheme === "datalayer") {
      return { state: await LexicalDocument.readDatalayerFile(uri) };
    }

    // Read local file
    return LexicalDocument.readOf(
      new Uint8Array(await vscode.workspace.fs.readFile(uri)),
    );
  }

  /**
   * The document a file's bytes hold.
   *
   * @param fileData - The file as it is on disk.
   *
   * @returns The editor state, the title and the bytes themselves.
   */
  private static readOf(fileData: Uint8Array): ReadDocument {
    // An empty file is a new document.
    if (fileData.length === 0) {
      return { state: LexicalDocument.getDefaultContent(), disk: fileData };
    }

    // A file that is not a document is refused, with the reason: opened as
    // an empty document, saving it would overwrite what it holds.
    return { ...readDocsFileData(fileData), disk: fileData };
  }

  /**
   * Generates default Lexical editor content for new documents.
   *
   * Returns a valid Lexical state JSON with a heading containing welcome text.
   * Used when creating untitled documents or handling file read failures.
   *
   * @returns Binary encoded default Lexical state JSON.
   *
   * @private
   */
  private static getDefaultContent(): Uint8Array {
    const defaultState = {
      root: {
        children: [
          {
            children: [
              {
                detail: 0,
                format: 0,
                mode: "normal",
                style: "",
                text: "Welcome to Datalayer Lexical Editor!",
                type: "text",
                version: 1,
              },
            ],
            direction: "ltr",
            format: "",
            indent: 0,
            type: "heading",
            tag: "h1",
            version: 1,
          },
        ],
        direction: "ltr",
        format: "",
        indent: 0,
        type: "root",
        version: 1,
      },
    };
    return new TextEncoder().encode(JSON.stringify(defaultState, null, 2));
  }

  /**
   * Reads document content from the Datalayer platform.
   *
   * Attempts to retrieve document metadata and load content from local cache
   * or virtual file system. Falls back to default content if document unavailable
   * or extension not ready.
   *
   * @param uri - Datalayer document URI to fetch content for.
   *
   * @returns Promise resolving to binary file content.
   *
   * @private
   */
  private static async readDatalayerFile(uri: vscode.Uri): Promise<Uint8Array> {
    try {
      // Use async getInstance to wait for extension readiness
      const documentBridge = await DocumentBridge.getInstanceAsync();
      const metadata = documentBridge.getDocumentMetadata(uri);

      if (metadata?.localPath && fs.existsSync(metadata.localPath)) {
        const fileContent = fs.readFileSync(metadata.localPath);
        return new Uint8Array(fileContent);
      }

      // Try reading from virtual filesystem
      try {
        return new Uint8Array(await vscode.workspace.fs.readFile(uri));
      } catch (_error) {
        // Fallback to default content if file doesn't exist
        return LexicalDocument.getDefaultContent();
      }
    } catch (error) {
      // If extension isn't ready or Datalayer not available, show user-friendly message
      const message =
        error instanceof Error
          ? error.message
          : "Failed to load remote document";
      vscode.window.showWarningMessage(
        `${message}. Loading with default content.`,
      );
      return LexicalDocument.getDefaultContent();
    }
  }

  /**
   * The document's URI.
   *
   * @private
   */
  private readonly _uri: vscode.Uri;

  /** The title the `.docs` file was read with: written back around the editor state. */
  private _title: string | undefined;

  /** The file's content as it was last read or written: what a change on disk is measured against. */
  private _diskData: Uint8Array | undefined;

  /**
   * The document's binary content.
   *
   * @private
   */
  private _documentData: Uint8Array;

  /**
   * Whether the document has unsaved changes.
   *
   * @private
   */
  private _isDirty: boolean = false;

  /**
   * Delegate for retrieving document content from webview during save.
   *
   * @private
   */
  private readonly _delegate: LexicalDocumentDelegate;

  /**
   * Whether the document is in collaborative editing mode.
   *
   * @private
   */
  private _isCollaborative: boolean = false;

  /**
   * Event emitter fired when document is disposed.
   *
   * @private
   */
  private readonly _onDidDispose = this._register(
    new vscode.EventEmitter<void>(),
  );

  /**
   * Event fired when document is disposed.
   * VS Code CustomDocument interface compliance.
   */
  public readonly onDidDispose = this._onDidDispose.event;

  /**
   * Event emitter fired when document content changes.
   * Includes optional updated content binary data.
   *
   * @private
   */
  private readonly _onDidChangeDocument = this._register(
    new vscode.EventEmitter<{
      /**
       * Optional updated document content in binary format.
       */
      readonly content?: Uint8Array;
    }>(),
  );

  /**
   * Event fired when document content changes.
   * VS Code CustomDocument interface compliance.
   */
  public readonly onDidChangeContent = this._onDidChangeDocument.event;

  /**
   * Event emitter fired when document state changes.
   *
   * @private
   */
  private readonly _onDidChange = this._register(
    new vscode.EventEmitter<void>(),
  );

  /**
   * Event fired when document state changes.
   * Indicates document is dirty or collaborative sync occurred.
   */
  public readonly onDidChange = this._onDidChange.event;

  /**
   * Creates a new LexicalDocument instance with the given URI and content.
   *
   * @param uri - Document URI identifying the file location.
   * @param initial - The document as it was read: its editor state and its title.
   * @param disk - The file's content when it was read from the file itself.
   * @param delegate - Delegate providing webview interaction capabilities.
   * @param unsaved - Whether it opens with changes not saved yet (restored from a backup).
   */
  private constructor(
    uri: vscode.Uri,
    initial: ReadDocument,
    disk: Uint8Array | undefined,
    delegate: LexicalDocumentDelegate,
    unsaved: boolean,
  ) {
    super();
    this._uri = uri;
    this._documentData = initial.state;
    this._title = initial.title;
    this._diskData = disk;
    this._delegate = delegate;
    this._isDirty = unsaved;
  }

  /**
   * Gets the document's URI.
   *
   * @returns The VS Code URI identifying this document.
   */
  public get uri(): vscode.Uri {
    return this._uri;
  }

  /**
   * Gets the current document content as binary data.
   *
   * @returns Binary representation of the document content.
   */
  public get documentData(): Uint8Array {
    return this._documentData;
  }

  /**
   * Whether the document has unsaved changes.
   *
   * In collaborative mode, this always returns false since changes
   * are automatically synchronized to the platform.
   *
   * @returns True if document has unsaved changes, false otherwise.
   */
  public get isDirty(): boolean {
    return this._isCollaborative ? false : this._isDirty;
  }

  /**
   * Sets the collaborative mode for this document.
   *
   * When collaborative mode is enabled, the document becomes read-only
   * and changes are automatically synchronized to the Datalayer platform.
   * The dirty state is cleared when entering collaborative mode.
   *
   * @param isCollaborative - Whether to enable collaborative mode.
   */
  public setCollaborative(isCollaborative: boolean): void {
    this._isCollaborative = isCollaborative;
    if (isCollaborative) {
      this._isDirty = false;
    }
  }

  /**
   * Records an edit operation on the document.
   *
   * In non-collaborative mode, marks the document as dirty and fires
   * change events. In collaborative mode, only fires change events
   * since the document state is managed externally.
   *
   * @param _edit - The edit operation data (currently unused).
   */
  makeEdit(_edit: unknown): void {
    if (!this._isCollaborative) {
      this._isDirty = true;
    }
    this._onDidChange.fire();
  }

  /**
   * Saves the document to its original location.
   *
   * In collaborative mode, this operation is a no-op since changes
   * are automatically synchronized. Otherwise, retrieves current content
   * from the webview and writes it to the file system.
   *
   * @param cancellation - Cancellation token for aborting the save operation.
   */
  async save(cancellation: vscode.CancellationToken): Promise<void> {
    if (this._isCollaborative) {
      return;
    }

    const state = await this._delegate.getFileData();
    if (cancellation.isCancellationRequested) {
      return;
    }
    const fileData = writeDocsFileData(this._title, state);
    await vscode.workspace.fs.writeFile(this.uri, fileData);
    this._documentData = state;
    this._diskData = fileData;
    this._isDirty = false;
  }

  /**
   * Saves the document to a new location.
   *
   * Retrieves current content from the webview and writes it to the
   * specified target location. Does not change the document's original URI.
   *
   * @param targetResource - URI where to save the document.
   * @param cancellation - Cancellation token for aborting the save operation.
   */
  async saveAs(
    targetResource: vscode.Uri,
    cancellation: vscode.CancellationToken,
  ): Promise<void> {
    const state = await this._delegate.getFileData();
    if (cancellation.isCancellationRequested) {
      return;
    }
    await vscode.workspace.fs.writeFile(
      targetResource,
      writeDocsFileData(this._title, state),
    );
  }

  /**
   * Reverts the document to its last saved state.
   *
   * Reloads content from disk, clears the dirty state, and notifies
   * listeners of the content change.
   *
   * @param _cancellation - Cancellation token (currently unused).
   */
  async revert(_cancellation: vscode.CancellationToken): Promise<void> {
    this.replaceWith(await LexicalDocument.readFile(this.uri));
  }

  /**
   * Makes the document what was just read, and tells the editors to show it.
   *
   * @param read - The document as it was read.
   */
  private replaceWith(read: ReadDocument): void {
    this._documentData = read.state;
    this._title = read.title;
    this._diskData = read.disk;
    this._isDirty = false;
    this._onDidChangeDocument.fire({
      content: read.state,
    });
  }

  /**
   * The document's file changed on disk: another program wrote it. A
   * document with nothing unsaved is read again; one with unsaved changes
   * is left as it is, for the person to choose.
   *
   * @returns `none` when the file is the one this document read or wrote,
   * `reload` when it was read again, `conflict` when both changed.
   */
  async diskChanged(): Promise<DiskChange> {
    if (this._isCollaborative || this.uri.scheme !== "file") {
      return "none";
    }
    const disk = new Uint8Array(await vscode.workspace.fs.readFile(this.uri));
    const change = diskChangeOf(
      disk,
      this._diskData ?? new Uint8Array(),
      this._isDirty,
    );
    if (change === "reload") {
      // The bytes just read are the ones shown, with nothing awaited since
      // the unsaved check: an edit arriving during a second read would be
      // replaced without a word.
      this.replaceWith(LexicalDocument.readOf(disk));
    }
    return change;
  }

  /**
   * Creates a backup of the document.
   *
   * Saves the current document state to a backup location and returns
   * a backup descriptor that can be used for restoration.
   *
   * @param destination - URI for the backup location.
   * @param cancellation - Cancellation token for aborting the backup operation.
   *
   * @returns Promise resolving to backup descriptor with delete callback.
   */
  async backup(
    destination: vscode.Uri,
    cancellation: vscode.CancellationToken,
  ): Promise<vscode.CustomDocumentBackup> {
    await this.saveAs(destination, cancellation);
    return {
      id: destination.toString(),
      delete: async () => {
        try {
          await vscode.workspace.fs.delete(destination);
        } catch {
          // noop
        }
      },
    };
  }

  /**
   * Disposes of the document and releases all associated resources.
   *
   * Fires disposal events and calls the parent disposable cleanup.
   * Should be called when the document is no longer needed.
   */
  override dispose(): void {
    this._onDidDispose.fire();
    super.dispose();
  }
}
