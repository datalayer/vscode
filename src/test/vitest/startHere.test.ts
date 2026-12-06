/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * *Start a coding agent here* (VSCODE VS-06), the pure part: what is kept
 * of the folder's own, what is refused, what is asked of the runtime, and
 * what the chat is handed.
 */

import { parseAgentspec } from "@datalayer/agent-runtimes/lib/agents/agents/agentspec";
import { describe, expect, it } from "vitest";

import { appHostOfSpec } from "../../chat/appChat";
import {
  agentIdOf,
  appPicks,
  blankHarnessApp,
  codingAgentOf,
  configureRequestOf,
  harnessPicks,
  instructionsFilesOf,
  isAgentSpec,
  keptSaid,
  ownInstructionsFiles,
  runtimeRefusal,
  startedSession,
} from "../../chat/startHere";
import { harnessesOf } from "../../services/localRuntime/harnessCheck";

const CATALOGUE = {
  harnesses: [
    {
      id: "claude-code",
      name: "Claude Code",
      acp: {
        command: "npx",
        args: ["-y", "@agentclientprotocol/claude-agent-acp@0.91.0"],
        load_session: true,
        modes: ["default", "plan"],
      },
      requires: { secrets: ["ANTHROPIC_API_KEY"], binaries: ["node", "git"] },
      terms: {
        served_to_third_parties: "api_key_only",
        licence:
          "Apache-2.0 (adapter); Anthropic Commercial Terms of Service (the agent)",
      },
      registered: {
        adapter: "@agentclientprotocol/claude-agent-acp",
        version: "0.91.0",
        credential: "ANTHROPIC_API_KEY",
        binaries: "Node 22, git",
      },
      capabilities: {
        resume: "load",
        fork_history: "replay",
        interrupt: true,
        steering: false,
        images: true,
        compaction: "own",
      },
      instructions_file: "CLAUDE.md",
    },
    {
      id: "codex",
      name: "Codex",
      acp: { command: "npx", args: [], load_session: false, modes: [] },
      requires: { secrets: ["OPENAI_API_KEY"], binaries: ["node"] },
      terms: { served_to_third_parties: "permitted", licence: "Apache-2.0" },
      registered: {
        adapter: "@zed-industries/codex-acp",
        version: "0.9.0",
        credential: "OPENAI_API_KEY",
        binaries: "Node 22",
      },
      capabilities: {
        resume: "replay",
        fork_history: "replay",
        interrupt: true,
        steering: false,
        images: false,
        compaction: "own",
      },
      instructions_file: "AGENTS.md",
    },
  ],
};

describe("the folder's own instructions files", () => {
  it("finds those present, in the conventional order", () => {
    expect(
      ownInstructionsFiles(["src", "AGENTS.md", "README.md", "CLAUDE.md"]),
    ).toEqual(["CLAUDE.md", "AGENTS.md"]);
    expect(ownInstructionsFiles(["src"])).toEqual([]);
  });

  it("reads each harness's instructions file from the catalogue", () => {
    expect(instructionsFilesOf(CATALOGUE)).toEqual({
      "claude-code": "CLAUDE.md",
      codex: "AGENTS.md",
    });
    expect(instructionsFilesOf({})).toEqual({});
  });

  it("says what is kept in the session's first line, and where the application's go", () => {
    const codex = { name: "Codex", instructionsFile: "AGENTS.md" };
    expect(keptSaid(["CLAUDE.md"], codex)).toBe(
      "Your CLAUDE.md is kept as it is. Codex is given the application's instructions as AGENTS.md, written by Datalayer, read-only.",
    );
    expect(keptSaid(["CLAUDE.md", "GEMINI.md"], codex)).toContain(
      "Your CLAUDE.md, GEMINI.md are kept as they are.",
    );
    expect(keptSaid([], codex)).toBe(
      "This folder has no instructions file of its own. Codex is given the application's instructions as AGENTS.md, written by Datalayer, read-only.",
    );
    // The folder's own file is the harness's: kept, the application's beside it (VS-23).
    const claude = { name: "Claude Code", instructionsFile: "CLAUDE.md" };
    expect(keptSaid(["CLAUDE.md"], claude)).toBe(
      "Your CLAUDE.md is kept as it is. Claude Code reads your CLAUDE.md as its own; the application's instructions are written beside it, as .datalayer/CLAUDE.md (read-only), and go to Claude Code ahead of the session's first prompt.",
    );
    expect(keptSaid(["CLAUDE.md"], { name: "X", instructionsFile: "" })).toBe(
      "Your CLAUDE.md is kept as it is.",
    );
  });
});

