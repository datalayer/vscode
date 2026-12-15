/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready and Agent Server on Datalayer as the extension asks them,
 * over a stub `fetch`: nothing asked while signed out, every read a GET to
 * the ai-agents address with the sign-in's token, the slow parts held
 * between reads, a refusal said in the service's sentence, and the only
 * requests that write being the ones a person asks for by name.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../services/config/settingsValidator", () => ({
  getValidatedSettingsGroup: () => ({
    aiAgentsUrl: "https://datalayer.example/",
  }),
}));

import {
  answerHostedApproval,
  HostedServerReader,
  readHostedReady,
  startHostedAudit,
} from "../../services/products/hosted";

interface Asked {
  method: string;
  url: string;
  authorization: string;
  body: unknown;
}

const asked: Asked[] = [];
interface Answer {
  status: number;
  body: unknown;
}
let answers: Record<string, Answer | ((url: string) => Answer)> = {};

/** The value of a query parameter of an asked address. */
const queryOf = (url: string, name: string): string | null =>
  new URL(url).searchParams.get(name);

const READY = "https://datalayer.example/api/ai-agents/v1/ready";
const SERVER = "https://datalayer.example/api/ai-agents/v1/server";

const signedIn = { isAuthenticated: () => true, getToken: () => "tok" };
const signedOut = { isAuthenticated: () => false, getToken: () => "" };

