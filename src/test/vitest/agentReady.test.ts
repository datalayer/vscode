/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready, the pure part: the engine's `report.json` read as it is
 * written, the view's rows built from it, the failed checks named on the
 * files they are about, the address typed, the engine's command lines.
 */

import { describe, expect, it } from "vitest";

import {
  auditArguments,
  auditedSentence,
  auditOf,
  fixArguments,
  folderAudit,
  generateFilesArguments,
  READY_MISSING_SENTENCE,
  readyFindings,
  readyNodes,
  readySiteOf,
  scoreSaid,
  servesAt,
  siteUrlOf,
  workspaceAudit,
} from "../../products/agentReady";
import { unknownCommand } from "../../products/productNode";

/** A check as the engine's `CheckResult.to_dict` writes it. */
const check = (
  id: string,
  layer: string,
  status: string,
  more: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  name: id,
  layer,
  status,
  score: status === "pass" ? 5 : 0,
  maxScore: 5,
  details: `${id} details.`,
  recommendation: `Fix ${id}.`,
  tier: "recommended",
  bonus: false,
  specUrl: "",
  naReason: "",
  estScoreGain: status === "pass" ? 0 : 4.2,
  evidence: [],
  closedByAgentServer: false,
  ...more,
});

/** A report as `agent ready audit` saves it (`Audit.to_dict`). */
const report = (
  domain = "shop.example.com",
  score = 47,
): Record<string, unknown> => ({
  url: `https://${domain}`,
  domain,
  reports: [
    {
      auditor: "agent-ready",
      auditorName: "Agent Ready",
      auditorVersion: "0.0.7",
      url: `https://${domain}`,
      finalUrl: `https://${domain}/`,
      domain,
      score,
      scoreMax: 100,
      grade: "D",
      verdict: "Agents can find the site, and little more.",
      summary: "12 of 31 checks pass.",
      scannedAt: "2026-12-15T09:00:00+00:00",
      durationMs: 4200,
      layers: [
        {
          id: "discovery",
          name: "Discovery",
          question: "Can an agent find you?",
          weight: 20,
          score: 9,
          maxScore: 20,
          percent: 45,
          checks: [
            check("robots-txt", "discovery", "fail", {
              name: "robots.txt",
              details: "The site serves no robots.txt.",
              recommendation: "Publish a robots.txt that lets AI crawlers in.",
              specUrl: "https://www.rfc-editor.org/rfc/rfc9309",
              closedByAgentServer: true,
            }),
            check("sitemap", "discovery", "pass"),
            check("npm-sdk-package", "discovery", "na"),
          ],
        },
        {
          id: "accessibility",
          name: "Accessibility",
          question: "Can an agent read you?",
          weight: 30,
          score: 12,
          maxScore: 30,
          percent: 40,
          checks: [
            check("llms-txt", "accessibility", "warning", {
              name: "llms.txt",
              details: "llms.txt is there, without links.",
              recommendation: "",
            }),
            check("content-in-html", "accessibility", "fail"),
          ],
        },
        {
          id: "usability",
          name: "Usability",
          question: "Can an agent use you?",
          weight: 35,
          score: 0,
          maxScore: 35,
          percent: 0,
          checks: [
            check("mcp-server", "usability", "fail", {
              closedByAgentServer: true,
            }),
          ],
        },
        {
          id: "payments",
          name: "Payments",
          question: "Can an agent pay you?",
          weight: 15,
          score: 0,
          maxScore: 0,
          percent: null,
          checks: [check("x402", "payments", "na", { bonus: true })],
        },
      ],
      topFixes: [
        {
          id: "mcp-server",
          layer: "usability",
          name: "MCP server",
          estScoreGain: 8.8,
          bonus: false,
          recommendation: "Serve an MCP server made of your API.",
          closedByAgentServer: true,
        },
        {
          id: "content-in-html",
          layer: "accessibility",
          name: "Content in the first HTML",
          estScoreGain: 6,
          bonus: false,
          recommendation: "Render the content on the server.",
          closedByAgentServer: false,
        },
      ],
      notes: [],
      reportUrl: "",
      scoreWithAgentServer: 63,
    },
    { auditor: "ax", auditorName: "ax", url: "", domain, score: 99 },
  ],
  failures: {},
  files: [
    {
      path: "/llms.txt",
      state: "published",
      reason: "Served already.",
      url: "",
    },
    {
      path: "/.well-known/api-catalog",
      state: "not_drafted",
      reason: "No OpenAPI description was found on the site to point to.",
      url: "",
    },
  ],
});