describe("the picks", () => {
  it("lists the harnesses with their credential and terms", () => {
    const picks = harnessPicks(harnessesOf(CATALOGUE));
    expect(picks.map((pick) => pick.id)).toEqual(["claude-code", "codex"]);
    expect(picks[0]?.label).toBe("Claude Code");
    expect(picks[0]?.description).toBe("takes ANTHROPIC_API_KEY");
    expect(picks[0]?.detail).toContain("Serving others: api key only");
    expect(picks[0]?.detail).toContain(
      "adapter @agentclientprotocol/claude-agent-acp 0.91.0",
    );
  });

  it("offers the blank harness agent first, then the folder's own", () => {
    const picks = appPicks({ id: "claude-code", name: "Claude Code" }, "repo", [
      {
        path: "apps/desk.yaml",
        spec: {
          schema: "agent/v1",
          id: "desk",
          name: "Desk",
          description: "A desk.",
        },
      },
    ]);
    expect(picks.map((pick) => pick.label)).toEqual([
      "Claude Code in this folder",
      "Desk",
    ]);
    expect(picks[0]?.path).toBe("");
    expect(picks[1]?.description).toBe("apps/desk.yaml");
    expect(picks[1]?.detail).toBe("A desk.");
  });

  it("takes an agent spec by its schema line, and nothing else", () => {
    expect(isAgentSpec("schema: agent/v1\nid: x\n")).toBe(true);
    expect(isAgentSpec("# a comment\nschema: 'agent/v1'\n")).toBe(true);
    // The retired Appspec schema is not an agent spec.
    expect(isAgentSpec("schema: loop.app/v1\n")).toBe(false);
    expect(isAgentSpec("schema: agent/v10\n")).toBe(false);
    expect(isAgentSpec("schema: agentXv1\n")).toBe(false);
    expect(isAgentSpec("")).toBe(false);
    // The root's schema decides: a comment after it is still agent/v1, and
    // agent/v1 said in a nested block does not make an Appspec one.
    expect(isAgentSpec("schema: agent/v1 # the spec\nid: x\n")).toBe(true);
    expect(
      isAgentSpec(
        "schema: loop.app/v1\nnotes: |\n  schema: agent/v1\nextra:\n  schema: agent/v1\n",
      ),
    ).toBe(false);
    expect(isAgentSpec("schema: [unclosed\n")).toBe(false);
  });
});

describe("the blank harness agent", () => {
  const app = blankHarnessApp({ id: "codex", name: "Codex" }, "repo");

  it("is an agent/v1 spec extending the harness's coding agent, in the folder", () => {
    expect(app.schema).toBe("agent/v1");
    expect(app.id).toBe("vscode-codex");
    expect(app.extends).toBe("coding-agent-codex");
    expect(codingAgentOf("claude-code")).toBe("coding-agent-claude-code");
    expect(app.name).toBe("Codex in repo");
    expect(app.system_prompt_append).toContain("open folder only");
    expect(app).not.toHaveProperty("agent");
    expect(app).not.toHaveProperty("instructions");
  });

  it("reads as agent-runtimes reads an agent/v1 spec, without a problem", () => {
    const { problems } = parseAgentspec(app);
    expect(problems).toEqual([]);
  });

  it("does reading and editing, asks before deleting and running, passes the open file", () => {
    const rules = app.rules as { applies_to: string; behaviour: string }[];
    const behaviour = Object.fromEntries(
      rules.map((rule) => [rule.applies_to, rule.behaviour]),
    );
    expect(behaviour).toEqual({
      read: "do_it",
      write: "do_it",
      delete: "ask_first",
      execute: "ask_first",
      host_context: "do_it",
    });
    const host = appHostOfSpec(app);
    expect(host.context).toEqual(["page"]);
    expect(host.user).toBe("claimed");
    expect(host.name).toBe("Codex in repo");
  });

  it("keeps the record whole", () => {
    expect((app.record as { include: string[] }).include).toContain("diffs");
    expect((app.record as { include: string[] }).include).toContain(
      "terminals",
    );
  });
});

describe("the requests", () => {
  it("configures the agent spec and names the agent made", () => {
    const spec = { schema: "agent/v1", id: "x" };
    expect(configureRequestOf(spec)).toEqual({ agentspec: spec });
    expect(agentIdOf({ agent_id: "default" })).toBe("default");
    expect(agentIdOf({ id: "chat" })).toBe("chat");
    expect(agentIdOf({})).toBe("default");
  });

  it("says the runtime's refusal in a sentence", () => {
    expect(
      runtimeRefusal(
        "Configuring the application",
        422,
        '{"detail":{"problems":["No agent named x.","Its model is unknown."]}}',
      ),
    ).toBe(
      "Configuring the application was refused by the local runtime (422): No agent named x. Its model is unknown.",
    );
    expect(
      runtimeRefusal(
        "Opening the session",
        404,
        '{"detail":"There is no agent default on this runtime."}',
      ),
    ).toContain("(404): There is no agent default on this runtime.");
    expect(runtimeRefusal("Opening the session", 502, "Bad Gateway")).toBe(
      "Opening the session was refused by the local runtime (502): Bad Gateway",
    );
    expect(runtimeRefusal("Opening the session", 500, "")).toBe(
      "Opening the session was refused by the local runtime (500).",
    );
  });
});

describe("what the chat is handed", () => {
  it("opens the session at the local place with the file's host terms", () => {
    const spec = blankHarnessApp(
      { id: "claude-code", name: "Claude Code" },
      "repo",
    );
    const started = startedSession({
      folder: "/home/me/repo",
      folderName: "repo",
      url: "http://127.0.0.1:41231",
      uid: "01J0CHAT0000000000000000BB",
      agentId: "default",
      agentUid: "01J0AGENT000000000000000AA",
      spec,
      host: appHostOfSpec(spec),
    });
    expect(started.place).toEqual({
      kind: "local",
      folder: "/home/me/repo",
      folderName: "repo",
      url: "http://127.0.0.1:41231",
    });
    expect(started.uid).toBe("01J0CHAT0000000000000000BB");
    expect(started.agentUid).toBe("01J0AGENT000000000000000AA");
    expect(started.address).toBe(
      "01J0AGENT000000000000000AA:01J0CHAT0000000000000000BB",
    );
    expect(started.agent).toBe("default");
    expect(started.state).toBe("open");
    expect(started.title).toBe("Claude Code in repo");
    expect(started.agentspecUid).toBe("");
    expect(started.host.context).toEqual(["page"]);
  });
});
