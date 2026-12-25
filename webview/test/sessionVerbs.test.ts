/// <reference types="vitest/globals" />

/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The verbs' pure parts: which runtime answers for a session, the
 * swap's choices and what is said before and after, the export's file name,
 * the refusal shown as the runtime said it, what a fork and an import
 * answered, the extension's own two entries.
 */

import { sessionRowOf } from "@datalayer/agent-runtimes/lib/portable/activity";
import {
  agentSessionInfoOf,
  RuntimeRefusal,
} from "@datalayer/agent-runtimes/lib/portable/sessions";

import {
  CHAT_CANNOT_OPEN_SENTENCE,
  exportFileName,
  forkedSaid,
  importedSaid,
  localSessionFolder,
  OPEN_SESSION_COMMAND,
  openSessionRequestOf,
  refusalShown,
  sessionTargetOf,
  studioPlaysUrl,
  swapChoicesOf,
  swappedSaid,
  swapSentence,
} from "../../src/chat/sessionVerbs";

const AGENT = "01J0AGENT000000000000000AA";
const FORKED = "01J0FRK0000000000000000000";

const RUNTIMES = [
  {
    uid: "01m5d3e8",
    runtimeName: "ai-agents-pool-abc",
    ingress: "https://run1.datalayer.run/jupyter/server/ai-agents-pool-abc",
  },
];

describe("which runtime answers", () => {
  it("sends a local session's verbs to its runtime, unsigned", () => {
    expect(
      sessionTargetOf(
        {
          kind: "local",
          folder: "/p",
          folderName: "p",
          url: "http://127.0.0.1:41231/",
        },
        { uid: "s", runsOn: { kind: "runtime", uid: "local" }, state: "open" },
        RUNTIMES,
      ),
    ).toEqual({ baseUrl: "http://127.0.0.1:41231", signed: false });
  });

  it("sends a Datalayer session's verbs to the runtime it runs on, signed", () => {
    expect(
      sessionTargetOf(
        { kind: "datalayer" },
        {
          uid: "s",
          runsOn: { kind: "runtime", uid: "01m5d3e8" },
          state: "open",
        },
        RUNTIMES,
      ),
    ).toEqual({
      baseUrl: "https://run1.datalayer.run/agent-runtimes/ai-agents-pool-abc",
      signed: true,
    });
  });

  it("refuses in a sentence a session on no runtime, on a stranger's, or on a team run", () => {
    expect(
      sessionTargetOf(
        { kind: "datalayer" },
        { uid: "s", runsOn: null, state: "paused" },
        RUNTIMES,
      ),
    ).toContain("on no runtime now (paused)");
    expect(
      sessionTargetOf(
        { kind: "datalayer" },
        { uid: "s", runsOn: { kind: "runtime", uid: "gone" }, state: "open" },
        RUNTIMES,
      ),
    ).toContain("runtime gone, which is not one of yours now");
    expect(
      sessionTargetOf(
        { kind: "datalayer" },
        {
          uid: "s",
          runsOn: { kind: "team_run", executionId: "run-1", seat: "runner" },
          state: "open",
        },
        RUNTIMES,
      ),
    ).toContain("seat of team run run-1");
    expect(
      sessionTargetOf(
        { kind: "datalayer" },
        {
          uid: "s",
          runsOn: { kind: "agentcore", arn: "arn:aws:bedrock:agent/1" },
          state: "open",
        },
        RUNTIMES,
      ),
    ).toContain("runs on AWS AgentCore (arn:aws:bedrock:agent/1)");
  });
});

describe("the swap", () => {
  const LIBRARY = [
    {
      id: "shield-mvp-claude-code",
      name: "Shield MVP (Claude Code)",
      harness: "claude-code",
    },
    { id: "shield-mvp-codex", name: "Shield MVP (Codex)", harness: "codex" },
    { id: "notes-assistant", name: "" },
  ];

  it("offers every agent of the library but the one bound, a harness said", () => {
    expect(swapChoicesOf(LIBRARY, "shield-mvp-claude-code")).toEqual([
      {
        agent: "shield-mvp-codex",
        label: "Shield MVP (Codex)",
        description: "shield-mvp-codex · harness codex",
      },
      {
        agent: "notes-assistant",
        label: "notes-assistant",
        description: "notes-assistant",
      },
    ]);
    expect(swapChoicesOf({ not: "a list" }, "x")).toEqual([]);
  });

  it("says what is about to happen before, and the runtime's sentence after", () => {
    expect(
      swapSentence(
        { uid: "e67a52b2", agent: "shield-mvp-claude-code", turns: 4 },
        "shield-mvp-codex",
      ),
    ).toContain(
      "was with shield-mvp-claude-code for 4 turns; from here it goes on with shield-mvp-codex",
    );
    expect(
      swappedSaid({
        agent: "shield-mvp-codex",
        said: "This conversation was with Claude Code until turn 4; from here it is with Codex.",
      }),
    ).toBe(
      "Swapped to shield-mvp-codex. This conversation was with Claude Code until turn 4; from here it is with Codex.",
    );
  });
});

