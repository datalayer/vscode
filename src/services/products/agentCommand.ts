/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Running `agent ready …` and `agent server …` from the extension host:
 * `agent` is the one the local runtime found (`datalayer.local.agentPath`,
 * else `PATH`, then `uv tool`'s and `pipx`'s bins), run as the person's
 * terminal would run it, its lines read as they come.
 *
 * @module services/products/agentCommand
 */

import * as vscode from "vscode";

import { spawnLoop } from "../apps/loopProcess";
import type { LocalRuntimeService } from "../localRuntime/localRuntimeService";

/** What a command printed, and how it ended. */
export interface AgentCommandResult {
  /** The exit code; null when the command was stopped. */
  code: number | null;
  /** Every line of stdout. */
  stdout: string[];
  /** Every line of stderr. */
  stderr: string[];
}

/**
 * Where `agent` is.
 *
 * @param localRuntimes - The local runtimes, which find `agent`.
 *
 * @returns Its path.
 *
 * @throws Error with the sentence naming the install line when `agent` is missing or too old.
 */
export async function agentPath(
  localRuntimes: LocalRuntimeService,
): Promise<string> {
  const detected = await localRuntimes.detect();
  if (!detected.ok) {
    throw new Error(detected.sentence);
  }
  return detected.path;
}

/**
 * The extension host's environment, as a terminal opened from the editor
 * has it, without colors in what the command prints.
 *
 * @returns The environment a command runs in.
 */
export function commandEnvironment(): Record<string, string> {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      environment[name] = value;
    }
  }
  environment.NO_COLOR = "1";
  return environment;
}

/**
 * Runs `agent` with arguments until it ends.
 *
 * @param localRuntimes - The local runtimes, which find `agent`.
 * @param args - The arguments after `agent`.
 * @param options - Where it runs, who is told its lines, what stops it.
 * @param options.cwd - The working directory.
 * @param options.onLine - Told each line as it comes.
 * @param options.token - Stops the command when cancelled.
 *
 * @returns What it printed and its exit code.
 *
 * @throws Error when `agent` is missing or too old.
 */
export async function runAgent(
  localRuntimes: LocalRuntimeService,
  args: readonly string[],
  options: {
    cwd: string;
    onLine?: (line: string) => void;
    token?: vscode.CancellationToken;
  },
): Promise<AgentCommandResult> {
  const path = await agentPath(localRuntimes);
  const stdout: string[] = [];
  const stderr: string[] = [];
  const running = spawnLoop(path, args, {
    cwd: options.cwd,
    env: commandEnvironment(),
    onLine: (line, stream) => {
      (stream === "stdout" ? stdout : stderr).push(line);
      options.onLine?.(line);
    },
  });
  const cancelled = options.token?.onCancellationRequested(() =>
    running.stop(),
  );
  try {
    return { code: await running.exited, stdout, stderr };
  } finally {
    cancelled?.dispose();
  }
}

/**
 * The workspace folder a command works in: the only one, or the one picked.
 *
 * @param none - The sentence when no folder is open.
 * @param placeHolder - What the pick asks when several are open.
 *
 * @returns The folder, or undefined when there is none or the person cancelled.
 */
export async function workFolder(
  none: string,
  placeHolder: string,
): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) {
    void vscode.window.showErrorMessage(none);
    return undefined;
  }
  if (folders.length === 1) {
    return folders[0];
  }
  return vscode.window.showWorkspaceFolderPick({ placeHolder });
}

/**
 * The last line a command printed that says something.
 *
 * @param result - What the command printed.
 *
 * @returns The last line of stderr, else of stdout, else nothing.
 */
export function lastLine(result: AgentCommandResult): string {
  const said = (lines: string[]): string =>
    [...lines]
      .reverse()
      .find((line) => line.trim())
      ?.trim() ?? "";
  return said(result.stderr) || said(result.stdout);
}
