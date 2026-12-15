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
 * - *Datalayer Agent Server: Check agent-server.yaml* runs `agent server site check`,
 *   which says what the configuration yields; a configuration it refuses is
 *   said on the line of the key it names. The file is checked again each
 *   time it is saved.
 * - *Datalayer Agent Server: Start the Agent Server* runs `agent server proxy` in a
 *   terminal, with its console on this machine
 *   (`datalayer.agentServer.consolePort`).
 * - The Agent Server view reads that console: the site and what it serves,
 *   the calls waiting for a person, the actions with the decision the policy
 *   gives each, and the last decisions. A waiting call is granted or refused
 *   from its row, from its notification or from the command palette; the
 *   view's badge and the status bar count the calls waiting.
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
  type ArrivedApproval,
  arrivedApprovals,
  callSaid,
  checkArguments,
  type ConsoleAsk,
  consoleUrlOf,
  proxyArguments,
  readConsole,
  refusalOf,
  SERVER_CONFIG_FILE,
  SERVER_MISSING_SENTENCE,
  type ServerRead,
} from "../products/agentServer";
import {
  arrivedHolds,
  holdSaid,
  type HostedServer,
  hostedWaiting,
  waitingCount,
} from "../products/agentServerHosted";
import {
  type Hosted,
  type ProductNode,
  SIGNED_OUT,
  unknownCommand,
} from "../products/productNode";
import type { ProductTreeProvider } from "../providers/productTreeProvider";
import { getValidatedSettingsGroup } from "../services/config/settingsValidator";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import { agentPath, runAgent } from "../services/products/agentCommand";
import type { Reading } from "../services/products/reading";

/** How long the console may take to answer. */
const CONSOLE_TIMEOUT_MS = 3_000;
/** How often the console is read while one answers or the view is open. */
const READ_EVERY_MS = 5_000;
/** While none answers and the workspace holds a configuration: every sixth time. */
const IDLE_EVERY_TICKS = 6;
/** Past this many calls arriving at once, one notification says how many. */
const MAX_NOTIFICATIONS = 3;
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
 * The console of this machine, read now.
 *
 * @returns The console's page, or the sentence why there is none.
 */
export function readAgentServer(): Promise<ServerRead> {
  const base = consoleUrl();
  return readConsole(base, askOf(base));
}

/**
 * Whether the workspace holds an `agent-server.yaml`.
 *
 * @returns True when one is found outside `node_modules`.
 */
export async function hasServerConfig(): Promise<boolean> {
  const found = await vscode.workspace.findFiles(
    `**/${SERVER_CONFIG_FILE}`,
    "**/node_modules/**",
    1,
  );
  return found.length > 0;
}

/** Agent Server on Datalayer, as the view and its commands use it. */
export interface HostedServerAccess {
  /** What Datalayer last answered, shared with the view. */
  reading: Reading<Hosted<HostedServer>>;
  /** Forgets what is held of the slow parts: the next read asks them again. */
  forget: () => void;
  /** Settles a held call, asked by a person. */
  answer: (holdId: string, verb: "grant" | "refuse") => Promise<void>;
}

/**
 * Follows the Agent Server of this machine, and Agent Server on Datalayer
 * for the person signed in, for as long as the extension runs: the calls waiting as the view's badge, each call that starts to wait
 * said in a notification with **Grant**, **Refuse** and **Open** (unless
 * `datalayer.agentServer.notifyApprovals` is off), and two context keys the
 * menus and the view's welcome read (`datalayer.agentServer.running`,
 * `datalayer.agentServer.configured`).
 *
 * The console is read every five seconds while one answers or the view is
 * open, and every thirty while none does and the workspace holds an
 * `agent-server.yaml`; otherwise it is not asked. Datalayer is asked every
 * thirty seconds while someone is signed in, never more often than the
 * console.
 *
 * @param view - The view whose badge counts the calls waiting.
 * @param provider - The Agent Server's own rows in it, drawn again when a read differs.
 * @param reading - The console's shared reading.
 * @param hosted - Agent Server on Datalayer.
 *
 * @returns What stops the following.
 */
