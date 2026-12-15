/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Agent Studio on Datalayer as the extension asks it, over a stub
 * request, and its tree: each group asked at the route its page reads, with
 * the sign-in's token (the rankings with none), nothing of the person's
 * asked while signed out, a refusal said in a sentence; a group read when it
 * is first opened and not before, and every answer forgotten when the
 * person signed in changes.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => {
  class EventEmitter<T> {
    private readonly listeners: Array<(value: T) => void> = [];
    readonly event = (listener: (value: T) => void) => {
      this.listeners.push(listener);
      return { dispose: () => undefined };
    };
    fire(value: T): void {
      for (const listener of [...this.listeners]) {
        listener(value);
      }
    }
    dispose(): void {
      this.listeners.length = 0;
    }
  }
  return {
    EventEmitter,
    TreeItem: class {
      id?: string;
      description?: string;
      tooltip?: string;
      contextValue?: string;
      iconPath?: unknown;
      command?: unknown;
      constructor(
        public readonly label: string,
        public collapsibleState?: number,
      ) {}
    },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class {
      constructor(public readonly id: string) {}
    },
    ThemeColor: class {
      constructor(public readonly id: string) {}
    },
  };
});
vi.mock("../../services/config/settingsValidator", () => ({
  getValidatedSettingsGroup: () => ({
    runtimesUrl: "https://run.example",
    spacerUrl: "https://core.example",
    aiAgentsUrl: "https://run.example/",
  }),
}));

import {
  STUDIO_GROUP_KEYS,
  type StudioGroupKey,
  type StudioReads,
} from "../../products/agentStudio";
import type { Hosted, ProductNode } from "../../products/productNode";
import { StudioTreeProvider } from "../../providers/studioTreeProvider";
import {
  readStudioGroup,
  type StudioFetch,
} from "../../services/products/studio";

const AGENTS = "https://run.example/api/runtimes/v1/agents";
const SCENES = "https://core.example/api/spacer/v1/spaces/items/types/scene";
const BATTLES = "https://core.example/api/spacer/v1/spaces/items/types/battle";
const STAGES = "https://run.example/api/ai-agents/v1/agents/deployments";
const RANKINGS =
  "https://run.example/api/ai-agents/v1/battles/rankings?window=7d";

const signedIn = {
  isAuthenticated: () => true,
  getToken: () => "tok",
  userUid: () => "me",
};
const signedOut = {
  isAuthenticated: () => false,
  getToken: () => "",
  userUid: () => "",
};

const asked: { url: string; authorization: string | undefined }[] = [];
let answers: Record<string, { status: number; body: unknown }> = {};

const send: StudioFetch = async (url, init) => {
  asked.push({ url, authorization: init.headers.Authorization });
  const answer = answers[url] ?? { status: 404, body: {} };
  return {
    ok: answer.status >= 200 && answer.status < 300,
    status: answer.status,
    json: async () => answer.body,
  };
};

beforeEach(() => {
  asked.length = 0;
  answers = {
    [AGENTS]: {
      status: 200,
      body: {
        agents: [
          {
            uid: "a1",
            owner_uid: "me",
            name: "Mine",
            phase: "draft",
            definition: { versions: [] },
          },
          {
            uid: "demo",
            owner_uid: "datalayer",
            name: "Public demo",
            phase: "running",
            definition: { versions: [] },
          },
        ],
      },
    },
    [SCENES]: { status: 200, body: { items: [{ uid: "s1", name_t: "S" }] } },
    [BATTLES]: { status: 200, body: { items: [] } },
    [STAGES]: { status: 200, body: { deployments: [] } },
    [RANKINGS]: { status: 200, body: { success: true, battles: [] } },
  };
});

