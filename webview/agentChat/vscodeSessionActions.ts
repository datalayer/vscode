/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What VS Code adds to a thread's menu, through agent-runtimes'
 * `agent.session.action` point beside the chat's own entries (*Switch
 * agent…*, *Fork*, *Export*, *Import…*, *Resume*): *Reveal in Explorer* for
 * a session on this machine (the folder its agent keeps its sessions in,
 * `~/.datalayer/agent-runtimes/sessions/<AGENT_ULID>`) and *Open in the
 * Studio* for a session of an agent of Datalayer's (its Plays, in the
 * browser). Each does its work
 * through the extension host, which it is posted to; nothing of the menu
 * is copied here.
 *
 * @module webview/agentChat/vscodeSessionActions
 */

import type { SessionActionContribution } from "@datalayer/agent-runtimes/lib/agents/core";

/** What the entries say. */
export const VSCODE_SESSION_ACTION_WORDS = {
  reveal: "Reveal in Explorer",
  /**
   * Said after the folder was shown.
   *
   * @param agentUid - The agent whose folder it is.
   *
   * @returns The sentence.
   */
  revealed: (agentUid: string): string =>
    `The folder of agent ${agentUid}, where its sessions are kept, is shown in the Explorer.`,
  openStudio: "Open in the Studio",
  /**
   * Said after the Studio page was opened.
   *
   * @param title - The session's title.
   *
   * @returns The sentence.
   */
  opened: (title: string): string =>
    `${title || "This conversation"}: its agent's Plays are open in the browser.`,
} as const;

/** What the entries post to the extension host. */
export type VsCodeSessionActionPost =
  | { type: "reveal-session"; agentUid: string }
  | { type: "open-studio"; agentspecUid: string };

/**
 * The entry *Reveal in Explorer*: the folder a local session's agent keeps its sessions in, shown
 * by the editor; offered for a session on this machine only.
 *
 * @param post - The way to the extension host.
 * @param local - Whether the chat's session runs on this machine.
 *
 * @returns The entry.
 */
export function revealInExplorerAction(
  post: (message: VsCodeSessionActionPost) => void,
  local: () => boolean,
): SessionActionContribution {
  return {
    id: "vscode-reveal-in-explorer",
    label: VSCODE_SESSION_ACTION_WORDS.reveal,
    order: 80,
    divider: true,
    when: (session) => local() && Boolean(session.agentUid),
    run: (session, context) => {
      post({ type: "reveal-session", agentUid: session.agentUid });
      context.say(VSCODE_SESSION_ACTION_WORDS.revealed(session.agentUid));
    },
  };
}

/**
 * The entry *Open in the Studio*: the agent's Plays, where what its sessions
 * did is listed; offered for a session whose agent is one of Datalayer's.
 *
 * @param post - The way to the extension host.
 *
 * @returns The entry.
 */
export function openInStudioAction(
  post: (message: VsCodeSessionActionPost) => void,
): SessionActionContribution {
  return {
    id: "vscode-open-in-studio",
    label: VSCODE_SESSION_ACTION_WORDS.openStudio,
    order: 90,
    when: (session) => Boolean(session.agentspecUid),
    run: (session, context) => {
      post({ type: "open-studio", agentspecUid: session.agentspecUid });
      context.say(VSCODE_SESSION_ACTION_WORDS.opened(session.title));
    },
  };
}

/**
 * VS Code's two entries, in their order.
 *
 * @param post - The way to the extension host.
 * @param local - Whether the chat's session runs on this machine.
 *
 * @returns The entries.
 */
export function vscodeSessionActions(
  post: (message: VsCodeSessionActionPost) => void,
  local: () => boolean,
): SessionActionContribution[] {
  return [revealInExplorerAction(post, local), openInStudioAction(post)];
}
