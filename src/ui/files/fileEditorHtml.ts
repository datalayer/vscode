/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The page of a deck's or a spreadsheet's editor: one script of the
 * extension's own `dist`, under a content-security policy that names what
 * the editor needs and nothing else.
 *
 * A deck draws its own components (code the deck carries) in frames that
 * are sandboxed, of another origin and under a policy of their own
 * (`default-src 'none'`, scripts by a nonce the frame picks); a frame
 * written as `srcdoc` also takes the policy of the page that holds it, so
 * the deck's page admits inline scripts or those frames stay empty. The
 * spreadsheet's page admits its own scripts only.
 *
 * Pure: no `vscode`.
 *
 * @module ui/files/fileEditorHtml
 */

import { escapeHtml } from "../decks/decksPanelHtml";
import type { FileEditorPage } from "./fileEditorProtocol";

/** What the page is written from. */
export interface FileEditorHtmlInput {
  /** The kind's page. */
  readonly page: FileEditorPage;
  /** The script's address, as the webview loads it. */
  readonly scriptUri: string;
  /** The webview's own source (`webview.cspSource`). */
  readonly cspSource: string;
}

/**
 * The page's content-security policy.
 *
 * @param input - What the page is written from.
 *
 * @returns The policy's directives, in order.
 */
export function fileEditorPolicy(input: FileEditorHtmlInput): string[] {
  const { cspSource } = input;
  const policy = [
    "default-src 'none'",
    `style-src ${cspSource} 'unsafe-inline'`,
    `img-src ${cspSource} https: data: blob:`,
    `font-src ${cspSource} data:`,
  ];
  if (input.page.kind === "deck") {
    policy.push(
      `script-src ${cspSource} 'unsafe-inline'`,
      `media-src ${cspSource} https: data: blob:`,
      "worker-src blob:",
    );
  } else {
    policy.push(`script-src ${cspSource}`);
  }
  return policy;
}

/**
 * The editor's page.
 *
 * @param input - What the page is written from.
 *
 * @returns The document.
 */
export function fileEditorHtml(input: FileEditorHtmlInput): string {
  const csp = fileEditorPolicy(input).join("; ");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(input.page.title)}</title>
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; }
  body {
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    color: var(--vscode-foreground);
    background-color: var(--vscode-editor-background);
  }
  #root { width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="root" data-kind="${escapeHtml(input.page.kind)}"></div>
<script src="${escapeHtml(input.scriptUri)}"></script>
</body>
</html>`;
}