describe("the engine's report", () => {
  it("is read as the engine's own audit, the first of its reports", () => {
    const audit = auditOf(report());
    expect(audit.domain).toBe("shop.example.com");
    expect(audit.score).toBe(47);
    expect(audit.scoreWithAgentServer).toBe(63);
    expect(audit.layers.map((layer) => layer.id)).toEqual([
      "discovery",
      "accessibility",
      "usability",
      "payments",
    ]);
    expect(audit.layers[3]?.percent).toBeNull();
    expect(audit.topFixes[0]).toMatchObject({
      id: "mcp-server",
      estScoreGain: 8.8,
      closedByAgentServer: true,
    });
    expect(audit.files.map((file) => file.state)).toEqual([
      "published",
      "not_drafted",
    ]);
  });

  it("keeps null when an agent server would not raise the score", () => {
    const data = report();
    (data.reports as Record<string, unknown>[])[0]!.scoreWithAgentServer = null;
    expect(auditOf(data).scoreWithAgentServer).toBeNull();
  });

  it("refuses a file that is not a report, in a sentence", () => {
    expect(readySiteOf("/w/agent-ready-reports/x", "{nope")).toEqual({
      folder: "/w/agent-ready-reports/x",
      problem:
        "/w/agent-ready-reports/x/report.json is not a report of Agent Ready: it is not JSON.",
    });
    expect(readySiteOf("/r", JSON.stringify({ audits: [] }))).toEqual({
      folder: "/r",
      problem:
        "/r/report.json is not a report of Agent Ready: it has no site or no audit.",
    });
    const strange = report();
    (
      (strange.reports as Record<string, unknown>[])[0]!.layers as Record<
        string,
        unknown
      >[]
    )[0]!.id = "magic";
    expect(readySiteOf("/r", JSON.stringify(strange))).toMatchObject({
      problem: expect.stringContaining('it names the layer "magic"'),
    });
  });
});

