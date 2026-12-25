/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * *Datalayer: Home* (`datalayer.home`): one page in an editor tab. Its first
 * tab is the overview of the three products (`products/overview`): the
 * score today beside the score with an agent server, the steps to get set
 * up, then Agent Ready, Agent Studio and Agent Server each as a card with
 * its figures and its actions. The other tabs are the sidebar's views:
 * the page reads the sidebar's own tree providers (`ui/home/homeSnapshot`),
 * runs an item's own command on a click, refreshes a view through its
 * provider, and reads again when a provider says its tree changed. A button
 * of the overview runs only a command the overview itself names.
 *
 * Above the tabs, the person's agents and sessions (`commands/agentsHome`):
 * running, paused and always-on agents, the open and paused sessions cut
 * to the first three and the last three, each row with its actions — open
 * or join, a new session, pause, resume, remove — and the decks of a
 * folder, opened or created (`commands/decks`).
 *
 * The sidebar's *Home* view, first in the Datalayer container, is a tree of
 * one *Open Datalayer* row, and under it, while signed in, a *Profile* row
 * opening the Profile page (`commands/profile`); it is read again on each
 * sign-in and sign-out.
 *
 * @module commands/home
 */

import * as vscode from "vscode";

import {
  type HomeOverview,
  homeOverview,
  overviewCommands,
  type OverviewFacts,
  PRODUCT_VIEWS,
} from "../products/overview";
import { homeViewProvider } from "../providers/homeViewProvider";
import type { DatalayerAuthProvider } from "../services/core/authProvider";
import { FILE_KINDS } from "../ui/files/fileKinds";
import {
  countNodes,
  DEFAULT_SNAPSHOT_OPTIONS,
  type HomeHostMessage,
  type HomeNode,
  type HomeSection,
  type KeptCommand,
  keyedBySection,
  pageMessageOf,
  refreshSection,
  snapshotTree,
  type TreeProviderLike,
} from "../ui/home/homeSnapshot";
import { getHomeHtml } from "../ui/templates/homeTemplate";
import type { AgentsHome } from "./agentsHome";
import { DECKS_NEW_COMMAND, DECKS_OPEN_COMMAND } from "./decksIds";
import { PROFILE_COMMAND } from "./profile";

/** The command's id. */
export const HOME_COMMAND = "datalayer.home";

/** The panel's view type. */
export const HOME_VIEW_TYPE = "datalayer.home";

/** How soon the agents are read again while one is starting, pausing or resuming. */
const AGENTS_CHANGING_READ_MS = 5_000;

/** The sidebar's *Home* view (the button). */
export const HOME_BUTTON_VIEW = "datalayerHome";

/** A sidebar block the page shows. */
export interface HomeSectionSource {
  /** The sidebar view's id. */
  id: string;
  title: string;
  /** A codicon id. */
  icon: string;
  provider: TreeProviderLike<unknown> & {
    onDidChangeTreeData?: vscode.Event<unknown>;
  };
  /** What the block's refresh does in the sidebar; a promise is waited for before the block is drawn again. */
  refresh: () => unknown;
}

/** What the page reads. */
export interface HomeServices {
  authProvider: DatalayerAuthProvider;
  /** The blocks, in the sidebar's order. */
  sections: HomeSectionSource[];
  /** What is known of the person's set-up, for the overview; the agents and sessions are counted from Agent Server's rows. */
  facts: () => Promise<Omit<OverviewFacts, "agents" | "sessions">>;
  /** The events that change the facts: the overview is then drawn again. */
  factsChanged?: vscode.Event<unknown>[];
  /**
   * The sidebar Home view's group under its own rows: the person's spaces,
   * with their notebooks and documents.
   */
  spaces: vscode.TreeDataProvider<unknown>;
  /** The person's agents and sessions, above the tabs. */
  agents: AgentsHome;
  /** The events after which they are read again: a session or a runtime changed. */
  agentsChanged: vscode.Event<unknown>[];
}

/**
 * Registers `datalayer.home` and the sidebar's *Home* view.
 *
 * @param context - Extension context for subscriptions.
 * @param services - The sign-in and the sidebar's blocks.
 */
