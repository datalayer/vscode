/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Entry point for the Agent Chat webview bundle.
 *
 * Sets up the webpack CSP nonce for async chunk loading, creates the
 * bridge transport to the extension host, and renders the {@link App}
 * component.
 *
 * @module webview/agentChat/main
 */

import React from "react";
import { createRoot } from "react-dom/client";

import type {
  AppChatChoice,
  AppChatServices,
  EditorContext,
} from "../../src/chat/appChat";
import type { ApprovalRaised } from "../../src/chat/attention";
import {
  DOCUMENT_TOOL_WORDS,
  type DocumentToolCallOptions,
  type DocumentToolOutcome,
  type DocumentToolSpec,
} from "../../src/chat/documentTools";
import {
  type OpenAgentRequest,
  openAgentRequestOf,
  type OpenDeploymentRequest,
  openDeploymentRequestOf,
} from "../../src/chat/openSession";
import type {
  TranscriptLine,
  TranscriptRead,
} from "../../src/chat/sessionRecord";
import type { OpenSessionRequest } from "../../src/chat/sessionVerbs";
import {
  type AgentChatAuthState,
  type AgentChatSettings,
  type ChatAgentHandle,
  App,
} from "./App";
import {
  BridgeAgentRuntimesClient,
  createBridgeTransport,
} from "./bridgeClient";
// The network bridge (every `fetch` and `WebSocket` of this page tunnelled
// through the extension host) is installed by `./index`, the entry, before
// this module and anything it imports is evaluated: an import here may
// capture the globals at module-eval time and still get the bridged ones.
import {
  handleHostSurfaceMessage,
  installSessionSurfaces,
} from "./sessionSurfaces";
import { vscode } from "./vscodeApi";

/**
 * Resolves the initial VS Code theme from body class names.
 *
 * @returns The current theme tag.
 */
function getInitialTheme(): "light" | "dark" {
  const isDark =
    document.body.classList.contains("vscode-dark") ||
    document.body.classList.contains("vscode-high-contrast");
  return isDark ? "dark" : "light";
}

// The editor's surfaces of a session (approvals, diffs, terminals, the
// status bar) are drawn by the extension host from what the chat posts.
installSessionSurfaces(vscode);

// Create the bridge transport and client.
const transport = createBridgeTransport(vscode);
const bridgeClient = new BridgeAgentRuntimesClient(transport.request);

let currentTheme: "light" | "dark" = getInitialTheme();

/**
 * The shared Datalayer theme store, which the chat reads for its theme (the
 * store's default is the Matrix theme): set to the `vscode` theme in the
 * editor's color mode, so the chat and its icons wear the editor's own
 * colours, as every other view of the extension does. Loaded lazily, as the
 * chat is, after the network bridge.
 *
 * @param mode - VS Code's color mode.
 */
function syncSharedTheme(mode: "light" | "dark"): void {
  void import("@datalayer/primer-addons").then(({ useThemeStore }) => {
    useThemeStore.setState({ theme: "vscode", colorMode: mode });
  });
}
syncSharedTheme(currentTheme);
let currentAuth: AgentChatAuthState = { authenticated: false, user: null };
let currentSettings: AgentChatSettings | null = null;
let currentAgents: ChatAgentHandle[] | null = null;
let currentAgentsError: string | null = null;
// True between the user clicking "Create Agent" and the next `chat-agents`
// message arriving — provisioning is async (5–30s) and the toast that VS
// Code shows lives at the screen edge, so we surface a spinner inside the
// sidebar so the empty state doesn't look frozen.
let creatingAgent = false;
// The person's deployments, each talked to or said why not;
// null while loading.
let currentDeployments: AppChatChoice[] | null = null;
let currentDeploymentsError: string | null = null;
let currentServices: AppChatServices | null = null;
// The session the Sessions view asked to open, if any.
let currentOpenRequest: OpenSessionRequest | null = null;
// The agent the Agents view asked to open (a click on it), if any.
let currentAgentRequest: OpenAgentRequest | null = null;
// A live stage clicked in the Agent Studio view: the deployment to select.
let currentDeploymentRequest: OpenDeploymentRequest | null = null;
// The local runtimes' approvals, by runtime address: the host reads
// them over each runtime's websocket and posts them as they change.
let currentLocalApprovals: Record<string, ApprovalRaised[]> = {};
// The view's requests for the editor's open file, by id.
const editorRequests = new Map<
  string,
  (context: EditorContext | undefined) => void
