/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio view's rows: the Studio's five groups in its sidebar's
 * order, the person's own agents with their state and version (never the
 * public demos), their scenes, stages and battles, the catalogues and the
 * rankings, each row opening its page on datalayer.ai; the sign-in, the
 * asking and a refusal each said in one row.
 */

import { describe, expect, it } from "vitest";

import type { AppChatChoice } from "../../chat/appChat";
import {
  openDeploymentChoice,
  openDeploymentRequestOf,
} from "../../chat/openSession";
import {
  agentNodes,
  ownAgentsCount,
  STUDIO_GROUP_KEYS,
  STUDIO_GROUPS,
  STUDIO_OPEN_COMMAND,
  studioAgentsOf,
  studioAgentsUrl,
  studioGroupNode,
  studioGroupNodes,
  studioItemsOf,
  studioItemsUrl,
  studioRankingsOf,
  studioRankingsUrl,
  studioStagesOf,
} from "../../products/agentStudio";
import {
  type ProductNode,
  READING,
  SIGNED_OUT,
} from "../../products/productNode";

const agent = (over: Record<string, unknown>): Record<string, unknown> => ({
  uid: "a1",
  owner_uid: "me",
  name: "Bookkeeper",
  description: "Keeps the books.",
  phase: "draft",
  reason: "",
  always_on: false,
  definition: { versions: [] },
  ...over,
});

/** Every row of a tree, at any depth. */
const flat = (nodes: readonly ProductNode[]): ProductNode[] =>
  nodes.flatMap((node) => [node, ...flat(node.children ?? [])]);

describe("the Agent Studio view's groups", () => {
  it("are the Studio sidebar's, in its order, with its labels", () => {
    expect(STUDIO_GROUP_KEYS.map((key) => STUDIO_GROUPS[key].label)).toEqual([
      "Agents",
      "Scenes",
      "Stages",
      "Battles",
      "Rankings",
    ]);
    expect(STUDIO_GROUP_KEYS.map((key) => studioGroupNode(key).id)).toEqual([
      "studio:agents",
      "studio:scenes",
      "studio:stages",
      "studio:battles",
      "studio:rankings",
    ]);
  });

  it("each open their page of datalayer.ai, and say what they are for", () => {
    expect(
      STUDIO_GROUP_KEYS.map((key) => studioGroupNode(key).target?.url),
    ).toEqual([
      "https://datalayer.ai/studio/agents",
      "https://datalayer.ai/studio/scenes",
      "https://datalayer.ai/studio/stages",
      "https://datalayer.ai/studio/battles",
      "https://datalayer.ai/rankings",
    ]);
    for (const key of STUDIO_GROUP_KEYS) {
      const node = studioGroupNode(key);
      expect(node.context).toBe(`studio-group-${key}`);
      expect(node.tooltip).toBe(STUDIO_GROUPS[key].purpose);
    }
  });

  it("hold nothing of a space: no notebook, no document", () => {
    const said = JSON.stringify([
      STUDIO_GROUPS,
      STUDIO_GROUP_KEYS.map((key) => studioGroupNode(key)),
    ]);
    expect(/space|notebook|document/i.test(said)).toBe(false);
  });
});

describe("the routes the groups read", () => {
  it("are the ones the Studio's pages read", () => {
    expect(studioAgentsUrl("https://run.example/")).toBe(
      "https://run.example/api/runtimes/v1/agents",
    );
    expect(studioItemsUrl("https://core.example", "scene")).toBe(
      "https://core.example/api/spacer/v1/spaces/items/types/scene",
    );
    expect(studioItemsUrl("https://core.example/", "battle")).toBe(
      "https://core.example/api/spacer/v1/spaces/items/types/battle",
    );
    expect(studioRankingsUrl("https://run.example")).toBe(
      "https://run.example/api/ai-agents/v1/battles/rankings?window=7d",
    );
  });
});

