/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Tree data provider for the Datalayer spaces view.
 * Displays user's spaces and documents in a hierarchical tree structure with caching.
 *
 * @module providers/spacesTreeProvider
 *
 * @see https://code.visualstudio.com/api/extension-guides/tree-view
 */

import type { LexicalDTO } from "@datalayer/agent-runtimes/lib/models/LexicalDTO";
import type { NotebookDTO } from "@datalayer/agent-runtimes/lib/models/NotebookDTO";
import type { ProjectDTO } from "@datalayer/agent-runtimes/lib/models/ProjectDTO";
import type { SpaceDTO } from "@datalayer/agent-runtimes/lib/models/SpaceDTO";
import { ItemTypes } from "@datalayer/core/lib/client/constants";
import * as vscode from "vscode";

import { getServiceContainer } from "../extension";
import { readSpaceEntries } from "../models/spaceEntries";
import { ItemType, SpaceItem } from "../models/spaceItem";
import { DatalayerAuthProvider } from "../services/core/authProvider";
import { SpaceFile } from "../services/documents/spaceFiles";

/** What a space lists: its notebooks and documents, its decks and spreadsheets. */
type SpaceEntry = NotebookDTO | LexicalDTO | SpaceFile;

/**
 * Tree data provider for the Datalayer Spaces view.
 * Implements VS Code's TreeDataProvider interface to display spaces and documents
 * with caching for improved performance.
 *
 */
