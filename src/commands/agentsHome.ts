/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The person's agents and sessions on the *Datalayer* Home page, and what
 * each row does: open (join) a session in the Datalayer Chat, a new session
 * on a running agent (the chat with that agent picked), pause, resume and
 * remove an agent or a session — a removal confirmed first — every refusal
 * the service's own sentence on the page.
 *
 * What is listed is agent-runtimes' `portable/agentsHome` (the start
 * screen's lists, in a page): the agents from the runtimes service through
 * the SDK the extension already holds (`listRuntimes()`, each runtime's raw
 * record), the sessions from the Sessions view's own sources (Datalayer
 * through ai-agents, each local runtime over loopback). An agent's verbs go
 * to the runtimes service (`agentsLifecycleClient`: `POST
 * /api/runtimes/v1/runtimes/{uid}/pause|resume`, `DELETE …/{uid}`); a
 * session's to its agent's session API on the runtime that holds it
 * (`agentSessionsClient`: `resume`, `remove`, and `pauseSession`, which
 * pauses as `agent sessions pause` does). A session paused with its agent
 * is resumed by resuming its agent; one paused on its own before stays
 * paused then, and is resumed itself once its agent runs.
 *
 * @module commands/agentsHome
 */

import type { RuntimeDTO } from "@datalayer/agent-runtimes/lib/models/RuntimeDTO";
import {
  agentsLifecycleClient,
  HOME_WORDS,
  type HomeAgent,
  homeAgentsOf,
  type HomeSession,
  homeSessionsOf,
  pauseSession,
} from "@datalayer/agent-runtimes/lib/portable/agentsHome";
import {
  heldElsewhere,
  type SessionEntry,
} from "@datalayer/agent-runtimes/lib/portable/sessionList";
import { agentSessionsClient } from "@datalayer/agent-runtimes/lib/portable/sessions";
import * as vscode from "vscode";

import { OPEN_AGENT_COMMAND, type OpenAgentRequest } from "../chat/openSession";
import {
  openSessionRequestOf,
  refusalShown,
  sessionTargetOf,
} from "../chat/sessionVerbs";
import type { SessionSources } from "../providers/sessionsTreeProvider";
import type { AgentsHomeState, HomePageMessage } from "../ui/home/homeSnapshot";
import { openSessionInChat } from "./sessions";

/** What the agents and sessions are read from and acted on with. */
export interface AgentsHomeServices {
  /** Who is signed in, and their token. */
  authProvider: {
    /** The person's token; empty when signed out. */
    getToken(): string;
    /** Whether someone is signed in. */
    isAuthenticated(): boolean;
  };
  /** The SDK's runtimes, as the Agents view lists them. */
  listRuntimes(): Promise<RuntimeDTO[]>;
  /** The Sessions view's sources. */
  sources: SessionSources;
  /** The runtimes service's base URL. */
  runtimesUrl(): string;
  /** What changed is drawn again elsewhere: the Sessions and Agents views. */
  changed(): void;
}

/** An action asked by the page. */
export type AgentsAct = Extract<HomePageMessage, { type: "agents-act" }>;

/** The Home page's agents and sessions: read, and acted on. */
export class AgentsHome {
  /** Counts the reads: only the last one started fills the rows acted on. */
  private reads = 0;
  private agents: HomeAgent[] = [];
  private sessions: HomeSession[] = [];
  /** Each session's entry, by its key: the row its verbs need. */
  private entries = new Map<string, SessionEntry>();
  /** Each agent's raw record, by its uid: the runtime's name the chat's picker keys it by. */
  private records = new Map<string, Record<string, unknown>>();

  /**
   * @param services - The sign-in, the SDK, the sessions' sources.
   */
  constructor(private readonly services: AgentsHomeServices) {}

  /**
   * Reads the agents and the sessions, each list on its own: one that is
   * refused leaves the other listed, its sentence in `problems`.
   *
   * @param said - What the last action did, said on the page.
   *
   * @returns The page's block.
   */
  async read(said = ""): Promise<AgentsHomeState> {
    const turn = ++this.reads;
    const { authProvider, sources } = this.services;
    const signedIn = authProvider.isAuthenticated();
    const problems: string[] = [];
    const records: Record<string, unknown>[] = [];
    if (signedIn) {
      try {
        for (const runtime of await this.services.listRuntimes()) {
          records.push(runtime.rawData() as unknown as Record<string, unknown>);
        }
      } catch (error) {
        problems.push(`Your agents could not be read: ${refusalShown(error)}`);
      }
    }
    const agents = homeAgentsOf(records);
    const entries: SessionEntry[] = [];
    if (signedIn) {
      try {
        for (const listed of await sources.datalayer()) {
          entries.push({
            ...listed,
            place: { kind: "datalayer" },
            elsewhere: false,
          });
        }
      } catch (error) {
        problems.push(
          `Your sessions on Datalayer could not be read: ${refusalShown(error)}`,
        );
      }
    }
    for (const local of sources.local()) {
      try {
        for (const listed of await local.list()) {
          entries.push({
            ...listed,
            place: local.place,
            elsewhere: heldElsewhere(listed.row, local.place),
          });
        }
      } catch (error) {
        problems.push(
          `The sessions of ${local.place.kind === "local" ? local.place.folderName : "this machine"} could not be read: ${refusalShown(error)}`,
        );
      }
    }
    const sessions = homeSessionsOf(entries, agents);
    if (turn !== this.reads) {
      // Read again since: the rows acted on are the later read's, not these.
      return { signedIn, agents, sessions, problems, said };
    }
    this.agents = agents;
    this.sessions = sessions;
    this.records = new Map(
      records.map((record) => [String(record.uid), record]),
    );
    this.entries = new Map();
    for (const session of sessions) {
      const entry = entries.find(
        (candidate) =>
          candidate.row.uid === session.uid &&
          candidate.place.kind === session.place.kind &&
          (candidate.place.kind === "datalayer" ||
            (session.place.kind === "local" &&
              candidate.place.folder === session.place.folder)),
      );
      if (entry) {
        this.entries.set(session.key, entry);
      }
    }
    return { signedIn, agents, sessions, problems, said };
  }

