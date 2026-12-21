/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio view, as the Studio on datalayer.ai shows it: five
 * groups in the order of its sidebar, Agents, Scenes, Stages, Battles and
 * Rankings. Each lists what its page lists, read from the same services:
 *
 * - **Agents**: the person's own agents (the Operator's agents, through
 *   Runtimes), each with its state and its version. The agents shared with
 *   them and the public demos are nobody's "my agents".
 * - **Scenes**: the person's scenes (their Space's items of type `scene`),
 *   and the catalogue's.
 * - **Stages**: the person's agents at an address on Datalayer (their
 *   hosted deployments, at ai-agents), and Datalayer's public stages.
 * - **Battles**: the person's battles (their Space's items of type
 *   `battle`), and the catalogue's.
 * - **Rankings**: every Battle played, counted per configuration over the
 *   last seven days (ai-agents, public).
 *
 * A row opens its page on datalayer.ai. What needs the sign-in says so in
 * one row while nobody is signed in; the catalogues, the public stages and
 * the rankings are listed either way.
 *
 * Pure: no `vscode`, no request. `services/products/studio.ts` asks the
 * services, `providers/studioTreeProvider.ts` draws the rows.
 *
 * @module products/agentStudio
 */

import {
  getBattle,
  listBattles,
} from "@datalayer/agent-runtimes/lib/specs/battles";
import { getModel } from "@datalayer/agent-runtimes/lib/specs/models";
import {
  getSceneSpec,
  listSceneSpecs,
} from "@datalayer/agent-runtimes/lib/specs/scenes";
import { listStages } from "@datalayer/agent-runtimes/lib/specs/stages";

import { STUDIO_ORIGIN } from "../chat/sessionVerbs";
import {
  type Hosted,
  noteNode,
  type ProductNode,
  readingNode,
} from "./productNode";

/** The view's groups, in the order of the Studio's sidebar. */
export const STUDIO_GROUP_KEYS = [
  "agents",
  "scenes",
  "stages",
  "battles",
  "rankings",
] as const;

/** One of the view's groups. */
export type StudioGroupKey = (typeof STUDIO_GROUP_KEYS)[number];

/** The command a row's click runs: its page on datalayer.ai, in the browser. */
export const STUDIO_OPEN_COMMAND = "datalayer.agentStudio.open";

/** The window the rankings are read over, the page's own default. */
export const RANKINGS_WINDOW = "7d";

/** A group's words: its label and purpose are the Studio sidebar's. */
export interface StudioGroupWords {
  label: string;
  /** What the group is for, in the Studio's sentence. */
  purpose: string;
  /** A codicon id. */
  icon: string;
  /** The group's page on datalayer.ai. */
  path: string;
  /** Whether nothing of the group is listed without the sign-in. */
  needsSignIn: boolean;
  /** What signing in adds, for the row shown while signed out. */
  what: string;
}

/** The groups' words. */
export const STUDIO_GROUPS: Record<StudioGroupKey, StudioGroupWords> = {
  agents: {
    label: "Agents",
    purpose:
      "Create agents from specs in a visual editor. Define instructions, models, tools, and data access.",
    icon: "hubot",
    path: "/studio/agents",
    needsSignIn: true,
    what: "your agents",
  },
  scenes: {
    label: "Scenes",
    purpose:
      "Arrange agents visually. Define their roles, shared context, and interactions. A scene can contain a single agent.",
    icon: "organization",
    path: "/studio/scenes",
    needsSignIn: false,
    what: "your scenes",
  },
  stages: {
    label: "Stages",
    purpose:
      "Deploy scenes and follow their live activity, outputs, and sandbox state.",
    icon: "broadcast",
    path: "/studio/stages",
    needsSignIn: false,
    what: "your stages",
  },
  battles: {
    label: "Battles",
    purpose:
      "Put two scenes against each other on one goal, under one clock. A referee says who won.",
    icon: "flame",
    path: "/studio/battles",
    needsSignIn: false,
    what: "your battles",
  },
  rankings: {
    label: "Rankings",
    purpose:
      "See who wins the Battles: every configuration with its plays, its wins and its win rate.",
    icon: "graph",
    path: "/rankings",
    needsSignIn: false,
    what: "the rankings",
  },
};

