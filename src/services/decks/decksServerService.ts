/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The decks server of a workspace folder, a process the extension manages
 * as it manages the local runtime: one `decks server` per folder, started
 * when a deck is opened or created (never at activation), on a free
 * loopback port the extension picks, ready once `GET /config` answers and
 * names its MCP server, its output in the *Datalayer: Decks* channel,
 * stopped on deactivation, when the folder closes and on *Datalayer: Stop
 * the Decks Server* — one still starting too. `decks` is always run without
 * a shell (`decksInvocation`), with the trimmed environment: a deck's title
 * is an argument, never a command line.
 *
 * The server carries the deck's agent's MCP server at `/mcp` of its own
 * origin (file tools on the folder), which answers that origin's page only:
 * the deck view loads the page from the server's origin
 * (`ui/decks/decksPanel`).
 *
 * The pure part — where `decks` is looked for, the version floor, the
 * arguments, the environment, `/config` read — is agent-runtimes'
 * `portable/decksServer.ts`, shared with Datalayer Desktop; the processes
 * are run and stopped with the local runtime's own helpers.
 *
 * @module services/decks/decksServerService
 */

import {
  candidateDecksPaths,
  deckIdOf,
  deckIdsOf,
  DECKS_START_TIMEOUT_MS,
  DECKS_VERSION_ARGUMENTS,
  DECKS_WORDS,
  type DecksConfig,
  decksConfigOf,
  type DecksDetection,
  decksDetection,
  decksEnvironment,
  decksInvocation,
  decksNewArguments,
  decksOriginOf,
  type DecksRefusalReason,
  decksServerArguments,
  VSCODE_DECKS_HOST,
} from "@datalayer/agent-runtimes/lib/portable/decksServer";
import { type ChildProcess, execFile, spawn } from "child_process";
import * as net from "net";
import * as os from "os";
import * as readline from "readline";
import * as vscode from "vscode";

import { getValidatedSettingsGroup } from "../config/settingsValidator";
import {
  exists,
  firstLine,
  terminate,
} from "../localRuntime/localRuntimeService";

/** How long `decks about` and `decks new` have to answer. */
const DECKS_COMMAND_TIMEOUT_MS = 30_000;

/**
 * Runs `decks` to completion, stdout and stderr together: no shell
 * (`decksInvocation`), the trimmed environment.
 *
 * @param path - Where `decks` is.
 * @param args - Its arguments.
 *
 * @returns Whether it exited 0, and what it wrote.
 */
export function runDecks(
  path: string,
  args: readonly string[],
): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    let invocation: ReturnType<typeof decksInvocation>;
    try {
      invocation = decksInvocation(process.platform, path, args);
    } catch (error) {
      resolve({
        ok: false,
        output: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    execFile(
      invocation.command,
      invocation.args,
      {
        encoding: "utf8",
        timeout: DECKS_COMMAND_TIMEOUT_MS,
        env: decksEnvironment(process.env),
        shell: invocation.shell,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const output = `${stdout}${stderr ? `\n${stderr}` : ""}`;
        resolve({
          ok: !error,
          output: error && !output.trim() ? error.message : output,
        });
      },
    );
  });
}

/** A decks server running for one folder. */
export interface DecksServer {
  folder: vscode.WorkspaceFolder;
  /** `http://127.0.0.1:<port>`: the page's origin, the one its MCP server answers. */
  origin: string;
  port: number;
  pid: number;
  /** datalayer_decks' version, as `decks about` said it. */
  version: string;
  config: DecksConfig;
}

/** The decks server is not started: the sentence says why and what to do. */
export class DecksServerRefused extends Error {
  /**
   * @param reason - Why.
   * @param sentence - The sentence shown.
   */
  constructor(
    public readonly reason: DecksRefusalReason | "failed",
    sentence: string,
  ) {
    super(sentence);
    this.name = "DecksServerRefused";
  }
}

interface Running {
  server: DecksServer;
  child: ChildProcess;
}

/**
 * A free port on loopback: listened on, then let go for the server.
 *
 * @returns A port number nothing listens on.
 */
export function freeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(() =>
        port ? resolve(port) : reject(new Error("No free port on 127.0.0.1.")),
      );
    });
  });
}

/** Starts, lists and stops the decks servers, one per workspace folder. */
export class DecksServerService implements vscode.Disposable {
  private readonly running = new Map<string, Running>();
  private readonly starting = new Map<string, Promise<DecksServer>>();
  /** Every process spawned and not exited, by folder: one still starting is stopped as one running is. */
  private readonly children = new Map<string, ChildProcess>();
  /** The folders stopped while their server was still to be spawned: the start ends there. */
  private readonly cancelled = new Set<string>();
  private disposed = false;
  private readonly changed = new vscode.EventEmitter<void>();
  private readonly subscriptions: vscode.Disposable[] = [];
  private channel: vscode.OutputChannel | undefined;

  /** Fires when a decks server starts or stops. */
  readonly onDidChange: vscode.Event<void> = this.changed.event;