describe("the person's agents", () => {
  const body = {
    agents: [
      agent({ uid: "a1", phase: "running", always_on: true }),
      agent({
        uid: "a2",
        name: "Draft",
        definition: { versions: [{ number: 1 }, { number: 3 }, { number: 2 }] },
      }),
      // A public demo the Operator lists to everybody: nobody's own.
      agent({ uid: "demo", owner_uid: "datalayer", phase: "running" }),
      agent({ uid: "a3", phase: "failed", reason: "It ran out of credits." }),
      agent({ uid: "a4", phase: "resuming" }),
    ],
  };

  it("are their own only: the public demos and the shared ones are left out", () => {
    expect(studioAgentsOf(body, "me").map((one) => one.uid)).toEqual([
      "a1",
      "a2",
      "a3",
      "a4",
    ]);
    expect(studioAgentsOf(body, "someone-else")).toEqual([]);
  });

  it("refuse to be listed for nobody", () => {
    expect(() => studioAgentsOf(body, "")).toThrow(/nobody is signed in/);
  });

  it("say their state as My Agents' sections do, and their last version", () => {
    expect(
      studioAgentsOf(body, "me").map((one) => [one.state, one.version]),
    ).toEqual([
      ["Running", 0],
      ["Draft", 3],
      ["Failed", 0],
      ["Paused", 0],
    ]);
  });

  it("refuse a phase the Operator does not have", () => {
    expect(() =>
      studioAgentsOf({ agents: [agent({ phase: "sleeping" })] }, "me"),
    ).toThrow(/a phase it does not have: sleeping/);
  });

  it("are rows with their state and version, opening the agent in the Studio", () => {
    const rows = agentNodes(studioAgentsOf(body, "me"));
    expect(rows.map((row) => [row.label, row.description])).toEqual([
      ["Bookkeeper", "Running · no version yet · always on"],
      ["Draft", "Draft · v3"],
      ["Bookkeeper", "Failed · no version yet"],
      ["Bookkeeper", "Paused · no version yet"],
    ]);
    expect(rows[1]?.target?.url).toBe("https://datalayer.ai/studio/agents/a2");
    expect(rows[1]?.command?.id).toBe(STUDIO_OPEN_COMMAND);
    expect(rows[1]?.context).toBe("studio-agent");
    expect(rows[2]?.tooltip).toContain("It ran out of credits.");
  });

  it("say that there is none yet", () => {
    expect(agentNodes([]).map((row) => row.label)).toEqual(["No agent yet."]);
  });

  it("are counted for Home once read, never before", () => {
    expect(ownAgentsCount(undefined)).toBeUndefined();
    expect(ownAgentsCount(READING)).toBeUndefined();
    expect(ownAgentsCount(SIGNED_OUT)).toBeUndefined();
    expect(
      ownAgentsCount({ state: "read", value: studioAgentsOf(body, "me") }),
    ).toBe(4);
  });
});

describe("the person's scenes and battles", () => {
  const body = {
    items: [
      {
        uid: "s1",
        name_t: "Old",
        last_update_ts_dt: "2026-01-01T00:00:00Z",
      },
      {
        uid: "s2",
        name_t: "New",
        description_t: "Two agents.",
        metadata_s: JSON.stringify({ emoji: "🎬" }),
        last_update_ts_dt: "2026-02-01T00:00:00Z",
      },
      { name_t: "No uid" },
      { uid: "s3", metadata_s: "not json" },
    ],
  };

  it("are their Space's items, the latest changed first", () => {
    expect(
      studioItemsOf(body, "Untitled scene").map((one) => [one.uid, one.name]),
    ).toEqual([
      ["s2", "New"],
      ["s1", "Old"],
      ["s3", "Untitled scene"],
    ]);
  });

  it("are rows under My Scenes, the catalogue's beside them", () => {
    const [mine, catalogue] = studioGroupNodes("scenes", {
      state: "read",
      value: studioItemsOf(body, "Untitled scene"),
    });
    expect(mine?.label).toBe("My Scenes");
    expect(mine?.children?.map((row) => row.label)).toEqual([
      "🎬 New",
      "Old",
      "Untitled scene",
    ]);
    expect(mine?.children?.[0]?.target?.url).toBe(
      "https://datalayer.ai/studio/scenes/s2",
    );
    expect(catalogue?.label).toBe("Catalog");
    expect(catalogue?.children?.length).toBeGreaterThan(0);
    expect(
      catalogue?.children?.every((row) =>
        row.target?.url?.startsWith("https://datalayer.ai/studio/scenes/"),
      ),
    ).toBe(true);
  });

  it("are rows under Your battles, the catalogue's beside them", () => {
    const [mine, catalogue] = studioGroupNodes("battles", {
      state: "read",
      value: [],
    });
    expect(mine?.label).toBe("Your battles");
    expect(mine?.children?.map((row) => row.label)).toEqual([
      "No battle of your own yet.",
    ]);
    expect(catalogue?.label).toBe("The catalogue");
    expect(
      catalogue?.children?.every((row) =>
        row.target?.url?.startsWith("https://datalayer.ai/studio/battles/"),
      ),
    ).toBe(true);
  });
});

