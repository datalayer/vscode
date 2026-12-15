/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * Agent Ready from the editor: *Datalayer Agent Ready: Audit a Website* runs the
 * open-source engine on this machine (`agent ready audit <url>`), which
 * reads the site's public pages as an agent does and writes its report under
 * `agent-ready-reports/<domain>/` of the workspace folder. The Agent Ready
 * view lists each audited site with its score, the fixes that count most,
 * the four layers and their checks; a site's row opens its report, audits it
 * again, asks the engine for the prompt that tells a coding agent what to
 * fix (`agent ready fix`) and drafts the files agents look for
 * (`agent ready generate-files`).
 *
 * The site a workspace folder is the source of (that folder's
 * `datalayer.agentReady.url`, else the only site audited in it) has its
 * failed checks said on the files they are about, when the folder holds them: `robots.txt`, `llms.txt`,
 * `sitemap.xml`, the `.well-known` files. The reports are read again when
 * one is written, by this command or from a terminal.
 *
 * @module commands/agentReady
 */

import * as path from "path";
import * as vscode from "vscode";

import {
  auditArguments,
  auditedSentence,
  fixArguments,
  folderAudit,
  generateFilesArguments,
  READY_FILES_DIR,
  READY_MISSING_SENTENCE,
  READY_REPORTS_DIR,
  type ReadyAudit,
  readyFindings,
  type ReadySite,
  readySiteOf,
  servesAt,
  siteUrlOf,
} from "../products/agentReady";
import {
  hostedAuditRunning,
  type HostedReady,
} from "../products/agentReadyHosted";
import {
  type Hosted,
  type ProductNode,
  unknownCommand,
} from "../products/productNode";
import { getValidatedSettingsGroup } from "../services/config/settingsValidator";
import type { LocalRuntimeService } from "../services/localRuntime/localRuntimeService";
import {
  type AgentCommandResult,
  lastLine,
  runAgent,
  workFolder,
} from "../services/products/agentCommand";
import type { Reading } from "../services/products/reading";

/** How often the websites are read again while an audit runs on Datalayer. */
const HOSTED_AUDIT_EVERY_MS = 10_000;
/** How many times at most: five minutes. */
const HOSTED_AUDIT_TRIES = 30;

/** The folders a site's source is never looked for in. */
const NOT_SOURCE = `**/{node_modules,.git,${READY_REPORTS_DIR},${READY_FILES_DIR}}/**`;

/**
 * The reports of the engine in the workspace, each read.
 *
 * @returns Each audited site, or the sentence why its report could not be read.
 */
export async function readReadySites(): Promise<ReadySite[]> {
  const sites: ReadySite[] = [];
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    const reports = await vscode.workspace.findFiles(
      new vscode.RelativePattern(folder, `${READY_REPORTS_DIR}/*/report.json`),
    );
    for (const report of reports) {
      const content = Buffer.from(
        await vscode.workspace.fs.readFile(report),
      ).toString("utf8");
      sites.push(readySiteOf(path.dirname(report.fsPath), content));
    }
  }
  return sites;
}

/**
 * Says the failed checks on the files they are about, one workspace folder
 * at a time: a folder's site is the one its own setting names, else the
 * only one audited in it, and its checks are said on that folder's files
 * only.
 *
 * @param diagnostics - The collection the findings go to.
 * @param sites - The reports read.
 */