export class SpacesTreeProvider implements vscode.TreeDataProvider<SpaceItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<
    SpaceItem | undefined | null | void
  > = new vscode.EventEmitter<SpaceItem | undefined | null | void>();
  readonly onDidChangeTreeData: vscode.Event<
    SpaceItem | undefined | null | void
  > = this._onDidChangeTreeData.event;

  private authService: DatalayerAuthProvider;
  private spacesCache: Map<string, SpaceDTO[]> = new Map();
  private projectsBySpaceId: Map<string, ProjectDTO> = new Map();
  private itemsCache: Map<string, SpaceEntry[]> = new Map();
  /** Per space, a sentence for each part of its listing that failed to load. */
  private itemsFailed: Map<string, string[]> = new Map();

  /**
   * Creates a new SpacesTreeProvider for displaying user spaces in the explorer.
   *
   * @param authProvider - Authentication provider for user state management.
   */
  constructor(authProvider: DatalayerAuthProvider) {
    this.authService = authProvider;
  }

  /**
   * Refreshes the entire tree view by clearing caches and firing change event.
   */
  refresh(): void {
    this.spacesCache.clear();
    this.projectsBySpaceId.clear();
    this.itemsCache.clear();
    this.itemsFailed.clear();
    this._onDidChangeTreeData.fire();
  }

  /**
   * Refreshes a specific space in the tree.
   *
   * @param spaceId - ID of the space to refresh.
   */
  refreshSpace(spaceId: string): void {
    // Clear both the items cache and spaces cache to ensure fresh data
    this.itemsCache.delete(spaceId);
    this.itemsFailed.delete(spaceId);
    this.spacesCache.clear(); // Clear spaces cache to get fresh items data
    this.projectsBySpaceId.clear();
    this._onDidChangeTreeData.fire();
  }

  /**
   * Gets the tree item representation for display.
   *
   * @param element - The SpaceItem to convert for display.
   *
   * @returns The tree item for VS Code to display.
   */
  getTreeItem(element: SpaceItem): vscode.TreeItem {
    return element;
  }

  /**
   * Gets the children of a tree item.
   *
   * @param element - The parent element, or undefined for root.
   *
   * @returns Array of child SpaceItems.
   */
  async getChildren(element?: SpaceItem): Promise<SpaceItem[]> {
    const authState = this.authService.getAuthState();

    // Root level - check authentication
    if (!element) {
      if (!authState.isAuthenticated) {
        return [
          new SpaceItem(
            "Not logged in - Click to login",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "Click to login to Datalayer",
            },
          ),
        ];
      }

      // Get username or GitHub login for display
      const user = authState.user;
      if (!user) {
        return [
          new SpaceItem(
            "Authentication error - please try again",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "User information not available",
            },
          ),
        ];
      }

      const displayName = user.displayName || user.email;

      return [
        new SpaceItem(
          `Datalayer (${displayName})`,
          vscode.TreeItemCollapsibleState.Expanded,
          {
            type: ItemType.ROOT,
            username: displayName,
          },
        ),
      ];
    }

    // Handle different node types
    switch (element.data.type) {
      case ItemType.ROOT:
        return this.getSpaces();
      case ItemType.SPACE:
        if (element.data.space) {
          return this.getSpaceItems(element.data.space);
        }
        break;
      case ItemType.FOLDER:
        // For folders, we could implement subfolder logic here
        break;
    }

    return [];
  }

  /**
   * Fetches and returns user's spaces as tree items.
   * Pre-fetches all items for all spaces to show them expanded immediately.
   *
   * @returns Array of SpaceItems representing the user's spaces.
   */
  private async getSpaces(): Promise<SpaceItem[]> {
    try {
      // Check cache first
      let spaces: SpaceDTO[];
      if (this.spacesCache.has("user")) {
        spaces = this.spacesCache.get("user")!;
      } else {
        // Fetch spaces from Datalayer, including all variants.
        const datalayer = getServiceContainer().datalayer;
        spaces = (await datalayer.getMySpaces()) ?? [];
        this.spacesCache.set("user", spaces);

        // Build a project lookup keyed by space uid so project actions can
        // be surfaced directly in the Spaces tree.
        this.projectsBySpaceId.clear();
        try {
          const projects = (await datalayer.getProjects()) ?? [];
          for (const project of projects) {
            this.projectsBySpaceId.set(project.uid, project);
          }
        } catch (_error) {
          // Projects are optional here; keep spaces usable even if this fails.
        }

        // Pre-fetch items for all spaces so they appear immediately
        await Promise.all(
          spaces.map(async (space) => {
            try {
              this.itemsCache.set(space.uid, await this.entriesOf(space));
            } catch (error) {
              console.error(
                `Failed to fetch items for space ${space.uid}:`,
                error,
              );
              // Store empty array so we don't keep trying
              this.itemsCache.set(space.uid, []);
            }
          }),
        );
      }

      if (spaces.length === 0) {
        return [
          new SpaceItem(
            "No spaces found",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "No spaces available",
            },
          ),
        ];
      }

      // Sort spaces: default space first, then alphabetically
      spaces.sort((a, b) => {
        if (a.variant === "default") {
          return -1;
        }
        if (b.variant === "default") {
          return 1;
        }
        return a.name.localeCompare(b.name);
      });

      // Create tree items with Expanded state so items show immediately
      return spaces.map((space) => {
        const project =
          space.variant === "project"
            ? this.projectsBySpaceId.get(space.uid)
            : undefined;
        return new SpaceItem(
          space.name,
          vscode.TreeItemCollapsibleState.Expanded,
          {
            type: ItemType.SPACE,
            space,
            project,
          },
        );
      });
    } catch (error) {
      return [
        new SpaceItem(
          "Failed to load spaces",
          vscode.TreeItemCollapsibleState.None,
          {
            type: ItemType.ERROR,
            error: error instanceof Error ? error.message : "Unknown error",
          },
        ),
      ];
    }
  }

  /**
   * Fetches and returns items within a specific space.
   *
   * @param space - The space object containing space metadata.
   *
   * @returns Array of SpaceItems representing documents in the space.
   */
  private async getSpaceItems(space: unknown): Promise<SpaceItem[]> {
    try {
      const spaceObj = space as SpaceDTO;
      const spaceId = spaceObj.uid;

      if (!spaceId) {
        return [
          new SpaceItem(
            "Unable to load items - invalid space ID",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "Space ID is missing",
            },
          ),
        ];
      }

      let items: SpaceEntry[] = [];

      if (this.itemsCache.has(spaceId)) {
        items = this.itemsCache.get(spaceId)!;
      } else {
        const datalayer = getServiceContainer().datalayer;

        // Get the space to access its items
        const spaces = await datalayer.getMySpaces();
        const targetSpace = spaces.find((s: SpaceDTO) => s.uid === spaceId);

        if (targetSpace) {
          items = await this.entriesOf(targetSpace);
        } else {
          items = [];
        }

        this.itemsCache.set(spaceId, items);
      }

      const failed = (this.itemsFailed.get(spaceId) ?? []).map(
        (sentence) =>
          new SpaceItem(
            sentence.split(":")[0] ?? sentence,
            vscode.TreeItemCollapsibleState.None,
            { type: ItemType.ERROR, error: sentence },
          ),
      );

      if (items.length === 0 && failed.length > 0) {
        return failed;
      }

      if (items.length === 0) {
        return [
          new SpaceItem(
            "No items found",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "This space is empty",
            },
          ),
        ];
      }

      const spaceName = spaceObj.name;
      const result: SpaceItem[] = [];

      for (const item of items) {
        if (item instanceof SpaceFile) {
          const deck = item.info.kind === "deck";
          result.push(
            new SpaceItem(item.fileName, vscode.TreeItemCollapsibleState.None, {
              type: deck ? ItemType.DECK : ItemType.SPREADSHEET,
              document: item,
              icon: this.fileIconOf(item),
              spaceName: spaceName,
            }),
          );
          continue;
        }
        const itemType = item.type;
        let itemName = item.name || "";

        // Only show notebooks and lexicals
        if (itemType === ItemTypes.NOTEBOOK) {
          // Use the model's extension getter
          const extension = item.extension || "";
          if (!itemName.endsWith(extension)) {
            itemName = `${itemName}${extension}`;
          }
          result.push(
            new SpaceItem(itemName, vscode.TreeItemCollapsibleState.None, {
              type: ItemType.NOTEBOOK,
              document: item, // The Notebook instance itself is the document
              spaceName: spaceName,
            }),
          );
        } else if (itemType === ItemTypes.LEXICAL) {
          // A document is always shown as a .docs file, whatever name the server holds.
          itemName = itemName.replace(/\.(lexical|docs)$/, "");
          itemName = `${itemName}.docs`;
          result.push(
            new SpaceItem(itemName, vscode.TreeItemCollapsibleState.None, {
              type: ItemType.DOCUMENT,
              document: item, // The Lexical instance itself is the document
              spaceName: spaceName,
            }),
          );
        }
        // Skip cells and other types - don't add them to the tree
      }

      result.push(...failed);

      if (result.length === 0 && items.length > 0) {
        return [
          new SpaceItem(
            "No notebooks, documents, decks or spreadsheets found",
            vscode.TreeItemCollapsibleState.None,
            {
              type: ItemType.ERROR,
              error: "This space may contain other document types",
            },
          ),
        ];
      }

      return result;
    } catch (error) {
      return [
        new SpaceItem(
          "Failed to load documents",
          vscode.TreeItemCollapsibleState.None,
          {
            type: ItemType.ERROR,
            error: error instanceof Error ? error.message : "Unknown error",
          },
        ),
      ];
    }
  }

  /**
   * Reads what a space lists: its notebooks and documents through the
   * client, its decks and spreadsheets through their own routes (the client
   * leaves them out of a space's items).
   *
   * @param space - The space to read.
   *
   * The two requests fail apart: what one returned stays listed, and the
   * other's failure is kept to be shown in the space.
   *
   * @returns Its notebooks and documents, then its decks and spreadsheets.
   *
   * @throws When neither could be read.
   */
  private async entriesOf(space: SpaceDTO): Promise<SpaceEntry[]> {
    const [items, files] = await Promise.allSettled([
      space
        .getItems()
        .then((found) =>
          (found ?? []).filter(
            (item): item is NotebookDTO | LexicalDTO =>
              item.type === ItemTypes.NOTEBOOK ||
              item.type === ItemTypes.LEXICAL,
          ),
        ),
      getServiceContainer().spaceFiles.list(space.uid),
    ]);
    const read = readSpaceEntries(items, files);
    if (read.failed.length > 0) {
      this.itemsFailed.set(space.uid, read.failed);
    } else {
      this.itemsFailed.delete(space.uid);
    }
    return read.entries;
  }

  /**
   * The file icon of a deck or a spreadsheet, as its files have in the Explorer.
   *
   * @param file - The deck or the spreadsheet.
   *
   * @returns The icon, per color theme.
   */
  private fileIconOf(file: SpaceFile): { light: vscode.Uri; dark: vscode.Uri } {
    const folder = vscode.Uri.joinPath(
      getServiceContainer().context.extensionUri,
      "resources",
      "files",
    );
    return {
      light: vscode.Uri.joinPath(folder, `${file.info.kind}-light.svg`),
      dark: vscode.Uri.joinPath(folder, `${file.info.kind}-dark.svg`),
    };
  }

  /**
   * Gets the parent of a tree item for tree navigation.
   *
   * @param element - The child element to find the parent of.
   *
   * @returns The parent SpaceItem or undefined for root items.
   */
  getParent(element: SpaceItem): vscode.ProviderResult<SpaceItem> {
    return element.parent;
  }
}