beforeEach(() => {
  asked.length = 0;
  answers = {
    [`${READY}/sites`]: { status: 200, body: { sites: [] } },
    [`${READY}/audits`]: { status: 200, body: { audits: [] } },
    [`${SERVER}/approvals`]: {
      status: 200,
      body: { items: [{ id: "h1", status: "pending" }], next_cursor: null },
    },
    [`${SERVER}/tools`]: {
      status: 200,
      body: {
        items: [],
        changeable: null,
        approvalSubject: "",
        sourcesError: null,
        evaluatedAt: "",
      },
    },
    [`${SERVER}/sites`]: { status: 200, body: { sites: [], connected: false } },
  };
  vi.stubGlobal(
    "fetch",
    async (
      url: string,
      init: RequestInit & { headers: Record<string, string> },
    ) => {
      asked.push({
        method: init.method ?? "GET",
        url,
        authorization: init.headers.Authorization ?? "",
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      const found = answers[url.split("?")[0] ?? ""] ?? {
        status: 404,
        body: { detail: "No such route." },
      };
      const answer = typeof found === "function" ? found(url) : found;
      return {
        ok: answer.status >= 200 && answer.status < 300,
        status: answer.status,
        json: async () => answer.body,
      };
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Agent Ready on Datalayer, asked", () => {
  it("asks nothing while signed out", async () => {
    expect(await readHostedReady(signedOut)).toEqual({ state: "signed-out" });
    expect(asked).toEqual([]);
  });

  it("reads the websites and the audits with the sign-in's token, and only reads", async () => {
    expect(await readHostedReady(signedIn)).toEqual({
      state: "read",
      value: { sites: [], audits: [] },
    });
    expect(asked.map((one) => [one.method, one.url])).toEqual([
      ["GET", `${READY}/sites`],
      ["GET", `${READY}/audits`],
    ]);
    expect(asked.every((one) => one.authorization === "Bearer tok")).toBe(true);
  });

  it("says the service's sentence when it refuses", async () => {
    answers[`${READY}/sites`] = {
      status: 403,
      body: { detail: "Agent Ready is not part of your plan." },
    };
    expect(await readHostedReady(signedIn)).toEqual({
      state: "problem",
      problem: "Agent Ready is not part of your plan.",
    });
  });

  it("starts an audit only when asked to, at the website's own route", async () => {
    answers[`${READY}/sites/s%2F1/audits`] = {
      status: 200,
      body: { audit: { uid: "a1", state: "running" } },
    };
    await startHostedAudit(signedIn, "s/1");
    expect(asked.map((one) => [one.method, one.url])).toEqual([
      ["POST", `${READY}/sites/s%2F1/audits`],
    ]);
  });
});

describe("Agent Server on Datalayer, asked", () => {
  it("asks nothing while signed out", async () => {
    expect(await new HostedServerReader(signedOut).read()).toEqual({
      state: "signed-out",
    });
    expect(asked).toEqual([]);
  });

  it("reads each part with a GET; a part refused says why and hides no other", async () => {
    const read = await new HostedServerReader(signedIn).read();
    expect(asked.every((one) => one.method === "GET")).toBe(true);
    expect(asked.map((one) => one.url.split("?")[0]).sort()).toEqual([
      `${SERVER}/approvals`,
      `${SERVER}/sites`,
      `${SERVER}/tools`,
      `${SERVER}/traffic`,
    ]);
    expect(read).toMatchObject({
      state: "read",
      value: {
        approvals: { value: [{ id: "h1" }] },
        tools: { value: [] },
        sites: { value: [] },
        traffic: { problem: expect.stringContaining("No such route.") },
      },
    });
  });

  it("asks the waiting calls at each read, the slow parts again only once forgotten", async () => {
    const reader = new HostedServerReader(signedIn);
    await reader.read();
    asked.length = 0;
    await reader.read();
    expect(asked.map((one) => one.url.split("?")[0])).toEqual([
      `${SERVER}/approvals`,
    ]);
    asked.length = 0;
    reader.forget();
    await reader.read();
    expect(asked).toHaveLength(4);
  });

  it("follows the cursors of the waiting calls to the last page", async () => {
    answers[`${SERVER}/approvals`] = (url) => {
      const cursor = queryOf(url, "cursor");
      return {
        status: 200,
        body:
          cursor === null
            ? { items: [{ id: "h1" }, { id: "h2" }], next_cursor: "c1" }
            : cursor === "c1"
              ? { items: [{ id: "h3" }], next_cursor: "c2" }
              : { items: [{ id: "h4" }], next_cursor: null },
      };
    };
    const read = await new HostedServerReader(signedIn).read();
    expect(read).toMatchObject({
      state: "read",
      value: {
        approvals: {
          value: [{ id: "h1" }, { id: "h2" }, { id: "h3" }, { id: "h4" }],
        },
      },
    });
    expect(read.state === "read" && read.value.approvalsMore).toBeFalsy();
    expect(
      asked
        .filter((one) => one.url.startsWith(`${SERVER}/approvals`))
        .map((one) => [queryOf(one.url, "status"), queryOf(one.url, "cursor")]),
    ).toEqual([
      ["pending", null],
      ["pending", "c1"],
      ["pending", "c2"],
    ]);
  });

  it("stops at a thousand waiting calls, and says more wait", async () => {
    let pages = 0;
    answers[`${SERVER}/approvals`] = () => {
      pages += 1;
      return {
        status: 200,
        body: {
          items: Array.from({ length: 50 }, (_, index) => ({
            id: `h${pages}-${index}`,
          })),
          next_cursor: `c${pages}`,
        },
      };
    };
    const read = await new HostedServerReader(signedIn).read();
    expect(pages).toBe(20);
    expect(
      read.state === "read" &&
        "value" in read.value.approvals &&
        read.value.approvals.value.length,
    ).toBe(1000);
    expect(read.state === "read" && read.value.approvalsMore).toBe(true);
  });

  it("asks every tool, those of the connected sources included, and says why when they could not be read", async () => {
    answers[`${SERVER}/tools`] = {
      status: 200,
      body: {
        items: [{ name: "search", server: "source-1" }],
        changeable: null,
        approvalSubject: "",
        sourcesError: "One source did not answer.",
        evaluatedAt: "",
      },
    };
    const read = await new HostedServerReader(signedIn).read();
    const tools = asked.find((one) => one.url.startsWith(`${SERVER}/tools`));
    expect(queryOf(tools?.url ?? "", "sources")).toBeNull();
    expect(read).toMatchObject({
      state: "read",
      value: {
        tools: { value: [{ name: "search", server: "source-1" }] },
        sourcesProblem: "One source did not answer.",
      },
    });
  });

  it("holds no slow part asked before it was told to forget: the next read asks again", async () => {
    const reader = new HostedServerReader(signedIn);
    // The sign-in changes while the first read is under way.
    const first = reader.read();
    reader.forget();
    await first;
    asked.length = 0;
    await reader.read();
    expect(asked.map((one) => one.url.split("?")[0]).sort()).toEqual([
      `${SERVER}/approvals`,
      `${SERVER}/sites`,
      `${SERVER}/tools`,
      `${SERVER}/traffic`,
    ]);
  });

  it("settles a held call only when asked to, allow for a grant and deny for a refusal", async () => {
    answers[`${SERVER}/approvals/h1/resolve`] = { status: 200, body: {} };
    await answerHostedApproval(signedIn, "h1", "grant");
    await answerHostedApproval(signedIn, "h1", "refuse");
    expect(asked.map((one) => one.method)).toEqual(["POST", "POST"]);
    expect(
      asked.map((one) => (one.body as { outcome?: string }).outcome),
    ).toEqual(["allow", "deny"]);
  });
});
