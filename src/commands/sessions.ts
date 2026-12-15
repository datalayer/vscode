/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Sessions view's commands (VS-04, VS-05, VS-03): refresh, filter and
 * open; the verbs — *Resume*, *Switch agent…*, *Fork…*, *Export…*,
 * *Import…*, *Rename…* and *End* — calling the session's agent's session
 * API (`agentSessionsClient`, under the agent's ULID) from the extension
 * host, every refusal the runtime's own sentence in a notification, never
 * retried or defaulted; the extension's two entries, *Reveal in Explorer*
 * and *Open in the Studio*; and the harness check with its credential kept
 * in the secret storage.
 *
 * @module commands/sessions
 */

import type { SessionState } from "@datalayer/agent-runtimes/lib/portable/activity";
import {
  type AgentSessionsClient,
  agentSessionsClient,
  type ConversationExport,
  conversationExportOf,
} from "@datalayer/agent-runtimes/lib/portable/sessions";
import { generateSessionUid } from "@datalayer/agent-runtimes/lib/types/messages";
import { promises as fs } from "fs";
import * as os from "os";
import * as path from "path";
import * as vscode from "vscode";

import {
  type ListedAgent,
  listedAgentsOf,
  RUNTIME_AGENTS_PATH,
  type SessionFilter,
} from "../chat/sessions";
import {
  type AgentChoice,
  CHAT_CANNOT_OPEN_SENTENCE,
  exportFileName,
  forkedSaid,
  importedSaid,
  LIBRARY_PATH,
  localSessionFolder,
  OPEN_SESSION_COMMAND,
  type OpenSessionRequest,
  refusalShown,
  sessionTargetOf,
  studioPlaysUrl,
  swapChoicesOf,
  swappedSaid,
  swapSentence,
} from "../chat/sessionVerbs";
import {
  type SeatItem,
  type SessionItem,
  type SessionsTreeProvider,
} from "../providers/sessionsTreeProvider";
import type { ExtendedDatalayerClient } from "../services/core/datalayerAdapter";
import {
  credentialSourceSaid,
  type HarnessCheck,
  harnessCheck,
  type HarnessFacts,
} from "../services/localRuntime/harnessCheck";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import { showLocalRuntimeRefusal } from "./localRuntime";

/** What the commands need. */
export interface SessionsCommandServices {
  authProvider: {
    /** The person's token, or `""` signed out. */
    getToken(): string;
    /** Whether the person is signed in. */
    isAuthenticated(): boolean;
  };
  datalayer: ExtendedDatalayerClient;
  sessionsTreeProvider: SessionsTreeProvider;
  localRuntimes: LocalRuntimeService;
}

/**
 * Opens a session in the Datalayer Chat through the chat provider's command,
 * when this build registers it; else says so.
 *
 * @param request - The session and its place.
 */
export async function openSessionInChat(
  request: OpenSessionRequest,
): Promise<void> {
  const commands = await vscode.commands.getCommands(true);
  if (!commands.includes(OPEN_SESSION_COMMAND)) {
    void vscode.window.showInformationMessage(CHAT_CANNOT_OPEN_SENTENCE);
    return;
  }
  await vscode.commands.executeCommand("datalayer.agentChat.focus");
  await vscode.commands.executeCommand(OPEN_SESSION_COMMAND, request);
}

/**
 * Checks a harness against this machine, the catalogue read from the local runtime or `loop harnesses`.
 *
 * @param localRuntimes - The local runtimes, which read the machine.
 * @param facts - The harness as the catalogue lists it.
 *
 * @returns What the machine has and lacks for it.
 */
export async function checkHarnessHere(
  localRuntimes: LocalRuntimeService,
  facts: HarnessFacts,
): Promise<HarnessCheck> {
  return harnessCheck(facts, await localRuntimes.machineOf(facts));
}

/**
 * Registers the Sessions view's commands.
 *
 * @param context - The extension context.
 * @param services - What the commands need.
 */
export function registerSessionsCommands(
  context: vscode.ExtensionContext,
  services: SessionsCommandServices,
): void {
  const { sessionsTreeProvider: tree, localRuntimes } = services;

  const clientOf = async (
    item: SessionItem,
  ): Promise<AgentSessionsClient | undefined> => {
    if (!item.row.agentUid) {
      void vscode.window.showErrorMessage(
        `Session ${item.row.uid} names no agent ULID, so no session API answers for it: its verbs are not offered here.`,
      );
      return undefined;
    }
    const runtimes =
      item.place.kind === "datalayer"
        ? ((await services.datalayer.listRuntimes()) ?? [])
        : [];
    const target = sessionTargetOf(
      item.place,
      item.row,
      runtimes.map((runtime) => ({
        uid: runtime.uid,
        runtimeName: runtime.runtimeName,
        ingress: runtime.ingress,
      })),
    );
    if (typeof target === "string") {
      void vscode.window.showErrorMessage(target);
      return undefined;
    }
    return agentSessionsClient({
      baseUrl: target.baseUrl,
      agentUid: item.row.agentUid,
      getAccessToken: () =>
        target.signed
          ? services.authProvider.getToken() || undefined
          : undefined,
      fetch: (input, init) => fetch(input, init),
    });
  };

  const refused = (error: unknown): void => {
    void vscode.window.showErrorMessage(refusalShown(error));
  };

  const requestOf = (item: SessionItem): OpenSessionRequest => ({
    place: item.place,
    uid: item.row.uid,
    ...(item.row.address ? { address: item.row.address } : {}),
    agentUid: item.row.agentUid,
    agent: item.row.agent,
    title: item.row.title,
    state: item.row.state,
    agentspecUid: item.row.agentspecUid,
    ...(item.row.runsOn?.kind === "runtime"
      ? { runtimeUid: item.row.runsOn.uid }
      : {}),
    ...(item.row.runsOn?.kind === "team_run"
      ? { teamRun: item.row.runsOn.executionId }
      : {}),
  });

  context.subscriptions.push(
    vscode.commands.registerCommand("datalayer.sessions.refresh", () =>
      tree.refresh(),
    ),

    vscode.commands.registerCommand("datalayer.sessions.filter", async () => {
      const current = tree.getFilter();
      const states: Array<{ label: string; state: SessionState | "" }> = [
        { label: "Any state", state: "" },
        { label: "Open", state: "open" },
        { label: "Paused", state: "paused" },
        { label: "Ended", state: "ended" },
      ];
      const state = await vscode.window.showQuickPick(states, {
        placeHolder: "Which sessions, by state?",
      });
      if (!state) {
        return;
      }
      const app = await vscode.window.showInputBox({
        prompt: "Narrow to an agent (its name or uid); empty for all.",
        value: current.app,
      });
      if (app === undefined) {
        return;
      }
      const title = await vscode.window.showInputBox({
        prompt: "Narrow to a title containing…; empty for all.",
        value: current.title,
      });
      if (title === undefined) {
        return;
      }
      const filter: SessionFilter = { app, state: state.state, title };
      tree.setFilter(filter);
    }),

    vscode.commands.registerCommand(
      "datalayer.sessions.open",
      async (item?: SessionItem | SeatItem) => {
        if (!item) {
          return;
        }
        if (item.kind === "seat") {
          await openSessionInChat({
            place: { kind: "datalayer" },
            uid: item.seat.sessionUid,
            agentUid: "",
            agent: "",
            title: `${item.run.team} · ${item.seat.seat}`,
            state: "open",
            agentspecUid: "",
            teamRun: item.run.executionId,
          });
          return;
        }
        await openSessionInChat(requestOf(item));
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.resume",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        try {
          await vscode.window.withProgress(
            {
              location: vscode.ProgressLocation.Notification,
              title: `Resuming ${item.row.uid}…`,
            },
            () => client.resume(item.row.uid, { onEvent: () => undefined }),
          );
          tree.refresh();
          await openSessionInChat(requestOf(item));
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.swap",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        let choices: AgentChoice[];
        try {
          const runtimes =
            item.place.kind === "datalayer"
              ? ((await services.datalayer.listRuntimes()) ?? [])
              : [];
          const target = sessionTargetOf(
            item.place,
            item.row,
            runtimes.map((runtime) => ({
              uid: runtime.uid,
              runtimeName: runtime.runtimeName,
              ingress: runtime.ingress,
            })),
          );
          if (typeof target === "string") {
            void vscode.window.showErrorMessage(target);
            return;
          }
          const response = await fetch(`${target.baseUrl}${LIBRARY_PATH}`, {
            headers: target.signed
              ? { Authorization: `Bearer ${services.authProvider.getToken()}` }
              : {},
          });
          if (!response.ok) {
            throw new Error(
              `The runtime answered ${response.status} for its agents (GET ${LIBRARY_PATH}).`,
            );
          }
          choices = swapChoicesOf(await response.json(), item.row.agent);
        } catch (error) {
          refused(error);
          return;
        }
        if (choices.length === 0) {
          void vscode.window.showErrorMessage(
            `The runtime has no other agent than ${item.row.agent} to swap ${item.row.uid} to.`,
          );
          return;
        }
        const picked = await vscode.window.showQuickPick(choices, {
          placeHolder: "Which agent goes on with the session?",
        });
        if (!picked) {
          return;
        }
        const confirmed = await vscode.window.showWarningMessage(
          swapSentence(item.row, picked.agent),
          { modal: true },
          "Swap",
        );
        if (confirmed !== "Swap") {
          return;
        }
        try {
          const answer = await client.swap(item.row.uid, picked.agent);
          tree.refresh();
          void vscode.window.showInformationMessage(swappedSaid(answer));
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.fork",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        const title = await vscode.window.showInputBox({
          prompt: `Fork ${item.row.title || item.row.uid}: a new session of the same agent sharing its whole history. Its title; empty takes the source's.`,
        });
        if (title === undefined) {
          return;
        }
        try {
          const forked = await client.fork(item.row.uid, {
            title: title.trim(),
          });
          tree.refresh();
          void vscode.window.showInformationMessage(forkedSaid(forked));
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.export",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        const target = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(
            path.join(os.homedir(), exportFileName(item.row)),
          ),
          filters: { "Conversation export": ["json"] },
          title: "Export the session's conversation",
        });
        if (!target) {
          return;
        }
        try {
          const exported = await client.exportConversation(item.row.uid);
          await fs.writeFile(
            target.fsPath,
            `${JSON.stringify(exported, null, 2)}\n`,
            "utf8",
          );
          void vscode.window.showInformationMessage(
            `Exported ${item.row.uid} to ${target.fsPath}.`,
          );
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand("datalayer.sessions.import", async () => {
      const files = await vscode.window.showOpenDialog({
        canSelectMany: false,
        filters: { "Conversation export": ["json"] },
        title: "Import a conversation export",
      });
      const file = files?.[0];
      if (!file) {
        return;
      }
      let exported: ConversationExport;
      try {
        exported = conversationExportOf(
          JSON.parse(await fs.readFile(file.fsPath, "utf8")),
        );
      } catch (error) {
        void vscode.window.showErrorMessage(
          `${file.fsPath} is not a conversation export: ${refusalShown(error)}`,
        );
        return;
      }
      const places: Array<{
        label: string;
        description: string;
        baseUrl: string;
        signed: boolean;
      }> = localRuntimes.list().map((runtime) => ({
        label: `This machine — ${runtime.folder.name}`,
        description: runtime.url,
        baseUrl: runtime.url,
        signed: false,
      }));
      if (services.authProvider.isAuthenticated()) {
        for (const runtime of (await services.datalayer.listRuntimes()) ?? []) {
          const target = sessionTargetOf(
            { kind: "datalayer" },
            {
              uid: "",
              runsOn: { kind: "runtime", uid: runtime.uid },
              state: "open",
            },
            [
              {
                uid: runtime.uid,
                runtimeName: runtime.runtimeName,
                ingress: runtime.ingress,
              },
            ],
          );
          if (typeof target !== "string") {
            places.push({
              label: `Datalayer — ${runtime.givenName || runtime.runtimeName}`,
              description: runtime.environmentName,
              baseUrl: target.baseUrl,
              signed: true,
            });
          }
        }
      }
      if (places.length === 0) {
        void vscode.window.showErrorMessage(
          "No runtime to import into: start the local runtime (Datalayer Agent Studio: Start the Local Runtime), or sign in and start a runtime on Datalayer.",
        );
        return;
      }
      const place = await vscode.window.showQuickPick(places, {
        placeHolder: "Which runtime imports the conversation?",
      });
      if (!place) {
        return;
      }
      const token = (): string | undefined =>
        place.signed
          ? services.authProvider.getToken() || undefined
          : undefined;
      // The agent it lands on: one of the runtime's that keeps sessions.
      let agents: ListedAgent[];
      try {
        const signedToken = token();
        const response = await fetch(`${place.baseUrl}${RUNTIME_AGENTS_PATH}`, {
          headers: signedToken
            ? { Authorization: `Bearer ${signedToken}` }
            : {},
        });
        if (!response.ok) {
          throw new Error(
            `The runtime answered ${response.status} for its agents (GET ${RUNTIME_AGENTS_PATH}).`,
          );
        }
        agents = listedAgentsOf(await response.json());
      } catch (error) {
        refused(error);
        return;
      }
      if (agents.length === 0) {
        void vscode.window.showErrorMessage(
          `${place.label} runs no agent that keeps sessions: start one there, then import again.`,
        );
        return;
      }
      const agent =
        agents.length === 1
          ? agents[0]
          : (
              await vscode.window.showQuickPick(
                agents.map((candidate) => ({
                  label: candidate.id,
                  description: candidate.agentUid,
                  agent: candidate,
                })),
                { placeHolder: "Which agent takes the conversation?" },
              )
            )?.agent;
      if (!agent) {
        return;
      }
      const client = agentSessionsClient({
        baseUrl: place.baseUrl,
        agentUid: agent.agentUid,
        getAccessToken: token,
        fetch: (input, init) => fetch(input, init),
      });
      try {
        // A new session of the agent, under a new uid: the file's history, the importer's.
        const imported = await client.importConversation(
          generateSessionUid(),
          exported,
        );
        tree.refresh();
        void vscode.window.showInformationMessage(importedSaid(imported));
      } catch (error) {
        refused(error);
      }
    }),

    vscode.commands.registerCommand(
      "datalayer.sessions.rename",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        const title = await vscode.window.showInputBox({
          prompt: "The session's title; empty takes it back.",
          value: item.row.title,
        });
        if (title === undefined) {
          return;
        }
        try {
          await client.rename(item.row.uid, title.trim());
          tree.refresh();
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.end",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const confirmed = await vscode.window.showWarningMessage(
          `End ${item.row.title || item.row.uid}? What runs is cancelled and the session is deleted on its runtime, for good: export it first to keep its conversation.`,
          { modal: true },
          "End",
        );
        if (confirmed !== "End") {
          return;
        }
        const client = await clientOf(item);
        if (!client) {
          return;
        }
        try {
          await client.remove(item.row.uid);
          tree.refresh();
        } catch (error) {
          refused(error);
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.revealFolder",
      async (item?: SessionItem) => {
        if (!item || item.place.kind !== "local") {
          return;
        }
        if (!item.row.agentUid) {
          void vscode.window.showErrorMessage(
            `Session ${item.row.uid} names no agent ULID, so the folder it is kept in is not known.`,
          );
          return;
        }
        const folder = localSessionFolder(
          os.homedir(),
          item.row.agentUid,
          process.env.AGENT_RUNTIMES_SESSIONS_PATH,
        );
        await vscode.commands.executeCommand(
          "revealFileInOS",
          vscode.Uri.file(folder),
        );
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.openInStudio",
      async (item?: SessionItem) => {
        if (!item) {
          return;
        }
        const agentspecUid = item.row.agentspecUid;
        if (!agentspecUid) {
          void vscode.window.showErrorMessage(
            `Session ${item.row.uid} is of no agent of yours on Datalayer (${item.listed.application.name}): nothing to open in the Studio.`,
          );
          return;
        }
        await vscode.env.openExternal(
          vscode.Uri.parse(studioPlaysUrl(agentspecUid)),
        );
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.checkHarness",
      async (harnessId?: string) => {
        let catalogue: HarnessFacts[];
        try {
          catalogue = await localRuntimes.harnesses();
        } catch (error) {
          await showLocalRuntimeRefusal(error);
          return;
        }
        let facts = harnessId
          ? catalogue.find((harness) => harness.id === harnessId)
          : undefined;
        if (!facts) {
          const picked = await vscode.window.showQuickPick(
            catalogue.map((harness) => ({
              label: harness.name,
              description: `loop --harness ${harness.id}`,
              detail: [
                harness.credential,
                harness.servedToThirdParties.replace(/_/g, " "),
                harness.licence,
              ]
                .filter(Boolean)
                .join(" · "),
              facts: harness,
            })),
            { placeHolder: "Which coding agent to check on this machine?" },
          );
          facts = picked?.facts;
        }
        if (!facts) {
          return;
        }
        const check = await checkHarnessHere(localRuntimes, facts);
        const firstSecret = facts.secrets[0];
        if (check.ok && check.parts.length === 0) {
          const source =
            check.credentialSource && firstSecret
              ? ` ${credentialSourceSaid(firstSecret, check.credentialSource)}`
              : "";
          void vscode.window.showInformationMessage(
            `${facts.name} is ready on this machine.${source}`,
          );
          return;
        }
        const actions: string[] = [];
        if (check.parts.some((part) => part.setup)) {
          actions.push("Run setup in a terminal");
        }
        if (check.parts.some((part) => part.part === "credential")) {
          actions.push("Set the credential…");
        }
        const sentence = check.parts.map((part) => part.sentence).join(" ");
        const picked = check.ok
          ? await vscode.window.showInformationMessage(sentence, ...actions)
          : await vscode.window.showErrorMessage(sentence, ...actions);
        if (picked === "Run setup in a terminal") {
          const terminal = vscode.window.createTerminal({
            name: `Datalayer: ${check.setupCommand}`,
          });
          terminal.show();
          // Shown whole, not run: the person presses Enter.
          terminal.sendText(check.setupCommand, false);
        } else if (picked === "Set the credential…") {
          await vscode.commands.executeCommand(
            "datalayer.sessions.setCredential",
            firstSecret,
          );
        }
      },
    ),

    vscode.commands.registerCommand(
      "datalayer.sessions.setCredential",
      async (name?: string) => {
        let chosen = name;
        if (!chosen) {
          let names: string[] = [];
          try {
            names = [
              ...new Set(
                (await localRuntimes.harnesses()).flatMap(
                  (harness) => harness.secrets,
                ),
              ),
            ];
          } catch {
            // No catalogue: the name is typed.
          }
          chosen = names.length
            ? await vscode.window.showQuickPick(names, {
                placeHolder: "Which credential?",
              })
            : await vscode.window.showInputBox({
                prompt: "The credential's name (e.g. ANTHROPIC_API_KEY).",
              });
        }
        if (!chosen) {
          return;
        }
        const value = await vscode.window.showInputBox({
          prompt: `${chosen}: kept in VS Code's secret storage, never in settings, never shown or logged; empty forgets it.`,
          password: true,
          ignoreFocusOut: true,
        });
        if (value === undefined) {
          return;
        }
        await localRuntimes.storeCredential(chosen, value.trim());
        void vscode.window.showInformationMessage(
          value.trim()
            ? `${chosen} is kept in the secret storage: a local runtime started from now on is given it when your environment has none.`
            : `${chosen} is forgotten.`,
        );
      },
    ),
  );
}