export function watchAgentServer(
  view: vscode.TreeView<unknown>,
  provider: ProductTreeProvider,
  reading: Reading<ServerRead>,
  hosted: HostedServerAccess,
): vscode.Disposable {
  let known: ReadonlySet<string> = new Set();
  let knownHeld: ReadonlySet<string> = new Set();
  let first = true;
  let firstHeld = true;
  let configured = false;
  let ticks = 0;
  const setContext = (key: string, value: boolean): void => {
    void vscode.commands.executeCommand("setContext", key, value);
  };
  const lookForConfig = (): void => {
    void hasServerConfig().then((found) => {
      configured = found;
      setContext("datalayer.agentServer.configured", found);
    });
  };
  const readQuietly = (): void => {
    // A console that does not answer is a read like another: nothing to say.
    reading.read().catch(() => undefined);
  };
  const readHostedQuietly = (): void => {
    hosted.reading.read().catch(() => undefined);
  };
  const badge = (): void => {
    const waiting = waitingCount({
      local: reading.last ?? { problem: "", consoleUrl: "", stopped: true },
      hosted: hosted.reading.last ?? SIGNED_OUT,
    });
    view.badge = waiting
      ? {
          value: waiting,
          tooltip: `${waiting} call${waiting === 1 ? "" : "s"} waiting for you`,
        }
      : undefined;
  };

  /**
   * Says one call that started to wait, and takes the answer given on it.
   *
   * @param approval - The call, with its sentence.
   * @param held - Whether the call is held on Datalayer, not by the console.
   */
  const say = async (
    approval: ArrivedApproval,
    held: boolean,
  ): Promise<void> => {
    const answer = await vscode.window.showWarningMessage(
      approval.sentence,
      "Grant",
      "Refuse",
      "Open",
    );
    if (answer === "Open") {
      await vscode.commands.executeCommand("datalayerAgentServer.focus");
      return;
    }
    if (answer === "Grant" || answer === "Refuse") {
      const verb = answer === "Grant" ? "grant" : "refuse";
      try {
        await (held
          ? hosted.answer(approval.id, verb)
          : answerApproval(askOf(consoleUrl()), approval.id, verb));
      } catch (error) {
        void vscode.window.showErrorMessage(
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        (held ? readHostedQuietly : readQuietly)();
      }
    }
  };

  /**
   * Says the calls that arrived: each one, or how many past three at once.
   *
   * @param arrived - The calls that started to wait since the last read.
   * @param held - Whether they are held on Datalayer, not by the console.
   */
  const notify = (arrived: readonly ArrivedApproval[], held: boolean): void => {
    if (
      arrived.length === 0 ||
      !getValidatedSettingsGroup("agentServer").notifyApprovals
    ) {
      return;
    }
    if (arrived.length > MAX_NOTIFICATIONS) {
      void vscode.window
        .showWarningMessage(
          held
            ? `${arrived.length} calls wait for you on Datalayer.`
            : `${arrived.length} calls wait for you at the Agent Server.`,
          "Open",
        )
        .then((answer) => {
          if (answer === "Open") {
            void vscode.commands.executeCommand("datalayerAgentServer.focus");
          }
        });
      return;
    }
    for (const approval of arrived) {
      void say(approval, held);
    }
  };

  const read = reading.onDidRead((found) => {
    badge();
    setContext("datalayer.agentServer.running", "page" in found);
    const { arrived, seen } = arrivedApprovals(known, found);
    known = seen;
    // The calls already waiting when the editor opens are on the badge and
    // the status bar: only one that arrives since is a notification.
    if (!first) {
      notify(arrived, false);
    }
    if ("page" in found) {
      first = false;
    }
  });
  const readHeld = hosted.reading.onDidRead((found) => {
    badge();
    const { arrived, seen } = arrivedHolds(knownHeld, found);
    knownHeld = seen;
    if (!firstHeld) {
      notify(arrived, true);
    }
    // A sign-out starts over: the calls waiting at the next sign-in are not news.
    firstHeld = found.state !== "read";
  });
  const changed = reading.onDidChange(() => provider.refresh());
  const changedHeld = hosted.reading.onDidChange(() => provider.refresh());
  const timer = setInterval(() => {
    ticks += 1;
    const answering = reading.last !== undefined && "page" in reading.last;
    if (
      answering ||
      view.visible ||
      (configured && ticks % IDLE_EVERY_TICKS === 0)
    ) {
      readQuietly();
    }
    // Datalayer: every sixth time, and only while someone is signed in
    // (signed out, the read asks nothing).
    if (ticks % IDLE_EVERY_TICKS === 0) {
      readHostedQuietly();
    }
  }, READ_EVERY_MS);
  const watcher = vscode.workspace.createFileSystemWatcher(
    `**/${SERVER_CONFIG_FILE}`,
  );
  watcher.onDidCreate(lookForConfig);
  watcher.onDidDelete(lookForConfig);
  setContext("datalayer.agentServer.running", false);
  lookForConfig();
  readQuietly();
  readHostedQuietly();
  return new vscode.Disposable(() => {
    clearInterval(timer);
    read.dispose();
    readHeld.dispose();
    changed.dispose();
    changedHeld.dispose();
    watcher.dispose();
  });
}

/** What the commands need. */
export interface AgentServerServices {
  /** Where `agent` is. */
  localRuntimes: LocalRuntimeService;
  /** The console's shared reading. */
  reading: Reading<ServerRead>;
  /** Agent Server on Datalayer. */
  hosted: HostedServerAccess;
  /** Reads the running agents and the sessions again: the view's other rows. */
  refreshRunning: () => void;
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
 * @param services - Where `agent` is, the console's reading and Agent Server on Datalayer.
 */
export function registerAgentServerCommands(
  context: vscode.ExtensionContext,
  services: AgentServerServices,
): void {
  const { localRuntimes, reading, hosted } = services;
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
    await reading.read();
  };

  /**
   * The waiting call a command decides: the row's, else the one picked
   * among those of this machine and of Datalayer.
   *
   * @param node - The row the command was run on, when it was.
   *
   * @returns The call and where it is held, or undefined when none waits or none was picked.
   */
  const waitingOf = async (
    node?: ProductNode,
  ): Promise<{ id: string; held: boolean } | undefined> => {
    if (node?.target?.holdId) {
      return { id: node.target.holdId, held: true };
    }
    if (node?.target?.id) {
      return { id: node.target.id, held: false };
    }
    const [read, held] = await Promise.all([
      reading.read(),
      hosted.reading.read(),
    ]);
    const waiting = [
      ...("page" in read ? read.page.pending : []).map((approval) => ({
        label: callSaid(approval.request),
        description: [approval.request.actionClass, approval.request.subject]
          .filter(Boolean)
          .join(" · "),
        detail: approval.reason,
        id: approval.id,
        held: false,
      })),
      ...hostedWaiting(held).map((hold) => ({
        label: holdSaid(hold),
        description: ["On Datalayer", hold.agentName ?? ""]
          .filter(Boolean)
          .join(" · "),
        detail: hold.reason ?? "",
        id: hold.id,
        held: true,
      })),
    ];
    if (waiting.length === 0) {
      void vscode.window.showInformationMessage(
        "page" in read || held.state === "read"
          ? "No call waits for you."
          : read.problem,
      );
      return undefined;
    }
    return vscode.window.showQuickPick(waiting, {
      placeHolder: "Which waiting call?",
    });
  };

  const decide =
    (verb: "grant" | "refuse") =>
    async (node?: ProductNode): Promise<void> => {
      const call = await waitingOf(node);
      if (!call) {
        return;
      }
      try {
        await (call.held
          ? hosted.answer(call.id, verb)
          : answerApproval(askOf(consoleUrl()), call.id, verb));
      } finally {
        await (call.held ? hosted.reading.read() : reading.read());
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
    vscode.commands.registerCommand("datalayer.agentServer.refresh", () => {
      services.refreshRunning();
      hosted.forget();
      return Promise.all([reading.read(), hosted.reading.read()]);
    }),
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