  /**
   * Does what a row asked, confirmed first when it removes.
   *
   * @param act - The page's message.
   *
   * @returns What was done, or why not, in a sentence; `""` when the person cancelled.
   */
  async act(act: AgentsAct): Promise<string> {
    try {
      const said =
        act.target === "agent"
          ? await this.actOnAgent(act.uid, act.action)
          : await this.actOnSession(act.key, act.action);
      if (said) {
        this.services.changed();
      }
      return said;
    } catch (error) {
      return refusalShown(error);
    }
  }

  /**
   * The lifecycle client, on the runtimes service with the person's token.
   *
   * @returns The client, made for this call.
   */
  private lifecycle(): ReturnType<typeof agentsLifecycleClient> {
    return agentsLifecycleClient({
      runtimesUrl: this.services.runtimesUrl(),
      getAccessToken: () => this.services.authProvider.getToken() || undefined,
      fetch: (input, init) => fetch(input, init),
    });
  }

  /**
   * Carries one action out on an agent, and says what happened.
   *
   * @param uid - Which agent the row is.
   * @param action - What the row asked for.
   *
   * @returns The sentence shown once it is done.
   */
  private async actOnAgent(
    uid: string,
    action: AgentsAct["action"],
  ): Promise<string> {
    const agent = this.agents.find((candidate) => candidate.uid === uid);
    if (!agent || !agent.actions.includes(action)) {
      return `${agent?.name ?? uid} does not offer ${action} now: refresh, then try again.`;
    }
    switch (action) {
      case "new-session": {
        const record = this.records.get(uid) ?? {};
        // The chat's picker keys a runtime by this name: never shown.
        const runtimeName =
          typeof record.runtime_name === "string" ? record.runtime_name : "";
        if (!runtimeName) {
          return `${agent.name} cannot be opened in the chat yet: the runtimes service has not said where it runs. Refresh, then try again.`;
        }
        const request: OpenAgentRequest = {
          uid,
          runtimeName,
          givenName: agent.name,
        };
        await vscode.commands.executeCommand(OPEN_AGENT_COMMAND, request);
        return "";
      }
      case "pause":
        await this.lifecycle().pause(uid);
        return HOME_WORDS.paused(agent.name);
      case "resume":
        await this.lifecycle().resume(uid);
        return HOME_WORDS.resumed(agent.name);
      case "remove": {
        const confirmed = await vscode.window.showWarningMessage(
          HOME_WORDS.confirmRemoveAgent(agent),
          { modal: true },
          HOME_WORDS.actions.remove,
        );
        if (confirmed !== HOME_WORDS.actions.remove) {
          return "";
        }
        await this.lifecycle().remove(uid);
        return HOME_WORDS.removed(agent.name);
      }
      default:
        return `${agent.name} does not offer ${action}.`;
    }
  }

  /**
   * Carries one action out on a session, and says what happened.
   *
   * @param key - The session's key as the page lists it.
   * @param action - What the row asked for.
   *
   * @returns The sentence shown once it is done.
   */
  private async actOnSession(
    key: string,
    action: AgentsAct["action"],
  ): Promise<string> {
    const session = this.sessions.find((candidate) => candidate.key === key);
    const entry = this.entries.get(key);
    if (!session || !entry || !session.actions.includes(action)) {
      return `${session?.title || key} does not offer ${action} now: refresh, then try again.`;
    }
    const title = session.title || session.uid;
    if (action === "open") {
      await openSessionInChat(openSessionRequestOf(entry.place, entry.row));
      return "";
    }
    if (action === "resume" && session.resumeAgent) {
      // Paused with its agent: it comes back with its agent.
      const agent = this.agents.find((one) => one.uid === session.resumeAgent);
      await this.lifecycle().resume(session.resumeAgent);
      return HOME_WORDS.sessionResumedWithAgent(
        title,
        agent?.name ?? session.resumeAgent,
      );
    }
    if (action === "remove") {
      const confirmed = await vscode.window.showWarningMessage(
        HOME_WORDS.confirmRemoveSession(session),
        { modal: true },
        HOME_WORDS.actions.remove,
      );
      if (confirmed !== HOME_WORDS.actions.remove) {
        return "";
      }
    }
    const target = sessionTargetOf(
      entry.place,
      entry.row,
      this.agents.map((agent) => ({
        uid: agent.uid,
        runtimeName: "",
        ingress: agent.ingress,
      })),
    );
    if (typeof target === "string") {
      return target;
    }
    const client = agentSessionsClient({
      baseUrl: target.baseUrl,
      agentUid: session.agentUid,
      getAccessToken: () =>
        target.signed
          ? this.services.authProvider.getToken() || undefined
          : undefined,
      fetch: (input, init) => fetch(input, init),
    });
    switch (action) {
      case "pause":
        await pauseSession(client, session.uid);
        return HOME_WORDS.sessionPaused(title);
      case "resume":
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `Resuming ${title}…`,
          },
          () => client.resume(session.uid, { onEvent: () => undefined }),
        );
        await openSessionInChat(openSessionRequestOf(entry.place, entry.row));
        return HOME_WORDS.sessionResumed(title);
      case "remove":
        await client.remove(session.uid);
        return HOME_WORDS.sessionRemoved(title);
      default:
        return `${title} does not offer ${action}.`;
    }
  }
}
