/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * *Datalayer: Start a coding agent here* (VSCODE VS-06).
 *
 * From the command palette, the Sessions view's title or a folder's context
 * menu: the person picks a harness of the catalogue (the machine checked
 * first — binaries, the adapter, the credential, the terms — as
 * `services/localRuntime/harnessCheck.ts` says it) and an agent (the blank
 * harness agent, extending the catalogue's `coding-agent-<harness>`, or one
 * of the folder's own `agent/v1` specs); the agent is configured on the
 * local runtime of the folder
 * (`LocalRuntimeService.ensureRunning`, VS-02) and a session opened on it,
 * then handed to the Datalayer Chat (`openSessionInChat`, VS-05). The
 * folder's own `CLAUDE.md` or `AGENTS.md` is kept and said in the first
 * line; one that is the harness's own instructions file refuses the start
 * (the runtime would write over it). Every refusal is one sentence;
 * nothing is retried.
 *
 * @module commands/startHere
 */

import {
  agentSessionsClient,
  RuntimeRefusal,
} from "@datalayer/agent-runtimes/lib/portable/sessions";
import { generateSessionUid } from "@datalayer/agent-runtimes/lib/types/messages";
import { readdirSync } from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { parse as parseYaml } from "yaml";

import { appHostOfSpec } from "../chat/appChat";
import { listedAgentsOf, RUNTIME_AGENTS_PATH } from "../chat/sessions";
import {
  agentIdOf,
  appPicks,
  configureRequestOf,
  harnessPicks,
  instructionsFilesOf,
  isAgentSpec,
  keptSaid,
  NO_HARNESS_SENTENCE,
  ownInstructionsFiles,
  runtimeRefusal,
  SET_CREDENTIAL_COMMAND,
  type StartedSession,
  startedSession,
  type WorkspaceAgentSpec,
} from "../chat/startHere";
import { credentialSourceSaid } from "../services/localRuntime/harnessCheck";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import { pickWorkspaceFolder, showLocalRuntimeRefusal } from "./localRuntime";
import { checkHarnessHere, openSessionInChat } from "./sessions";

/** The command. */
export const START_HERE_COMMAND = "datalayer.sessions.startHere";

/** How long opening the session (`POST /api/v1/agents/<AGENT_ULID>/sessions`) may take. */
const SESSION_OPEN_TIMEOUT_MS = 30_000;

/**
 * Registers the command.
 *
 * @param context - The extension context.
 * @param localRuntimes - The local runtimes, one per folder (VS-02).
 */
export function registerStartHereCommands(
  context: vscode.ExtensionContext,
  localRuntimes: LocalRuntimeService,
): void {
  const output = vscode.window.createOutputChannel("Datalayer: coding agents");
  context.subscriptions.push(
    output,
    vscode.commands.registerCommand(
      START_HERE_COMMAND,
      async (resource?: vscode.Uri): Promise<StartedSession | undefined> => {
        try {
          return await startHere(localRuntimes, output, resource);
        } catch (error) {
          const sentence =
            error instanceof Error ? error.message : String(error);
          output.appendLine(sentence);
          await showLocalRuntimeRefusal(error);
          return undefined;
        }
      },
    ),
  );
}

/**
 * The folder the agent works in: the one the resource is in, the only one
 * open, or the one the person picks of a multi-root workspace.
 *
 * @param resource - The folder or file the command was run on, when it was.
 *
 * @returns The workspace folder, or undefined when the person declined.
 */
async function folderOf(
  resource?: vscode.Uri,
): Promise<vscode.WorkspaceFolder | undefined> {
  if (resource) {
    const owner = vscode.workspace.getWorkspaceFolder(resource);
    if (owner) {
      return owner;
    }
  }
  const folders = vscode.workspace.workspaceFolders ?? [];
  const only = folders[0];
  if (folders.length === 1 && only) {
    return only;
  }
  return pickWorkspaceFolder("Which folder does the coding agent work in?");
}

/**
 * The folder's own agent specs: every `.yaml`/`.yml` declaring
 * `schema: agent/v1`, outside node_modules.
 *
 * @param folder - The workspace folder searched.
 *
 * @returns The agent specs found, by path.
 */
async function workspaceAgentSpecs(
  folder: vscode.WorkspaceFolder,
): Promise<WorkspaceAgentSpec[]> {
  const files = await vscode.workspace.findFiles(
    new vscode.RelativePattern(folder, "**/*.{yaml,yml}"),
    "**/{node_modules,.git,.venv,dist,out}/**",
    50,
  );
  const found: WorkspaceAgentSpec[] = [];
  for (const file of files) {
    const content = Buffer.from(
      await vscode.workspace.fs.readFile(file),
    ).toString("utf8");
    if (!isAgentSpec(content)) {
      continue;
    }
    try {
      const spec = parseYaml(content) as unknown;
      if (spec && typeof spec === "object" && !Array.isArray(spec)) {
        found.push({
          path: path.relative(folder.uri.fsPath, file.fsPath),
          spec: spec as Record<string, unknown>,
        });
      }
    } catch {
      // Not readable as YAML: not offered.
    }
  }
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

/**
 * Starts a coding agent in the folder: the harness picked and checked, the
 * application configured, the session opened and handed to the chat.
 *
 * @param localRuntimes - The local runtimes, one started for the folder.
 * @param output - The channel the start's lines go to.
 * @param resource - The folder or file the command was run on, when it was.
 *
 * @returns The session started, or undefined when the person declined.
 */
async function startHere(
  localRuntimes: LocalRuntimeService,
  output: vscode.OutputChannel,
  resource?: vscode.Uri,
): Promise<StartedSession | undefined> {
  const folder = await folderOf(resource);
  if (!folder) {
    return undefined;
  }
  const runtime = await localRuntimes.ensureRunning(folder);
  const url = runtime.url;

  // The harness, with its terms; the machine checked first.
  const harnesses = await localRuntimes.harnesses();
  if (harnesses.length === 0) {
    throw new Error(NO_HARNESS_SENTENCE);
  }
  const catalogue = await fetch(`${url}/api/v1/harnesses`);
  const instructionsFiles = catalogue.ok
    ? instructionsFilesOf(await catalogue.json())
    : {};
  const harnessPick = await vscode.window.showQuickPick(
    harnessPicks(harnesses),
    {
      placeHolder: "Which coding agent works in this folder?",
      matchOnDescription: true,
      matchOnDetail: true,
    },
  );
  if (!harnessPick) {
    return undefined;
  }
  const facts = harnesses.find((harness) => harness.id === harnessPick.id);
  if (!facts) {
    return undefined;
  }
  const check = await checkHarnessHere(localRuntimes, facts);
  if (!check.ok) {
    const blocking = check.parts.filter((part) => part.blocking);
    const first = blocking[0];
    const actions = [
      ...(blocking.some((part) => part.setup)
        ? ["Run setup in a terminal"]
        : []),
      ...(blocking.some((part) => part.part === "credential")
        ? ["Set the credential"]
        : []),
    ];
    const chosen = await vscode.window.showErrorMessage(
      first?.sentence ?? `${facts.name} cannot start here.`,
      ...actions,
    );
    if (chosen === "Run setup in a terminal") {
      const terminal = vscode.window.createTerminal({
        name: `Datalayer: ${facts.name} setup`,
      });
      terminal.show();
      terminal.sendText(check.setupCommand, false);
    } else if (chosen === "Set the credential") {
      await vscode.commands.executeCommand(
        SET_CREDENTIAL_COMMAND,
        facts.secrets[0],
      );
    }
    return undefined;
  }
  for (const part of check.parts) {
    output.appendLine(part.sentence);
  }

  // The folder's own instructions files: kept, and said (the runtime keeps
  // them: the application's instructions go beside, VS-23).
  const own = ownInstructionsFiles(readdirSync(folder.uri.fsPath));
  const harness = {
    id: facts.id,
    name: facts.name,
    instructionsFile: instructionsFiles[facts.id] ?? "",
  };
  // The application: the blank one, or one of the folder's own.
  const appPick = await vscode.window.showQuickPick(
    appPicks(harness, folder.name, await workspaceAgentSpecs(folder)),
    {
      placeHolder: "Which application does it run as?",
      matchOnDescription: true,
    },
  );
  if (!appPick) {
    return undefined;
  }

  // Configured on the local runtime, a session opened on its agent.
  const configured = await fetch(`${url}/api/v1/agents/configure`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(configureRequestOf(appPick.spec)),
  });
  if (!configured.ok) {
    throw new Error(
      runtimeRefusal(
        "Configuring the application",
        configured.status,
        await configured.text(),
      ),
    );
  }
  const agentId = agentIdOf(await configured.json());
  const agentUid = await agentUidOn(url, agentId);
  const uid = await openSession(url, agentUid);

  const started = startedSession({
    folder: folder.uri.fsPath,
    folderName: folder.name,
    url,
    uid,
    agentId,
    agentUid,
    spec: appPick.spec,
    host: appHostOfSpec(appPick.spec),
  });
  const firstLine = keptSaid(own, harness);
  const credential = facts.secrets
    .map((name) =>
      check.credentialSource
        ? credentialSourceSaid(name, check.credentialSource)
        : "",
    )
    .filter(Boolean)
    .join(" ");
  output.appendLine(
    `${started.title}: session ${uid} on ${url} in ${folder.uri.fsPath}. ${firstLine} ${credential}`.trim(),
  );
  void vscode.window.showInformationMessage(
    `${firstLine}${credential ? ` ${credential}` : ""}`,
  );

  await vscode.commands
    .executeCommand("datalayer.sessions.refresh")
    .then(undefined, () => undefined);
  await openSessionInChat(started);
  return started;
}

/**
 * The ULID of the agent the runtime made, under which its sessions are
 * addressed (`GET /api/v1/runtime-agents`).
 *
 * @param url - The local runtime's address.
 * @param agentId - The agent, by its name on the runtime.
 *
 * @returns The agent's ULID.
 *
 * @throws Error when the runtime does not answer, or lists no such agent with a ULID.
 */
async function agentUidOn(url: string, agentId: string): Promise<string> {
  const response = await fetch(`${url}${RUNTIME_AGENTS_PATH}`);
  if (!response.ok) {
    throw new Error(
      runtimeRefusal(
        "Listing the agents",
        response.status,
        await response.text(),
      ),
    );
  }
  const agent = listedAgentsOf(await response.json()).find(
    (candidate) => candidate.id === agentId,
  );
  if (!agent) {
    throw new Error(
      `The local runtime lists no agent ${agentId} that keeps sessions: the application was configured, but no session can be opened on it.`,
    );
  }
  return agent.agentUid;
}

/**
 * Opens a session on the agent, silent (the person's first message is its
 * first turn), under a uid chosen here; its opening streamed and read to
 * its end.
 *
 * @param url - The local runtime's address.
 * @param agentUid - The agent's ULID.
 *
 * @returns The session's uid.
 *
 * @throws Error when the runtime refuses, or does not answer in time.
 */
async function openSession(url: string, agentUid: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SESSION_OPEN_TIMEOUT_MS);
  const sessionUid = generateSessionUid();
  try {
    await agentSessionsClient({
      baseUrl: url,
      agentUid,
      // This machine's own runtime: nothing is signed.
      getAccessToken: () => undefined,
      fetch: (input, init) => fetch(input, init),
    }).start(
      { opener: "", sessionUid },
      { onEvent: () => undefined, signal: controller.signal },
    );
    return sessionUid;
  } catch (error) {
    if (error instanceof RuntimeRefusal) {
      throw new Error(
        `Opening the session was refused by the local runtime (${error.status}): ${error.message}`,
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
