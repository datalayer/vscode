/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The colours the ring of the three products is drawn in, the pure part.
 * Its hues are those of Datalayer's `vscode` palette, light or dark; its
 * grounds and its words are the editor's own, read from the `--vscode-*`
 * variables the editor sets on the page, so the ring sits on any color
 * theme, high contrast included.
 *
 * Pure: no React, no DOM. `ProductsRing` reads the page and draws.
 *
 * @module home/ringPalette
 */

import type { ProductKey } from "../../src/products/overview";

/** A step of the ring, in the order the loop runs. */
export type RingStep = "ready" | "studio" | "serve";

/** The product each step of the ring stands for. */
export const STEP_PRODUCTS: Record<RingStep, ProductKey> = {
  ready: "ready",
  studio: "studio",
  serve: "server",
};

/** The line beside the ring. */
export const RING_LINE =
  "Ready measures, Studio builds, Serve answers, and what you serve is measured again.";

/** Under this width the ring drops the verbs under its steps. */
export const RING_VERBS_FROM_PX = 300;

/**
 * Whether the editor's color theme is a light one, from the classes it sets
 * on the page's body: `vscode-light` and `vscode-high-contrast-light` are
 * light, `vscode-dark` and `vscode-high-contrast` alone are dark.
 *
 * @param classes - The body's classes.
 * @param fallback - The mode to take when the editor set none.
 *
 * @returns The mode the ring is drawn in.
 */
export function ringModeOf(
  classes: readonly string[],
  fallback: "light" | "dark",
): "light" | "dark" {
  if (
    classes.includes("vscode-light") ||
    classes.includes("vscode-high-contrast-light")
  ) {
    return "light";
  }
  if (
    classes.includes("vscode-dark") ||
    classes.includes("vscode-high-contrast")
  ) {
    return "dark";
  }
  return fallback;
}

/** The parts of a palette the editor's own colours replace. */
export interface Grounds {
  /** The page's background. */
  bg: string;
  /** The background of a panel on the page. */
  bgPanel: string;
  /** The text read first. */
  textLight: string;
  /** The text read second. */
  textMuted: string;
}

/**
 * A palette with the editor's own grounds and words in place of its fixed
 * ones: a step's disc is the editor's background, its name the editor's
 * foreground. A variable the editor did not set leaves the palette's value.
 *
 * @param base - The palette of the mode, with its hues.
 * @param read - Reads a `--vscode-*` variable of the page; empty when unset.
 *
 * @returns The palette the ring is drawn in.
 */
export function editorPalette<P extends Grounds>(
  base: P,
  read: (variable: string) => string,
): P {
  const or = (variable: string, otherwise: string): string =>
    read(variable).trim() || otherwise;
  return {
    ...base,
    bg: or("--vscode-editor-background", base.bg),
    bgPanel: or("--vscode-editor-background", base.bgPanel),
    textLight: or("--vscode-foreground", base.textLight),
    textMuted: or("--vscode-descriptionForeground", base.textMuted),
  };
}

/**
 * Each product's colour, from the ring's: the cards under the ring wear
 * the ink of their step.
 *
 * @param inks - The ring's inks, by step.
 *
 * @returns The inks, by product.
 */
export function productInksOf(
  inks: Record<RingStep, string>,
): Record<ProductKey, string> {
  return {
    ready: inks.ready,
    studio: inks.studio,
    server: inks.serve,
  };
}