describe("the stages", () => {
  const body = {
    deployments: [
      {
        uid: "d1",
        agent_uid: "a1",
        agentspec_name: "Paused one",
        slug: "paused-one",
        state: "paused",
        target: "hosted",
        version: 2,
      },
      {
        uid: "d2",
        agent_uid: "a2",
        agentspec_name: "Live one",
        slug: "live-one",
        state: "live",
        target: "hosted",
        version: 4,
      },
      { uid: "d3", agent_uid: "a3", state: "live", target: "embedded" },
    ],
  };

  it("are the person's hosted deployments, the live ones first", () => {
    expect(
      studioStagesOf(body).map((one) => [one.uid, one.live, one.slug]),
    ).toEqual([
      ["d2", true, "live-one"],
      ["d1", false, "paused-one"],
    ]);
  });

  it("are rows that say Live or Paused, and open the agent's Deploy tab", () => {
    const [mine, open] = studioGroupNodes("stages", {
      state: "read",
      value: studioStagesOf(body),
    });
    expect(mine?.label).toBe("Your Stages");
    expect(
      mine?.children?.map((row) => [row.label, row.description, row.context]),
    ).toEqual([
      ["Live one", "Live · v4 · live-one", "studio-stage-live"],
      ["Paused one", "Paused · v2 · paused-one", "studio-stage"],
    ]);
    expect(mine?.children?.[0]?.target?.url).toBe(
      "https://datalayer.ai/studio/agents/a2?tab=deploy",
    );
    // The chat action of a live stage opens that stage's own deployment.
    expect(openDeploymentRequestOf(mine?.children?.[0])).toEqual({
      uid: "d2",
      name: "Live one",
    });
    expect(openDeploymentRequestOf(mine?.children?.[1])).toEqual({
      uid: "d1",
      name: "Paused one",
    });
    // Datalayer's public stages: each on a public page.
    expect(open?.children?.length).toBeGreaterThan(0);
    expect(
      open?.children?.every((row) =>
        row.target?.url?.startsWith("https://datalayer.ai/stages/"),
      ),
    ).toBe(true);
  });
});

describe("the chat opened on a live stage", () => {
  const talk = (uid: string): AppChatChoice => ({
    kind: "talk",
    handle: {
      uid,
      agentspecUid: `agent-${uid}`,
      name: uid,
      version: 1,
      target: "hosted",
      slug: uid,
      url: "https://run.example/rt",
      agentId: "default",
    },
  });
  const listed: AppChatChoice[] = [
    talk("stage-a"),
    talk("stage-b"),
    { kind: "closed", uid: "stage-c", name: "C", why: "C is not always on." },
  ];

  it("selects the stage clicked, by its deployment, not the one picked before", () => {
    expect(openDeploymentChoice({ uid: "stage-b", name: "B" }, listed)).toEqual(
      { value: "app:stage-b", said: "" },
    );
    expect(openDeploymentChoice({ uid: "stage-a", name: "A" }, listed)).toEqual(
      { value: "app:stage-a", said: "" },
    );
  });

  it("selects nothing and says why when the stage cannot be talked to", () => {
    expect(openDeploymentChoice({ uid: "stage-c", name: "C" }, listed)).toEqual(
      { value: null, said: "C is not always on." },
    );
    expect(openDeploymentChoice({ uid: "gone", name: "Gone" }, listed)).toEqual(
      {
        value: null,
        said: "Gone is not among your deployments any more: refresh Agent Studio.",
      },
    );
    expect(openDeploymentChoice({ uid: "stage-a", name: "A" }, null)).toEqual({
      value: null,
      said: "The Datalayer Chat does not list deployed agents while datalayer.agentChat.enabled is off.",
    });
  });

  it("reads a request from a row or a message, and nothing else", () => {
    expect(openDeploymentRequestOf({ uid: "d1", name: "N" })).toEqual({
      uid: "d1",
      name: "N",
    });
    expect(
      openDeploymentRequestOf({ target: { url: "https://x" } }),
    ).toBeUndefined();
    expect(openDeploymentRequestOf({ uid: "" })).toBeUndefined();
    expect(openDeploymentRequestOf("d1")).toBeUndefined();
    expect(openDeploymentRequestOf(null)).toBeUndefined();
  });
});