/**
 * A page of datalayer.ai.
 *
 * @param path - The page's path, with its query when it has one.
 *
 * @returns The page's address.
 */
export const studioPageUrl = (path: string): string =>
  `${STUDIO_ORIGIN}${path}`;

/**
 * A service's address without trailing slashes.
 *
 * @param url - The service's base URL.
 *
 * @returns The address.
 */
const base = (url: string): string => url.replace(/\/+$/, "");

/**
 * Where the person's agents are listed: the Operator's agents, through
 * Runtimes (the route the Studio's *My Agents* reads).
 *
 * @param runtimesUrl - The Runtimes service's base URL.
 *
 * @returns The listing's URL.
 */
export const studioAgentsUrl = (runtimesUrl: string): string =>
  `${base(runtimesUrl)}/api/runtimes/v1/agents`;

/**
 * Where the person's items of one type are listed, in their Space (the
 * route the Studio's Scenes and Battles read).
 *
 * @param spacerUrl - The Spacer service's base URL.
 * @param type - The items' type (`scene`, `battle`).
 *
 * @returns The listing's URL.
 */
export const studioItemsUrl = (
  spacerUrl: string,
  type: "scene" | "battle",
): string => `${base(spacerUrl)}/api/spacer/v1/spaces/items/types/${type}`;

/**
 * Where the rankings are read, for the window (the route the Rankings page
 * reads; public).
 *
 * @param aiAgentsUrl - The ai-agents service's base URL.
 *
 * @returns Where ai-agents answers them.
 */
export const studioRankingsUrl = (aiAgentsUrl: string): string =>
  `${base(aiAgentsUrl)}/api/ai-agents/v1/battles/rankings?window=${RANKINGS_WINDOW}`;

/** An agent's state, as its section of *My Agents* names it. */
export type StudioAgentState = "Draft" | "Running" | "Paused" | "Failed";

/** An agent of the person's. */
export interface StudioAgent {
  uid: string;
  name: string;
  description: string;
  state: StudioAgentState;
  /** Why it failed, or why nothing of it was kept, in the Operator's sentence. */
  reason: string;
  /** The last version cut of its definition; `0` before the first. */
  version: number;
  alwaysOn: boolean;
}

/** A scene or a battle of the person's, as their Space lists it. */
export interface StudioItem {
  uid: string;
  name: string;
  description: string;
  emoji: string;
  updatedAt: string;
}

/** An agent of the person's at an address on Datalayer. */
export interface StudioStage {
  uid: string;
  /** The agent it puts on stage. */
  agentUid: string;
  name: string;
  /** Its address on Datalayer. */
  slug: string;
  live: boolean;
  /** The version it runs; `0` when the deployment does not say. */
  version: number;
}

/** One configuration of a Battle's rankings. */
export interface RankedConfiguration {
  /** What the contestant played, named from the catalogue when it is a scene's. */
  plays: string;
  /** The model it answered with, named from the catalogue. */
  model: string;
  count: number;
  wins: number;
  /** Wins over plays, 0 to 1. */
  winRate: number;
}

/** One Battle's rankings. */
export interface RankedBattle {
  battle: string;
  name: string;
  emoji: string;
  plays: number;
  lastAt: string;
  configurations: RankedConfiguration[];
}

/** What each group reads from Datalayer. */
export interface StudioReads {
  agents: StudioAgent[];
  scenes: StudioItem[];
  stages: StudioStage[];
  battles: StudioItem[];
  rankings: RankedBattle[];
}

/**
 * Reads a value as text.
 *
 * @param value - Anything.
 *
 * @returns The string, or `""`.
 */
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

