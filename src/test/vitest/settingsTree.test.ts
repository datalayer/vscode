/*
 * Copyright (c) 2021-2025 Datalayer, Inc.
 *
 * MIT License
 */

/**
 * The Settings view's sections, read: the list of secrets carries no value
 * (a value comes only with one secret read by its id) and draws one row per
 * secret; a list that cannot be read draws one row that says so, with the
 * reason in its tooltip and in the log, never an empty section.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  listSecrets: (): Promise<unknown[]> => Promise.resolve([]),
  listDatasources: (): Promise<unknown[]> => Promise.resolve([]),
  errors: [] as { message: string; error: unknown }[],
}));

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
  }
  class TreeItem {
    description?: string;
    tooltip?: unknown;
    iconPath?: unknown;
    contextValue?: string;
    constructor(
      public label: string,
      public collapsibleState = 0,
    ) {}
  }
  class MarkdownString {
    value = "";
    appendMarkdown(text: string): this {
      this.value += text;
      return this;
    }
  }
  class ThemeIcon {
    constructor(public id: string) {}
  }
  return {
    EventEmitter,
    TreeItem,
    MarkdownString,
    ThemeIcon,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  };
});
vi.mock("../../extension", () => ({
  getServiceContainer: () => ({
    datalayer: { listSecrets: () => state.listSecrets() },
  }),
}));
vi.mock("../../services/datasources", () => ({
  datasourceConnection: () => ({}),
  listDatasources: () => state.listDatasources(),
}));
vi.mock("../../services/core/authProvider", () => ({
  DatalayerAuthProvider: class {},
}));
vi.mock("../../services/logging/loggers", () => ({
  ServiceLoggers: {
    main: {
      debug: () => undefined,
      error: (message: string, error: unknown) =>
        state.errors.push({ message, error }),
    },
  },
}));

import { SecretDTO } from "@datalayer/core/lib/models/Secret";

import { TreeSectionItem } from "../../models/treeSectionItem";
import { SettingsTreeProvider } from "../../providers/settingsTreeProvider";

type Auth = ConstructorParameters<typeof SettingsTreeProvider>[0];

const signedIn = {
  isAuthenticated: () => true,
  getAuthState: () => ({ isAuthenticated: true, user: null, error: null }),
  onAuthStateChanged: () => ({ dispose: () => undefined }),
} as unknown as Auth;

const secrets = new TreeSectionItem("Secrets", "secrets-section", "key");
const datasources = new TreeSectionItem(
  "Datasources",
  "datasources-section",
  "database",
);

/** A secret as the list answers it: no value. */
const listed = (uid: string, name: string): SecretDTO =>
  new SecretDTO(
    { uid, name_s: name, variant_s: "generic", description_t: "" } as never,
    {} as never,
  );

/** What a row says, wherever it says it. */
const said = (row: unknown): string => JSON.stringify(row);

beforeEach(() => {
  state.listSecrets = () => Promise.resolve([]);
  state.listDatasources = () => Promise.resolve([]);
  state.errors.length = 0;
});

describe("the Secrets section", () => {
  it("draws one row per secret of a list that carries no value", async () => {
    state.listSecrets = () =>
      Promise.resolve([listed("s1", "OPENAI_API_KEY"), listed("s2", "HF")]);
    const rows = await new SettingsTreeProvider(signedIn).getChildren(secrets);
    expect(rows.map((row) => row.label)).toEqual(["OPENAI_API_KEY", "HF"]);
    expect(rows.map((row) => row.contextValue)).toEqual(["secret", "secret"]);
    expect(state.errors).toEqual([]);
  });

  it("says the list could not be read in one row, with the reason, and logs it", async () => {
    state.listSecrets = () =>
      Promise.reject(new Error("IAM answered 503: try again later"));
    const rows = await new SettingsTreeProvider(signedIn).getChildren(secrets);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      label: "The secrets could not be read",
      contextValue: "settings-problem",
      tooltip:
        "The secrets could not be read: IAM answered 503: try again later",
    });
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]?.message).toContain(
      "Failed to load secrets: IAM answered 503: try again later",
    );
    expect(state.errors[0]?.error).toBeInstanceOf(Error);
  });

  it("says so too when one secret of the list cannot be drawn: never an empty section", async () => {
    state.listSecrets = () =>
      Promise.resolve([
        {
          toJSON: () => {
            throw new Error("Property 'name' is undefined");
          },
        },
      ]);
    const rows = await new SettingsTreeProvider(signedIn).getChildren(secrets);
    expect(rows.map((row) => row.contextValue)).toEqual(["settings-problem"]);
    expect(state.errors).toHaveLength(1);
  });

  it("never puts a secret's value in a row, a tooltip or the log", async () => {
    const withValue = new SecretDTO(
      {
        uid: "s1",
        name_s: "TOKEN",
        variant_s: "generic",
        description_t: "",
        value_s: "the-value-of-the-secret",
      } as never,
      {} as never,
    );
    state.listSecrets = () => Promise.resolve([withValue]);
    const provider = new SettingsTreeProvider(signedIn);
    const rows = await provider.getChildren(secrets);
    const shown = rows.map((row) => {
      const { label, description, tooltip, contextValue } = row;
      return said({ label, description, tooltip, contextValue });
    });
    expect(shown.join(" ")).not.toContain("the-value-of-the-secret");
    expect(said(state.errors)).not.toContain("the-value-of-the-secret");
  });
});

describe("the Datasources section", () => {
  it("draws one row per datasource", async () => {
    state.listDatasources = () =>
      Promise.resolve([
        { uid: "d1", name: "warehouse", type: "Athena", description: "" },
      ]);
    const rows = await new SettingsTreeProvider(signedIn).getChildren(
      datasources,
    );
    expect(rows.map((row) => row.label)).toEqual(["warehouse"]);
  });

  it("says the list could not be read in one row, and logs it", async () => {
    state.listDatasources = () => Promise.reject(new Error("no route"));
    const rows = await new SettingsTreeProvider(signedIn).getChildren(
      datasources,
    );
    expect(rows).toMatchObject([
      {
        label: "The datasources could not be read",
        tooltip: "The datasources could not be read: no route",
      },
    ]);
    expect(state.errors).toHaveLength(1);
  });
});