describe("the Agent Studio on Datalayer", () => {
  it("asks each group at the route its page reads, with the sign-in's token", async () => {
    for (const key of ["agents", "scenes", "stages", "battles"] as const) {
      expect((await readStudioGroup(signedIn, key, send)).state, key).toBe(
        "read",
      );
    }
    expect(asked).toEqual([
      { url: AGENTS, authorization: "Bearer tok" },
      { url: SCENES, authorization: "Bearer tok" },
      { url: STAGES, authorization: "Bearer tok" },
      { url: BATTLES, authorization: "Bearer tok" },
    ]);
  });

  it("lists the person's own agents, not the public demos", async () => {
    const read = await readStudioGroup(signedIn, "agents", send);
    expect(read).toMatchObject({ state: "read", value: [{ uid: "a1" }] });
    expect(read.state === "read" && read.value.length).toBe(1);
  });

  it("asks nothing of the person's while nobody is signed in", async () => {
    for (const key of ["agents", "scenes", "stages", "battles"] as const) {
      expect(await readStudioGroup(signedOut, key, send)).toEqual({
        state: "signed-out",
      });
    }
    expect(asked).toEqual([]);
  });

  it("reads the rankings signed out too, and sends them no token", async () => {
    expect(await readStudioGroup(signedOut, "rankings", send)).toEqual({
      state: "read",
      value: [],
    });
    await readStudioGroup(signedIn, "rankings", send);
    expect(asked).toEqual([
      { url: RANKINGS, authorization: undefined },
      { url: RANKINGS, authorization: undefined },
    ]);
  });

  it("says a refusal in the service's sentence, else its status", async () => {
    answers[AGENTS] = { status: 403, body: { detail: "Not yours." } };
    expect(await readStudioGroup(signedIn, "agents", send)).toEqual({
      state: "problem",
      problem: "Your agents could not be read: Not yours.",
    });
    answers[STAGES] = { status: 503, body: "down" };
    expect(await readStudioGroup(signedIn, "stages", send)).toEqual({
      state: "problem",
      problem: "Your stages could not be read: the service answered 503",
    });
    // The Spacer refuses with a 200 and `success: false`.
    answers[SCENES] = {
      status: 200,
      body: { success: false, message: "No space." },
    };
    expect(await readStudioGroup(signedIn, "scenes", send)).toEqual({
      state: "problem",
      problem: "Your scenes could not be read: No space.",
    });
  });

  it("says a request that could not be sent", async () => {
    const down: StudioFetch = async () => {
      throw new Error("fetch failed");
    };
    expect(await readStudioGroup(signedOut, "rankings", down)).toEqual({
      state: "problem",
      problem: "The rankings could not be read: fetch failed",
    });
  });

  it("says a failure, never an empty list, when an answer is not JSON", async () => {
    const garbled: StudioFetch = async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    });
    expect(await readStudioGroup(signedIn, "agents", garbled)).toEqual({
      state: "problem",
      problem:
        "Your agents could not be read: the service answered something that is not JSON",
    });
  });

  it("never says the token", async () => {
    answers[AGENTS] = { status: 401, body: {} };
    const said = JSON.stringify(
      await readStudioGroup(signedIn, "agents", send),
    );
    expect(said.includes("tok")).toBe(false);
  });
});

/** Lets the answers under way settle. */
const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