>();
let editorRequestCount = 0;
// The notebook and document tools the host lists (chat/documentTools).
let currentDocumentTools: DocumentToolSpec[] = [];
// The view's calls of those tools, by id.
const toolCalls = new Map<string, (outcome: DocumentToolOutcome) => void>();
/** How long a tool's call is waited on (running a cell can take a while). */
const TOOL_CALL_TIMEOUT_MS = 120_000;

/**
 * Asks the extension host to run a notebook or document tool, as Copilot's
 * calls run it — or, with `locate`, which Datalayer editor it would run on
 * (the active tab, else the one focused last).
 *
 * @param name - The tool called.
 * @param args - Its arguments.
 * @param options - `locate` to only ask the editor; `target` to run on the
 *   one located before.
 *
 * @returns The outcome: the editor it ran on and the result, or why not.
 */
function requestDocumentTool(
  name: string,
  args: Record<string, unknown>,
  options: DocumentToolCallOptions = {},
): Promise<DocumentToolOutcome> {
  editorRequestCount += 1;
  const requestId = `tool-${editorRequestCount}`;
  return new Promise((resolve) => {
    toolCalls.set(requestId, resolve);
    vscode.postMessage({
      type: "document-tool-call",
      requestId,
      name,
      args,
      ...options,
    });
    setTimeout(() => {
      if (toolCalls.delete(requestId)) {
        resolve({ error: DOCUMENT_TOOL_WORDS.notAnswered });
      }
    }, TOOL_CALL_TIMEOUT_MS);
  });
}

// The view's requests to sign the person for a deployment, by id.
const signRequests = new Map<
  string,
  { resolve: () => void; reject: (error: Error) => void }
>();

/**
 * Asks the extension host to sign the person for a deployment that takes
 * only a signed user: the host asks ai-agents with the person's
 * token and keeps the user token, which it puts in the runs' bodies — it
 * never reaches the view.
 *
 * @param deploymentUid - The deployment talked to.
 *
 * @returns Resolves once signed; rejects with ai-agents' sentence.
 */
function requestSignedUser(deploymentUid: string): Promise<void> {
  editorRequestCount += 1;
  const requestId = `sign-${editorRequestCount}`;
  return new Promise((resolve, reject) => {
    signRequests.set(requestId, { resolve, reject });
    vscode.postMessage({
      type: "user-token-request",
      requestId,
      deploymentUid,
    });
    setTimeout(() => {
      if (signRequests.delete(requestId)) {
        reject(new Error("ai-agents did not answer in time."));
      }
    }, 20_000);
  });
}

// The view's requests for a session's conversation, by id.
const conversationRequests = new Map<
  string,
  { resolve: (read: TranscriptRead) => void; reject: (error: Error) => void }
>();

/**
 * Asks the extension host for a session's conversation, read-only (a team
 * run's seat, a session on no runtime of the picker): the host reads it from
 * the runtime that holds it, else from what ai-agents keeps, with the
 * person's token, which never reaches the view.
 *
 * @param uid - The session's ULID.
 * @param address - Its address, `""` when not known.
 *
 * @returns The transcript's lines and the question waited on; rejects with
 *   the sentence said.
 */
function requestSessionConversation(
  uid: string,
  address: string,
): Promise<TranscriptRead> {
  editorRequestCount += 1;
  const requestId = `conversation-${editorRequestCount}`;
  return new Promise((resolve, reject) => {
    conversationRequests.set(requestId, { resolve, reject });
    vscode.postMessage({
      type: "read-session-conversation",
      requestId,
      uid,
      address,
    });
    setTimeout(() => {
      if (conversationRequests.delete(requestId)) {
        reject(new Error("The session's conversation was not read in time."));
      }
    }, 20_000);
  });
}

/**
 * Asks the extension host for the active editor's file, which it reads
 * only now.
 *
 * @returns The file, or undefined when none is open.
 */