  constructor() {
    this.subscriptions.push(
      vscode.workspace.onDidChangeWorkspaceFolders((event) => {
        for (const folder of event.removed) {
          void this.stop(folder);
        }
      }),
    );
  }

  /** Stops every server, one still starting too: the extension is deactivated. */
  dispose(): void {
    for (const subscription of this.subscriptions) {
      subscription.dispose();
    }
    // Said before anything is waited for: a start still detecting or
    // looking for a port spawns nothing after this. Every process is
    // signalled before this returns; the wait is for their exits.
    this.disposed = true;
    void this.stop().finally(() => {
      this.channel?.dispose();
      this.channel = undefined;
      this.changed.dispose();
    });
  }

  /**
   * The decks servers running now.
   *
   * @returns One per folder started.
   */
  list(): DecksServer[] {
    return [...this.running.values()].map((entry) => entry.server);
  }

  /**
   * Finds `decks` and judges it: the configured path, `PATH`, uv tool's and pipx's bins.
   *
   * @returns The detection, with the refusal's sentence when it is refused.
   */
  async detect(): Promise<DecksDetection> {
    const candidates = candidateDecksPaths({
      platform: process.platform,
      home: os.homedir(),
      pathVariable: process.env.PATH,
      configured: getValidatedSettingsGroup("decks").path,
    });
    let found: string | null = null;
    for (const candidate of candidates) {
      if (await exists(candidate)) {
        found = candidate;
        break;
      }
    }
    if (!found) {
      return decksDetection(null, VSCODE_DECKS_HOST);
    }
    const answer = await runDecks(found, DECKS_VERSION_ARGUMENTS);
    return decksDetection(
      {
        path: found,
        versionOutput: answer.ok ? answer.output : null,
        failure: answer.ok ? undefined : answer.output,
      },
      VSCODE_DECKS_HOST,
    );
  }

  /**
   * The decks server of a folder, started when it is not running.
   *
   * @param folder - The workspace folder: its files are the agent's.
   *
   * @returns The folder's server, started when none ran.
   *
   * @throws DecksServerRefused when `decks` is absent, too old, unanswered, or the start fails.
   */
  async ensureRunning(folder: vscode.WorkspaceFolder): Promise<DecksServer> {
    const key = folder.uri.fsPath;
    const already = this.running.get(key);
    if (already) {
      return already.server;
    }
    const pending = this.starting.get(key);
    if (pending) {
      return pending;
    }
    this.cancelled.delete(key);
    const start = this.start(folder).finally(() => {
      this.starting.delete(key);
      this.cancelled.delete(key);
    });
    this.starting.set(key, start);
    return start;
  }

  /**
   * Stops a folder's server, or every server when no folder is named.
   *
   * @param folder - The workspace folder, or nothing for all.
   */
  async stop(folder?: vscode.WorkspaceFolder): Promise<void> {
    const keys = folder
      ? [folder.uri.fsPath]
      : [...new Set([...this.children.keys(), ...this.starting.keys()])];
    const stopping: Promise<void>[] = [];
    let listed = false;
    for (const key of keys) {
      const child = this.children.get(key);
      if (!child) {
        if (this.starting.has(key)) {
          // Not spawned yet (detecting, looking for a port): its start is
          // told to end before it spawns.
          this.cancelled.add(key);
        }
        continue;
      }
      this.children.delete(key);
      const name = this.running.get(key)?.server.folder.name ?? key;
      listed = this.running.delete(key) || listed;
      this.log(
        `Stopping the decks server of ${name} (pid ${child.pid ?? "none"}).`,
      );
      // Signalled now, each of them, before any is waited for.
      stopping.push(
        terminate(child).then(() => this.log(DECKS_WORDS.stopped(name))),
      );
    }
    await Promise.all(stopping);
    if (listed && !this.disposed) {
      this.changed.fire();
    }
  }

  /**
   * Creates the starter deck New deck creates in the interface, under an id
   * made from its title and free in the server's store.
   *
   * @param server - The folder's running server.
   * @param title - What the person named the deck.
   *
   * @returns The new deck's id.
   *
   * @throws Error with the server's or the command's words when it is refused.
   */
  async createDeck(server: DecksServer, title: string): Promise<string> {
    const response = await fetch(`${server.origin}/decks`, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      throw new Error(
        `The decks server answered ${response.status} for /decks: its output is in ${VSCODE_DECKS_HOST.logPlace}.`,
      );
    }
    const id = deckIdOf(title, deckIdsOf(await response.json()));
    const detection = await this.detect();
    if (!detection.ok) {
      throw new DecksServerRefused(detection.reason, detection.sentence);
    }
    const answer = await runDecks(detection.path, decksNewArguments(id, title));
    this.log(
      `[${server.folder.name}] decks new ${id}: ${firstLine(answer.output)}`,
    );
    if (!answer.ok) {
      throw new Error(
        `\`decks new ${id}\` refused: ${firstLine(answer.output)}`,
      );
    }
    return id;
  }

