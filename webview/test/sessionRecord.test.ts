/// <reference types="vitest/globals" />

/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * A session the chat cannot talk to (a team run's seat, a session on no
 * runtime of the picker), read-only: where it is (the Operator's session,
 * through Runtimes), its conversation read from the runtime that holds it or
 * from what ai-agents keeps, the transcript its export makes, and the
 * question it waits on.
 */

import {
  operatorSessionOf,
  operatorSessionUrl,
  pendingQuestionOf,
  readSessionConversation,
  transcriptOfExport,
} from "../../src/chat/sessionRecord";

const AGENT = "01JAGENT0000000000000000AA";
const SESSION = "01JSESS00000000000000000BB";
const ADDRESS = `${AGENT}:${SESSION}`;

const MESSAGES = [
  {
    kind: "request",
    parts: [
      { part_kind: "system-prompt", content: "You are helpful." },
      { part_kind: "user-prompt", content: "Fix the tests" },
    ],
  },
  {
    kind: "response",
    parts: [
      { part_kind: "text", content: "Looking." },
      {
        part_kind: "tool-call",
        tool_name: "edit",
        args: { path: "a.py" },
        tool_call_id: "c1",
      },
      {
        part_kind: "tool-call",
        tool_name: "write",
        args: '{"file_path": "b.py"}',
        tool_call_id: "c2",
      },
    ],
  },
  {
    kind: "request",
    parts: [{ part_kind: "tool-return", tool_name: "edit", content: "ok" }],
  },
  {
    kind: "response",
    parts: [{ part_kind: "text", content: "Done: two fixed." }],
  },
];

const exportOf = (messages: unknown[], extra: object = {}) => ({
  address: ADDRESS,
  agent_uid: AGENT,
  session_uid: SESSION,
  details: {},
  revision: "r1",
  messages,
  usage: {},
  ...extra,
});

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** A `fetch` answering by URL, and the calls it saw. */
function fakeFetch(routes: Record<string, () => Response>) {
  const calls: Array<{ url: string; authorization: string }> = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, authorization: headers.Authorization ?? "" });
    const route = routes[url];
    return route ? route() : json(404, { detail: `No route ${url}` });
  }) as typeof fetch;
  return { fetcher, calls };
}

const RUNTIMES_URL = "https://run1.datalayer.run";
const AI_AGENTS_URL = "https://core1.datalayer.run";
const RUNTIME_BASE = "https://run1.datalayer.run/agent-runtimes/pod-1";
const OPERATOR = `${RUNTIMES_URL}/api/runtimes/v1/sessions/${SESSION}`;
const KEPT = `${AI_AGENTS_URL}/api/ai-agents/v1/agents/sessions/${encodeURIComponent(ADDRESS)}/conversation`;
const LIVE = `${RUNTIME_BASE}/api/v1/agents/${AGENT}/sessions/${SESSION}`;

const operator = (state: string, runtimeUid: string) => () =>
  json(200, {
    success: true,
    session: {
      session_uid: SESSION,
      agent_uid: AGENT,
      address: ADDRESS,
      state,
      runtime_uid: runtimeUid,
      placement: { engine: "datalayer", runtimeUid },
      title: "Fix",
      turns: 1,
      usage: {},
    },
  });

const runtimes = [
  { uid: "rt-1", ingress: RUNTIME_BASE, token: "runtime-token" },
  {
    uid: "rt-local",
    ingress: "http://127.0.0.1:9",
    token: "",
    place: "local" as const,
  },
];