function requestEditorContext(): Promise<EditorContext | undefined> {
  editorRequestCount += 1;
  const requestId = `editor-${editorRequestCount}`;
  return new Promise((resolve) => {
    editorRequests.set(requestId, resolve);
    vscode.postMessage({ type: "editor-context-request", requestId });
    setTimeout(() => {
      if (editorRequests.delete(requestId)) {
        resolve(undefined);
      }
    }, 5_000);
  });
}

const container = document.getElementById("root");
if (!container) {
  throw new Error("Agent Chat webview root element not found");
}
const root = createRoot(container);

/**
 * Posts a control message to the extension host.
 *
 * @param type - The message type string.
 */
function postControl(type: string): void {
  vscode.postMessage({ type });
}

/** Requests an agent list refresh from the extension host. */
function handleRefreshAgents(): void {
  // Intentionally do NOT clear `currentAgents` here. Setting it to `null`
  // would briefly drop the App into the "Loading agents..." branch, which
  // unmounts the active `<Chat>` and aborts in-flight conversations. By
  // keeping the previous list visible, the dropdown updates in place when
  // the new `chat-agents` message arrives without disturbing a connected
  // chat session.
  currentAgentsError = null;
  postControl("refresh-agents");
}

/** Requests the extension host to open the Create Agent flow. */
function handleCreateAgent(): void {
  // Flip into the "provisioning" state immediately. The extension awaits
  // both the spec picker and the runtime spin-up before it triggers the
  // refresh that arrives as `chat-agents` below — that's where we clear
  // this flag.
  creatingAgent = true;
  postControl("create-agent");
  render();
}

/**
 * Requests the extension host to run the Agents view's own create flow
 * (its +), from the + beside the picker.
 */
function handleCreateRuntime(): void {
  postControl("create-runtime");
}

/** Requests the extension host to start the Datalayer sign-in flow. */
function handleLogin(): void {
  postControl("login");
}

/** Re-renders the React tree with current state. */
function render(): void {
  root.render(
    <App
      theme={currentTheme}
      auth={currentAuth}
      settings={currentSettings}
      agents={currentAgents}
      agentsError={currentAgentsError}
      client={bridgeClient}
      creatingAgent={creatingAgent}
      deployments={currentDeployments}
      deploymentsError={currentDeploymentsError}
      services={currentServices}
      openRequest={currentOpenRequest}
      agentRequest={currentAgentRequest}
      deploymentRequest={currentDeploymentRequest}
      localApprovals={currentLocalApprovals}
      readEditor={requestEditorContext}
      documentTools={currentDocumentTools}
      callDocumentTool={requestDocumentTool}
      signUser={requestSignedUser}
      readSessionConversation={requestSessionConversation}
      onRefreshAgents={handleRefreshAgents}
      onCreateAgent={handleCreateAgent}
      onCreateRuntime={handleCreateRuntime}
      onLogin={handleLogin}
    />,
  );
}