describe("the Agent Studio tree", () => {
  const build = (auth = signedIn) => {
    let who = auth;
    const reads: StudioGroupKey[] = [];
    const tree = new StudioTreeProvider(
      <K extends StudioGroupKey>(key: K): Promise<Hosted<StudioReads[K]>> => {
        reads.push(key);
        return readStudioGroup(who, key, send);
      },
    );
    let drawn = 0;
    tree.onDidChangeTreeData(() => {
      drawn += 1;
    });
    return {
      tree,
      reads,
      drawn: () => drawn,
      become: (next: typeof signedIn) => {
        who = next;
      },
    };
  };
  const labels = (rows: readonly ProductNode[]): string[] =>
    rows.map((row) => row.label);

  it("is the five groups, the person's agents open and the others closed", () => {
    const { tree, reads } = build();
    const groups = tree.getChildren();
    expect(labels(groups)).toEqual([
      "Agents",
      "Scenes",
      "Stages",
      "Battles",
      "Rankings",
    ]);
    expect(
      groups.map((group) => tree.getTreeItem(group).collapsibleState),
    ).toEqual([2, 1, 1, 1, 1]);
    // Nothing is asked before a group is opened.
    expect(reads).toEqual([]);
  });

  it("asks a group when it is first opened, says so meanwhile, then draws its answer", async () => {
    const { tree, reads, drawn } = build();
    const [agents, scenes] = tree.getChildren();
    expect(labels(tree.getChildren(agents))).toEqual(["Asking Datalayer…"]);
    expect(reads).toEqual(["agents"]);
    // Asked once, however often the group is drawn meanwhile.
    tree.getChildren(agents);
    expect(reads).toEqual(["agents"]);
    await settled();
    expect(drawn()).toBe(1);
    expect(labels(tree.getChildren(agents))).toEqual(["Mine"]);
    expect(reads).toEqual(["agents"]);
    // Another group is asked only when it is opened in turn.
    const [mine] = tree.getChildren(scenes);
    expect(labels(tree.getChildren(mine))).toEqual(["Asking Datalayer…"]);
    expect(reads).toEqual(["agents", "scenes"]);
    await settled();
    const [read] = tree.getChildren(scenes);
    expect(labels(tree.getChildren(read))).toEqual(["S"]);
  });

  it("says plainly when a group could not be read", async () => {
    answers[AGENTS] = { status: 500, body: { detail: "Operator is down." } };
    const { tree } = build();
    const [agents] = tree.getChildren();
    tree.getChildren(agents);
    await settled();
    const [row] = tree.getChildren(agents);
    expect(row?.label).toBe("Your agents could not be read: Operator is down.");
    expect(tree.getTreeItem(row!).contextValue).toBe("note-problem");
  });

  it("signed out, offers the sign-in for the person's and still reads the rankings", async () => {
    const { tree } = build(signedOut);
    const groups = tree.getChildren();
    for (const group of groups) {
      tree.getChildren(group);
    }
    await settled();
    expect(labels(tree.getChildren(groups[0]))).toEqual([
      "Sign in to see your agents",
    ]);
    expect(labels(tree.getChildren(groups[4]))).toEqual([
      "No Battle has been played in the last 7 days.",
    ]);
    expect(asked.map((one) => one.url)).toEqual([RANKINGS]);
  });

  it("drawn whole on the Home page, asks for nothing: a group not read says so", async () => {
    const { tree, reads } = build();
    const page = tree.asRead();
    const groups = page.getChildren() as ProductNode[];
    expect(labels(groups)).toEqual([
      "Agents",
      "Scenes",
      "Stages",
      "Battles",
      "Rankings",
    ]);
    for (const group of groups) {
      expect(labels(page.getChildren(group) as ProductNode[])).toEqual([
        "Not read yet: refresh, or open it in the Agent Studio view.",
      ]);
    }
    await settled();
    expect(reads).toEqual([]);
    expect(asked).toEqual([]);
    // What the view read is shown there too, and what it is asking for.
    tree.getChildren(groups[0]);
    expect(labels(page.getChildren(groups[0]) as ProductNode[])).toEqual([
      "Asking Datalayer…",
    ]);
    await settled();
    expect(labels(page.getChildren(groups[0]) as ProductNode[])).toEqual([
      "Mine",
    ]);
    expect(reads).toEqual(["agents"]);
  });

  it("reads the five groups when the page's refresh asks for them by name", async () => {
    const { tree, reads } = build();
    const page = tree.asRead();
    const groups = page.getChildren() as ProductNode[];
    const all = tree.readAll();
    expect(labels(page.getChildren(groups[4]) as ProductNode[])).toEqual([
      "Asking Datalayer…",
    ]);
    await all;
    expect([...reads].sort()).toEqual([...STUDIO_GROUP_KEYS].sort());
    expect(labels(page.getChildren(groups[0]) as ProductNode[])).toEqual([
      "Mine",
    ]);
    expect(labels(page.getChildren(groups[4]) as ProductNode[])).toEqual([
      "No Battle has been played in the last 7 days.",
    ]);
  });

  it("forgets every answer on a refresh: the person before is never shown", async () => {
    const { tree, reads, become, drawn } = build();
    const [agents] = tree.getChildren();
    tree.getChildren(agents);
    await settled();
    expect(tree.last("agents")?.state).toBe("read");
    become(signedOut);
    tree.refresh();
    expect(tree.last("agents")).toBeUndefined();
    expect(drawn()).toBe(2);
    // Drawn again, the open group is asked again, for who is signed in now.
    expect(labels(tree.getChildren(agents))).toEqual(["Asking Datalayer…"]);
    await settled();
    expect(labels(tree.getChildren(agents))).toEqual([
      "Sign in to see your agents",
    ]);
    expect(reads).toEqual(["agents", "agents"]);
    for (const key of STUDIO_GROUP_KEYS.slice(1)) {
      expect(tree.last(key), key).toBeUndefined();
    }
  });
});
