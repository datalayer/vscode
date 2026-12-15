/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The ring of the three products on the Home page: the mode it is drawn in
 * for each of the editor's kinds of color theme, the editor's own grounds
 * and words in its palette, the product each step opens, and what the
 * extension ships for it (the drawing's package, the walkthrough's static
 * files, a page whose policy lets the ring's own style through and no
 * script without the nonce).
 */

import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";

import {
  editorPalette,
  productInksOf,
  RING_LINE,
  ringModeOf,
  STEP_PRODUCTS,
} from "../../../webview/home/ringPalette";

const root = resolve(__dirname, "../../..");

const base = {
  bg: "#FFFFFF",
  bgPanel: "#F8F8F8",
  textLight: "#3B3B3B",
  textMuted: "#616161",
  violet: "#7C3AED",
};

describe("the mode the ring is drawn in", () => {
  it("is light on a light theme", () => {
    expect(ringModeOf(["vscode-light"], "dark")).toBe("light");
  });

  it("is dark on a dark theme", () => {
    expect(ringModeOf(["vscode-dark"], "light")).toBe("dark");
  });

  it("is dark on a high contrast theme", () => {
    expect(ringModeOf(["vscode-high-contrast"], "light")).toBe("dark");
  });

  it("is light on a high contrast light theme", () => {
    expect(
      ringModeOf(
        ["vscode-high-contrast", "vscode-high-contrast-light"],
        "dark",
      ),
    ).toBe("light");
    expect(ringModeOf(["vscode-high-contrast-light"], "dark")).toBe("light");
  });

  it("is the page's own outside an editor", () => {
    expect(ringModeOf([], "dark")).toBe("dark");
    expect(ringModeOf(["something-else"], "light")).toBe("light");
  });
});

describe("the palette the ring is drawn in", () => {
  it("takes the editor's grounds and words, keeping the hues", () => {
    const variables: Record<string, string> = {
      "--vscode-editor-background": " #000000 ",
      "--vscode-foreground": "#ffffff",
      "--vscode-descriptionForeground": "#d4d4d4",
    };
    expect(editorPalette(base, (name) => variables[name] ?? "")).toEqual({
      bg: "#000000",
      bgPanel: "#000000",
      textLight: "#ffffff",
      textMuted: "#d4d4d4",
      violet: "#7C3AED",
    });
  });

  it("keeps its own value where the editor set none", () => {
    expect(editorPalette(base, () => "")).toEqual(base);
    expect(
      editorPalette(base, (name) =>
        name === "--vscode-foreground" ? "#111111" : "  ",
      ),
    ).toEqual({ ...base, textLight: "#111111" });
  });
});

describe("the steps and their products", () => {
  it("opens Agent Server from Serve, the two others by their name", () => {
    expect(STEP_PRODUCTS).toEqual({
      ready: "ready",
      studio: "studio",
      serve: "server",
    });
  });

  it("gives each product the ink of its step", () => {
    expect(productInksOf({ ready: "#a", studio: "#b", serve: "#c" })).toEqual({
      ready: "#a",
      studio: "#b",
      server: "#c",
    });
  });

  it("says the loop in one line", () => {
    expect(RING_LINE).toBe(
      "Ready measures, Studio builds, Serve answers, and what you serve is measured again.",
    );
  });
});

describe("what the extension ships for the ring", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(root, "package.json"), "utf8"),
  ) as {
    dependencies: Record<string, string>;
    contributes: {
      views: Record<string, { id: string }[]>;
      walkthroughs: {
        steps: {
          id: string;
          description: string;
          media: { image?: Record<string, string>; altText?: string };
        }[];
      }[];
    };
  };

  it("depends on the package the drawing comes from", () => {
    expect(manifest.dependencies["@datalayer/design"]).toBe("^1.0.18");
  });

  it("shows the static ring in the walkthrough, one file per kind of theme", () => {
    const step = manifest.contributes.walkthroughs[0]?.steps.find(
      (candidate) => candidate.id === "productsRing",
    );
    expect(step?.description).toContain(RING_LINE);
    expect(step?.media.altText).toBeTruthy();
    const image = step?.media.image ?? {};
    expect(Object.keys(image).sort()).toEqual([
      "dark",
      "hc",
      "hcLight",
      "light",
    ]);
    expect(image.hc).toBe(image.dark);
    expect(image.hcLight).toBe(image.light);
    for (const file of new Set(Object.values(image))) {
      expect(existsSync(resolve(root, file))).toBe(true);
      const drawing = readFileSync(resolve(root, file), "utf8");
      expect(drawing.startsWith("<svg")).toBe(true);
      expect(drawing).not.toMatch(/<script|href=|url\(\s*["']?https?:/);
    }
  });

  it("links the walkthrough's step to views the extension has", () => {
    const step = manifest.contributes.walkthroughs[0]?.steps.find(
      (candidate) => candidate.id === "productsRing",
    );
    const views = Object.values(manifest.contributes.views)
      .flat()
      .map((view) => view.id);
    const linked = [
      ...(step?.description ?? "").matchAll(/\(command:([\w.]+)\.focus\)/g),
    ].map((match) => match[1]);
    expect(linked).toEqual([
      "datalayerAgentReady",
      "datalayerAgentStudio",
      "datalayerAgentServer",
    ]);
    for (const view of linked) {
      expect(views).toContain(view);
    }
  });

  it("serves the Home page under a policy that lets inline style through and scripts by nonce only", () => {
    const template = readFileSync(
      resolve(root, "src/ui/templates/homeTemplate.ts"),
      "utf8",
    );
    expect(template).toContain("default-src 'none'");
    expect(template).toContain(
      "style-src ${webview.cspSource} 'unsafe-inline'",
    );
    expect(template).toContain("script-src 'nonce-${nonce}'");
    expect(template).not.toContain("'unsafe-eval'");
  });
});
