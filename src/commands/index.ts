/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Central command registration module for the Datalayer VS Code extension.
 * Aggregates and exports all command registration functions.
 *
 * Each file of this directory registers the commands of one domain. A
 * command is a thin wrapper that delegates to the services.
 *
 * @module commands
 *
 * @see https://code.visualstudio.com/api/extension-guides/command
 */

import * as vscode from "vscode";

import { getServiceContainer } from "../extension";
import type { ReadySite } from "../products/agentReady";
import type { ServerRead } from "../products/agentServer";
import { hostedWaiting } from "../products/agentServerHosted";
import {
  ownAgentsCount,
  STUDIO_OPEN_COMMAND,
  studioPageUrl,
} from "../products/agentStudio";
import { PRODUCT_VIEWS } from "../products/overview";
import type { GroupedTreeProvider } from "../providers/groupedTreeProvider";
import { OutlineTreeProvider } from "../providers/outlineTreeProvider";
import type { ProductTreeProvider } from "../providers/productTreeProvider";
import type { ProjectsTreeProvider } from "../providers/projectsTreeProvider";
import { RuntimesTreeProvider } from "../providers/runtimesTreeProvider";
import {
  sessionSourcesOf,
  type SessionsTreeProvider,
} from "../providers/sessionsTreeProvider";
import { SettingsTreeProvider } from "../providers/settingsTreeProvider";
import { SmartDynamicControllerManager } from "../providers/smartDynamicControllerManager";
import { SpacesTreeProvider } from "../providers/spacesTreeProvider";
import type { StudioTreeProvider } from "../providers/studioTreeProvider";
import { DocumentBridge } from "../services/bridges/documentBridge";
import { getValidatedSettingsGroup } from "../services/config/settingsValidator";
import { DatalayerAuthProvider } from "../services/core/authProvider";
import { DecksServerService } from "../services/decks/decksServerService";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import type { Reading } from "../services/products/reading";
import { registerAgentChatCommands } from "./agentChat";
import { AgentsHome } from "./agentsHome";
import {
  type AgentReadyServices,
  registerAgentReadyCommands,
} from "./agentReady";
import {
  hasServerConfig,
  type HostedServerAccess,
  registerAgentServerCommands,
} from "./agentServer";
import { registerAppsCommands } from "./apps";
import { registerAuthCommands } from "./auth";
import { registerCreateCommands } from "./create";
import { registerDatasourcesCommands } from "./datasources";
import { registerDecksCommands } from "./decks";
import { registerDocumentCommands } from "./documents";
import { HOME_BUTTON_VIEW, registerHomeCommands } from "./home";
import { getConnectedRuntime, registerInternalCommands } from "./internal";
import { registerLocalRuntimeCommands } from "./localRuntime";
import { registerOutlineCommands } from "./outline";
import { registerProfileCommands } from "./profile";
import { registerProjectsCommands } from "./projects";
import { registerPyodideCommands } from "./pyodide";
import { registerRuntimeCommands } from "./runtimes";
import { registerSecretsCommands } from "./secrets";
import { registerSessionsCommands } from "./sessions";
import { registerSnapshotCommands } from "./snapshots";
import { registerStartHereCommands } from "./startHere";
import { registerThemeCommands } from "./theme";

// Re-export internal command helpers for use by providers
export { getConnectedRuntime };

/**
 * Services required for command registration.
 * @interface CommandServices
 */
export interface CommandServices {
  authProvider: DatalayerAuthProvider;
  documentBridge: DocumentBridge;
  spacesTreeProvider: SpacesTreeProvider;
  /** Controller manager for native notebook controller integration */
  controllerManager: SmartDynamicControllerManager;
  runtimesTreeProvider: RuntimesTreeProvider;
  /** The Sessions view. */
  sessionsTreeProvider: SessionsTreeProvider;
  /** The Home view's Spaces group. */
  homeSpacesTreeProvider: GroupedTreeProvider;
  /** The Agent Studio view: the agents, scenes, stages, battles and rankings. */
  agentStudioTreeProvider: StudioTreeProvider;
  /** The Agent Ready view: the websites audited. */
  agentReadyTreeProvider: ProductTreeProvider;
  /** Agent Ready's reports in the workspace, as last read. */
  agentReadyReports: Reading<ReadySite[]>;
  /** Agent Ready on Datalayer, for the person signed in. */
  agentReadyHosted: AgentReadyServices["hosted"];
  /** The Agent Server view: its own rows, then the running agents and the sessions. */
  agentServerTreeProvider: GroupedTreeProvider;
  /** The console of the Agent Server on this machine, as last read. */
  agentServerReading: Reading<ServerRead>;
  /** Agent Server on Datalayer, for the person signed in. */
  agentServerHosted: HostedServerAccess;
  /** The local runtimes. */
  localRuntimes: LocalRuntimeService;
  projectsTreeProvider?: ProjectsTreeProvider;
  settingsTreeProvider: SettingsTreeProvider;
  outlineTreeProvider: OutlineTreeProvider;
}

