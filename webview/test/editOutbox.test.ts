/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The edits of a file's page on their way to the extension: sent once the
 * changes pause, at once when flushed, never when the text is the file's.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EDIT_DELAY_MS, EditOutbox } from "../files/editOutbox";

describe("the edits of a file's page", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends a burst of changes once, as the last one, after they pause", () => {
    const sent: string[] = [];
    const outbox = new EditOutbox((text) => sent.push(text));
    outbox.loaded("a");
    const writes = vi.fn(() => "abc");
    outbox.changed(() => "ab");
    vi.advanceTimersByTime(EDIT_DELAY_MS - 1);
    outbox.changed(writes);
    vi.advanceTimersByTime(EDIT_DELAY_MS - 1);
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual(["abc"]);
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it("sends at once when flushed, and once only", () => {
    const sent: string[] = [];
    const outbox = new EditOutbox((text) => sent.push(text));
    outbox.loaded("a");
    outbox.changed(() => "b");
    outbox.flush();
    expect(sent).toEqual(["b"]);
    vi.advanceTimersByTime(EDIT_DELAY_MS * 2);
    outbox.flush();
    expect(sent).toEqual(["b"]);
  });

  it("does not send the text the file holds: a file read and written back is not edited", () => {
    const sent: string[] = [];
    const outbox = new EditOutbox((text) => sent.push(text));
    outbox.loaded("a");
    outbox.changed(() => "a");
    vi.advanceTimersByTime(EDIT_DELAY_MS);
    expect(sent).toEqual([]);
  });

  it("sends a change back to the loaded text once another was sent", () => {
    const sent: string[] = [];
    const outbox = new EditOutbox((text) => sent.push(text));
    outbox.loaded("a");
    outbox.changed(() => "b");
    outbox.flush();
    outbox.changed(() => "a");
    outbox.flush();
    expect(sent).toEqual(["b", "a"]);
  });

  it("drops the edit that waits when the file is loaded again", () => {
    const sent: string[] = [];
    const outbox = new EditOutbox((text) => sent.push(text));
    outbox.loaded("a");
    outbox.changed(() => "b");
    outbox.loaded("c");
    vi.advanceTimersByTime(EDIT_DELAY_MS);
    expect(sent).toEqual([]);
    outbox.changed(() => "c");
    outbox.flush();
    expect(sent).toEqual([]);
  });
});
