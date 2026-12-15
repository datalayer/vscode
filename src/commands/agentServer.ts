/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Server from the editor: the open-source Agent Server put in front of
 * the website and the API of the open folder, configured by
 * `agent-server.yaml`.
 *
 * - *Datalayer: Check agent-server.yaml* runs `agent server site check`,
 *   which says what the configuration yields; a configuration it refuses is
 *   said on the line of the key it names. The file is checked again each
 *   time it is saved.
 * - *Datalayer: Start the Agent Server* runs `agent server proxy` in a
 *   terminal, with its console on this machine
 *   (`datalayer.agentServer.consolePort`).
 * - The Agent Server view reads that console: the site and what it serves,
 *   the calls waiting for a person, the actions with the decision the policy
 *   gives each, and the last decisions. A waiting call is granted or refused
 *   from its row; the view's badge counts the calls waiting, read again every
 *   few seconds while the view is open and a console answers.
 *
 * The console is asked on 127.0.0.1 only, without a token: a console bound
 * elsewhere is opened in the browser.
 *
 * @module commands/agentServer
 */

import * as path from "path";
import * as vscode from "vscode";

import {
  answerApproval,
  checkArguments,
  type ConsoleAsk,
  consoleUrlOf,
  pendingCount,
  proxyArguments,
  readConsole,
  refusalOf,
  SERVER_CONFIG_FILE,
  SERVER_MISSING_SENTENCE,
  type ServerRead,
} from "../products/agentServer";
import { type ProductNode, unknownCommand } from "../products/productNode";
import type { ProductTreeProvider } from "../providers/productTreeProvider";
import { getValidatedSettingsGroup } from "../services/config/settingsValidator";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import { agentPath, runAgent } from "../services/products/agentCommand";

/** How long the console may take to answer. */
const CONSOLE_TIMEOUT_MS = 3_000;
/** How often the view reads the console again while it is open and one answers. */
const READ_EVERY_MS = 5_000;
/** How many times the console is asked after a start, a second and a half apart. */
const START_TRIES = 10;

/**
 * Where the console is, from the setting.
 *
 * @returns `http://127.0.0.1:<datalayer.agentServer.consolePort>`.
 */
function consoleUrl(): string {
  return consoleUrlOf(getValidatedSettingsGroup("agentServer").consolePort);
}

/**
 * Asks the console on this machine.
 *
 * @param base - The console's address.
 *
 * @returns The function that asks one route.
 */