/**
 * Reads a value as a record.
 *
 * @param value - Anything.
 *
 * @returns The record, or an empty one.
 */
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * Reads a value as a list.
 *
 * @param value - Anything.
 *
 * @returns The list, or an empty one.
 */
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The Operator's phases, by the section of *My Agents* each falls in. */
const STATE_OF_PHASE: Record<string, StudioAgentState> = {
  draft: "Draft",
  starting: "Running",
  running: "Running",
  pausing: "Paused",
  paused: "Paused",
  resuming: "Paused",
  failed: "Failed",
};

/**
 * The person's own agents, from what the Operator lists: the caller's
 * agents, then those shared with them and the public ones (the always-on
 * demos among them), which are not theirs and are left out.
 *
 * @param body - The answer of `GET /api/runtimes/v1/agents`.
 * @param userUid - The uid of the person signed in.
 *
 * @returns Their agents, in the Operator's order.
 *
 * @throws Error when an agent is in a phase the Operator does not have.
 */
export function studioAgentsOf(body: unknown, userUid: string): StudioAgent[] {
  if (!userUid) {
    throw new Error(
      "My Agents lists the signed-in person's agents: nobody is signed in.",
    );
  }
  return list(record(body).agents)
    .map(record)
    .filter((raw) => text(raw.uid) && text(raw.owner_uid) === userUid)
    .map((raw) => {
      const uid = text(raw.uid);
      const state = STATE_OF_PHASE[text(raw.phase)];
      if (!state) {
        throw new Error(
          `The Operator answered the agent ${uid} in a phase it does not have: ${text(raw.phase) || "none"}.`,
        );
      }
      const versions = list(record(raw.definition).versions).map(
        (version) => Number(record(version).number) || 0,
      );
      return {
        uid,
        name: text(raw.name) || "Untitled agent",
        description: text(raw.description),
        state,
        reason: text(raw.reason),
        version: Math.max(0, ...versions),
        alwaysOn: raw.always_on === true,
      };
    });
}

/**
 * What was written beside a Space's item: its emoji among it.
 *
 * @param item - The item, as the Spacer answers it.
 *
 * @returns Its metadata, or an empty record.
 */
function metadataOf(item: Record<string, unknown>): Record<string, unknown> {
  try {
    return record(
      typeof item.metadata_s === "string"
        ? JSON.parse(item.metadata_s)
        : item.metadata,
    );
  } catch {
    return {};
  }
}

/**
 * The person's scenes or battles, the latest changed first.
 *
 * @param body - The answer of `GET /api/spacer/v1/spaces/items/types/<type>`.
 * @param untitled - The name of an item that has none.
 *
 * @returns Each with its name, its emoji and when it last changed.
 */
