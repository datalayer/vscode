/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

import { describe, expect, it } from "vitest";

import { readSpaceEntries } from "../../models/spaceEntries";

const ok = <T>(value: T[]): PromiseSettledResult<T[]> => ({
  status: "fulfilled",
  value,
});
const ko = <T>(message: string): PromiseSettledResult<T[]> => ({
  status: "rejected",
  reason: new Error(message),
});

describe("what a space lists, read by two requests", () => {
  it("lists notebooks and documents, then decks and spreadsheets", () => {
    expect(readSpaceEntries(ok(["nb", "doc"]), ok(["deck"]))).toEqual({
      entries: ["nb", "doc", "deck"],
      failed: [],
    });
  });

  it("keeps notebooks and documents when decks and spreadsheets fail", () => {
    expect(readSpaceEntries(ok(["nb"]), ko<string>("503"))).toEqual({
      entries: ["nb"],
      failed: ["Decks and spreadsheets could not be loaded: 503"],
    });
  });

  it("keeps decks and spreadsheets when notebooks and documents fail", () => {
    expect(readSpaceEntries(ko<string>("timeout"), ok(["deck"]))).toEqual({
      entries: ["deck"],
      failed: ["Notebooks and documents could not be loaded: timeout"],
    });
  });

  it("fails when neither could be read", () => {
    expect(() =>
      readSpaceEntries(ko<string>("first"), ko<string>("second")),
    ).toThrow("first");
  });
});