window.addEventListener("message", (event) => {
  const data = event.data as { type?: unknown };
  if (
    data === null ||
    typeof data !== "object" ||
    typeof data.type !== "string"
  ) {
    return;
  }

  switch (data.type) {
    case "theme-change": {
      currentTheme = (data as { theme: "light" | "dark" }).theme;
      syncSharedTheme(currentTheme);
      render();
      break;
    }
    case "auth-state": {
      const msg = data as {
        authenticated: boolean;
        user: { handle: string; email: string } | null;
      };
      currentAuth = { authenticated: msg.authenticated, user: msg.user };
      render();
      break;
    }
    case "chat-settings": {
      const msg = data as { protocol: string; agentSpecId: string };
      currentSettings = {
        protocol: msg.protocol,
        agentSpecId: msg.agentSpecId,
      };
      render();
      break;
    }
    case "chat-agents": {
      const msg = data as {
        agents: ChatAgentHandle[];
        error: string | null;
      };
      currentAgents = msg.agents;
      currentAgentsError = msg.error;
      // Any `chat-agents` push terminates the provisioning state — whether
      // the new agent succeeded, the user cancelled the spec picker, or
      // the API errored. The toast surface VS Code shows separately is
      // authoritative for success/failure messaging; here we just need to
      // clear the spinner so the user can see the resulting state.
      creatingAgent = false;
      render();
      break;
    }
    case "chat-deployments": {
      const msg = data as {
        // null while `datalayer.agentChat.enabled` is off.
        deployments: AppChatChoice[] | null;
        error: string | null;
        services: AppChatServices | null;
      };
      currentDeployments = msg.deployments;
      currentDeploymentsError = msg.error;
      currentServices = msg.services ?? currentServices;
      render();
      break;
    }
    case "open-session": {
      currentOpenRequest = (data as { request: OpenSessionRequest }).request;
      render();
      break;
    }
    case "open-agent": {
      // A new object each time: the same agent clicked again is picked again.
      const request = openAgentRequestOf(
        (data as { request?: unknown }).request,
      );
      if (request) {
        currentAgentRequest = request;
        render();
      }
      break;
    }
    case "open-deployment": {
      // A new object each time: the same stage clicked again is picked again.
      const request = openDeploymentRequestOf(
        (data as { request?: unknown }).request,
      );
      if (request) {
        currentDeploymentRequest = request;
        render();
      }
      break;
    }
    case "local-approvals": {
      const msg = data as { url: string; approvals: ApprovalRaised[] };
      currentLocalApprovals = {
        ...currentLocalApprovals,
        [msg.url.replace(/\/+$/, "")]: Array.isArray(msg.approvals)
          ? msg.approvals
          : [],
      };
      render();
      break;
    }
    case "user-token": {
      const msg = data as { requestId: string; error: string | null };
      const pending = signRequests.get(msg.requestId);
      if (pending) {
        signRequests.delete(msg.requestId);
        if (msg.error) {
          pending.reject(new Error(msg.error));
        } else {
          pending.resolve();
        }
      }
      break;
    }
    case "session-conversation": {
      const msg = data as {
        requestId: string;
        lines: TranscriptLine[] | null;
        question: string | null;
        error: string | null;
      };
      const pending = conversationRequests.get(msg.requestId);
      if (pending) {
        conversationRequests.delete(msg.requestId);
        if (msg.error || !msg.lines) {
          pending.reject(
            new Error(msg.error || "The session's conversation was not read."),
          );
        } else {
          pending.resolve({ lines: msg.lines, question: msg.question ?? null });
        }
      }
      break;
    }
    case "document-tools": {
      const msg = data as { tools?: unknown };
      const listed = Array.isArray(msg.tools)
        ? (msg.tools as DocumentToolSpec[])
        : [];
      // The same list, posted again on each refresh, keeps the chat's tools.
      if (JSON.stringify(listed) !== JSON.stringify(currentDocumentTools)) {
        currentDocumentTools = listed;
        render();
      }
      break;
    }
    case "document-tool-result": {
      const msg = data as {
        requestId: string;
        outcome: DocumentToolOutcome | null;
      };
      const resolve = toolCalls.get(msg.requestId);
      if (resolve) {
        toolCalls.delete(msg.requestId);
        resolve(msg.outcome ?? { error: DOCUMENT_TOOL_WORDS.notAnswered });
      }
      break;
    }
    case "editor-context": {
      const msg = data as {
        requestId: string;
        context: EditorContext | null;
      };
      const resolve = editorRequests.get(msg.requestId);
      if (resolve) {
        editorRequests.delete(msg.requestId);
        resolve(msg.context ?? undefined);
      }
      break;
    }
    default:
      // A decision asked from a notification, or the chat focused on an
      // approval (`approval-decide`, `focus-approval`).
      handleHostSurfaceMessage(data as { type: string });
      break;
  }
});

// When the webview is torn down (extension reload, view disposed), make
// sure the bridge transport detaches its message listener and rejects any
// pending RPCs so they don't hang forever in the lost webview context.
window.addEventListener("unload", () => {
  transport.dispose();
});

render();

// The page is loaded after the entry (a chunk), so the host waits for this
// before posting the state it starts from: posted earlier, it was lost.
vscode.postMessage({ type: "ready" });