describe("a session's conversation read in the chat", () => {
  it("finds where the session is at the Operator's session, through Runtimes", () => {
    expect(operatorSessionUrl(`${RUNTIMES_URL}/`, SESSION)).toBe(OPERATOR);
    expect(
      operatorSessionOf({
        session: {
          agent_uid: AGENT.toLowerCase(),
          session_uid: SESSION,
          state: "paused",
          placement: { runtimeUid: "rt-2" },
        },
      }),
    ).toEqual({
      address: ADDRESS,
      agentUid: AGENT,
      sessionUid: SESSION,
      state: "paused",
      runtimeUid: "rt-2",
      title: "",
    });
    expect(() => operatorSessionOf({ success: true })).toThrow(
      "Runtimes answered no session.",
    );
  });

  it("makes the person's words, the agent's answers and the tool calls, in order", () => {
    expect(transcriptOfExport(MESSAGES)).toEqual([
      { who: "person", text: "Fix the tests" },
      { who: "agent", text: "Looking." },
      { who: "tool", text: "edit a.py" },
      { who: "tool", text: "write b.py" },
      { who: "agent", text: "Done: two fixed." },
    ]);
  });

  it("leaves out what the runtime told the application before the person's words", () => {
    expect(
      transcriptOfExport([
        {
          kind: "request",
          parts: [
            {
              part_kind: "user-prompt",
              content:
                "<asked-for>from a personal agent</asked-for> The question",
            },
          ],
        },
      ]),
    ).toEqual([{ who: "person", text: "The question" }]);
  });

  it("draws a long tool call in one short line", () => {
    const [line] = transcriptOfExport([
      {
        kind: "response",
        parts: [
          {
            part_kind: "tool-call",
            tool_name: "bash",
            args: { command: `echo ${"x".repeat(300)}\nls` },
          },
        ],
      },
    ]);
    expect(line!.text.length).toBe(120);
    expect(line!.text).not.toContain("\n");
    expect(line!.text.endsWith("…")).toBe(true);
  });

  it("refuses an export with no messages", () => {
    expect(() => transcriptOfExport(undefined)).toThrow(
      "The session's conversation came with no messages.",
    );
    expect(transcriptOfExport([])).toEqual([]);
  });

  it("says the question waited on only while the runtime says the turn waits", () => {
    const asked = [
      { who: "person" as const, text: "Book it" },
      { who: "tool" as const, text: "search" },
      { who: "agent" as const, text: "Which day? (Monday or Tuesday)" },
    ];
    expect(pendingQuestionOf(asked, "waiting")).toBe(
      "Which day? (Monday or Tuesday)",
    );
    expect(pendingQuestionOf(asked, "idle")).toBe(null);
    expect(pendingQuestionOf(asked, "")).toBe(null);
    expect(pendingQuestionOf(asked.slice(0, 1), "waiting")).toBe(null);
  });

  it("reads an open session from the runtime that holds it, with its token", async () => {
    const { fetcher, calls } = fakeFetch({
      [OPERATOR]: operator("open", "rt-1"),
      [`${LIVE}/conversation`]: () =>
        json(
          200,
          exportOf([
            ...MESSAGES,
            {
              kind: "response",
              parts: [{ part_kind: "text", content: "Which file next?" }],
            },
          ]),
        ),
      [LIVE]: () =>
        json(200, {
          agent_uid: AGENT,
          session_uid: SESSION,
          state: "open",
          turn: "waiting",
        }),
    });
    const read = await readSessionConversation({
      uid: SESSION,
      runtimesUrl: RUNTIMES_URL,
      aiAgentsUrl: AI_AGENTS_URL,
      token: "person-token",
      runtimes,
      fetch: fetcher,
    });
    expect(read.kind).toBe("live");
    expect(read.lines.at(-1)).toEqual({
      who: "agent",
      text: "Which file next?",
    });
    expect(read.question).toBe("Which file next?");
    expect(calls[0]).toEqual({
      url: OPERATOR,
      authorization: "Bearer person-token",
    });
    expect(
      calls
        .filter((call) => call.url.startsWith(RUNTIME_BASE))
        .map((call) => call.authorization),
    ).toEqual(["Bearer runtime-token", "Bearer runtime-token"]);
  });

  it("reads a paused session, or one open on a runtime not listed, from what ai-agents keeps", async () => {
    for (const [state, runtimeUid] of [
      ["paused", ""],
      ["open", "rt-elsewhere"],
    ]) {
      const { fetcher, calls } = fakeFetch({
        [OPERATOR]: operator(state!, runtimeUid!),
        [KEPT]: () => json(200, exportOf(MESSAGES, { kind: "paused" })),
      });
      const read = await readSessionConversation({
        uid: SESSION,
        runtimesUrl: RUNTIMES_URL,
        aiAgentsUrl: AI_AGENTS_URL,
        token: "person-token",
        runtimes,
        fetch: fetcher,
      });
      expect(read).toEqual({
        kind: "paused",
        lines: transcriptOfExport(MESSAGES),
        question: null,
      });
      expect(calls.at(-1)).toEqual({
        url: KEPT,
        authorization: "Bearer person-token",
      });
    }
  });

  it("reads an ended session, no longer the Operator's, by the address its row gave", async () => {
    const { fetcher } = fakeFetch({
      [KEPT]: () => json(200, exportOf(MESSAGES, { kind: "ended" })),
    });
    const read = await readSessionConversation({
      uid: SESSION,
      address: ADDRESS,
      runtimesUrl: RUNTIMES_URL,
      aiAgentsUrl: AI_AGENTS_URL,
      token: "person-token",
      runtimes,
      fetch: fetcher,
    });
    expect(read.kind).toBe("ended");
    expect(read.lines).toHaveLength(5);
  });

  it("says so when the session is not the Operator's and names no address", async () => {
    const { fetcher } = fakeFetch({});
    await expect(
      readSessionConversation({
        uid: SESSION,
        runtimesUrl: RUNTIMES_URL,
        aiAgentsUrl: AI_AGENTS_URL,
        token: "person-token",
        runtimes,
        fetch: fetcher,
      }),
    ).rejects.toThrow(
      `Session ${SESSION} is neither open nor paused, and names no agent: its conversation cannot be read.`,
    );
  });

  it("says Runtimes' sentence when it refuses", async () => {
    const { fetcher } = fakeFetch({
      [OPERATOR]: () => json(403, { detail: "Not yours." }),
    });
    await expect(
      readSessionConversation({
        uid: SESSION,
        address: ADDRESS,
        runtimesUrl: RUNTIMES_URL,
        aiAgentsUrl: AI_AGENTS_URL,
        token: "person-token",
        runtimes,
        fetch: fetcher,
      }),
    ).rejects.toThrow("Not yours.");
  });
});
