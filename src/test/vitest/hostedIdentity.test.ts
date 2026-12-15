/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * What Datalayer answered, when the person signed in changes: forgotten at
 * once, an answer still under way included, so that nobody is shown what
 * the person before was answered.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => {
  class EventEmitter<T> {
    private readonly listeners: Array<(value: T) => void> = [];
    readonly event = (listener: (value: T) => void) => {
      this.listeners.push(listener);
      return { dispose: () => undefined };
    };
    fire(value: T): void {
      for (const listener of [...this.listeners]) {
        listener(value);
      }
    }
    dispose(): void {
      this.listeners.length = 0;
    }
  }
  return { EventEmitter };
});
vi.mock("../../services/config/settingsValidator", () => ({
  getValidatedSettingsGroup: () => ({
    aiAgentsUrl: "https://datalayer.example/",
  }),
}));

import { type Hosted, SIGNED_OUT } from "../../products/productNode";
import { identityChanged } from "../../services/products/hosted";
import { Reading } from "../../services/products/reading";

/** A read answered when the test says so. */
function asked<T>(): { promise: Promise<T>; answer: (value: T) => void } {
  let answer: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

const of = (who: string): Hosted<string> => ({ state: "read", value: who });

describe("a reading, reset", () => {
  it("answers a read under way to everyone who asks meanwhile", async () => {
    const pending = asked<string>();
    let reads = 0;
    const reading = new Reading(() => {
      reads += 1;
      return pending.promise;
    });
    const both = Promise.all([reading.read(), reading.read()]);
    pending.answer("once");
    expect(await both).toEqual(["once", "once"]);
    expect(reads).toBe(1);
    expect(reading.last).toBe("once");
  });

  it("never holds or says an answer asked before the reset", async () => {
    const answers = [asked<string>(), asked<string>()];
    let reads = 0;
    const reading = new Reading(() => {
      const next = answers[reads];
      reads += 1;
      return next ? next.promise : Promise.reject(new Error("unexpected"));
    });
    const said: string[] = [];
    reading.onDidRead((value) => said.push(value));

    const before = reading.read();
    reading.reset();
    expect(reading.last).toBeUndefined();
    // The read after the reset is a new one, not the one under way.
    const after = reading.read();
    expect(reads).toBe(2);

    answers[0]?.answer("of the person before");
    await Promise.resolve();
    expect(reading.last).toBeUndefined();

    answers[1]?.answer("of the person now");
    expect(await after).toBe("of the person now");
    // Who asked before the reset is answered what is true now.
    expect(await before).toBe("of the person now");
    expect(said).toEqual(["of the person now"]);
    expect(reading.last).toBe("of the person now");
  });

  it("holds the value it is reset to, and says it changed", () => {
    const reading = new Reading<string>(() => Promise.resolve("read"));
    const changed: string[] = [];
    reading.onDidChange((value) => changed.push(value));
    reading.reset("known");
    reading.reset("known");
    expect(reading.last).toBe("known");
    expect(changed).toEqual(["known"]);
  });
});

describe("the sign-in changes", () => {
  it("at a sign-out, shows signed out at once and drops the answer under way", async () => {
    let signedIn = true;
    const auth = { isAuthenticated: () => signedIn, getToken: () => "tok" };
    const first = asked<Hosted<string>>();
    let reads = 0;
    const reading = new Reading<Hosted<string>>(() => {
      reads += 1;
      return reads === 1 ? first.promise : Promise.resolve(SIGNED_OUT);
    });
    const order: string[] = [];
    reading.onDidChange((value) => order.push(value.state));

    void reading.read();
    signedIn = false;
    identityChanged(
      auth,
      [reading],
      () => order.push("forgot"),
      () => order.push("redrawn"),
    );
    expect(reading.last).toEqual(SIGNED_OUT);
    expect(order).toEqual(["forgot", "signed-out", "redrawn"]);

    first.answer(of("the person before"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(reading.last).toEqual(SIGNED_OUT);
  });

  it("at a sign-in, holds nothing of before and asks for the person now", async () => {
    const auth = { isAuthenticated: () => true, getToken: () => "tok" };
    const before = asked<Hosted<string>>();
    let reads = 0;
    const reading = new Reading<Hosted<string>>(() => {
      reads += 1;
      return reads === 1 ? before.promise : Promise.resolve(of("now"));
    });
    void reading.read();
    identityChanged(
      auth,
      [reading],
      () => undefined,
      () => undefined,
    );
    expect(reading.last).toBeUndefined();
    before.answer(of("before"));
    expect(await reading.current()).toEqual(of("now"));
    expect(reads).toBe(2);
  });
});