function askOf(base: string): ConsoleAsk {
  return async (route, method) => {
    const response = await fetch(`${base}${route}`, {
      method,
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(CONSOLE_TIMEOUT_MS),
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // The status says it.
    }
    return { status: response.status, body };
  };
}

/**
 * What the Agent Server view shows: the console of this machine, read now.
 *
 * @returns The console's page, or the sentence why there is none.
 */
export function readAgentServer(): Promise<ServerRead> {
  const base = consoleUrl();
  return readConsole(base, askOf(base));
}

/**
 * Binds the view to its tree: the calls waiting as the view's badge, and the
 * console read again every few seconds while the view is open and one answers.
 *
 * @param view - The view whose badge counts the calls waiting.
 * @param provider - Its tree.
 *
 * @returns What stops the reading.
 */
export function attachAgentServerView(
  view: vscode.TreeView<ProductNode>,
  provider: ProductTreeProvider<ServerRead>,
): vscode.Disposable {
  let answering = false;
  const read = provider.onDidRead((found) => {
    answering = "page" in found;
    const waiting = pendingCount(found);
    view.badge = waiting
      ? {
          value: waiting,
          tooltip: `${waiting} call${waiting === 1 ? "" : "s"} waiting for you`,
        }
      : undefined;
  });
  const timer = setInterval(() => {
    if (view.visible && answering) {
      provider.refresh();
    }
  }, READ_EVERY_MS);
  return new vscode.Disposable(() => {
    clearInterval(timer);
    read.dispose();
  });
}

/** What the commands need. */
export interface AgentServerServices {
  /** Where `agent` is. */
  localRuntimes: LocalRuntimeService;
  /** The Agent Server view's tree. */
  provider: ProductTreeProvider<ServerRead>;
}

/**
 * The configuration a command acts on: the file given, the one open in the
 * editor, else the workspace's (picked when it holds several).
 *
 * @param resource - The file the command was run on, when it was.
 *
 * @returns The file, or undefined when the workspace has none or none was picked.
 */
async function configOf(
  resource?: vscode.Uri,
): Promise<vscode.Uri | undefined> {
  const named = (uri: vscode.Uri | undefined): boolean =>
    uri?.scheme === "file" && path.basename(uri.fsPath) === SERVER_CONFIG_FILE;
  if (resource && named(resource)) {
    return resource;
  }
  const active = vscode.window.activeTextEditor?.document.uri;
  if (active && named(active)) {
    return active;
  }
  const found = await vscode.workspace.findFiles(
    `**/${SERVER_CONFIG_FILE}`,
    "**/node_modules/**",
    20,
  );
  if (found.length === 0) {
    void vscode.window.showErrorMessage(
      `No ${SERVER_CONFIG_FILE} in this workspace: write one (your site's name, its public address, the site the proxy forwards to and a policy), then try again.`,
    );
    return undefined;
  }
  if (found.length === 1) {
    return found[0];
  }
  const picked = await vscode.window.showQuickPick(
    found.map((uri) => ({ label: vscode.workspace.asRelativePath(uri), uri })),
    { placeHolder: `Which ${SERVER_CONFIG_FILE}?` },
  );
  return picked?.uri;
}

/**
 * Registers Agent Server's commands and the check of `agent-server.yaml` on save.
 *
 * @param context - The extension context.
 * @param services - Where `agent` is, and the view's tree.
 */
export function registerAgentServerCommands(
  context: vscode.ExtensionContext,
  services: AgentServerServices,
): void {
  const { localRuntimes, provider } = services;
  const output = vscode.window.createOutputChannel("Datalayer: Agent Server");
  const diagnostics = vscode.languages.createDiagnosticCollection(
    "datalayer-agent-server",
  );

  /**
   * Checks a configuration, its refusal said on the file.
   *
   * @param config - The `agent-server.yaml`.
   * @param quiet - Whether only the file is told (a save), not the person.
   *
   * @throws Error when `agent` or the Agent Server is not installed.
   */
  const check = async (config: vscode.Uri, quiet: boolean): Promise<void> => {
    const document = await vscode.workspace.openTextDocument(config);
    const result = await runAgent(
      localRuntimes,
      checkArguments(config.fsPath),
      { cwd: path.dirname(config.fsPath) },
    );
    const lines = [...result.stdout, ...result.stderr];
    if (unknownCommand(lines, "server")) {
      throw new Error(SERVER_MISSING_SENTENCE);
    }
    output.appendLine(`$ agent ${checkArguments(config.fsPath).join(" ")}`);
    lines.forEach((line) => output.appendLine(line));
    if (result.code === 0) {
      diagnostics.delete(config);
      if (!quiet) {
        output.show(true);
      }
      return;
    }
    const refusal = refusalOf(
      result.stderr.length ? result.stderr : result.stdout,
      config.fsPath,
      document.getText(),
    );
    const message =
      refusal?.message ??
      `The configuration was refused (exit ${result.code}).`;
    const line = document.lineAt(
      Math.min(refusal?.line ?? 0, Math.max(document.lineCount - 1, 0)),
    );
    const diagnostic = new vscode.Diagnostic(
      line.range,
      message,
      vscode.DiagnosticSeverity.Error,
    );
    diagnostic.source = "Agent Server";
    diagnostics.set(config, [diagnostic]);
    if (!quiet) {
      void vscode.window.showErrorMessage(
        `${vscode.workspace.asRelativePath(config)} is refused: ${message}`,
      );
    }
  };

  const guarded =
    <A extends unknown[]>(action: (...args: A) => Promise<void>) =>
    async (...args: A): Promise<void> => {
      try {
        await action(...args);
      } catch (error) {
        const sentence = error instanceof Error ? error.message : String(error);
        output.appendLine(sentence);
        void vscode.window.showErrorMessage(sentence);
      }
    };

  const start = async (resource?: vscode.Uri): Promise<void> => {
    const config = await configOf(resource);
    if (!config) {
      return;
    }
    const settings = getValidatedSettingsGroup("agentServer");
    const terminal = vscode.window.createTerminal({
      name: "Agent Server",
      cwd: path.dirname(config.fsPath),
      shellPath: await agentPath(localRuntimes),
      shellArgs: proxyArguments(
        config.fsPath,
        settings.port,
        settings.consolePort,
      ),
      iconPath: new vscode.ThemeIcon("server"),
    });
    context.subscriptions.push(terminal);
    terminal.show(true);
    await vscode.commands.executeCommand("datalayerAgentServer.focus");
    // The proxy takes a moment to listen: its console is asked until it answers.
    for (let tried = 0; tried < START_TRIES; tried += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1_500));
      if (terminal.exitStatus !== undefined) {
        break;
      }
      if ("page" in (await readAgentServer())) {
        break;
      }
    }
    provider.refresh();
  };

  const decide =
    (verb: "grant" | "refuse") =>
    async (node?: ProductNode): Promise<void> => {
      const id = node?.target?.id;
      if (!id) {
        void vscode.window.showInformationMessage(
          "Pick a waiting call in the Agent Server view to grant or refuse it.",
        );
        return;
      }
      try {
        await answerApproval(askOf(consoleUrl()), id, verb);
      } finally {
        provider.refresh();
      }
    };

  context.subscriptions.push(
    output,
    diagnostics,
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (
        document.uri.scheme === "file" &&
        path.basename(document.uri.fsPath) === SERVER_CONFIG_FILE
      ) {
        // A save tells the file alone: a missing `agent` is said by the command.
        check(document.uri, true).catch((error: unknown) => {
          output.appendLine(
            error instanceof Error ? error.message : String(error),
          );
        });
      }
    }),
    vscode.commands.registerCommand(
      "datalayer.agentServer.check",
      guarded(async (resource?: vscode.Uri) => {
        const config = await configOf(resource);
        if (config) {
          await check(config, false);
        }
      }),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentServer.start",
      guarded(start),
    ),
    vscode.commands.registerCommand("datalayer.agentServer.refresh", () =>
      provider.refresh(),
    ),
    vscode.commands.registerCommand("datalayer.agentServer.openConsole", () =>
      vscode.env.openExternal(vscode.Uri.parse(consoleUrl())),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentServer.approvals.grant",
      guarded(decide("grant")),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentServer.approvals.refuse",
      guarded(decide("refuse")),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentServer.copyAddress",
      guarded(async (node?: ProductNode) => {
        const url = node?.target?.url;
        if (url) {
          await vscode.env.clipboard.writeText(url);
        }
      }),
    ),
  );
}
