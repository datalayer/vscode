/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The products in the status bar: the last Agent Ready score, shown once a
 * website was audited, and the calls waiting at the Agent Server, shown
 * while one answers on this machine and highlighted while a call waits. A
 * click on either opens its view. What each says is built by
 * `products/overview.ts`.
 *
 * @module services/ui/productsStatusBar
 */

import * as vscode from "vscode";

import type { ReadySite } from "../../products/agentReady";
import type { ServerRead } from "../../products/agentServer";
import {
  type HostedServer,
  hostedWaiting,
} from "../../products/agentServerHosted";
import {
  lastAudit,
  PRODUCT_VIEWS,
  productsStatus,
  type StatusItem,
} from "../../products/overview";
import { type Hosted, SIGNED_OUT } from "../../products/productNode";
import { getValidatedSettingsGroup } from "../config/settingsValidator";
import type { Reading } from "../products/reading";

/** The status bar's two items for the products. */
export class ProductsStatusBar implements vscode.Disposable {
  private readonly score: vscode.StatusBarItem;
  private readonly approvals: vscode.StatusBarItem;
  private readonly subscriptions: vscode.Disposable[] = [];

  /**
   * @param reports - Agent Ready's reports in the workspace.
   * @param server - The Agent Server's console of this machine.
   * @param hosted - Agent Server on Datalayer, for the person signed in.
   */
  constructor(
    private readonly reports: Reading<ReadySite[]>,
    private readonly server: Reading<ServerRead>,
    private readonly hosted: Reading<Hosted<HostedServer>>,
  ) {
    // Left of the sessions' item (99): the score, then the calls waiting.
    this.score = vscode.window.createStatusBarItem(
      "datalayer.agentReady.score",
      vscode.StatusBarAlignment.Right,
      98,
    );
    this.score.name = "Datalayer Agent Ready";
    this.score.command = `${PRODUCT_VIEWS.ready}.focus`;
    this.approvals = vscode.window.createStatusBarItem(
      "datalayer.agentServer.approvals",
      vscode.StatusBarAlignment.Right,
      97,
    );
    this.approvals.name = "Datalayer Agent Server";
    this.approvals.command = `${PRODUCT_VIEWS.server}.focus`;
    this.subscriptions.push(
      this.score,
      this.approvals,
      reports.onDidRead(() => this.draw()),
      server.onDidRead(() => this.draw()),
      hosted.onDidRead(() => this.draw()),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration("datalayer.agentReady")) {
          this.draw();
        }
      }),
    );
  }

  /** Draws both items from the last reads. */
  private draw(): void {
    const status = productsStatus(
      lastAudit(
        this.reports.last ?? [],
        getValidatedSettingsGroup("agentReady").url,
      ),
      this.server.last ?? { problem: "", consoleUrl: "", stopped: true },
      hostedWaiting(this.hosted.last ?? SIGNED_OUT).length,
    );
    show(this.score, status.score);
    show(this.approvals, status.approvals);
  }

  /** Releases the items. */
  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
  }
}

/**
 * Shows an item as said, or hides it when nothing is.
 *
 * @param item - The status bar item.
 * @param said - Its text and tooltip, when it is to be shown.
 */
function show(item: vscode.StatusBarItem, said: StatusItem | undefined): void {
  if (!said) {
    item.hide();
    return;
  }
  item.text = said.text;
  item.tooltip = said.tooltip;
  item.backgroundColor = said.attention
    ? new vscode.ThemeColor("statusBarItem.warningBackground")
    : undefined;
  item.show();
}
