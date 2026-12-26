/// <reference types="vitest/globals" />

/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The runtime progress bar: a runtime of Datalayer's with no expiry is
 * counted down for an hour and then said expired; a Jupyter server named
 * by its URL shows no bar and is never said expired, whatever the editor
 * says of it.
 */

// The module asks VS Code for its API when it loads: here it is its
// context alone, which the bar reads its handler from.
vi.mock("../services/messageHandler", async () => {
  const { createContext } = await import("react");
  return { MessageHandlerContext: createContext(undefined) };
});

import type { RuntimeJSON } from "@datalayer/agent-runtimes/lib/models";
import { act, render } from "@testing-library/react";
import React from "react";

import { jupyterServerRuntime } from "../../src/services/kernel/jupyterServer";
import { RuntimeProgressBar } from "../components/RuntimeProgressBar";
import {
  type MessageHandler,
  MessageHandlerContext,
} from "../services/messageHandler";

// cspell:ignore vscpp vscppf
// A transform that reads the extension's tsconfig compiles JSX to its
// `vscpp` and `vscppf` factories, which the webview's bundle never uses:
// they are React's.
vi.stubGlobal("vscpp", React.createElement);
vi.stubGlobal("vscppf", React.Fragment);

const HOUR_MS = 3600 * 1000;

/** The bar over a handler that records what the extension is sent. */
function shown(runtime: RuntimeJSON): {
  container: HTMLElement;
  send: ReturnType<typeof vi.fn>;
} {
  const send = vi.fn();
  const { container } = render(
    <MessageHandlerContext.Provider
      value={{ send } as unknown as MessageHandler}
    >
      <RuntimeProgressBar runtime={runtime} isDatalayerRuntime={true} />
    </MessageHandlerContext.Provider>,
  );
  return { container, send };
}

describe("RuntimeProgressBar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts a runtime of Datalayer's with no expiry down for an hour, then says it expired", () => {
    const runtime = {
      uid: "01RUNTIME",
      ingress: "https://run.example.com/jupyter",
      environmentName: "python-cpu-env",
      provider: "aws",
    } as unknown as RuntimeJSON;
    const { container, send } = shown(runtime);
    expect(container.firstChild).not.toBeNull();
    act(() => {
      vi.advanceTimersByTime(HOUR_MS + 1000);
    });
    expect(send).toHaveBeenCalledWith({
      type: "runtime-expired",
      body: { runtime },
    });
  });

  it("shows no bar for a Jupyter server named by its URL, and never says it expired", () => {
    for (const serverUrl of [
      "http://localhost:8888/",
      "https://hub.example/user/me/",
    ]) {
      const { container, send } = shown(
        jupyterServerRuntime("jupyter-server-1", "Jupyter Server", {
          serverUrl,
          token: "t",
        }) as unknown as RuntimeJSON,
      );
      expect(container.firstChild).toBeNull();
      act(() => {
        vi.advanceTimersByTime(3 * HOUR_MS);
      });
      expect(send).not.toHaveBeenCalled();
    }
  });
});
