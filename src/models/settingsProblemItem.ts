/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The row a section of the Settings view shows when its list could not be
 * read: the section is never left empty without a word.
 *
 * @module models/settingsProblemItem
 */

import * as vscode from "vscode";

/**
 * One row saying a list could not be read, with the reason in its tooltip.
 * It never carries a secret's value: a list holds none.
 */
export class SettingsProblemItem extends vscode.TreeItem {
  /**
   * @param what - What could not be read (`secrets`, `datasources`).
   * @param reason - Why, as the service or the client said it.
   */
  constructor(
    what: string,
    public readonly reason: string,
  ) {
    super(
      `The ${what} could not be read`,
      vscode.TreeItemCollapsibleState.None,
    );
    this.description = "refresh to try again";
    this.tooltip = `The ${what} could not be read: ${reason}`;
    this.iconPath = new vscode.ThemeIcon("warning");
    this.contextValue = "settings-problem";
  }
}
