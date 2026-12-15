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
import { OutlineTreeProvider } from "../providers/outlineTreeProvider";
import type { ProductTreeProvider } from "../providers/productTreeProvider";
import type { ProjectsTreeProvider } from "../providers/projectsTreeProvider";
import { RuntimesTreeProvider } from "../providers/runtimesTreeProvider";
import type { SessionsTreeProvider } from "../providers/sessionsTreeProvider";
import { SettingsTreeProvider } from "../providers/settingsTreeProvider";
import { SmartDynamicControllerManager } from "../providers/smartDynamicControllerManager";
import { SpacesTreeProvider } from "../providers/spacesTreeProvider";
import { DocumentBridge } from "../services/bridges/documentBridge";
import { DatalayerAuthProvider } from "../services/core/authProvider";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import { registerAgentChatCommands } from "./agentChat";
import { registerAgentReadyCommands } from "./agentReady";
import { registerAgentServerCommands } from "./agentServer";
import { registerAppsCommands } from "./apps";
import { registerAuthCommands } from "./auth";
import { registerCreateCommands } from "./create";
import { registerDatasourcesCommands } from "./datasources";
import { registerDocumentCommands } from "./documents";
import { registerHomeCommands } from "./home";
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
  /** The Sessions view (VS-04). */
  sessionsTreeProvider: SessionsTreeProvider;
  /** The Agent Ready view: the websites audited in the workspace. */
  agentReadyTreeProvider: ProductTreeProvider<ReadySite[]>;
  /** The Agent Server view: the console of the one running on this machine. */
  agentServerTreeProvider: ProductTreeProvider<ServerRead>;
  /** The local runtimes (VS-02). */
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

  // *Datalayer: Home*: the sidebar's blocks as one page, read from the same tree providers,
  // in the sidebar's order: Agent Ready, Agent Server, Sessions, Agents, Spaces, Outline, Settings
  registerHomeCommands(context, {
    authProvider: services.authProvider,
    sections: [
      {
        id: "datalayerAgentReady",
        title: "Agent Ready",
        icon: "dashboard",
        provider: services.agentReadyTreeProvider,
        refresh: () => services.agentReadyTreeProvider.refresh(),
      },
      {
        id: "datalayerAgentServer",
        title: "Agent Server",
        icon: "server",
        provider: services.agentServerTreeProvider,
        refresh: () => services.agentServerTreeProvider.refresh(),
      },
      {
        id: "datalayerSessions",
        title: "Sessions",
        icon: "comment-discussion",
        provider: services.sessionsTreeProvider,
        refresh: () => services.sessionsTreeProvider.refresh(),
      },
      {
        id: "datalayerRuntimes",
        title: "Agents",
        icon: "vm",
        provider: services.runtimesTreeProvider,
        refresh: () => services.runtimesTreeProvider.refresh(),
      },
      {
        id: "datalayerSpaces",
        title: "Spaces",
        icon: "cloud",
        provider: services.spacesTreeProvider,
        refresh: () => services.spacesTreeProvider.refresh(),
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

  // The local runtime (VS-02) and the Sessions view's verbs (VS-04, VS-05, VS-03)
  registerLocalRuntimeCommands(context, services.localRuntimes);
  registerSessionsCommands(context, {
    authProvider: services.authProvider,
    datalayer: getServiceContainer().datalayer,
    sessionsTreeProvider: services.sessionsTreeProvider,
    localRuntimes: services.localRuntimes,
  });

  // A coding agent in the open folder (VS-06), and the Studio's journey from the editor (VS-11).
  registerStartHereCommands(context, services.localRuntimes);
  registerAppsCommands(context, services.localRuntimes);

  // Agent Ready (the audit of a website) and Agent Server (the one in front of it).
  registerAgentReadyCommands(context, {
    localRuntimes: services.localRuntimes,
    provider: services.agentReadyTreeProvider,
  });
  registerAgentServerCommands(context, {
    localRuntimes: services.localRuntimes,
    provider: services.agentServerTreeProvider,
  });
}
