/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Unified Document Registry.
 *
 * Maintains bidirectional mapping between document IDs and document URIs.
 * Works for BOTH notebooks AND lexical documents.
 *
 * This is necessary because:
 * - Core tools work with documentId (platform-agnostic)
 * - VS Code internal commands work with documentUri (VS Code-specific)
 * - For local documents: documentId === documentUri
 * - For remote documents: documentId !== documentUri
 *
 * @module tools/vscode/documentRegistry
 */

import * as vscode from "vscode";

import { getActiveCustomEditorUri } from "../../utils/activeDocument";
import { ServiceLoggers } from "../logging/loggers";

/** Document type: notebook (.ipynb) or lexical (.docs). */
export type DocumentType = "notebook" | "lexical";

/** Registry entry storing document identifier, URI, type, and optional webview panel. */
export interface DocumentRegistryEntry {
  /** Document identifier (UID for remote, URI for local) */
  documentId: string;
  /** VS Code document URI */
  documentUri: string;
  /** Document type */
  type: DocumentType;
  /** Webview panel for tool execution messaging */
  webviewPanel?: vscode.WebviewPanel;
}

/**
 * Bidirectional registry for document ID ↔ document URI mapping.
 * Handles both notebooks (.ipynb) and lexical documents (.docs).
 */
class DocumentRegistry {
  /**
   * Map from documentId → entry.
   * - Local: "file:///path/to/doc.ipynb" → {id, uri, type: "notebook"}
   * - Remote: "01KAJ42KE2XKM7NBNZV568KXQX" → {id, uri: "datalayer://...", type: "notebook"}
   */
  private idToEntry = new Map<string, DocumentRegistryEntry>();

  /**
   * Map from documentUri → documentId.
   * Reverse lookup for when we have URI but need ID.
   */
  private uriToId = new Map<string, string>();

  /**
   * When each document's editor was last focused (`documentUri` → a
   * counter, larger is later): the chat's tools run on the one focused
   * last when the active tab is not a Datalayer editor.
   */
  private focusedAt = new Map<string, number>();

  /** The focus counter. */
  private focusCount = 0;

  /**
   * Register a document with its ID, URI, and type.
   *
   * @param documentId - Document identifier (UID for remote, URI for local).
   * @param documentUri - VS Code document URI.
   * @param type - Document type (notebook or lexical).
   * @param webviewPanel - Optional webview panel for tool execution messaging.
   */
  register(
    documentId: string,
    documentUri: string,
    type: DocumentType,
    webviewPanel?: vscode.WebviewPanel,
  ): void {
    const entry: DocumentRegistryEntry = {
      documentId,
      documentUri,
      type,
      webviewPanel,
    };
    this.idToEntry.set(documentId, entry);
    this.uriToId.set(documentUri, documentId);
    if (!webviewPanel) {
      return;
    }
    // Opened in front, it is the one focused last; in the background, never
    // focused yet.
    if (webviewPanel.active !== false) {
      this.markFocused(documentUri);
    }
    webviewPanel.onDidChangeViewState?.((event) => {
      if (event.webviewPanel.active) {
        this.markFocused(documentUri);
      }
    });
    // Closed: no tool may be routed to its disposed webview.
    webviewPanel.onDidDispose?.(() => {
      if (this.getWebviewPanel(documentUri) === webviewPanel) {
        this.unregisterByUri(documentUri);
      }
    });
  }

  /**
   * Notes that a document's editor was focused.
   *
   * @param documentUri - String representation of the document's VS Code URI.
   */
  markFocused(documentUri: string): void {
    this.focusCount += 1;
    this.focusedAt.set(documentUri, this.focusCount);
  }

  /**
   * The documents whose editor is open (a webview panel registered and not
   * disposed), with when each was last focused (`0`: never).
   *
   * @returns Each one's URI, type and focus counter.
   */
  openEditors(): Array<{
    documentUri: string;
    type: DocumentType;
    focusedAt: number;
  }> {
    return [...this.idToEntry.values()]
      .filter((entry) => entry.webviewPanel)
      .map((entry) => ({
        documentUri: entry.documentUri,
        type: entry.type,
        focusedAt: this.focusedAt.get(entry.documentUri) ?? 0,
      }));
  }

  /**
   * Get webview panel for a document.
   *
   * @param documentUri - String representation of the document's VS Code URI.
   *
   * @returns Webview panel or undefined if not registered or no webview.
   */
  getWebviewPanel(documentUri: string): vscode.WebviewPanel | undefined {
    const documentId = this.uriToId.get(documentUri);
    if (!documentId) {
      return undefined;
    }
    const entry = this.idToEntry.get(documentId);
    return entry?.webviewPanel;
  }

