/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * UI initialization factory for the Datalayer VS Code extension.
 * Configures and registers all UI components including status bar, tree views, and providers.
 *
 * @module services/uiSetup
 */

import * as vscode from "vscode";

import {
  SESSION_SURFACES_COMMAND,
  SessionSurfacesHandler,
} from "../../bridges/agentChatBridge";
import {
  OPEN_AGENT_COMMAND,
  OPEN_DEPLOYMENT_COMMAND,
  openAgentRequestOf,
  openDeploymentRequestOf,
} from "../../chat/openSession";
import { filterSaid } from "../../chat/sessions";
import {
  OPEN_SESSION_COMMAND,
  type OpenSessionRequest,
} from "../../chat/sessionVerbs";
import { readReadySites } from "../../commands/agentReady";
import {
  type HostedServerAccess,
  readAgentServer,
  watchAgentServer,
} from "../../commands/agentServer";
import type { ReadySite } from "../../products/agentReady";
import {
  type HostedReady,
  readyViewNodes,
} from "../../products/agentReadyHosted";
import type { ServerRead } from "../../products/agentServer";
import { serverViewNodes } from "../../products/agentServerHosted";
import { PRODUCT_VIEWS } from "../../products/overview";
import type { Hosted } from "../../products/productNode";
import { AgentChatViewProvider } from "../../providers/agentChatViewProvider";
import { FileEditorProvider } from "../../providers/fileEditorProvider";
import { GroupedTreeProvider } from "../../providers/groupedTreeProvider";
import { LexicalProvider } from "../../providers/lexicalProvider";
import { NotebookProvider } from "../../providers/notebookProvider";
import { OutlineTreeProvider } from "../../providers/outlineTreeProvider";
import { ProductTreeProvider } from "../../providers/productTreeProvider";
import type { ProjectsTreeProvider } from "../../providers/projectsTreeProvider";
import { RuntimesTreeProvider } from "../../providers/runtimesTreeProvider";
import {
  sessionSourcesOf,
  SessionsTreeProvider,
} from "../../providers/sessionsTreeProvider";
import { SettingsTreeProvider } from "../../providers/settingsTreeProvider";
import { SmartDynamicControllerManager } from "../../providers/smartDynamicControllerManager";
import { SpacesTreeProvider } from "../../providers/spacesTreeProvider";
import { StudioTreeProvider } from "../../providers/studioTreeProvider";
import { EnvironmentCache } from "../cache/environmentCache";
import { DatalayerAuthProvider } from "../core/authProvider";
import type { ExtendedDatalayerClient } from "../core/datalayerAdapter";
import { LocalApprovalSource } from "../localRuntime/localApprovalSource";
import type { LocalRuntimeService } from "../localRuntime/localRuntimeService";
import { ServiceLoggers } from "../logging/loggers";
import {
  answerHostedApproval,
  HostedServerReader,
  identityChanged,
  readHostedReady,
  startHostedAudit,
} from "../products/hosted";
import { Reading } from "../products/reading";
import { readStudioGroup, type StudioAuth } from "../products/studio";
import { ApprovalNotifications } from "./approvalNotifications";
import { DiffDocuments } from "./diffDocuments";
import { ProductsStatusBar } from "./productsStatusBar";
import { SessionStatusBar } from "./sessionStatusBar";
import { SessionTerminals } from "./sessionTerminal";
import { DatalayerStatusBar } from "./statusBar";

/**
 * Container for all extension UI components.
 * Provides typed access to initialized UI instances.
 */