export function registerHomeCommands(
  context: vscode.ExtensionContext,
  services: HomeServices,
): void {
  const home = new HomePanel(context, services);
  // The rows change with the sign-in: *Profile* only while signed in.
  const rowsChanged = new vscode.EventEmitter<void>();
  const homeView = homeViewProvider(
    () => homeRowItems(services.authProvider.isAuthenticated()),
    services.spaces,
    rowsChanged.event,
  );
  context.subscriptions.push(
    vscode.commands.registerCommand(HOME_COMMAND, () => home.show()),
    // The Home view: *Open Datalayer*, then *Profile* when signed in (a
    // row is the least height a sidebar view takes; a welcome button takes
    // a block), then the person's spaces.
    vscode.window.createTreeView(HOME_BUTTON_VIEW, {
      treeDataProvider: homeView,
      showCollapseAll: true,
    }),
    homeView,
    services.authProvider.onAuthStateChanged(() => rowsChanged.fire()),
    rowsChanged,
    home,
  );
}

/**
 * The sidebar's Home view rows: *Open Datalayer*, then *Profile* while
 * signed in, *Sign In with Datalayer* while not.
 *
 * @param signedIn - Whether someone is signed in.
 *
 * @returns The rows, in order.
 */
export function homeRowItems(signedIn: boolean): vscode.TreeItem[] {
  return [homeButtonItem(), signedIn ? profileItem() : signInItem()];
}

/**
 * The sidebar's row that signs in (`datalayer.login`), while nobody is.
 *
 * @returns The row.
 */
export function signInItem(): vscode.TreeItem {
  const item = new vscode.TreeItem("Sign In with Datalayer");
  item.iconPath = new vscode.ThemeIcon("sign-in");
  item.tooltip = "Sign in to Datalayer";
  item.command = {
    command: "datalayer.login",
    title: "Sign In with Datalayer",
  };
  return item;
}

/**
 * The sidebar's row that opens the Profile page.
 *
 * @returns The row.
 */
export function profileItem(): vscode.TreeItem {
  const item = new vscode.TreeItem("Profile");
  item.iconPath = new vscode.ThemeIcon("account");
  item.tooltip = "Your Datalayer profile";
  item.command = { command: PROFILE_COMMAND, title: "Profile" };
  return item;
}

/**
 * The sidebar's one row that opens the page.
 *
 * @returns The row.
 */
export function homeButtonItem(): vscode.TreeItem {
  const item = new vscode.TreeItem("Open Datalayer");
  // The Datalayer mark, as the sidebar wears it (the contributed glyph).
  item.iconPath = new vscode.ThemeIcon("datalayer-logo");
  item.tooltip =
    "Datalayer: Home — Agent Ready, Agent Studio and Agent Server at a glance, on one page";
  item.command = { command: HOME_COMMAND, title: "Open Datalayer" };
  return item;
}

/** The one *Datalayer* panel: opened, or revealed when open. */
class HomePanel implements vscode.Disposable {
  private panel: vscode.WebviewPanel | undefined;
  private panelDisposables: vscode.Disposable[] = [];
  private commands = new Map<string, KeptCommand>();
  /** The commands the overview's buttons may run: those the overview last sent names. */
  private allowed = new Set<string>();
  /** Agent Server's rows as last read, for the overview's counts: the running agents and the sessions. */
  private running: HomeNode[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Sections changed while the panel was hidden: read when it shows again. */
  private readonly stale = new Set<string>();
  /** The agents and sessions changed while the panel was hidden. */
  private agentsStale = false;
  private agentsTimer: ReturnType<typeof setTimeout> | undefined;
  /** What the last action did: said again when the block is read after it. */
  private agentsSaid = "";
  /** Counts the reads of the agents and sessions: only the last one started is posted. */
  private agentsTurn = 0;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly services: HomeServices,
  ) {}