  /**
   * Starts `decks server` for a folder on a free port and waits until it answers.
   *
   * @param folder - The workspace folder it serves.
   *
   * @returns The running server.
   */
  private async start(folder: vscode.WorkspaceFolder): Promise<DecksServer> {
    const detection = await this.detect();
    if (!detection.ok) {
      throw new DecksServerRefused(detection.reason, detection.sentence);
    }
    const port = await freeLoopbackPort();
    const origin = decksOriginOf(port);
    const args = decksServerArguments(port);
    this.log(DECKS_WORDS.starting(folder.uri.fsPath));
    this.log(
      `\`decks ${args.join(" ")}\` (${detection.path}, datalayer_decks ${detection.version}).`,
    );
    const key = folder.uri.fsPath;
    if (this.disposed || this.cancelled.has(key)) {
      // Stopped while it was detected or its port found: nothing is spawned.
      throw new DecksServerRefused("failed", DECKS_WORDS.stopped(folder.name));
    }
    const invocation = decksInvocation(process.platform, detection.path, args);
    const child = spawn(invocation.command, invocation.args, {
      cwd: key,
      env: decksEnvironment(process.env),
      stdio: ["ignore", "pipe", "pipe"],
      shell: invocation.shell,
      windowsHide: true,
    });
    // Tracked from its spawn: stopped with the folder or the window while it starts.
    this.children.set(key, child);
    const forget = (): void => {
      if (this.children.get(key) === child) {
        this.children.delete(key);
      }
    };
    child.once("exit", forget);
    child.once("error", forget);
    const lastLines: string[] = [];
    for (const stream of [child.stdout, child.stderr]) {
      if (stream) {
        readline.createInterface({ input: stream }).on("line", (line) => {
          this.log(`[${folder.name}] ${line}`);
          lastLines.push(line);
          if (lastLines.length > 5) {
            lastLines.shift();
          }
        });
      }
    }
    let config: DecksConfig;
    try {
      config = await this.awaitConfig(origin, child, folder, lastLines);
    } catch (error) {
      forget();
      // One that never spawned has no exit to wait for.
      if (child.pid !== undefined) {
        await terminate(child);
      }
      throw error;
    }
    if (this.children.get(key) !== child) {
      // Stopped as it answered: the folder closed, or the window.
      await terminate(child);
      throw new DecksServerRefused("failed", DECKS_WORDS.stopped(folder.name));
    }
    const server: DecksServer = {
      folder,
      origin,
      port,
      pid: child.pid ?? 0,
      version: detection.version,
      config,
    };
    this.running.set(key, { server, child });
    child.on("exit", (code, signal) => {
      const entry = this.running.get(key);
      if (entry && entry.child === child) {
        this.running.delete(key);
        this.log(
          `The decks server of ${folder.name} exited (${signal ?? code}).`,
        );
        this.changed.fire();
      }
    });
    this.log(DECKS_WORDS.ready(folder.name, origin, config.mcpServer));
    this.changed.fire();
    return server;
  }

  /**
   * Waits until the server answers `/config` naming its MCP server, or refuses in a sentence.
   *
   * @param origin - Scheme, host and port the server answers on.
   * @param child - The process, watched for an early exit.
   * @param folder - The folder it serves, named in the refusal.
   * @param lastLines - Its last lines, said when it exits.
   *
   * @returns What `/config` says.
   */
  private async awaitConfig(
    origin: string,
    child: ChildProcess,
    folder: vscode.WorkspaceFolder,
    lastLines: string[],
  ): Promise<DecksConfig> {
    const until = Date.now() + DECKS_START_TIMEOUT_MS;
    let spawnError = "";
    child.once("error", (error) => {
      spawnError = error.message;
    });
    while (Date.now() < until) {
      if (spawnError) {
        throw new DecksServerRefused(
          "failed",
          `The decks server of ${folder.name} could not start: ${spawnError}`,
        );
      }
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new DecksServerRefused(
          "failed",
          DECKS_WORDS.exited(
            folder.name,
            String(child.signalCode ?? child.exitCode),
            lastLines.join(" | "),
          ),
        );
      }
      let body: unknown;
      try {
        const response = await fetch(`${origin}/config`);
        body = response.ok ? await response.json() : undefined;
      } catch {
        // Not listening yet.
      }
      if (body !== undefined) {
        try {
          return decksConfigOf(body);
        } catch (error) {
          throw new DecksServerRefused(
            "failed",
            error instanceof Error ? error.message : String(error),
          );
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new DecksServerRefused(
      "failed",
      DECKS_WORDS.timedOut(folder.name, VSCODE_DECKS_HOST),
    );
  }

  /**
   * Writes a line to the *Datalayer: Decks* channel, made on first use.
   *
   * @param line - What to write.
   */
  private log(line: string): void {
    if (this.disposed) {
      return;
    }
    if (!this.channel) {
      this.channel = vscode.window.createOutputChannel("Datalayer: Decks");
    }
    this.channel.appendLine(line);
  }

  /** Shows the channel: where a refusal points. */
  showLog(): void {
    this.log("");
    this.channel?.show(true);
  }
}