describe("the view's rows", () => {
  const folder = "/w/agent-ready-reports/shop.example.com";
  const rows = readyNodes([readySiteOf(folder, JSON.stringify(report()))]);

  it("show a site with its score, opened by a click on its report", () => {
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      label: "shop.example.com",
      description: "47/100 · D",
      context: "ready-site",
      command: { id: "datalayer.agentReady.openReport" },
      target: { folder, url: "https://shop.example.com" },
    });
  });

  it("say the score with an agent server, then the fixes, most valuable first", () => {
    const [withServer, fixes] = rows[0]?.children ?? [];
    expect(withServer).toMatchObject({
      label: "With an agent server",
      description: "63/100 · +16 pts",
    });
    expect(fixes).toMatchObject({
      label: "Fix first",
      description: "2 · +14.8 pts",
      context: "ready-fixes",
      target: { folder },
    });
    expect(fixes?.children?.map((fix) => fix.description)).toEqual([
      "+8.8 pts · an agent server closes it",
      "+6 pts",
    ]);
  });

  it("list the four layers, each with the checks that apply", () => {
    const checks = (rows[0]?.children ?? []).find((row) =>
      row.id.endsWith(":checks"),
    );
    expect(checks).toMatchObject({
      label: "Checks",
      description: "1 of 5 passed",
      icon: "checklist",
    });
    const layers = checks?.children ?? [];
    expect(layers.map((layer) => layer.icon)).toEqual([
      "search",
      "book",
      "tools",
      "credit-card",
    ]);
    expect(layers.map((layer) => [layer.label, layer.description])).toEqual([
      ["Discovery", "45% · weight 20"],
      ["Accessibility", "40% · weight 30"],
      ["Usability", "0% · weight 35"],
      ["Payments", "does not apply"],
    ]);
    const discovery = layers[0]?.children ?? [];
    expect(discovery.map((row) => row.label)).toEqual([
      "robots.txt",
      "sitemap",
    ]);
    expect(discovery[0]).toMatchObject({
      description: "failed · 0/5 · an agent server closes it",
      icon: "error",
      context: "ready-check-spec",
      target: { specUrl: "https://www.rfc-editor.org/rfc/rfc9309" },
    });
    expect(discovery[1]).toMatchObject({
      description: "passed · 5/5",
      icon: "pass",
      context: "ready-check",
    });
    expect(layers[3]?.children).toEqual([]);
  });

  it("list the files agents look for, a file not drafted said missing", () => {
    const files = (rows[0]?.children ?? []).find((row) =>
      row.id.endsWith(":files"),
    );
    expect(files).toMatchObject({
      label: "Files agents look for",
      description: "1 of 2 to publish",
      context: "ready-files",
    });
    expect((rows[0]?.children ?? []).map((row) => row.label)).toEqual([
      "With an agent server",
      "Fix first",
      "Files agents look for",
      "Checks",
    ]);
    expect(files?.children?.map((row) => [row.label, row.description])).toEqual(
      [
        ["/llms.txt", "published"],
        ["/.well-known/api-catalog", "missing"],
      ],
    );
  });

  it("put the lowest score first, and a report not read in one row", () => {
    const many = readyNodes([
      readySiteOf("/w/r/b", JSON.stringify(report("b.example", 80))),
      readySiteOf("/w/r/broken", "[]"),
      readySiteOf("/w/r/a", JSON.stringify(report("a.example", 30))),
    ]);
    expect(many.map((row) => row.label)).toEqual([
      "a.example",
      "b.example",
      "/w/r/broken/report.json is not a report of Agent Ready: it has no site or no audit.",
    ]);
    expect(many[2]).toMatchObject({ icon: "warning", context: "note-problem" });
  });

  it("are none without a report: the view then offers the audit", () => {
    expect(readyNodes([])).toEqual([]);
  });
});

describe("what a report found, on the workspace's files", () => {
  const audit = auditOf(report());

  it("names each failed or partial check that is about one file", () => {
    expect(readyFindings(audit)).toEqual([
      {
        file: "robots.txt",
        checkId: "robots-txt",
        severity: "error",
        message:
          "robots.txt (shop.example.com, +4.2 pts): The site serves no robots.txt. Publish a robots.txt that lets AI crawlers in.",
        specUrl: "https://www.rfc-editor.org/rfc/rfc9309",
      },
      {
        file: "llms.txt",
        checkId: "llms-txt",
        severity: "warning",
        message:
          "llms.txt (shop.example.com, +4.2 pts): llms.txt is there, without links.",
        specUrl: "",
      },
    ]);
  });

  it("takes a file wherever the source keeps it, by the path it is served at", () => {
    expect(servesAt("robots.txt", "robots.txt")).toBe(true);
    expect(servesAt("public/robots.txt", "robots.txt")).toBe(true);
    expect(servesAt("public/not-robots.txt", "robots.txt")).toBe(false);
    expect(
      servesAt("static/.well-known/api-catalog", ".well-known/api-catalog"),
    ).toBe(true);
  });

  it("is about the site the setting names, else the only one audited", () => {
    const other = auditOf(report("other.example", 70));
    expect(workspaceAudit([audit], "")).toBe(audit);
    expect(workspaceAudit([audit, other], "")).toBeUndefined();
    expect(workspaceAudit([audit, other], "https://other.example")).toBe(other);
    expect(workspaceAudit([audit, other], "shop.example.com")).toBe(audit);
    expect(workspaceAudit([audit], "https://nowhere.example")).toBeUndefined();
    expect(workspaceAudit([], "")).toBeUndefined();
  });

  it("in a workspace of several folders, is each folder's own site, read with that folder's setting", () => {
    const other = auditOf(report("other.example", 70));
    const sites = [
      { folder: "/w/shop/agent-ready-reports/shop.example.com", audit },
      { folder: "/w/other/agent-ready-reports/other.example", audit: other },
      { folder: "/w/other/agent-ready-reports/broken", problem: "not JSON" },
    ];
    // Neither folder's only audit is hidden by the other folder's.
    expect(folderAudit(sites, "/w/shop", "")).toBe(audit);
    expect(folderAudit(sites, "/w/other/", "")).toBe(other);
    // A folder's setting names a site among its own reports only.
    expect(folderAudit(sites, "/w/shop", "https://other.example")).toBe(
      undefined,
    );
    expect(folderAudit(sites, "/w/other", "https://other.example")).toBe(other);
    // A folder with no report says nothing, whatever the others hold.
    expect(folderAudit(sites, "/w/docs", "")).toBeUndefined();
    expect(folderAudit(sites, "/w", "")).toBeUndefined();
    // Windows paths compare the same way.
    expect(
      folderAudit(
        [
          {
            folder: "c:\\w\\shop\\agent-ready-reports\\shop.example.com",
            audit,
          },
        ],
        "c:\\w\\shop",
        "",
      ),
    ).toBe(audit);
  });
});

