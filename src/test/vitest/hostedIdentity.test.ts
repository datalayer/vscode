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

import type { ShieldHold } from "@datalayer/agent-server/client";

import { readyViewNodes } from "../../products/agentReadyHosted";
import type { ServerRead } from "../../products/agentServer";
import {
  type HostedServer,
  hostedWaiting,
  serverViewNodes,
  waitingCount,
} from "../../products/agentServerHosted";
import { productsStatus } from "../../products/overview";
import { type Hosted, READING, SIGNED_OUT } from "../../products/productNode";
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

  it("answers who asked before the reset with the read already made since, asking nothing more", async () => {
    const answers = [asked<string>(), asked<string>()];
    let reads = 0;
    const reading = new Reading(() => {
      const next = answers[reads];
      reads += 1;
      return next ? next.promise : Promise.reject(new Error("a third read"));
    });
    const before = reading.read();
    reading.reset("not answered yet");
    const after = reading.read();
    // The read made after the reset is answered first.
    answers[1]?.answer("of the person now");
    expect(await after).toBe("of the person now");
    answers[0]?.answer("of the person before");
    expect(await before).toBe("of the person now");
    expect(reads).toBe(2);
    expect(reading.last).toBe("of the person now");
  });

  it("answers who asked before the reset with a new read when none was made since, never with what the reset said", async () => {
    const answers = [asked<string>(), asked<string>()];
    let reads = 0;
    const reading = new Reading(() => {
      const next = answers[reads];
      reads += 1;
      return next ? next.promise : Promise.reject(new Error("a third read"));
    });
    const before = reading.read();
    reading.reset("not answered yet");
    answers[0]?.answer("of the person before");
    answers[1]?.answer("of the person now");
    expect(await before).toBe("of the person now");
    expect(reads).toBe(2);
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
    const pending = reading.read();
    identityChanged(
      auth,
      [reading],
      () => undefined,
      () => undefined,
    );
    expect(reading.last).toEqual(READING);
    before.answer(of("before"));
    // Who asked before the change is answered for the person now.
    expect(await pending).toEqual(of("now"));
    expect(reading.last).toEqual(of("now"));
    expect(reads).toBe(2);
  });
});

describe("one account in place of another, the answer for the second still awaited", () => {
  const hold = (id: string): ShieldHold => ({ id, status: "pending" });
  const holds = (...ids: string[]): Hosted<HostedServer> => ({
    state: "read",
    value: {
      approvals: { value: ids.map(hold) },
      tools: { value: [] },
      traffic: { problem: "not asked" },
      sites: { value: [] },
    },
  });
  const stopped: ServerRead = { problem: "", consoleUrl: "", stopped: true };

  /** What draws the reading, as the extension's own do: on each read said. */
  function drawn(reading: Reading<Hosted<HostedServer>>): {
    statusBar: string | undefined;
    badge: number;
    rows: string[];
  } {
    const shown = {
      statusBar: undefined as string | undefined,
      badge: 0,
      rows: [] as string[],
    };
    reading.onDidRead(() => {
      const hosted = reading.last ?? SIGNED_OUT;
      shown.statusBar = productsStatus(
        undefined,
        stopped,
        hostedWaiting(hosted).length,
      ).approvals?.text;
      shown.badge = waitingCount({ local: stopped, hosted });
      shown.rows = (
        serverViewNodes({ local: stopped, hosted })[1]?.children ?? []
      ).flatMap((row) => [
        row.id,
        ...(row.children ?? []).map((one) => one.id),
      ]);
    });
    return shown;
  }

  it("leaves no count, badge, row or picker entry of the first account", async () => {
    const auth = { isAuthenticated: () => true, getToken: () => "tok" };
    const second = asked<Hosted<HostedServer>>();
    let reads = 0;
    const reading = new Reading<Hosted<HostedServer>>(() => {
      reads += 1;
      return reads === 1
        ? Promise.resolve(holds("first-1", "first-2"))
        : second.promise;
    });
    const shown = drawn(reading);
    await reading.read();
    expect(shown.statusBar).toBe("$(bell-dot) 2");
    expect(shown.badge).toBe(2);
    expect(shown.rows).toContain("server:hosted:approval:first-1");

    // The second account signs in; Datalayer has not answered for it yet.
    identityChanged(
      auth,
      [reading],
      () => undefined,
      () => undefined,
    );
    expect(shown.statusBar).toBeUndefined();
    expect(shown.badge).toBe(0);
    expect(shown.rows).toEqual(["server:hosted:reading"]);
    expect(hostedWaiting(await reading.current())).toEqual([]);
    // The picker of waiting calls asks for a read: it waits for the second
    // account's answer, and lists its calls only.
    const picker = reading.read().then((held) => hostedWaiting(held));

    second.answer(holds("second-1"));
    expect((await picker).map((one) => one.id)).toEqual(["second-1"]);
    expect(shown.statusBar).toBe("$(bell-dot) 1");
    expect(shown.badge).toBe(1);
    expect(shown.rows).toContain("server:hosted:approval:second-1");
    expect(shown.rows.join(" ")).not.toContain("first-");
  });

  it("says Asking Datalayer in both views, never the sign-in row nor a row of before", () => {
    expect(
      readyViewNodes({ local: [], hosted: READING })[1]?.children,
    ).toMatchObject([
      { id: "ready:hosted:reading", label: "Asking Datalayer…" },
    ]);
    expect(
      serverViewNodes({ local: stopped, hosted: READING })[1]?.children,
    ).toMatchObject([{ id: "server:hosted:reading" }]);
  });
});
