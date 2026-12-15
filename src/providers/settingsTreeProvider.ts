/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Tree data provider for the Datalayer Settings view.
 * Displays secrets and datasources in separate collapsible sections.
 *
 * @module providers/settingsTreeProvider
 *
 * @see https://code.visualstudio.com/api/extension-guides/tree-view
 */

import * as vscode from "vscode";

import { getServiceContainer } from "../extension";
import { DatasourceTreeItem } from "../models/datasourceTreeItem";
import { SecretTreeItem } from "../models/secretTreeItem";
import { SettingsProblemItem } from "../models/settingsProblemItem";
import type { SettingsTreeItem } from "../models/settingsTreeItem";
import { TreeSectionItem } from "../models/treeSectionItem";
import { DatalayerAuthProvider } from "../services/core/authProvider";
import { datasourceConnection, listDatasources } from "../services/datasources";
import { ServiceLoggers } from "../services/logging/loggers";

/**
 * Tree data provider for the Datalayer Settings view.
 * Implements VS Code's TreeDataProvider interface to display secrets
 * and datasources in separate collapsible sections.
 *
 */
export class SettingsTreeProvider implements vscode.TreeDataProvider<SettingsTreeItem> {
  private _onDidChangeTreeData: vscode.EventEmitter<
    SettingsTreeItem | undefined | void
  > = new vscode.EventEmitter<SettingsTreeItem | undefined | void>();
  readonly onDidChangeTreeData: vscode.Event<
    SettingsTreeItem | undefined | void
  > = this._onDidChangeTreeData.event;

  private authService: DatalayerAuthProvider;

  /**
   * Creates a new SettingsTreeProvider with automatic refresh on auth changes.
   *
   * @param authProvider - Authentication provider for user state management.
   */
  constructor(authProvider: DatalayerAuthProvider) {
    this.authService = authProvider;

    // Listen to auth changes to refresh when user logs in/out
    authProvider.onAuthStateChanged(() => this.refresh());
  }

  /**
   * Refreshes the entire tree view: each section is read again.
   */
  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  /**
   * Gets the tree item representation for display.
   *
   * @param element - The tree item to convert for display.
   *
   * @returns The tree item for VS Code to display.
   */
  getTreeItem(element: SettingsTreeItem): vscode.TreeItem {
    return element;
  }

  /**
   * Gets the children of a tree item.
   *
   * @param element - The parent element, or undefined for root.
   *
   * @returns Array of secret, datasource, or section tree items.
   */
  async getChildren(element?: SettingsTreeItem): Promise<SettingsTreeItem[]> {
    const authState = this.authService.getAuthState();

    // Check authentication
    if (!authState.isAuthenticated) {
      return [];
    }

    // Root level - return two section headers
    if (!element) {
      return [
        new TreeSectionItem("Secrets", "secrets-section", "key"),
        new TreeSectionItem("Datasources", "datasources-section", "database"),
      ];
    }

    // Section level - return items for that section
    if (element instanceof TreeSectionItem) {
      if (element.sectionType === "secrets-section") {
        return this.loadSecrets();
      } else if (element.sectionType === "datasources-section") {
        return this.loadDatasources();
      }
    }

    // No children for secret/datasource items
    return [];
  }

  /**
   * A section's rows: one per item read, or one row that says the list
   * could not be read, with the reason in its tooltip and in the log. The
   * section is never left empty without a word.
   *
   * @param what - What is read (`secrets`, `datasources`).
   * @param read - Reads the rows.
   *
   * @returns The rows.
   */
  private async section(
    what: string,
    read: () => Promise<SettingsTreeItem[]>,
  ): Promise<SettingsTreeItem[]> {
    if (!this.authService.isAuthenticated()) {
      return [];
    }
    try {
      return await read();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      ServiceLoggers.main.error(
        `[Settings] Failed to load ${what}: ${reason}`,
        error instanceof Error ? error : undefined,
      );
      return [new SettingsProblemItem(what, reason)];
    }
  }

  /**
   * The secrets of the person signed in, as the list answers them: without
   * their values, which only one secret read by its id carries.
   *
   * @returns One row per secret, or the row that says why there is none.
   */
  private loadSecrets(): Promise<SettingsTreeItem[]> {
    return this.section("secrets", async () => {
      const secrets =
        (await getServiceContainer().datalayer.listSecrets()) ?? [];
      return secrets.map((secret) => new SecretTreeItem(secret.toJSON()));
    });
  }

  /**
   * The datasources of the person signed in.
   *
   * @returns One row per datasource, or the row that says why there is none.
   */
  private loadDatasources(): Promise<SettingsTreeItem[]> {
    return this.section("datasources", async () => {
      const datasources = await listDatasources(datasourceConnection());
      ServiceLoggers.main.debug(
        `[Settings] Loaded ${datasources.length} datasource(s)`,
      );
      return datasources.map(
        (datasource) => new DatasourceTreeItem(datasource),
      );
    });
  }

  /**
   * Disposes resources.
   */
  dispose(): void {
    // No timers or resources to dispose
  }
}