describe("the address typed", () => {
  it("is taken as typed, a bare domain over https", () => {
    expect(siteUrlOf(" https://example.com ")).toEqual({
      url: "https://example.com",
    });
    expect(siteUrlOf("example.com")).toEqual({ url: "https://example.com" });
    expect(siteUrlOf("http://localhost:3000")).toEqual({
      url: "http://localhost:3000",
    });
  });

  it("is refused in a sentence when it is not a website's", () => {
    expect(siteUrlOf("")).toEqual({
      refused: "Type the address of the website to audit.",
    });
    expect(siteUrlOf("ftp://example.com")).toEqual({
      refused:
        "ftp://example.com is not the address of a website: it starts with http:// or https://.",
    });
    expect(siteUrlOf("my site")).toEqual({
      refused: "my site is not the address of a website.",
    });
  });
});

describe("the engine's command lines and sentences", () => {
  it("are the engine's own commands", () => {
    expect(
      auditArguments("https://example.com", "/w/agent-ready-reports"),
    ).toEqual([
      "ready",
      "audit",
      "https://example.com",
      "--out",
      "/w/agent-ready-reports",
    ]);
    expect(fixArguments("/w/agent-ready-reports/example.com")).toEqual([
      "ready",
      "fix",
      "/w/agent-ready-reports/example.com",
    ]);
    expect(
      generateFilesArguments("https://example.com", "/w/agent-ready-files"),
    ).toEqual([
      "ready",
      "generate-files",
      "https://example.com",
      "--out",
      "/w/agent-ready-files",
    ]);
  });

  it("say the score, with the one an agent server would give", () => {
    const audit = auditOf(report());
    expect(scoreSaid(audit)).toBe("47/100 · D");
    expect(auditedSentence(audit)).toBe(
      "shop.example.com scores 47/100 · D for AI agents. With an agent server on the site: 63/100.",
    );
    expect(
      auditedSentence({ ...audit, scoreWithAgentServer: null, grade: "" }),
    ).toBe("shop.example.com scores 47/100 for AI agents.");
  });

  it("name the install line when agent has no ready command", () => {
    expect(
      unknownCommand(
        ["Usage: agent [OPTIONS]", "No such command 'ready'."],
        "ready",
      ),
    ).toBe(true);
    expect(unknownCommand(["Score 47/100"], "ready")).toBe(false);
    // Beside agent: in agent's own uv tool environment, never another one.
    expect(READY_MISSING_SENTENCE).toContain(
      "uv tool install 'agent-runtimes[shield]' --with datalayer_agent_ready",
    );
  });
});