  /**
   * Get webview panel for active document.
   * Checks active custom editor tab (notebook or lexical).
   *
   * @returns Webview panel or undefined if no active document with webview.
   */
  getActiveWebviewPanel(): vscode.WebviewPanel | undefined {
    // Check for active custom editor (notebook or lexical)
    const uri = getActiveCustomEditorUri();
    if (uri) {
      return this.getWebviewPanel(uri.toString());
    }
    return undefined;
  }

  /**
   * Unregister a document by its URI (called when webview is closed).
   *
   * @param documentUri - VS Code document URI.
   */
  unregisterByUri(documentUri: string): void {
    const documentId = this.uriToId.get(documentUri);
    if (documentId) {
      const entry = this.idToEntry.get(documentId);
      this.idToEntry.delete(documentId);
      this.uriToId.delete(documentUri);
      this.focusedAt.delete(documentUri);

      ServiceLoggers.main.debug(
        `[DocumentRegistry] Unregistered ${entry?.type || "unknown"}: ${documentUri.substring(0, 50)}...`,
      );
    }
  }

  /**
   * Convert document ID to document URI.
   *
   * @param documentId - Unique identifier assigned during registration.
   *
   * @returns The VS Code URI string associated with the given identifier.
   *
   * @throws Error if the identifier is not registered.
   */
  getUriFromId(documentId: string): string {
    const entry = this.idToEntry.get(documentId);
    if (!entry) {
      throw new Error(
        `Document ID "${documentId}" is not registered! ` +
          `This means the document was not properly registered when opened. ` +
          `Available IDs: ${Array.from(this.idToEntry.keys()).join(", ") || "(none)"}`,
      );
    }
    return entry.documentUri;
  }

  /**
   * Convert document URI to document ID.
   *
   * @param documentUri - String representation of the document's VS Code URI.
   *
   * @returns The unique identifier assigned during registration.
   *
   * @throws Error if the URI is not registered.
   */
  getIdFromUri(documentUri: string): string {
    const id = this.uriToId.get(documentUri);
    if (!id) {
      throw new Error(
        `Document URI "${documentUri}" is not registered! ` +
          `This means the document was not properly registered when opened. ` +
          `Available URIs: ${Array.from(this.uriToId.keys()).join(", ") || "(none)"}`,
      );
    }
    return id;
  }

  /**
   * Get full registry entry for a document ID.
   *
   * @param documentId - Document identifier.
   *
   * @returns Registry entry with id, uri, and type.
   *
   * @throws Error if documentId is not registered.
   */
  getEntry(documentId: string): DocumentRegistryEntry {
    const entry = this.idToEntry.get(documentId);
    if (!entry) {
      throw new Error(
        `Document ID "${documentId}" is not registered! ` +
          `This means the document was not properly registered when opened. ` +
          `Available IDs: ${Array.from(this.idToEntry.keys()).join(", ") || "(none)"}`,
      );
    }
    return entry;
  }

  /**
   * Check if a document is registered.
   *
   * @param documentId - Document identifier.
   *
   * @returns True if registered.
   */
  has(documentId: string): boolean {
    return this.idToEntry.has(documentId);
  }

  /**
   * Get document type (notebook or lexical).
   *
   * @param documentId - Unique identifier assigned during registration.
   *
   * @returns Whether the document is a notebook or lexical type.
   *
   * @throws Error if the identifier is not registered.
   */
  getType(documentId: string): DocumentType {
    return this.getEntry(documentId).type;
  }

  /**
   * Get all registered document IDs.
   *
   * @returns Array of document IDs.
   */
  getAllIds(): string[] {
    return Array.from(this.idToEntry.keys());
  }

  /**
   * Get all registered documents of a specific type.
   *
   * @param type - Document type to filter by.
   *
   * @returns Array of registry entries.
   */
  getByType(type: DocumentType): DocumentRegistryEntry[] {
    return Array.from(this.idToEntry.values()).filter(
      (entry) => entry.type === type,
    );
  }

  /**
   * Clear all registrations (for testing).
   */
  clear(): void {
    this.idToEntry.clear();
    this.uriToId.clear();
    this.focusedAt.clear();
    ServiceLoggers.main.debug("[DocumentRegistry] Cleared all registrations");
  }

  /**
   * Get registry statistics.
   * @returns Object with total, notebook, and lexical document counts.
   */
  getStats(): {
    /** Total number of registered documents */
    total: number;
    /** Number of registered notebooks */
    notebooks: number;
    /** Number of registered lexical documents */
    lexicals: number;
  } {
    const notebooks = this.getByType("notebook").length;
    const lexicals = this.getByType("lexical").length;
    return {
      total: this.idToEntry.size,
      notebooks,
      lexicals,
    };
  }
}

/**
 * Export the class for ServiceContainer to instantiate.
 */
export { DocumentRegistry };