  /** Opens the panel, or reveals it when it is open. */
  show(): void {
    if (this.panel) {
      this.panel.reveal();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      HOME_VIEW_TYPE,
      "Datalayer",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode.Uri.joinPath(this.context.extensionUri, "dist"),
        ],
      },
    );
    this.panel = panel;
    panel.iconPath = vscode.Uri.joinPath(
      this.context.extensionUri,
      "images",
      "datalayer-logo.png",
    );
    panel.webview.html = getHomeHtml(panel.webview, this.context.extensionUri);

    const { authProvider, sections } = this.services;
    this.panelDisposables.push(
      vscode.window.onDidChangeActiveColorTheme(() => this.postTheme()),
      authProvider.onAuthStateChanged(() => {
        void this.postAll();
        void this.postAgents();
      }),
      panel.onDidChangeViewState(() => {
        if (panel.visible && this.agentsStale) {
          this.agentsStale = false;
          this.scheduleAgents();
        }
        if (panel.visible && this.stale.size > 0) {
          const ids = [...this.stale];
          this.stale.clear();
          for (const id of ids) {
            this.schedule(id);
          }
        }
      }),
      panel.webview.onDidReceiveMessage((raw) => this.onMessage(raw)),
      panel.onDidDispose(() => this.closed()),
    );
    for (const section of sections) {
      if (section.provider.onDidChangeTreeData) {
        this.panelDisposables.push(
          section.provider.onDidChangeTreeData(() => this.schedule(section.id)),
        );
      }
    }
    for (const changed of this.services.factsChanged ?? []) {
      this.panelDisposables.push(changed(() => void this.postOverview()));
    }
    for (const changed of this.services.agentsChanged) {
      this.panelDisposables.push(changed(() => this.scheduleAgents()));
    }
  }

  /** Closes the panel, when it is open. */
  dispose(): void {
    this.panel?.dispose();
  }

  /** The panel closed: its listeners, timers and kept commands let go. */
  private closed(): void {
    for (const disposable of this.panelDisposables) {
      disposable.dispose();
    }
    this.panelDisposables = [];
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.stale.clear();
    if (this.agentsTimer) {
      clearTimeout(this.agentsTimer);
      this.agentsTimer = undefined;
    }
    this.agentsStale = false;
    this.commands.clear();
    this.panel = undefined;
  }

  /**
   * Posts a message to the page, when the panel is open.
   *
   * @param message - What the page is told.
   */
  private post(message: HomeHostMessage): void {
    void this.panel?.webview.postMessage(message);
  }

  /** Tells the page whether VS Code's theme is light or dark. */
  private postTheme(): void {
    const kind = vscode.window.activeColorTheme.kind;
    this.post({
      type: "theme-changed",
      theme:
        kind === vscode.ColorThemeKind.Dark ||
        kind === vscode.ColorThemeKind.HighContrast
          ? "dark"
          : "light",
    });
  }

  /**
   * Answers the page: its first paint, a sign-in, a section's refresh, a
   * row's click.
   *
   * @param raw - The page's message, before it is read.
   */
  private async onMessage(raw: unknown): Promise<void> {
    const message = pageMessageOf(raw);
    if (!message) {
      return;
    }
    switch (message.type) {
      case "ready":
        this.postTheme();
        await this.postAll();
        await this.postAgents();
        return;
      case "agents-refresh":
        await this.postAgents("");
        return;
      case "agents-act": {
        const said = await this.services.agents.act(message);
        await this.postAgents(said);
        return;
      }
      case "decks":
        await vscode.commands.executeCommand(
          message.action === "new" ? DECKS_NEW_COMMAND : DECKS_OPEN_COMMAND,
        );
        return;
      case "new-file": {
        const info = FILE_KINDS.find((known) => known.kind === message.kind);
        if (info) {
          await vscode.commands.executeCommand(info.newCommand);
        }
        return;
      }
      case "login":
        await vscode.commands.executeCommand("datalayer.login");
        return;
      case "refresh":
        // Drawn again once the refresh is over, changed or not: the page
        // waits for the section's answer.
        await refreshSection(this.services.sections, message.section, (id) =>
          this.schedule(id),
        );
        return;
      case "act":
        // Only a command the overview itself named.
        if (this.allowed.has(message.command)) {
          await vscode.commands.executeCommand(message.command);
        }
        return;
      case "run": {
        const command = this.commands.get(message.key);
        if (command) {
          await vscode.commands.executeCommand(
            command.command,
            ...command.arguments,
          );
        }
        return;
      }
    }
  }

  /**
   * A provider's change, read once its burst is over.
   *
   * @param id - The section whose provider changed.
   */
  private schedule(id: string): void {
    if (!this.panel) {
      return;
    }
    if (!this.panel.visible) {
      this.stale.add(id);
      return;
    }
    const pending = this.timers.get(id);
    if (pending) {
      clearTimeout(pending);
    }
    this.timers.set(
      id,
      setTimeout(() => {
        this.timers.delete(id);
        void this.readSection(id).then((section) => {
          if (section) {
            this.post({ type: "home-section", body: section });
            if (section.id === PRODUCT_VIEWS.server) {
              void this.postOverview();
            }
          }
        });
      }, 300),
    );
  }

  /**
   * Reads the agents and sessions again and posts them; while an agent is
   * changing (starting, pausing, resuming), read again in a few seconds.
   *
   * @param said - What the last action did, said above them; the last one when not given.
   */
  private async postAgents(said?: string): Promise<void> {
    if (!this.panel) {
      return;
    }
    if (said !== undefined) {
      this.agentsSaid = said;
    }
    const panel = this.panel;
    const turn = ++this.agentsTurn;
    const body = await this.services.agents.read(this.agentsSaid);
    if (this.panel !== panel || turn !== this.agentsTurn) {
      // Closed while it was read, or read again since (an action, the
      // timer, a sign-out): nothing is posted, no timer left behind. A
      // slower earlier read would draw what is no longer so.
      return;
    }
    this.post({ type: "home-agents", body });
    if (body.agents.some((agent) => agent.state === "changing")) {
      if (this.agentsTimer) {
        clearTimeout(this.agentsTimer);
      }
      this.agentsTimer = setTimeout(() => {
        this.agentsTimer = undefined;
        if (this.panel?.visible) {
          void this.postAgents();
        } else {
          this.agentsStale = true;
        }
      }, AGENTS_CHANGING_READ_MS);
    }
  }

  /** A session's or a runtime's change, read once its burst is over (or when the page shows again). */
  private scheduleAgents(): void {
    if (!this.panel) {
      return;
    }
    if (!this.panel.visible) {
      this.agentsStale = true;
      return;
    }
    if (this.agentsTimer) {
      clearTimeout(this.agentsTimer);
    }
    this.agentsTimer = setTimeout(() => {
      this.agentsTimer = undefined;
      void this.postAgents();
    }, 300);
  }

  /** Posts the sign-in and every section, read again. */
  private async postAll(): Promise<void> {
    const { authProvider, sections } = this.services;
    const state = authProvider.getAuthState();
    const user = state.user
      ? state.user.displayName || state.user.email || undefined
      : undefined;
    const read = await Promise.all(
      sections.map((section) => this.readSection(section.id)),
    );
    this.post({
      type: "home-state",
      body: {
        signedIn: authProvider.isAuthenticated(),
        user,
        overview: await this.readOverview(),
        sections: read.filter((section): section is HomeSection => !!section),
      },
    });
  }

  /**
   * The overview, from the facts read now and Agent Server's rows as last read.
   *
   * @returns The three products at a glance.
   */
  private async readOverview(): Promise<HomeOverview> {
    const facts = await this.services.facts();
    const overview = homeOverview({
      ...facts,
      agents: facts.signedIn
        ? countNodes(this.running, (context) => context === "runtime")
        : undefined,
      sessions: countNodes(this.running, (context) =>
        context.startsWith("session-"),
      ),
    });
    this.allowed = overviewCommands(overview);
    return overview;
  }

  /** Sends the overview again, when the panel is open. */
  private async postOverview(): Promise<void> {
    if (this.panel) {
      this.post({ type: "home-overview", body: await this.readOverview() });
    }
  }

  /**
   * Reads a section's tree, keeping the commands its rows run.
   *
   * @param id - The section's sidebar view id.
   *
   * @returns The section, its error said in it when the tree could not be
   *   read; nothing when no section has the id.
   */
  private async readSection(id: string): Promise<HomeSection | undefined> {
    const source = this.services.sections.find(
      (candidate) => candidate.id === id,
    );
    if (!source) {
      return undefined;
    }
    const section: HomeSection = {
      id: source.id,
      title: source.title,
      icon: source.icon,
      nodes: [],
    };
    try {
      const snapshot = keyedBySection(
        source.id,
        await snapshotTree(source.provider, DEFAULT_SNAPSHOT_OPTIONS),
      );
      // Forget the section's old commands, keep the new ones.
      for (const key of [...this.commands.keys()]) {
        if (key.startsWith(`${source.id}:`)) {
          this.commands.delete(key);
        }
      }
      for (const [key, command] of snapshot.commands) {
        this.commands.set(key, command);
      }
      section.nodes = snapshot.nodes;
      if (source.id === PRODUCT_VIEWS.server) {
        this.running = snapshot.nodes;
      }
    } catch (error) {
      section.error = error instanceof Error ? error.message : String(error);
    }
    return section;
  }
}