export async function sayFindings(
  diagnostics: vscode.DiagnosticCollection,
  sites: readonly ReadySite[],
): Promise<void> {
  const byFile = new Map<string, vscode.Diagnostic[]>();
  const uris = new Map<string, vscode.Uri>();
  for (const folder of vscode.workspace.workspaceFolders ?? []) {
    const settingUrl = vscode.workspace
      .getConfiguration("datalayer.agentReady", folder.uri)
      .get<unknown>("url");
    const audit = folderAudit(
      sites,
      folder.uri.fsPath,
      typeof settingUrl === "string" ? settingUrl : "",
    );
    for (const finding of audit ? readyFindings(audit) : []) {
      const found = await vscode.workspace.findFiles(
        new vscode.RelativePattern(folder, `**/${finding.file}`),
        NOT_SOURCE,
        20,
      );
      for (const uri of found) {
        const relative = path.relative(folder.uri.fsPath, uri.fsPath);
        if (!servesAt(relative.replace(/\\/g, "/"), finding.file)) {
          continue;
        }
        const diagnostic = new vscode.Diagnostic(
          new vscode.Range(0, 0, 0, 0),
          finding.message,
          finding.severity === "error"
            ? vscode.DiagnosticSeverity.Error
            : vscode.DiagnosticSeverity.Warning,
        );
        diagnostic.source = "Agent Ready";
        diagnostic.code = finding.specUrl
          ? {
              value: finding.checkId,
              target: vscode.Uri.parse(finding.specUrl),
            }
          : finding.checkId;
        const key = uri.toString();
        uris.set(key, uri);
        byFile.set(key, [...(byFile.get(key) ?? []), diagnostic]);
      }
    }
  }
  diagnostics.clear();
  for (const [key, found] of byFile) {
    const uri = uris.get(key);
    if (uri) {
      diagnostics.set(uri, found);
    }
  }
}

/** What the commands need. */
export interface AgentReadyServices {
  /** Where `agent` is. */
  localRuntimes: LocalRuntimeService;
  /** The engine's reports in the workspace, as last read. */
  reports: Reading<ReadySite[]>;
  /** Agent Ready on Datalayer. */
  hosted: {
    /** What Datalayer last answered, shared with the view. */
    reading: Reading<Hosted<HostedReady>>;
    /** Starts an audit of a website there, asked by a person. */
    audit: (siteUid: string) => Promise<void>;
  };
}

/**
 * Registers Agent Ready's commands, its diagnostics and the watch on its reports.
 *
 * @param context - The extension context.
 * @param services - Where `agent` is, the reports' shared reading and Agent Ready on Datalayer.
 */
