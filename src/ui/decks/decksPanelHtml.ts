/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The deck view's page: one iframe on the decks server's own origin, and
 * nothing of the webview's. The decks server's MCP server answers a page
 * of its own origin only (`Origin` equal to its loopback `Host`), so the
 * page is never proxied through the webview's origin: the webview frames
 * the server's address (`vscode.env.asExternalUri` of it, the same address
 * on a local machine, a forwarded one on a remote — still loopback, still
 * its own origin), and its content-security policy admits that one origin
 * as a frame and nothing else.
 *
 * Pure: no `vscode`.
 *
 * @module ui/decks/decksPanelHtml
 */

/**
 * A value made safe inside a double-quoted attribute or text.
 *
 * @param value - The text.
 *
 * @returns It with `&`, `<`, `>`, `"` and `'` escaped.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * The origin an address is framed from, refused unless it is http(s).
 *
 * @param src - The address framed.
 *
 * @returns Its origin.
 *
 * @throws Error when it is not an http(s) address.
 */
export function frameOriginOf(src: string): string {
  const url = new URL(src);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`A deck view frames an http address, not ${src}.`);
  }
  return url.origin;
}

/**
 * The deck view's HTML: the decks page in a frame that fills the panel.
 *
 * @param src - The page's address, on the server's own origin.
 * @param title - The panel's title, for the frame's name.
 *
 * @returns The document.
 */
export function decksPanelHtml(src: string, title: string): string {
  const origin = frameOriginOf(src);
  const csp = [
    "default-src 'none'",
    `frame-src ${origin}`,
    "style-src 'unsafe-inline'",
  ].join("; ");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style>
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; }
  iframe { border: 0; width: 100%; height: 100%; display: block; }
</style>
</head>
<body>
<iframe src="${escapeHtml(src)}" title="${escapeHtml(title)}" allow="clipboard-read; clipboard-write"></iframe>
</body>
</html>`;
}
