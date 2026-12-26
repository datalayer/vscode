/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const asked = vi.hoisted(() => ({ value: {} as Record<string, string> }));
vi.mock("@datalayer/decks", () => ({
  DeckEditor: () => null,
  DecksHostProvider: ({ children }: { children: unknown }) => children,
  YAML_SPEC_TEXT: {},
  useDeckThemeOverride: () => asked.value,
}));
vi.mock("@datalayer/decks/plugin", () => ({
  DecksToolbarPlugin: {},
  useContributedDeckComponents: () => undefined,
  useDeckToolbarItems: () => [],
}));
vi.mock("@datalayer/decks/plugin/design-svg", () => ({
  DecksDesignSvgPlugin: {},
}));
vi.mock("@datalayer/reactor", () => ({ buildReactorFromPlugins: () => ({}) }));
vi.mock("@datalayer/reactor/react", () => ({ useReactor: () => undefined }));
vi.mock("@datalayer/primer-addons", () => ({
  Box: () => null,
  CenteredSpinner: () => null,
}));
vi.mock("../theme/PrimerVSCodeTheme", () => ({
  PrimerVSCodeTheme: () => null,
}));

import { useEditorDeckTheme } from "../deck/DeckFileEditor";

describe("the theme a deck wears in the editor", () => {
  afterEach(() => {
    asked.value = {};
  });

  it("is the editor's own when the deck asks for none", () => {
    const { result } = renderHook(() => useEditorDeckTheme());
    expect(result.current.theme).toBe("vscode");
  });

  it("is the one a deck asked for", () => {
    asked.value = { variant: "ivory", colorMode: "light" };
    const { result } = renderHook(() => useEditorDeckTheme());
    expect(result.current).toEqual({ theme: "ivory", colorMode: "light" });
  });
});