export function registerAgentReadyCommands(
  context: vscode.ExtensionContext,
  services: AgentReadyServices,
): void {
  const { localRuntimes, reports, hosted } = services;
  const output = vscode.window.createOutputChannel("Datalayer: Agent Ready");
  const diagnostics = vscode.languages.createDiagnosticCollection(
    "datalayer-agent-ready",
  );
  const watcher = vscode.workspace.createFileSystemWatcher(
    `**/${READY_REPORTS_DIR}/*/report.json`,
  );

  const readAgain = (): Promise<ReadySite[]> => reports.read();
  const readQuietly = (): void => {
    readAgain().catch((error: unknown) => {
      output.appendLine(error instanceof Error ? error.message : String(error));
    });
  };
  const sayQuietly = (sites: readonly ReadySite[]): void => {
    sayFindings(diagnostics, sites).catch((error: unknown) => {
      output.appendLine(error instanceof Error ? error.message : String(error));
    });
  };

  /**
   * Runs an `agent ready` command under a notification, its lines in the channel.
   *
   * @param title - What the notification says while it runs.
   * @param args - The arguments after `agent`.
   * @param cwd - Where it runs.
   *
   * @returns What it printed and its exit code.
   *
   * @throws Error when the engine is not installed beside `agent`.
   */
  const run = async (
    title: string,
    args: string[],
    cwd: string,
  ): Promise<AgentCommandResult> => {
    output.appendLine(`$ agent ${args.join(" ")}`);
    const result = await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title,
        cancellable: true,
      },
      (_progress, token) =>
        runAgent(localRuntimes, args, {
          cwd,
          token,
          onLine: (line) => output.appendLine(line),
        }),
    );
    if (unknownCommand([...result.stdout, ...result.stderr], "ready")) {
      throw new Error(READY_MISSING_SENTENCE);
    }
    return result;
  };

  /**
   * The audited site a command acts on: the row's, else the one picked.
   *
   * @param node - The row the command was run on, when it was.
   *
   * @returns The site's report folder and audit, or undefined when none was chosen.
   */
  const siteOf = async (
    node?: ProductNode,
  ): Promise<{ folder: string; audit: ReadyAudit } | undefined> => {
    const read = (await reports.current()).flatMap((site) =>
      "audit" in site ? [site] : [],
    );
    const named = read.find((site) => site.folder === node?.target?.folder);
    if (named) {
      return named;
    }
    if (read.length === 0) {
      void vscode.window.showInformationMessage(
        "No website was audited in this workspace yet: run Datalayer Agent Ready: Audit a Website first.",
      );
      return undefined;
    }
    if (read.length === 1) {
      return read[0];
    }
    const picked = await vscode.window.showQuickPick(
      read.map((site) => ({
        label: site.audit.domain,
        description: `${site.audit.score}/${site.audit.scoreMax}`,
        site,
      })),
      { placeHolder: "Which website?" },
    );
    return picked?.site;
  };

  /**
   * The workspace folder a report folder is in.
   *
   * @param reportFolder - `…/agent-ready-reports/<domain>`.
   *
   * @returns The folder the engine ran in.
   */
  const rootOf = (reportFolder: string): string =>
    path.dirname(path.dirname(reportFolder));

  const guarded =
    <A extends unknown[]>(action: (...args: A) => Promise<void>) =>
    async (...args: A): Promise<void> => {
      try {
        await action(...args);
      } catch (error) {
        const sentence = error instanceof Error ? error.message : String(error);
        output.appendLine(sentence);
        void vscode.window.showErrorMessage(sentence);
      }
    };

  /**
   * Audits a website on Datalayer: the row's, else the one picked among
   * those followed there. The websites are read again until it has finished.
   *
   * @param node - The row the command was run on, when it was.
   */
  const auditOnDatalayer = async (node?: ProductNode): Promise<void> => {
    let siteUid = node?.target?.siteUid;
    let domain = node?.target?.domain ?? "";
    if (!siteUid) {
      const read = await hosted.reading.read();
      if (read.state !== "read") {
        void vscode.window.showInformationMessage(
          read.state === "problem"
            ? read.problem
            : "Sign in to Datalayer to audit a website you follow there.",
        );
        return;
      }
      const picked = await vscode.window.showQuickPick(
        read.value.sites.map((site) => ({
          label: site.domain,
          description: site.url,
          uid: site.uid,
        })),
        { placeHolder: "Which website, among those you follow on Datalayer?" },
      );
      if (!picked) {
        return;
      }
      siteUid = picked.uid;
      domain = picked.label;
    }
    await hosted.audit(siteUid);
    void vscode.window.showInformationMessage(
      `Datalayer audits ${domain || "the website"} now: its score shows in Agent Ready when it is done.`,
    );
    for (let tried = 0; tried < HOSTED_AUDIT_TRIES; tried += 1) {
      if (!hostedAuditRunning(await hosted.reading.read())) {
        return;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, HOSTED_AUDIT_EVERY_MS),
      );
    }
  };

  const audit = async (node?: ProductNode): Promise<void> => {
    let url = node?.target?.url;
    let root = node?.target?.folder ? rootOf(node.target.folder) : undefined;
    if (!root) {
      const folder = await workFolder(
        "Open a folder first: the audit's report is written in it.",
        "Which folder is the report written in?",
      );
      if (!folder) {
        return;
      }
      root = folder.uri.fsPath;
    }
    if (!url) {
      const typed = await vscode.window.showInputBox({
        title: "Agent Ready: audit a website",
        prompt:
          "The website to audit: how well an AI agent can find, read, use and pay it. A site on localhost is audited like any other.",
        placeHolder: "https://example.com",
        value: getValidatedSettingsGroup("agentReady").url,
        validateInput: (value) => {
          const checked = siteUrlOf(value);
          return "refused" in checked ? checked.refused : undefined;
        },
      });
      const checked = siteUrlOf(typed ?? "");
      if (typed === undefined || "refused" in checked) {
        return;
      }
      url = checked.url;
    }
    const result = await run(
      `Auditing ${url} for AI agents…`,
      auditArguments(url, path.join(root, READY_REPORTS_DIR)),
      root,
    );
    if (result.code === null) {
      return;
    }
    if (result.code !== 0) {
      throw new Error(
        `The audit of ${url} did not finish (exit ${result.code}): ${lastLine(result) || "its output is in the Datalayer: Agent Ready channel"}`,
      );
    }
    const sites = await readAgain();
    const audited = sites.find(
      (site) => "audit" in site && site.audit.url === url,
    );
    await vscode.commands.executeCommand("datalayerAgentReady.focus");
    if (audited && "audit" in audited) {
      const picked = await vscode.window.showInformationMessage(
        auditedSentence(audited.audit),
        "Open the Report",
      );
      if (picked) {
        await openReport(audited.folder);
      }
    }
  };

  const openReport = async (folder: string): Promise<void> => {
    await vscode.commands.executeCommand(
      "markdown.showPreview",
      vscode.Uri.file(path.join(folder, "report.md")),
    );
  };

  const fix = async (node?: ProductNode): Promise<void> => {
    const site = await siteOf(node);
    if (!site) {
      return;
    }
    const result = await run(
      `Writing the prompt that fixes ${site.audit.domain}…`,
      fixArguments(site.folder),
      rootOf(site.folder),
    );
    if (result.code !== 0) {
      if (result.code !== null) {
        throw new Error(
          `The prompt could not be written (exit ${result.code}): ${lastLine(result)}`,
        );
      }
      return;
    }
    const document = await vscode.workspace.openTextDocument({
      language: "markdown",
      content: `${result.stdout.join("\n")}\n`,
    });
    await vscode.window.showTextDocument(document, { preview: false });
  };

  const generateFiles = async (node?: ProductNode): Promise<void> => {
    const site = await siteOf(node);
    if (!site) {
      return;
    }
    const root = rootOf(site.folder);
    const result = await run(
      `Drafting the files agents look for on ${site.audit.domain}…`,
      generateFilesArguments(site.audit.url, path.join(root, READY_FILES_DIR)),
      root,
    );
    if (result.code === null) {
      return;
    }
    if (result.code !== 0) {
      throw new Error(
        `The files were not drafted (exit ${result.code}): ${lastLine(result)}`,
      );
    }
    output.show(true);
    const picked = await vscode.window.showInformationMessage(
      `The drafts are under ${READY_FILES_DIR}/: read each, publish it at its path on ${site.audit.domain}, then audit again.`,
      "Show the Folder",
    );
    if (picked) {
      await vscode.commands.executeCommand(
        "revealInExplorer",
        vscode.Uri.file(path.join(root, READY_FILES_DIR)),
      );
    }
  };

  context.subscriptions.push(
    output,
    diagnostics,
    watcher,
    watcher.onDidCreate(readQuietly),
    watcher.onDidChange(readQuietly),
    watcher.onDidDelete(readQuietly),
    reports.onDidRead(sayQuietly),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("datalayer.agentReady")) {
        sayQuietly(reports.last ?? []);
      }
    }),
    vscode.commands.registerCommand(
      "datalayer.agentReady.audit",
      guarded(audit),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentReady.refresh",
      guarded(async () => {
        await Promise.all([readAgain(), hosted.reading.read()]);
      }),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentReady.auditOnDatalayer",
      guarded(auditOnDatalayer),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentReady.openReport",
      guarded(async (node?: ProductNode) => {
        const site = await siteOf(node);
        if (site) {
          await openReport(site.folder);
        }
      }),
    ),
    vscode.commands.registerCommand("datalayer.agentReady.fix", guarded(fix)),
    vscode.commands.registerCommand(
      "datalayer.agentReady.generateFiles",
      guarded(generateFiles),
    ),
    vscode.commands.registerCommand(
      "datalayer.agentReady.openSpec",
      guarded(async (node?: ProductNode) => {
        const specUrl = node?.target?.specUrl;
        if (specUrl) {
          await vscode.env.openExternal(vscode.Uri.parse(specUrl));
        }
      }),
    ),
  );
  // What the reports found is said on the files once, at start.
  readQuietly();
}