export interface ExtensionUI {
  /** Status bar item for authentication status */
  statusBar: DatalayerStatusBar;
  /** Tree view provider for outline */
  outlineTreeProvider: OutlineTreeProvider;
  /** Tree view provider for spaces */
  spacesTreeProvider: SpacesTreeProvider;
  /** Tree view provider for the Sessions view */
  sessionsTreeProvider: SessionsTreeProvider;
  /** Tree view provider for runtimes */
  runtimesTreeProvider: RuntimesTreeProvider;
  /** The Home view's Spaces group */
  homeSpacesTreeProvider: GroupedTreeProvider;
  /** Tree view provider for Agent Studio: the agents, scenes, stages, battles and rankings */
  agentStudioTreeProvider: StudioTreeProvider;
  /** Tree view provider for Agent Ready: the websites audited */
  agentReadyTreeProvider: ProductTreeProvider;
  /** Agent Ready's reports in the workspace, as last read */
  agentReadyReports: Reading<ReadySite[]>;
  /** Agent Ready on Datalayer, for the person signed in. */
  agentReadyHosted: {
    /** The websites and audits on Datalayer, as last read */
    reading: Reading<Hosted<HostedReady>>;
    /** Starts an audit of a website on Datalayer */
    audit: (siteUid: string) => Promise<void>;
  };
  /** Tree view provider for Agent Server: its own rows, then the running agents and the sessions */
  agentServerTreeProvider: GroupedTreeProvider;
  /** The console of the Agent Server on this machine, as last read */
  agentServerReading: Reading<ServerRead>;
  /** Agent Server on Datalayer, for the person signed in. */
  agentServerHosted: HostedServerAccess;
  /** Optional legacy tree view provider for projects */
  projectsTreeProvider?: ProjectsTreeProvider;
  /** Tree view provider for settings (secrets + datasources) */
  settingsTreeProvider: SettingsTreeProvider;
  /** Smart dynamic controller manager for runtime selection and switching */
  controllerManager: SmartDynamicControllerManager;
}

/**
 * Initializes all UI components for the extension.
 * Registers providers, creates tree views, and sets up the status bar.
 *
 * @param context - VS Code extension context.
 * @param authProvider - Authentication provider instance.
 * @param datalayer - Datalayer instance.
 * @param localRuntimes - The local runtimes, listed as a place in the Sessions view and the chat.
 *
 * @returns Container with all initialized UI components.
 *
 */