export function studioItemsOf(body: unknown, untitled: string): StudioItem[] {
  return list(record(body).items)
    .map(record)
    .map((item) => ({
      uid: text(item.uid) || text(item.id),
      name: text(item.name_t) || text(item.name) || untitled,
      description: text(item.description_t) || text(item.description),
      emoji: text(metadataOf(item).emoji),
      updatedAt: text(item.last_update_ts_dt) || text(item.creation_ts_dt),
    }))
    .filter((item) => item.uid)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The person's agents at an address on Datalayer: their hosted deployments,
 * the live ones first.
 *
 * @param body - The answer of `GET /api/ai-agents/v1/agents/deployments`.
 *
 * @returns Each deployment at its address, with whether it is live.
 */
export function studioStagesOf(body: unknown): StudioStage[] {
  const stages = list(record(body).deployments)
    .map(record)
    .filter(
      (raw) => text(raw.uid) && (text(raw.target) || "hosted") === "hosted",
    )
    .map((raw) => ({
      uid: text(raw.uid),
      agentUid: text(raw.agent_uid),
      name: text(raw.agentspec_name) || "This agent",
      slug: text(raw.slug),
      live: text(raw.state) === "live",
      version:
        typeof raw.version === "number" && Number.isInteger(raw.version)
          ? raw.version
          : 0,
    }));
  return [
    ...stages.filter((stage) => stage.live),
    ...stages.filter((stage) => !stage.live),
  ];
}

/**
 * What a contestant played, named from the catalogue when it is a scene.
 *
 * @param plays - The reference (`scene:<id>`, `agent:<id>`).
 *
 * @returns The name, else the reference without its kind.
 */
function playsSaid(plays: string): string {
  const [kind, ...rest] = plays.split(":");
  const ref = rest.join(":");
  if (kind === "scene") {
    return getSceneSpec(ref)?.name ?? ref;
  }
  return kind === "agent" && ref ? ref : plays;
}

/**
 * The rankings, the Battle played last first, then by name.
 *
 * @param body - The answer of `GET /api/ai-agents/v1/battles/rankings`.
 *
 * @returns Each Battle with its configurations, the most wins first.
 */
export function studioRankingsOf(body: unknown): RankedBattle[] {
  return list(record(body).battles)
    .map(record)
    .filter((raw) => text(raw.battle))
    .map((raw) => {
      const battle = text(raw.battle);
      const spec = getBattle(battle);
      return {
        battle,
        name: spec?.name ?? battle,
        emoji: spec?.emoji ?? "",
        plays: Number(raw.plays) || 0,
        lastAt: text(raw.last_at),
        configurations: list(raw.configurations)
          .map(record)
          .map((row) => {
            const model = text(row.model);
            return {
              plays: playsSaid(text(row.plays)),
              model: model ? (getModel(model)?.name ?? model) : "",
              count: Number(row.count) || 0,
              wins: Number(row.wins) || 0,
              winRate: Number(row.win_rate) || 0,
            };
          })
          .sort((a, b) => b.wins - a.wins || b.count - a.count),
      };
    })
    .sort((a, b) =>
      b.lastAt > a.lastAt
        ? 1
        : b.lastAt < a.lastAt
          ? -1
          : a.name.localeCompare(b.name),
    );
}

/**
 * A count with its noun.
 *
 * @param count - How many.
 * @param one - The noun for one.
 * @param many - The noun for any other count.
 *
 * @returns `1 play`, `3 plays`.
 */
const counted = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

/**
 * A row that opens a page of datalayer.ai.
 *
 * @param row - The row's id, words, codicon and context.
 * @param path - Where on datalayer.ai the row leads, query included.
 *
 * @returns The row; a click opens the page in the browser.
 */
function pageNode(
  row: Omit<ProductNode, "command" | "target">,
  path: string,
): ProductNode {
  return {
    ...row,
    command: { id: STUDIO_OPEN_COMMAND, title: "Open on Datalayer" },
    target: { url: studioPageUrl(path) },
  };
}

/**
 * A name with its emoji before it, when it has one.
 *
 * @param emoji - The emoji, or empty.
 * @param name - What the row is called.
 *
 * @returns The label.
 */
const named = (emoji: string, name: string): string =>
  emoji ? `${emoji} ${name}` : name;

/** The color of an agent's icon, by its state. */
const STATE_COLOR: Partial<Record<StudioAgentState, string>> = {
  Running: "testing.iconPassed",
  Failed: "testing.iconFailed",
};

/**
 * The person's agents as rows: each with its state and its version.
 *
 * @param agents - Their agents.
 *
 * @returns The rows, or the sentence that there is none yet.
 */
export function agentNodes(agents: readonly StudioAgent[]): ProductNode[] {
  if (agents.length === 0) {
    return [noteNode("studio:agents:none", "No agent yet.")];
  }
  return agents.map((agent) => {
    const version = agent.version > 0 ? `v${agent.version}` : "no version yet";
    const said = [
      agent.state,
      version,
      ...(agent.alwaysOn ? ["always on"] : []),
    ];
    return pageNode(
      {
        id: `studio:agent:${agent.uid}`,
        label: agent.name,
        description: said.join(" · "),
        tooltip: [agent.description, agent.reason, "Opens it in the Studio."]
          .filter(Boolean)
          .join("\n"),
        icon: "hubot",
        color: STATE_COLOR[agent.state],
        context: "studio-agent",
      },
      `/studio/agents/${encodeURIComponent(agent.uid)}`,
    );
  });
}

/**
 * The person's scenes or battles as rows.
 *
 * @param kind - Which of the two.
 * @param items - Their items.
 *
 * @returns The rows, or the sentence that there is none yet.
 */
function itemNodes(
  kind: "scene" | "battle",
  items: readonly StudioItem[],
): ProductNode[] {
  if (items.length === 0) {
    return [
      noteNode(
        `studio:${kind}s:none`,
        kind === "scene"
          ? "No scene of your own yet."
          : "No battle of your own yet.",
      ),
    ];
  }
  return items.map((item) =>
    pageNode(
      {
        id: `studio:${kind}:${item.uid}`,
        label: named(item.emoji, item.name),
        description: item.description || undefined,
        tooltip: [item.description, "Opens it in the Studio."]
          .filter(Boolean)
          .join("\n"),
        icon: kind === "scene" ? "organization" : "flame",
        context: `studio-${kind}`,
      },
      `/studio/${kind}s/${encodeURIComponent(item.uid)}`,
    ),
  );
}

/**
 * The catalogue's scenes, as the Studio's Catalog tab lists them.
 *
 * @returns The rows.
 */
export function catalogueSceneNodes(): ProductNode[] {
  return listSceneSpecs().map((scene) =>
    pageNode(
      {
        id: `studio:scene:catalogue:${scene.id}`,
        label: named(scene.emoji, scene.name),
        description: scene.description || undefined,
        tooltip: [scene.description, "An example: opens it in the Studio."]
          .filter(Boolean)
          .join("\n"),
        icon: "organization",
        context: "studio-scene",
      },
      `/studio/scenes/${encodeURIComponent(scene.id)}`,
    ),
  );
}

/**
 * The catalogue's battles, as the Studio's catalogue tab lists them.
 *
 * @returns The rows.
 */
export function catalogueBattleNodes(): ProductNode[] {
  return listBattles().map((battle) =>
    pageNode(
      {
        id: `studio:battle:catalogue:${battle.id}`,
        label: named(battle.emoji ?? "", battle.name),
        description: battle.description || undefined,
        tooltip: [battle.description, "An example: opens it in the Studio."]
          .filter(Boolean)
          .join("\n"),
        icon: "flame",
        context: "studio-battle",
      },
      `/studio/battles/${encodeURIComponent(battle.id)}`,
    ),
  );
}

/**
 * Datalayer's public stages: the catalogue's scenes kept on stage for
 * anyone to watch, each with a public page.
 *
 * @returns The rows.
 */
export function publicStageNodes(): ProductNode[] {
  return listStages()
    .filter(
      (stage) =>
        stage.enabled &&
        stage.public &&
        Boolean(stage.scene) &&
        stage.tags.includes("demo"),
    )
    .map((stage) =>
      pageNode(
        {
          id: `studio:stage:public:${stage.id}`,
          label: named(stage.emoji, stage.name),
          description: stage.description || undefined,
          tooltip: [
            stage.description,
            "A public stage: opens its page, no account needed.",
          ]
            .filter(Boolean)
            .join("\n"),
          icon: "broadcast",
          context: "studio-stage-public",
        },
        `/stages/${encodeURIComponent(stage.id)}`,
      ),
    );
}

/**
 * The person's stages as rows: each agent at its address, live or paused.
 *
 * @param stages - Their hosted deployments.
 *
 * @returns The rows, or the sentence that nothing is on stage yet.
 */
export function stageNodes(stages: readonly StudioStage[]): ProductNode[] {
  if (stages.length === 0) {
    return [
      noteNode(
        "studio:stages:none",
        "Nothing of yours is on stage yet: deploy an agent from its Deploy tab.",
      ),
    ];
  }
  return stages.map((stage) => {
    const row = pageNode(
      {
        id: `studio:stage:${stage.uid}`,
        label: stage.name,
        description: [
          stage.live ? "Live" : "Paused",
          ...(stage.version > 0 ? [`v${stage.version}`] : []),
          ...(stage.slug ? [stage.slug] : []),
        ].join(" · "),
        tooltip: stage.live
          ? "Live at its address on Datalayer. Opens its Deploy tab in the Studio; the chat on its row talks to this stage."
          : "Paused. Opens its Deploy tab in the Studio.",
        icon: "broadcast",
        color: stage.live ? "testing.iconPassed" : undefined,
        context: stage.live ? "studio-stage-live" : "studio-stage",
      },
      stage.agentUid
        ? `/studio/agents/${encodeURIComponent(stage.agentUid)}?tab=deploy`
        : STUDIO_GROUPS.stages.path,
    );
    // What the row's chat action opens: this deployment, by its uid.
    return {
      ...row,
      target: { ...row.target, deployment: stage.uid, name: stage.name },
    };
  });
}

/**
 * The rankings as rows: each Battle with its plays, its configurations
 * under it with their wins and their win rate.
 *
 * @param battles - The rankings read.
 *
 * @returns The rows, or the sentence that no Battle was played.
 */
export function rankingNodes(battles: readonly RankedBattle[]): ProductNode[] {
  if (battles.length === 0) {
    return [
      noteNode(
        "studio:rankings:none",
        "No Battle has been played in the last 7 days.",
      ),
    ];
  }
  return battles.map((battle) => {
    const path = `/rankings?ranking=${encodeURIComponent(battle.battle)}`;
    return pageNode(
      {
        id: `studio:ranking:${battle.battle}`,
        label: named(battle.emoji, battle.name),
        description: counted(battle.plays, "play", "plays"),
        tooltip: "Counted over the last 7 days. Opens its rankings.",
        icon: "graph",
        context: "studio-ranking",
        children: battle.configurations.map((row, at) =>
          pageNode(
            {
              id: `studio:ranking:${battle.battle}:${at}`,
              label: [row.plays, row.model].filter(Boolean).join(" · "),
              description: `${Math.round(row.winRate * 100)} % · ${counted(row.wins, "win", "wins")} of ${counted(row.count, "play", "plays")}`,
              icon: at === 0 && row.wins > 0 ? "star-full" : "circle-outline",
              context: "studio-ranking-row",
            },
            path,
          ),
        ),
      },
      path,
    );
  });
}

/**
 * The row that offers the sign-in for what a group reads of the person's.
 *
 * @param key - Which of the five.
 *
 * @returns The row; a click signs in.
 */
function groupSignIn(key: StudioGroupKey): ProductNode {
  return {
    id: `studio:${key}:sign-in`,
    label: `Sign in to see ${STUDIO_GROUPS[key].what}`,
    tooltip: "Sign in to Datalayer",
    icon: "sign-in",
    context: "product-sign-in",
    command: { id: "datalayer.login", title: "Sign In" },
  };
}

/**
 * What a group read of the person's says, as rows: the sign-in while
 * nobody is signed in, that Datalayer is being asked, the service's
 * sentence when it refused, else the rows.
 *
 * @param key - The group.
 * @param own - What Datalayer answered.
 * @param rows - The rows of an answer.
 *
 * @returns The rows.
 */
function ownNodes<K extends StudioGroupKey>(
  key: K,
  own: Hosted<StudioReads[K]>,
  rows: (value: StudioReads[K]) => ProductNode[],
): ProductNode[] {
  switch (own.state) {
    case "signed-out":
      return [groupSignIn(key)];
    case "reading":
      return [readingNode(`studio:${key}`)];
    case "problem":
      return [noteNode(`studio:${key}:problem`, own.problem, true)];
    default:
      return rows(own.value);
  }
}

/**
 * A row that holds a part of a group: the person's own, or the catalogue's.
 *
 * @param id - The row's id.
 * @param label - Its name, the Studio tab's.
 * @param icon - A codicon id.
 * @param children - Its rows.
 * @param expanded - Whether it is drawn open.
 *
 * @returns The row.
 */
function partNode(
  id: string,
  label: string,
  icon: string,
  children: ProductNode[],
  expanded: boolean,
): ProductNode {
  return {
    id,
    label,
    icon,
    context: "studio-part",
    expanded,
    children,
  };
}

/**
 * The rows under a group.
 *
 * @param key - Which of the five.
 * @param own - What Datalayer answered for the group, or where the asking stands.
 *
 * @returns The rows.
 */
export function studioGroupNodes(
  key: StudioGroupKey,
  own: Hosted<StudioReads[StudioGroupKey]>,
): ProductNode[] {
  switch (key) {
    case "agents":
      return ownNodes(
        "agents",
        own as Hosted<StudioReads["agents"]>,
        agentNodes,
      );
    case "scenes":
      return [
        partNode(
          "studio:scenes:mine",
          "My Scenes",
          "account",
          ownNodes("scenes", own as Hosted<StudioReads["scenes"]>, (items) =>
            itemNodes("scene", items),
          ),
          true,
        ),
        partNode(
          "studio:scenes:catalogue",
          "Catalog",
          "library",
          catalogueSceneNodes(),
          false,
        ),
      ];
    case "stages":
      return [
        partNode(
          "studio:stages:mine",
          "Your Stages",
          "account",
          ownNodes("stages", own as Hosted<StudioReads["stages"]>, stageNodes),
          true,
        ),
        partNode(
          "studio:stages:public",
          "On Datalayer",
          "globe",
          publicStageNodes(),
          false,
        ),
      ];
    case "battles":
      return [
        partNode(
          "studio:battles:mine",
          "Your battles",
          "account",
          ownNodes("battles", own as Hosted<StudioReads["battles"]>, (items) =>
            itemNodes("battle", items),
          ),
          true,
        ),
        partNode(
          "studio:battles:catalogue",
          "The catalogue",
          "library",
          catalogueBattleNodes(),
          false,
        ),
      ];
    default:
      return ownNodes(
        "rankings",
        own as Hosted<StudioReads["rankings"]>,
        rankingNodes,
      );
  }
}

/**
 * What a group says on a page that draws the view whole (Home) while the
 * group was not asked for: nothing is asked for it there.
 *
 * @param key - Which of the five.
 *
 * @returns One row that says how to read it.
 */
export function studioUnreadNodes(key: StudioGroupKey): ProductNode[] {
  return [
    noteNode(
      `studio:${key}:unread`,
      "Not read yet: refresh, or open it in the Agent Studio view.",
    ),
  ];
}

/**
 * A group's row: its name and purpose, the Studio sidebar's.
 *
 * @param key - Which of the five.
 *
 * @returns The row; its own rows are read when it is opened.
 */
export function studioGroupNode(key: StudioGroupKey): ProductNode {
  const words = STUDIO_GROUPS[key];
  return {
    id: `studio:${key}`,
    label: words.label,
    tooltip: words.purpose,
    icon: words.icon,
    context: `studio-group-${key}`,
    target: { url: studioPageUrl(words.path), group: key },
  };
}

/**
 * How many agents of the person's were read, for Home's figures.
 *
 * @param own - What Datalayer answered for the Agents group, when asked.
 *
 * @returns The count, or nothing while it is not known.
 */
export function ownAgentsCount(
  own: Hosted<StudioAgent[]> | undefined,
): number | undefined {
  return own?.state === "read" ? own.value.length : undefined;
}
