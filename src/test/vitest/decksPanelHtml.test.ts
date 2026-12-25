/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The deck view's page: one frame on the decks server's own origin, its
 * policy admitting that origin as a frame and nothing else, every value
 * escaped.
 */

import { describe, expect, it } from "vitest";

import {
  decksPanelHtml,
  escapeHtml,
  frameOriginOf,
} from "../../ui/decks/decksPanelHtml";

describe("the deck view", () => {
  it("frames the decks page from the server's own origin, and admits that origin only", () => {
    const html = decksPanelHtml(
      "http://127.0.0.1:41231/decks/q4",
      "Decks — project",
    );
    expect(html).toContain('<iframe src="http://127.0.0.1:41231/decks/q4"');
    expect(html).toContain(
      "default-src &#39;none&#39;; frame-src http://127.0.0.1:41231; style-src &#39;unsafe-inline&#39;",
    );
    expect(html).not.toContain("script-src");
    expect(html).toContain("<title>Decks — project</title>");
  });

  it("frames a forwarded address as its own origin", () => {
    expect(frameOriginOf("http://localhost:52011/decks/a")).toBe(
      "http://localhost:52011",
    );
  });

  it("refuses an address that is not http", () => {
    expect(() => decksPanelHtml("file:///etc/passwd", "x")).toThrow(
      /frames an http address/,
    );
  });

  it("escapes what it writes", () => {
    expect(escapeHtml(`"<a href='x'>&`)).toBe(
      "&quot;&lt;a href=&#39;x&#39;&gt;&amp;",
    );
    expect(decksPanelHtml("http://127.0.0.1:1/?a=1&b=<2>", "<b>")).toContain(
      'src="http://127.0.0.1:1/?a=1&amp;b=&lt;2&gt;"',
    );
  });
});