/**
 * Registers all extension commands by delegating to domain-specific registration functions.
 *
 * @param context - The extension context for managing command subscriptions.
 * @param services - All services required by commands.
 * @param updateAuthState - Callback to update authentication state across UI components.
 *
 * @returns Void.
 *
 */
export function registerAllCommands(
  context: vscode.ExtensionContext,
  services: CommandServices,
  updateAuthState: () => void,
): void {
  // Register internal commands first (used for cross-component communication)
  registerInternalCommands(context);

  registerAuthCommands(context, services.authProvider, updateAuthState);

  registerDocumentCommands(
    context,
    services.documentBridge,
    services.spacesTreeProvider,
  );

  registerRuntimeCommands(
    context,
    services.controllerManager,
    services.runtimesTreeProvider,
  );

  // Register snapshot management commands
  // Snapshots are now part of runtimesTreeProvider (merged tree)
  registerSnapshotCommands(context, services.runtimesTreeProvider);

  // Register secrets management commands
  registerSecretsCommands(context, services.settingsTreeProvider);

  // Register datasources management commands (placeholder)
  registerDatasourcesCommands(context, services.settingsTreeProvider);

  // Register projects management commands
  registerProjectsCommands(
    context,
    services.projectsTreeProvider,
    services.runtimesTreeProvider,
    services.settingsTreeProvider,
    services.spacesTreeProvider,
  );

  // Register smart create commands (context-aware notebook/lexical creation)
  registerCreateCommands(context);

  // Register theme commands (Primer showcase)
  registerThemeCommands(context);

  // The Profile page: the signed-in user, from the Home view's *Profile* row
  registerProfileCommands(context, services.authProvider);

  // *Datalayer: Home*: an overview of the three products (the score today
  // beside the score with an agent server, the steps to get set up, a card
  // each), then the sidebar's views as tabs, read from the same tree
  // providers, in the sidebar's order.
  registerHomeCommands(context, {
    authProvider: services.authProvider,
    facts: async () => ({
      sites: await services.agentReadyReports.current(),
      settingUrl: getValidatedSettingsGroup("agentReady").url,
      server: await services.agentServerReading.current(),
      signedIn: services.authProvider.isAuthenticated(),
      configured: await hasServerConfig(),
      waitingOnDatalayer: hostedWaiting(
        await services.agentServerHosted.reading.current(),
      ).length,
      // Counted once the Agent Studio view read them; never asked for here.
      ownAgents: ownAgentsCount(
        services.agentStudioTreeProvider.last("agents"),
      ),
    }),
    factsChanged: [
      services.agentReadyReports.onDidChange,
      services.agentServerReading.onDidChange,
      services.agentServerHosted.reading.onDidChange,
      services.agentStudioTreeProvider.onDidReadAgents,
    ],
    spaces: services.homeSpacesTreeProvider,
    // Above the tabs: the person's agents and sessions, each row's actions.
    agents: new AgentsHome({
      authProvider: services.authProvider,
      listRuntimes: () => getServiceContainer().datalayer.listRuntimes(),
      sources: sessionSourcesOf(services.authProvider, services.localRuntimes),
      runtimesUrl: () => getValidatedSettingsGroup("services").runtimesUrl,
      changed: () => {
        services.sessionsTreeProvider.refresh();
        services.runtimesTreeProvider.refresh();
      },
    }),
    agentsChanged: [
      services.sessionsTreeProvider.onDidChangeTreeData,
      services.runtimesTreeProvider.onDidChangeTreeData,
      services.localRuntimes.onDidChange,
    ],
    sections: [
      {
        // The Home view's group: the person's spaces.
        id: HOME_BUTTON_VIEW,
        title: "Spaces",
        icon: "cloud",
        provider: services.homeSpacesTreeProvider,
        refresh: () => services.spacesTreeProvider.refresh(),
      },
      {
        id: PRODUCT_VIEWS.ready,
        title: "Agent Ready",
        icon: "dashboard",
        provider: services.agentReadyTreeProvider,
        // The view's own refresh: the workspace's reports and Datalayer.
        refresh: () =>
          vscode.commands.executeCommand("datalayer.agentReady.refresh"),
      },
      {
        id: PRODUCT_VIEWS.studio,
        title: "Agent Studio",
        icon: "hubot",
        // Drawn whole here: what the view has read, nothing asked for by
        // the page itself. Its refresh is asked by name: the five groups.
        provider: services.agentStudioTreeProvider.asRead(),
        refresh: () => services.agentStudioTreeProvider.readAll(),
      },
      {
        id: PRODUCT_VIEWS.server,
        title: "Agent Server",
        icon: "server",
        provider: services.agentServerTreeProvider,
        // The view's own refresh: this machine and Datalayer, slow parts
        // included, the running agents and the sessions.
        refresh: () =>
          vscode.commands.executeCommand("datalayer.agentServer.refresh"),
      },
      {
        id: "datalayerOutline",
        title: "Outline",
        icon: "list-tree",
        provider: services.outlineTreeProvider,
        refresh: () => services.outlineTreeProvider.refresh(),
      },
      {
        id: "datalayerSettings",
        title: "Settings",
        icon: "settings-gear",
        provider: services.settingsTreeProvider,
        refresh: () => services.settingsTreeProvider.refresh(),
      },
    ],
  });

  // Register outline commands
  registerOutlineCommands(context, services.outlineTreeProvider);

  // Register Pyodide commands (browser-based Python)
  registerPyodideCommands(context);

  // Register Agent Chat commands (focus webview)
  registerAgentChatCommands(context);

  // The local runtime and the Sessions view's verbs
  registerLocalRuntimeCommands(context, services.localRuntimes);
  // Decks in an editor tab, each folder's decks server a managed process.
  registerDecksCommands(context, new DecksServerService());
  registerSessionsCommands(context, {
    authProvider: services.authProvider,
    datalayer: getServiceContainer().datalayer,
    sessionsTreeProvider: services.sessionsTreeProvider,
    localRuntimes: services.localRuntimes,
  });

  // A coding agent in the open folder, and the Studio's journey from the editor.
  registerStartHereCommands(context, services.localRuntimes);
  registerAppsCommands(context, services.localRuntimes);

  // Agent Ready (the audit of a website), Agent Server (the one in front of
  // it) and Agent Studio's own view commands.
  registerAgentReadyCommands(context, {
    localRuntimes: services.localRuntimes,
    reports: services.agentReadyReports,
    hosted: services.agentReadyHosted,
  });
  registerAgentServerCommands(context, {
    localRuntimes: services.localRuntimes,
    reading: services.agentServerReading,
    hosted: services.agentServerHosted,
    // What runs and what is said to it is in the Agent Server view too.
    refreshRunning: () => {
      services.runtimesTreeProvider.refresh();
      services.sessionsTreeProvider.refresh();
    },
  });
  context.subscriptions.push(
    // Every group is forgotten; the ones open are asked again.
    vscode.commands.registerCommand("datalayer.agentStudio.refresh", () => {
      services.agentStudioTreeProvider.refresh();
    }),
    // A row's page on datalayer.ai, in the browser: only an address the
    // view itself wrote on the row is opened.
    vscode.commands.registerCommand(
      STUDIO_OPEN_COMMAND,
      (node?: { target?: { url?: string } }) => {
        const url = node?.target?.url ?? studioPageUrl("/studio");
        if (!url.startsWith(studioPageUrl("/"))) {
          return undefined;
        }
        return vscode.env.openExternal(vscode.Uri.parse(url));
      },
    ),
  );
}