describe("the rankings", () => {
  const body = {
    battles: [
      {
        battle: "zzz-unknown",
        plays: 1,
        last_at: "2026-01-01T00:00:00Z",
        configurations: [],
      },
      {
        battle: "pong",
        plays: 12,
        last_at: "2026-02-01T00:00:00Z",
        configurations: [
          {
            plays: "agent:left",
            model: "provider:some-model",
            count: 12,
            wins: 3,
            win_rate: 0.25,
          },
          {
            plays: "agent:right",
            model: "",
            count: 12,
            wins: 7,
            win_rate: 0.583,
          },
        ],
      },
    ],
  };

  it("are each Battle, the last played first, its configurations by wins", () => {
    const ranked = studioRankingsOf(body);
    expect(ranked.map((one) => one.battle)).toEqual(["pong", "zzz-unknown"]);
    expect(ranked[0]?.configurations.map((row) => row.plays)).toEqual([
      "right",
      "left",
    ]);
    // A Battle the catalogue does not know is named by its id.
    expect(ranked[1]?.name).toBe("zzz-unknown");
  });

  it("are rows with the plays, the wins and the win rate, opening the rankings", () => {
    const rows = studioGroupNodes("rankings", {
      state: "read",
      value: studioRankingsOf(body),
    });
    expect(rows[0]?.description).toBe("12 plays");
    expect(rows[0]?.target?.url).toBe(
      "https://datalayer.ai/rankings?ranking=pong",
    );
    expect(
      rows[0]?.children?.map((row) => [row.label, row.description]),
    ).toEqual([
      ["right", "58 % · 7 wins of 12 plays"],
      ["left · provider:some-model", "25 % · 3 wins of 12 plays"],
    ]);
    expect(rows[1]?.description).toBe("1 play");
  });

  it("say that no Battle was played", () => {
    expect(
      studioGroupNodes("rankings", { state: "read", value: [] }).map(
        (row) => row.label,
      ),
    ).toEqual(["No Battle has been played in the last 7 days."]);
  });
});

describe("what a group says while it has no answer", () => {
  it("offers the sign-in for what is the person's, and still lists what is public", () => {
    expect(studioGroupNodes("agents", SIGNED_OUT)).toMatchObject([
      {
        label: "Sign in to see your agents",
        command: { id: "datalayer.login" },
      },
    ]);
    for (const key of ["scenes", "stages", "battles"] as const) {
      const [mine, open] = studioGroupNodes(key, SIGNED_OUT);
      expect(mine?.children?.map((row) => row.command?.id)).toEqual([
        "datalayer.login",
      ]);
      expect(open?.children?.length, key).toBeGreaterThan(0);
    }
  });

  it("says that Datalayer is being asked", () => {
    for (const key of STUDIO_GROUP_KEYS) {
      const labels = flat(studioGroupNodes(key, READING)).map(
        (row) => row.label,
      );
      expect(labels, key).toContain("Asking Datalayer…");
    }
  });

  it("says plainly why a read failed, in one row", () => {
    for (const key of STUDIO_GROUP_KEYS) {
      const rows = flat(
        studioGroupNodes(key, {
          state: "problem",
          problem: "Your things could not be read: the service answered 503",
        }),
      );
      const problem = rows.find((row) => row.context === "note-problem");
      expect(problem?.label, key).toBe(
        "Your things could not be read: the service answered 503",
      );
      expect(problem?.icon).toBe("warning");
    }
  });

  it("opens only pages of datalayer.ai", () => {
    const rows = STUDIO_GROUP_KEYS.flatMap((key) =>
      flat(studioGroupNodes(key, SIGNED_OUT)),
    );
    for (const row of rows.filter(
      (one) => one.command?.id === STUDIO_OPEN_COMMAND,
    )) {
      expect(row.target?.url?.startsWith("https://datalayer.ai/"), row.id).toBe(
        true,
      );
    }
  });
});