export async function initializeUI(
  context: vscode.ExtensionContext,
  authProvider: DatalayerAuthProvider,
  datalayer: ExtendedDatalayerClient,
  localRuntimes: LocalRuntimeService,
): Promise<ExtensionUI> {
  const statusBar = DatalayerStatusBar.getInstance(authProvider);
  context.subscriptions.push(statusBar);

  context.subscriptions.push(NotebookProvider.register(context));
  context.subscriptions.push(LexicalProvider.register(context));
  context.subscriptions.push(FileEditorProvider.register(context));

  // Initialize auth listener by passing authProvider directly (no circular dependency)
  const lexicalProvider = LexicalProvider.getInstance();
  if (lexicalProvider) {
    lexicalProvider.initializeAuthListener(authProvider);
  }

  // Initialize environment cache only if authenticated
  try {
    if (authProvider.isAuthenticated()) {
      void (await EnvironmentCache.getInstance().getEnvironments(
        datalayer,
        authProvider,
      ));
    }
  } catch (_error) {
    // Silently handle environment caching errors
  }

  // Create the smart dynamic controller manager
  const controllerManager = new SmartDynamicControllerManager(
    context,
    datalayer,
    authProvider,
  );
  context.subscriptions.push(controllerManager);

  // The sidebar: Home, Agent Ready, Agent Studio, Agent Server, the Outline
  // of the open document, Settings.

  // 1. Outline tree provider
  const outlineTreeProvider = new OutlineTreeProvider();
  context.subscriptions.push(
    vscode.window.createTreeView("datalayerOutline", {
      treeDataProvider: outlineTreeProvider,
      showCollapseAll: true,
    }),
  );

  // Listen to tab changes to update outline when switching between editors
  // This handles switching between notebooks, lexicals, and regular files

  // Track when active text editor changes (for regular files)
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      // When a text editor becomes active (not our custom webview editors),
      // clear the outline since regular files don't have outline support
      if (editor) {
        ServiceLoggers.main.debug(
          "[UISetup] Active text editor changed, clearing outline",
        );
        outlineTreeProvider.setActiveDocument(undefined);
      }
    }),
  );

  // Also listen to tab changes as a backup
  context.subscriptions.push(
    vscode.window.tabGroups.onDidChangeTabs(() => {
      const activeTab = vscode.window.tabGroups.all
        .flatMap((group) => group.tabs)
        .find((tab) => tab.isActive);

      if (!activeTab) {
        outlineTreeProvider.setActiveDocument(undefined);
        return;
      }

      // The Datalayer home page shows the outline of the document last
      // active: switching to it keeps the outline.
      if (
        activeTab.input instanceof vscode.TabInputWebview &&
        activeTab.input.viewType.endsWith("datalayer.home")
      ) {
        return;
      }

      // If NOT a custom editor (notebook/lexical), clear outline
      if (
        !(activeTab.input instanceof vscode.TabInputCustom) &&
        !(activeTab.input instanceof vscode.TabInputNotebook)
      ) {
        ServiceLoggers.main.debug(
          "[UISetup] Active tab is not custom editor, clearing outline",
        );
        outlineTreeProvider.setActiveDocument(undefined);
      }
    }),
  );

  // The Outline belongs to a document: its view is shown only while a
  // notebook or a Datalayer document is the active editor.
  const sayOutline = (): void => {
    void vscode.commands.executeCommand(
      "setContext",
      "datalayer.outline.available",
      outlineTreeProvider.hasActiveDocument(),
    );
  };
  context.subscriptions.push(
    outlineTreeProvider.onDidChangeTreeData(sayOutline),
  );
  sayOutline();

  // 2. Home's Spaces, and Agent Studio. The person's spaces (their
  //    notebooks and documents) are a group of the Home view, set up with
  //    it (`commands/home.ts`). Agent Studio shows what the Studio on
  //    datalayer.ai shows: the person's agents, the scenes, the stages,
  //    the battles and the rankings, each group read when it is opened.
  //    The sessions and the running agents are read here too, by their own
  //    providers, and shown in the Agent Server view, set up below.
  const spacesTreeProvider = new SpacesTreeProvider(authProvider);
  const sessionsTreeProvider = new SessionsTreeProvider(
    sessionSourcesOf(authProvider, localRuntimes),
    authProvider.onAuthStateChanged,
  );
  const runtimesTreeProvider = new RuntimesTreeProvider(authProvider);
  const homeSpacesTreeProvider = new GroupedTreeProvider({
    view: "home",
    sources: [
      {
        key: "spaces",
        label: "Spaces",
        icon: "cloud",
        tooltip: "Your spaces on Datalayer and the artifacts they hold.",
        provider: spacesTreeProvider,
        needsSignIn: true,
        what: "your spaces",
        // The provider's one root names the account: its spaces are the group's rows.
        wraps: (item) => item.contextValue === "root",
      },
    ],
    signedIn: () => authProvider.isAuthenticated(),
  });
  const studioAuth: StudioAuth = {
    isAuthenticated: () => authProvider.isAuthenticated(),
    getToken: () => authProvider.getToken(),
    userUid: () => authProvider.getAuthState().user?.uid ?? "",
  };
  const agentStudioTreeProvider = new StudioTreeProvider((key) =>
    readStudioGroup(studioAuth, key),
  );
  context.subscriptions.push(
    sessionsTreeProvider,
    homeSpacesTreeProvider,
    agentStudioTreeProvider,
    authProvider.onAuthStateChanged(() => {
      homeSpacesTreeProvider.refresh();
      // What the person before was answered is forgotten at once.
      agentStudioTreeProvider.refresh();
    }),
    vscode.window.createTreeView(PRODUCT_VIEWS.studio, {
      treeDataProvider: agentStudioTreeProvider,
      showCollapseAll: true,
    }),
  );

  // 3. Agent Ready and Agent Server. Each has one shared reading (the
  //    engine's reports in the workspace, the console of the Agent Server on
  //    this machine) that its view, the status bar, the Home page and the
  //    notifications all draw. A view's rows are grouped by place: this
  //    machine today, Datalayer beside it for the person signed in.
  const agentReadyReports = new Reading(readReadySites);
  const agentReadyHosted = {
    reading: new Reading(() => readHostedReady(authProvider)),
    audit: (siteUid: string) => startHostedAudit(authProvider, siteUid),
  };
  const agentReadyTreeProvider = new ProductTreeProvider(async () =>
    readyViewNodes({
      local: await agentReadyReports.current(),
      hosted: await agentReadyHosted.reading.current(),
    }),
  );
  context.subscriptions.push(
    agentReadyReports,
    agentReadyHosted.reading,
    agentReadyTreeProvider,
    agentReadyReports.onDidChange(() => agentReadyTreeProvider.refresh()),
    agentReadyHosted.reading.onDidChange(() =>
      agentReadyTreeProvider.refresh(),
    ),
    vscode.window.createTreeView(PRODUCT_VIEWS.ready, {
      treeDataProvider: agentReadyTreeProvider,
      showCollapseAll: true,
    }),
  );
  const agentServerReading = new Reading(readAgentServer);
  const hostedServerReader = new HostedServerReader(authProvider);
  const agentServerHosted: HostedServerAccess = {
    reading: new Reading(() => hostedServerReader.read()),
    forget: () => hostedServerReader.forget(),
    answer: (holdId, verb) => answerHostedApproval(authProvider, holdId, verb),
  };
  // The Agent Server's own rows: this machine's, and Datalayer's.
  const agentServerRows = new ProductTreeProvider(async () =>
    serverViewNodes({
      local: await agentServerReading.current(),
      hosted: await agentServerHosted.reading.current(),
    }),
  );
  // The view: those rows first, then what runs and what is said to it,
  // the running agents and the sessions, each read by its own provider.
  const agentServerTreeProvider = new GroupedTreeProvider({
    view: "server",
    lead: agentServerRows,
    sources: [
      {
        key: "agents",
        label: "Agents",
        icon: "hubot",
        tooltip: "Your agents running on Datalayer, and their snapshots.",
        provider: runtimesTreeProvider,
        needsSignIn: true,
        what: "your agents",
      },
      {
        key: "sessions",
        label: "Sessions",
        icon: "comment-discussion",
        tooltip:
          "Your conversations with agents, on Datalayer and on this machine, and your team runs.",
        provider: sessionsTreeProvider,
        description: () => filterSaid(sessionsTreeProvider.getFilter()),
        needsSignIn: false,
        what: "your sessions",
      },
    ],
    signedIn: () => authProvider.isAuthenticated(),
  });
  const agentServerView = vscode.window.createTreeView(PRODUCT_VIEWS.server, {
    treeDataProvider: agentServerTreeProvider,
    showCollapseAll: true,
  });
  context.subscriptions.push(
    agentServerReading,
    agentServerHosted.reading,
    agentServerRows,
    agentServerTreeProvider,
    agentServerView,
    watchAgentServer(
      agentServerView,
      agentServerRows,
      agentServerReading,
      agentServerHosted,
    ),
    new ProductsStatusBar(
      agentReadyReports,
      agentServerReading,
      agentServerHosted.reading,
    ),
    // A sign-in or a sign-out: Datalayer is asked again, or no longer.
    // What the person before was answered is forgotten at once, an answer
    // still under way included.
    authProvider.onAuthStateChanged(() =>
      identityChanged(
        authProvider,
        [agentReadyHosted.reading, agentServerHosted.reading],
        () => hostedServerReader.forget(),
        () => {
          agentReadyTreeProvider.refresh();
          // The Agent Server's rows, and the groups that read Datalayer.
          agentServerTreeProvider.refresh();
        },
      ),
    ),
  );

  // 4. Settings tree provider (FOURTH) - includes Secrets + Datasources sections
  const settingsTreeProvider = new SettingsTreeProvider(authProvider);
  context.subscriptions.push(
    vscode.window.createTreeView("datalayerSettings", {
      treeDataProvider: settingsTreeProvider,
      showCollapseAll: true,
    }),
  );

  // 6. Agent Chat webview view (separate `datalayerChat` view container with
  //    its own activity-bar icon). Hosts a React webview that talks to the
  //    extension host via the AgentChatBridgeHandler, which answers
  //    IAgentRuntimesClient calls using the shared DatalayerClient +
  //    AgentsMixin so the webview never sees the auth token.
  //    The editor's surfaces of a session — approvals as notifications,
  //    diffs in the diff view, commands in a read-only terminal, the
  //    sessions in the status bar — are drawn by the extension host from
  //    what the chat posts (`SessionSurfacesHandler`).
  const diffs = new DiffDocuments();
  const terminals = new SessionTerminals();
  const sessionStatusBar = new SessionStatusBar();
  context.subscriptions.push(diffs, terminals, sessionStatusBar);
  const approvalNotifications = new ApprovalNotifications();
  // The local runtimes' approvals: decided over each runtime's
  // websocket, said as notifications and handed to the chat's banner.
  const localApprovals = new LocalApprovalSource(
    localRuntimes,
    approvalNotifications,
  );
  context.subscriptions.push(localApprovals);
  const surfaces = new SessionSurfacesHandler({
    diffs,
    terminals,
    approvals: approvalNotifications,
    statusBar: sessionStatusBar,
    localApprovals,
  });
  const agentChatViewProvider = new AgentChatViewProvider(
    context,
    authProvider,
    datalayer,
    localRuntimes,
    surfaces,
    localApprovals,
  );
  // The surfaces' services, for the extension-host suite (the diff
  // documents' scheme is registered once, by this instance).
  context.subscriptions.push(
    vscode.commands.registerCommand(SESSION_SURFACES_COMMAND, () => ({
      diffs,
      terminals,
      approvals: approvalNotifications,
      statusBar: sessionStatusBar,
      localApprovals,
    })),
  );
  // A local runtime started or stopped is a place the picker lists.
  context.subscriptions.push(
    localRuntimes.onDidChange(() => agentChatViewProvider.refresh()),
  );
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      AgentChatViewProvider.viewType,
      agentChatViewProvider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  // Internal command so any code path (agent creation, termination,
  // timeouts) can request a sidebar refresh without holding a direct
  // reference to the provider. The webview's dropdown stays in sync with
  // platform state regardless of who triggered the change.
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "datalayer.internal.agentChat.refresh",
      () => agentChatViewProvider.refresh(),
    ),
  );

  // The Sessions view opens a session in the chat through this command, and
  // reads again when the chat says a session changed.
  context.subscriptions.push(
    vscode.commands.registerCommand(
      OPEN_SESSION_COMMAND,
      (request: unknown) => {
        if (
          request &&
          typeof request === "object" &&
          typeof (request as { uid?: unknown }).uid === "string"
        ) {
          agentChatViewProvider.openSession(request as OpenSessionRequest);
        }
      },
    ),
    agentChatViewProvider.onSessionChanged(() => {
      sessionsTreeProvider.refresh();
    }),
  );

  // A click on an agent of the Agents view (or its row on the Home page)
  // opens the chat with that agent picked.
  context.subscriptions.push(
    vscode.commands.registerCommand(OPEN_AGENT_COMMAND, (request: unknown) => {
      const agent = openAgentRequestOf(request);
      if (agent) {
        return agentChatViewProvider.openAgent(agent);
      }
      return undefined;
    }),
  );

  // The chat action of a live stage of the Agent Studio view opens the
  // chat on that stage's deployment, by its uid.
  context.subscriptions.push(
    vscode.commands.registerCommand(
      OPEN_DEPLOYMENT_COMMAND,
      (request: unknown) => {
        const deployment = openDeploymentRequestOf(request);
        if (deployment) {
          return agentChatViewProvider.openDeployment(deployment);
        }
        return undefined;
      },
    ),
  );

  return {
    statusBar,
    outlineTreeProvider,
    spacesTreeProvider,
    sessionsTreeProvider,
    runtimesTreeProvider,
    homeSpacesTreeProvider,
    agentStudioTreeProvider,
    agentReadyTreeProvider,
    agentReadyReports,
    agentReadyHosted,
    agentServerTreeProvider,
    agentServerReading,
    agentServerHosted,
    projectsTreeProvider: undefined,
    settingsTreeProvider,
    controllerManager,
  };
}