describe("the fork, the export, the import", () => {
  const info = (raw: Record<string, unknown>) =>
    agentSessionInfoOf({
      agent_uid: AGENT,
      session_uid: FORKED,
      state: "open",
      ...raw,
    });

  it("says what a fork answered", () => {
    expect(forkedSaid(info({}))).toBe(
      `Forked as ${AGENT}:${FORKED}, open: the source goes on as it was.`,
    );
  });

  it("names the export file after the session's address, else its uid", () => {
    expect(exportFileName({ uid: FORKED, address: `${AGENT}:${FORKED}` })).toBe(
      `${AGENT}-${FORKED}.conversation.json`,
    );
    expect(exportFileName({ uid: "e67a52b2", address: "" })).toBe(
      "e67a52b2.conversation.json",
    );
  });

  it("shows a refusal as the runtime said it, and says what an import answered", () => {
    const refused = new RuntimeRefusal(
      409,
      "Session e67a52b2 is answering turn 5: swap it when the turn is over, or interrupt it first.",
    );
    expect(refusalShown(refused)).toBe(
      "Session e67a52b2 is answering turn 5: swap it when the turn is over, or interrupt it first.",
    );
    expect(refusalShown(new Error("fetch failed"))).toBe("fetch failed");
    expect(importedSaid(info({ turns: 4 }))).toBe(
      `Imported as ${AGENT}:${FORKED} (open, 4 turns).`,
    );
  });
});

describe("the extension's own entries", () => {
  it("opens the agent's Plays and reveals the folder a local session's agent keeps", () => {
    expect(studioPlaysUrl("spec-1")).toBe(
      "https://datalayer.ai/agents/plays?app=spec-1",
    );
    expect(localSessionFolder("/home/ada/", AGENT)).toBe(
      `/home/ada/.datalayer/agent-runtimes/sessions/${AGENT}`,
    );
    expect(localSessionFolder("/home/ada", AGENT, "/tmp/sessions/")).toBe(
      `/tmp/sessions/${AGENT}`,
    );
  });

  it("names the chat's command and what is said when it is not there", () => {
    expect(OPEN_SESSION_COMMAND).toBe(
      "datalayer.internal.agentChat.openSession",
    );
    expect(CHAT_CANNOT_OPEN_SENTENCE).toContain("cannot open a session");
  });
});

describe("the request that opens a listed session", () => {
  it("says its place, address, agent and the runtime it runs on", () => {
    const row = sessionRowOf({
      uid: "S1",
      agent_uid: AGENT,
      agentspec_uid: "spec-1",
      agent: "writer",
      title: "A talk",
      state: "paused",
      runs_on: { kind: "runtime", uid: "01m5d3e8" },
    });
    expect(openSessionRequestOf({ kind: "datalayer" }, row)).toEqual({
      place: { kind: "datalayer" },
      uid: "S1",
      address: `${AGENT}:S1`,
      agentUid: AGENT,
      agent: "writer",
      title: "A talk",
      state: "paused",
      agentspecUid: "spec-1",
      runtimeUid: "01m5d3e8",
    });
  });

  it("names the team run of a seat", () => {
    const row = sessionRowOf({
      uid: "S2",
      state: "open",
      runs_on: { kind: "team_run", execution_id: "exec-1", seat: "writer" },
    });
    expect(openSessionRequestOf({ kind: "datalayer" }, row)).toMatchObject({
      uid: "S2",
      agentUid: "",
      teamRun: "exec-1",
    });
    expect(openSessionRequestOf({ kind: "datalayer" }, row)).not.toHaveProperty(
      "address",
    );
  });
});
